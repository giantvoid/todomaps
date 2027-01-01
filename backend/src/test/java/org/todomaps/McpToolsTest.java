package org.todomaps;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;

import io.modelcontextprotocol.client.McpClient;
import io.modelcontextprotocol.client.McpSyncClient;
import io.modelcontextprotocol.client.transport.HttpClientStreamableHttpTransport;
import io.modelcontextprotocol.spec.McpSchema.CallToolRequest;
import io.modelcontextprotocol.spec.McpSchema.CallToolResult;
import io.modelcontextprotocol.spec.McpSchema.TextContent;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "management.health.mail.enabled=false")
@Testcontainers
class McpToolsTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @LocalServerPort
    int port;

    @MockitoBean
    JavaMailSender mailSender;

    private final HttpClient http = HttpClient.newHttpClient();
    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    void everyToolCoversHappyPathMissingMapAndOtherUser() throws Exception {
        String ownerCookie = login("owner-tools@example.com");
        String otherCookie = login("other-tools@example.com");
        String ownerSecret = token(ownerCookie);
        String otherSecret = token(otherCookie);

        McpSyncClient owner = client(ownerSecret);
        McpSyncClient other = client(otherSecret);
        owner.initialize();
        other.initialize();

        List<String> names = owner.listTools().tools().stream().map(tool -> tool.name()).toList();
        for (String name : List.of(
                "list_maps",
                "get_map",
                "create_map",
                "rename_map",
                "rename_node",
                "add_child",
                "move_node",
                "delete_node",
                "delete_map",
                "list_trash",
                "restore_trash",
                "set_done",
                "search_nodes",
                "list_open_tasks",
                "set_due_date",
                "set_priority",
                "set_note",
                "list_due_tasks",
                "set_next_action",
                "list_next_actions",
                "capture",
                "publish_map",
                "unpublish_map",
                "export_map",
                "import_map")) {
            assertTrue(names.contains(name), name);
        }
        assertTrue(owner.listTools().tools().stream()
                .filter(tool -> tool.name().equals("move_node"))
                .findFirst()
                .orElseThrow()
                .description()
                .contains("position"));

        JsonNode created = ok(owner, "create_map", Map.of("title", "Akquise", "rootText", "Inbox", "theme", "dark"));
        String mapId = created.get("id").asString();
        String rootId = created.get("root").get("id").asString();
        assertEquals("Akquise", created.get("title").asString());
        assertEquals("Inbox", created.get("root").get("text").asString());
        assertEquals(1, created.get("version").asInt());
        assertError(owner, "create_map", Map.of("rootText", "Inbox"), "title");
        JsonNode templated = ok(owner, "create_map", Map.of("template", "umzug", "lang", "en"));
        assertEquals("Move", templated.get("title").asString());
        assertEquals("Preparation", templated.get("root").get("children").get(0).get("text").asString());
        assertError(owner, "create_map", Map.of("template", "unknown"), "template");
        assertFalse(ok(other, "list_maps", Map.of()).toString().contains(mapId));
        assertError(other, "get_map", Map.of("mapId", mapId), "Map not found");

        JsonNode listed = ok(owner, "list_maps", Map.of());
        assertTrue(listed.toString().contains("Akquise"));

        JsonNode loaded = ok(owner, "get_map", Map.of("mapId", mapId));
        assertEquals("Inbox", loaded.get("root").get("text").asString());
        assertError(owner, "get_map", Map.of("mapId", "99999999-9999-9999-9999-999999999999"), "Map not found");

        JsonNode renamedMap = ok(owner, "rename_map", Map.of("mapId", mapId, "title", "Kunden"));
        assertEquals("Kunden", renamedMap.get("title").asString());
        assertEquals("Inbox", renamedMap.get("root").get("text").asString());
        assertEquals(2, renamedMap.get("version").asInt());
        assertError(owner, "rename_map", Map.of("mapId", missing(), "title", "Nope"), "Map not found");
        assertError(other, "rename_map", Map.of("mapId", mapId, "title", "Stolen"), "Map not found");
        assertEquals("Kunden", ok(owner, "get_map", Map.of("mapId", mapId)).get("title").asString());

        JsonNode renamedNode = ok(owner, "rename_node", Map.of("mapId", mapId, "nodeId", rootId, "text", "Eingang"));
        assertEquals("Eingang", renamedNode.get("root").get("text").asString());
        assertEquals("Kunden", renamedNode.get("title").asString());
        assertTrue(renamedNode.get("version").asInt() > renamedMap.get("version").asInt());
        assertError(owner, "rename_node", Map.of("mapId", mapId, "nodeId", "missing", "text", "X"), "Node not found");
        assertError(other, "rename_node", Map.of("mapId", mapId, "nodeId", rootId, "text", "Stolen"), "Map not found");

        JsonNode withChild = ok(owner, "add_child", Map.of("mapId", mapId, "parentId", rootId, "text", "Call"));
        String callId = withChild.get("root").get("children").get(0).get("id").asString();
        assertEquals("Kunden", withChild.get("title").asString());
        assertTrue(withChild.get("version").asInt() > renamedNode.get("version").asInt());
        assertError(owner, "add_child", Map.of("mapId", mapId, "parentId", "missing", "text", "X"), "Parent node not found");
        assertError(other, "add_child", Map.of("mapId", mapId, "parentId", rootId, "text", "Stolen"), "Map not found");

        JsonNode second = ok(owner, "add_child", Map.of("mapId", mapId, "parentId", rootId, "text", "Mail"));
        String mailId = second.get("root").get("children").get(1).get("id").asString();
        JsonNode moved = ok(owner, "move_node", Map.of("mapId", mapId, "nodeId", mailId, "parentId", rootId, "position", 0, "side", "left"));
        assertEquals(mailId, moved.get("root").get("children").get(0).get("id").asString());
        assertEquals("left", moved.get("root").get("children").get(0).get("side").asString());
        assertEquals(callId, moved.get("root").get("children").get(1).get("id").asString());
        assertError(owner, "move_node", Map.of("mapId", mapId, "nodeId", "missing", "parentId", rootId), "Node not found");
        assertError(other, "move_node", Map.of("mapId", mapId, "nodeId", mailId, "parentId", rootId), "Map not found");

        JsonNode done = ok(owner, "set_done", Map.of("mapId", mapId, "nodeId", callId, "done", true));
        assertTrue(done.get("root").get("children").get(1).get("done").asBoolean());
        assertTrue(done.get("version").asInt() > moved.get("version").asInt());
        assertError(owner, "set_done", Map.of("mapId", mapId, "nodeId", "missing", "done", true), "Node not found");
        assertError(other, "set_done", Map.of("mapId", mapId, "nodeId", callId, "done", false), "Map not found");

        JsonNode open = ok(owner, "list_open_tasks", Map.of());
        assertTrue(open.get("tasks").toString().contains("Mail"));
        assertFalse(open.get("tasks").toString().contains("\"text\":\"Call\""));
        assertFalse(ok(other, "list_open_tasks", Map.of()).toString().contains(mapId));
        assertError(owner, "list_open_tasks", Map.of("mapId", missing()), "Map not found");
        assertError(other, "list_open_tasks", Map.of("mapId", mapId), "Map not found");
        assertError(owner, "get_map", Map.of("mapId", "not-a-map"), "mapId must be a UUID");

        JsonNode hits = ok(owner, "search_nodes", Map.of("query", "mail", "onlyOpen", true));
        assertEquals("Mail", hits.get("hits").get(0).get("text").asString());
        assertEquals(mapId, hits.get("hits").get(0).get("mapId").asString());
        assertTrue(hits.get("hits").get(0).get("path").toString().contains("Eingang"));
        assertError(owner, "search_nodes", Map.of("query", "mail", "mapId", missing()), "Map not found");
        assertError(other, "search_nodes", Map.of("query", "mail", "mapId", mapId), "Map not found");
        assertFalse(ok(other, "search_nodes", Map.of("query", "mail")).toString().contains(mapId));

        JsonNode published = ok(owner, "publish_map", Map.of("mapId", mapId));
        String slug = published.get("slug").asString();
        JsonNode publicMap = mapper.readTree(get("/api/public/maps/" + slug));
        int publishedVersion = publicMap.get("version").asInt();
        JsonNode afterPublishEdit = ok(owner, "rename_node", Map.of("mapId", mapId, "nodeId", mailId, "text", "Write"));
        assertTrue(afterPublishEdit.get("version").asInt() > publishedVersion);
        JsonNode live = mapper.readTree(get("/api/public/maps/" + slug));
        assertEquals(afterPublishEdit.get("version").asInt(), live.get("version").asInt());
        assertTrue(live.get("root").toString().contains("Write"));
        assertError(owner, "publish_map", Map.of("mapId", missing()), "Map not found");
        assertError(other, "publish_map", Map.of("mapId", mapId), "Map not found");

        ok(owner, "unpublish_map", Map.of("mapId", mapId));
        assertEquals(404, rawGet("/api/public/maps/" + slug).statusCode());
        assertError(owner, "unpublish_map", Map.of("mapId", missing()), "Map not found");
        assertError(other, "unpublish_map", Map.of("mapId", mapId), "Map not found");

        JsonNode deletedNode = ok(owner, "delete_node", Map.of("mapId", mapId, "nodeId", callId));
        assertFalse(deletedNode.get("root").toString().contains(callId));
        assertError(owner, "delete_node", Map.of("mapId", mapId, "nodeId", "missing"), "Node not found");
        assertError(other, "delete_node", Map.of("mapId", mapId, "nodeId", mailId), "Map not found");
        assertTrue(ok(owner, "get_map", Map.of("mapId", mapId)).get("root").toString().contains(mailId));
        JsonNode nodeTrash = ok(owner, "list_trash", Map.of());
        assertTrue(nodeTrash.get("items").toString().contains("Call"));
        String nodeTrashId = null;
        for (JsonNode item : nodeTrash.get("items")) {
            if ("node".equals(item.get("kind").asString()) && "Call".equals(item.get("title").asString())) {
                nodeTrashId = item.get("id").asString();
            }
        }
        assertTrue(nodeTrashId != null);
        assertError(other, "restore_trash", Map.of("trashId", nodeTrashId), "Map not found");
        assertTrue(ok(owner, "restore_trash", Map.of("trashId", nodeTrashId)).get("restored").asBoolean());
        assertTrue(ok(owner, "get_map", Map.of("mapId", mapId)).get("root").toString().contains(callId));
        ok(owner, "delete_node", Map.of("mapId", mapId, "nodeId", callId));

        JsonNode exported = ok(owner, "export_map", Map.of("mapId", mapId, "format", "opml"));
        assertTrue(exported.get("content").asString().contains("Write"));
        assertError(other, "export_map", Map.of("mapId", mapId, "format", "opml"), "Map not found");
        JsonNode imported = ok(owner, "import_map", Map.of("format", "opml", "content", exported.get("content").asString()));
        assertTrue(imported.get("root").toString().contains("Write"));
        assertError(owner, "import_map", Map.of("format", "opml"), "content");

        JsonNode deleted = ok(owner, "delete_map", Map.of("mapId", mapId));
        assertTrue(deleted.get("deleted").asBoolean());
        assertError(owner, "get_map", Map.of("mapId", mapId), "Map not found");
        assertError(owner, "delete_map", Map.of("mapId", mapId), "Map not found");
        assertError(other, "delete_map", Map.of("mapId", mapId), "Map not found");
        JsonNode trash = ok(owner, "list_trash", Map.of());
        assertTrue(trash.get("items").toString().contains(mapId));
        assertTrue(trash.get("items").toString().contains("Call"));
        assertFalse(ok(other, "list_trash", Map.of()).toString().contains(mapId));
        String trashId = trash.get("items").get(0).get("id").asString();
        assertError(other, "restore_trash", Map.of("trashId", trashId), "Map not found");
        JsonNode restored = ok(owner, "restore_trash", Map.of("trashId", trashId));
        assertTrue(restored.get("restored").asBoolean());
        assertEquals("Kunden", ok(owner, "get_map", Map.of("mapId", mapId)).get("title").asString());
        assertError(owner, "restore_trash", Map.of("trashId", missing()), "Map not found");

        owner.closeGracefully();
        other.closeGracefully();
    }

    @Test
    void duePriorityAndNoteRoundTripThroughMcp() throws Exception {
        String ownerCookie = login("owner-due@example.com");
        String otherCookie = login("other-due@example.com");
        McpSyncClient owner = client(token(ownerCookie));
        McpSyncClient other = client(token(otherCookie));
        owner.initialize();
        other.initialize();

        JsonNode created = ok(owner, "create_map", Map.of("title", "Due", "rootText", "Inbox"));
        String mapId = created.get("id").asString();
        String rootId = created.get("root").get("id").asString();
        JsonNode withChild = ok(owner, "add_child", Map.of("mapId", mapId, "parentId", rootId, "text", "Call"));
        String callId = withChild.get("root").get("children").get(0).get("id").asString();

        JsonNode dated = ok(owner, "set_due_date", Map.of(
                "mapId", mapId, "nodeId", callId, "due", "2026-12-31", "dueTime", "09:30"));
        assertEquals("2026-12-31", dated.get("root").get("children").get(0).get("due").asString());
        assertEquals("09:30", dated.get("root").get("children").get(0).get("dueTime").asString());
        assertTrue(dated.get("version").asInt() > withChild.get("version").asInt());
        assertError(owner, "set_due_date", Map.of("mapId", mapId, "nodeId", callId, "due", "31-12-2026"), "YYYY-MM-DD");
        assertError(owner, "set_due_date", Map.of("mapId", mapId, "nodeId", callId, "due", "2027-02-30"), "2027-02-30 is not a valid date");
        assertError(owner, "set_due_date", Map.of(
                "mapId", mapId, "nodeId", callId, "due", "2026-12-31", "dueTime", "25:00"), "25:00 is not a valid time");
        assertError(owner, "set_due_date", Map.of(
                "mapId", mapId, "nodeId", callId, "due", "2026-12-31", "dueTime", "9:30"), "dueTime must be HH:MM");
        assertError(owner, "set_due_date", Map.of(
                "mapId", mapId, "nodeId", callId, "due", "", "dueTime", "10:00"), "dueTime requires a due date");
        assertError(owner, "set_due_date", Map.of("mapId", mapId, "nodeId", "missing", "due", "2026-12-31"), "Node not found");
        assertError(other, "set_due_date", Map.of("mapId", mapId, "nodeId", callId, "due", "2026-12-31"), "Map not found");

        JsonNode prioritized = ok(owner, "set_priority", Map.of("mapId", mapId, "nodeId", callId, "priority", "high"));
        assertEquals("high", prioritized.get("root").get("children").get(0).get("priority").asString());
        assertError(owner, "set_priority", Map.of("mapId", mapId, "nodeId", callId, "priority", "urgent"), "priority must be");
        assertError(other, "set_priority", Map.of("mapId", mapId, "nodeId", callId, "priority", "low"), "Map not found");

        JsonNode noted = ok(owner, "set_note", Map.of("mapId", mapId, "nodeId", callId, "note", "Bring the contract"));
        assertEquals("Bring the contract", noted.get("root").get("children").get(0).get("note").asString());
        assertError(owner, "set_note", Map.of("mapId", mapId, "nodeId", "missing", "note", "Nope"), "Node not found");
        assertError(other, "set_note", Map.of("mapId", mapId, "nodeId", callId, "note", "Stolen"), "Map not found");

        JsonNode open = ok(owner, "list_open_tasks", Map.of("mapId", mapId));
        assertEquals("2026-12-31", open.get("tasks").get(0).get("due").asString());
        assertEquals("high", open.get("tasks").get(0).get("priority").asString());
        assertEquals("Bring the contract", open.get("tasks").get(0).get("note").asString());

        JsonNode hits = ok(owner, "search_nodes", Map.of("query", "call", "mapId", mapId));
        assertEquals("09:30", hits.get("hits").get(0).get("dueTime").asString());

        JsonNode due = ok(owner, "list_due_tasks", Map.of("from", "2026-12-31", "to", "2026-12-31", "mapId", mapId));
        assertEquals(callId, due.get("tasks").get(0).get("nodeId").asString());
        assertEquals(0, ok(owner, "list_due_tasks", Map.of("from", "2027-01-02", "to", "2027-01-03")).get("tasks").size());
        assertError(owner, "list_due_tasks", Map.of("from", "2026-12-31", "mapId", missing()), "Map not found");
        assertError(other, "list_due_tasks", Map.of("mapId", mapId), "Map not found");
        assertFalse(ok(other, "list_due_tasks", Map.of("from", "2026-12-01", "to", "2026-12-31")).toString().contains(mapId));

        JsonNode marked = ok(owner, "set_next_action", Map.of("mapId", mapId, "nodeId", callId));
        assertTrue(marked.get("root").get("children").get(0).get("next").asBoolean());
        JsonNode listedNext = ok(owner, "list_next_actions", Map.of("mapId", mapId));
        assertEquals(callId, listedNext.get("actions").get(0).get("nodeId").asString());
        assertEquals("Call", listedNext.get("actions").get(0).get("path").get(1).asString());
        assertError(owner, "set_next_action", Map.of("mapId", mapId, "nodeId", rootId), "open task");
        assertError(other, "list_next_actions", Map.of("mapId", mapId), "Map not found");
        JsonNode clearedNext = ok(owner, "set_next_action", Map.of("mapId", mapId, "nodeId", callId, "clear", true));
        assertTrue(clearedNext.get("root").get("children").get(0).get("next") == null
                || clearedNext.get("root").get("children").get(0).get("next").isNull()
                || clearedNext.get("root").get("children").get(0).get("next").isMissingNode());

        JsonNode cleared = ok(owner, "set_due_date", Map.of("mapId", mapId, "nodeId", callId, "due", ""));
        assertTrue(cleared.get("root").get("children").get(0).get("due") == null
                || cleared.get("root").get("children").get(0).get("due").isNull());
        ok(owner, "set_priority", Map.of("mapId", mapId, "nodeId", callId, "priority", "none"));
        JsonNode clearedNote = ok(owner, "set_note", Map.of("mapId", mapId, "nodeId", callId, "note", ""));
        assertTrue(clearedNote.get("root").get("children").get(0).get("priority") == null
                || clearedNote.get("root").get("children").get(0).get("priority").isMissingNode()
                || clearedNote.get("root").get("children").get(0).get("priority").isNull());
        assertTrue(clearedNote.get("root").get("children").get(0).get("note") == null
                || clearedNote.get("root").get("children").get(0).get("note").isMissingNode()
                || clearedNote.get("root").get("children").get(0).get("note").isNull());

        JsonNode captured = ok(owner, "capture", Map.of("text", "Etengo anrufen", "due", "2027-01-15"));
        assertEquals("Etengo anrufen", captured.get("text").asString());
        assertEquals("2027-01-15", captured.get("due").asString());
        JsonNode inbox = ok(owner, "get_map", Map.of("mapId", captured.get("mapId").asString()));
        assertEquals("Inbox", inbox.get("title").asString());
        assertTrue(inbox.get("root").get("inbox").asBoolean());
        assertEquals("Etengo anrufen", inbox.get("root").get("children").get(0).get("text").asString());
        JsonNode again = ok(owner, "capture", Map.of("text", "Kartons kaufen"));
        assertEquals(captured.get("mapId").asString(), again.get("mapId").asString());
        assertTrue(again.get("due") == null || again.get("due").isNull());
        assertError(owner, "capture", Map.of("text", "Bad date", "due", "tomorrow"), "due");
        assertError(other, "get_map", Map.of("mapId", captured.get("mapId").asString()), "Map not found");

        owner.closeGracefully();
        other.closeGracefully();
    }

    private static String missing() {
        return "99999999-9999-9999-9999-999999999999";
    }

    private McpSyncClient client(String secret) {
        HttpClientStreamableHttpTransport transport = HttpClientStreamableHttpTransport.builder("http://127.0.0.1:" + port)
                .endpoint("/mcp")
                .addHttpRequestCustomizer((builder, method, uri, body, context) ->
                        builder.header("Authorization", "Bearer " + secret))
                .build();
        return McpClient.sync(transport).build();
    }

    private JsonNode ok(McpSyncClient client, String tool, Map<String, Object> args) throws Exception {
        CallToolResult result = client.callTool(CallToolRequest.builder(tool).arguments(args).build());
        String body = text(result);
        assertFalse(Boolean.TRUE.equals(result.isError()), tool + " " + body);
        assertNoLeak(body);
        return mapper.readTree(body);
    }

    private void assertError(McpSyncClient client, String tool, Map<String, Object> args, String expected) {
        CallToolResult result = client.callTool(CallToolRequest.builder(tool).arguments(args).build());
        String body = text(result);
        assertTrue(Boolean.TRUE.equals(result.isError()) || body.contains(expected), tool + " " + body);
        assertTrue(body.contains(expected), tool + " " + body);
        assertNoLeak(body);
    }

    private static String text(CallToolResult result) {
        Object first = result.content().getFirst();
        if (first instanceof TextContent content) {
            return content.text();
        }
        return String.valueOf(first);
    }

    private static void assertNoLeak(String body) {
        assertFalse(body.contains("stackTrace"), body);
        assertFalse(body.contains("java.lang."), body);
        assertFalse(body.contains("Exception"), body);
    }

    private String token(String cookie) throws Exception {
        return mapper.readTree(send(cookie, "POST", "/api/tokens", "{\"name\":\"mcp\"}"))
                .get("secret")
                .asString();
    }

    private String login(String email) throws Exception {
        AtomicReference<String> body = new AtomicReference<>();
        doAnswer(invocation -> {
            SimpleMailMessage message = invocation.getArgument(0);
            body.set(message.getText());
            return null;
        }).when(mailSender).send(any(SimpleMailMessage.class));

        HttpResponse<String> csrfResponse = rawGet("/api/me");
        String csrf = cookieValue(csrfResponse, "XSRF-TOKEN");
        http.send(
                HttpRequest.newBuilder(URI.create(url("/api/auth/magic-link")))
                        .header("Content-Type", "application/json")
                        .header("X-XSRF-TOKEN", csrf)
                        .header("Cookie", "XSRF-TOKEN=" + csrf)
                        .POST(HttpRequest.BodyPublishers.ofString("{\"email\":\"" + email + "\"}"))
                        .build(),
                HttpResponse.BodyHandlers.ofString());
        String token = body.get().substring(body.get().indexOf("token=") + 6).trim();
        HttpResponse<String> login = http.send(
                HttpRequest.newBuilder(URI.create(url("/api/auth/magic?token=" + token))).GET().build(),
                HttpResponse.BodyHandlers.ofString());
        String session = cookieValue(login, "TODOMAPS_SESSION");
        return "TODOMAPS_SESSION=" + session + "; XSRF-TOKEN=" + csrf;
    }

    private String send(String cookie, String method, String path, String body) throws Exception {
        String csrf = cookie.substring(cookie.indexOf("XSRF-TOKEN=") + 11);
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(url(path)))
                .header("Cookie", cookie)
                .header("X-XSRF-TOKEN", csrf)
                .header("Content-Type", "application/json");
        HttpRequest request = "POST".equals(method)
                ? builder.POST(HttpRequest.BodyPublishers.ofString(body)).build()
                : builder.GET().build();
        HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() >= 300) {
            throw new AssertionError(method + " " + path + " -> " + response.statusCode() + " " + response.body());
        }
        return response.body();
    }

    private String get(String path) throws Exception {
        HttpResponse<String> response = rawGet(path);
        if (response.statusCode() >= 300) {
            throw new AssertionError("GET " + path + " -> " + response.statusCode() + " " + response.body());
        }
        return response.body();
    }

    private HttpResponse<String> rawGet(String path) throws Exception {
        return http.send(HttpRequest.newBuilder(URI.create(url(path))).GET().build(), HttpResponse.BodyHandlers.ofString());
    }

    private String url(String path) {
        return "http://127.0.0.1:" + port + path;
    }

    private static String cookieValue(HttpResponse<?> response, String name) {
        return response.headers().allValues("set-cookie").stream()
                .filter(value -> value.startsWith(name + "="))
                .map(value -> value.substring(name.length() + 1, value.indexOf(';') > 0 ? value.indexOf(';') : value.length()))
                .findFirst()
                .orElseThrow(() -> new AssertionError("Missing cookie " + name));
    }
}
