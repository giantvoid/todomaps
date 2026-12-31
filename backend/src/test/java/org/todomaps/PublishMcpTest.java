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
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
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
class PublishMcpTest {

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
    void publishTokensAndOfficialMcpClient() throws Exception {
        String cookie = login("publish@example.com");
        String mapId = "22222222-2222-2222-2222-222222222222";
        send(cookie, "POST", "/api/maps/import", """
                {"maps":[{"id":"%s","title":"Inbox","theme":"light","hideDone":false,
                "root":{"id":"root","text":"Inbox","done":false,"collapsed":false,"children":[
                {"id":"task","text":"Write docs","done":false,"collapsed":false,"children":[]}]}}]}
                """.formatted(mapId));

        JsonNode published = mapper.readTree(send(cookie, "POST", "/api/maps/" + mapId + "/publish", ""));
        String slug = published.get("slug").asString();
        assertEquals(12, slug.length());
        JsonNode again = mapper.readTree(send(cookie, "POST", "/api/maps/" + mapId + "/publish", ""));
        assertEquals(slug, again.get("slug").asString());

        JsonNode live = mapper.readTree(get("/api/public/maps/" + slug));
        assertEquals("Inbox", live.get("title").asString());
        assertEquals("Write docs", live.get("root").get("children").get(0).get("text").asString());

        send(cookie, "PUT", "/api/maps/" + mapId, """
                {"version":2,"title":"Inbox","theme":"light","hideDone":false,
                "root":{"id":"root","text":"Inbox","done":false,"collapsed":false,"children":[
                {"id":"task","text":"Ship M3","done":false,"collapsed":false,"children":[]}]}}
                """);
        JsonNode updated = mapper.readTree(get("/api/public/maps/" + slug));
        assertEquals("Ship M3", updated.get("root").get("children").get(0).get("text").asString());

        JsonNode created = mapper.readTree(send(cookie, "POST", "/api/tokens", "{\"name\":\"mcp\"}"));
        String secret = created.get("secret").asString();
        assertTrue(secret.startsWith("tm_"));

        HttpClientStreamableHttpTransport transport = HttpClientStreamableHttpTransport.builder("http://127.0.0.1:" + port)
                .endpoint("/mcp")
                .addHttpRequestCustomizer((builder, method, uri, body, context) ->
                        builder.header("Authorization", "Bearer " + secret))
                .build();
        McpSyncClient client = McpClient.sync(transport).build();
        client.initialize();
        assertTrue(client.listTools().tools().stream().anyMatch(tool -> tool.name().equals("list_maps")));
        var listed = client.callTool(CallToolRequest.builder("list_maps").arguments(Map.of()).build());
        assertFalse(listed.isError());
        assertTrue(listed.content().getFirst().toString().contains("Inbox")
                || listed.content().toString().contains("Inbox"));
        var added = client.callTool(CallToolRequest.builder("add_child")
                .arguments(Map.of("mapId", mapId, "parentId", "root", "text", "From MCP"))
                .build());
        assertFalse(Boolean.TRUE.equals(added.isError()));
        client.closeGracefully();

        JsonNode afterMcp = mapper.readTree(get("/api/public/maps/" + slug));
        assertTrue(afterMcp.get("root").get("children").toString().contains("From MCP"));

        send(cookie, "DELETE", "/api/maps/" + mapId + "/publish", "");
        HttpResponse<String> gone = rawGet("/api/public/maps/" + slug);
        assertEquals(404, gone.statusCode());

        String tokenId = created.get("token").get("id").asString();
        send(cookie, "DELETE", "/api/tokens/" + tokenId, "");
        HttpResponse<String> revoked = http.send(
                HttpRequest.newBuilder(URI.create(url("/api/maps")))
                        .header("Authorization", "Bearer " + secret)
                        .GET()
                        .build(),
                HttpResponse.BodyHandlers.ofString());
        assertEquals(401, revoked.statusCode());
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
        HttpRequest request = switch (method) {
            case "POST" -> builder.POST(HttpRequest.BodyPublishers.ofString(body)).build();
            case "PUT" -> builder.PUT(HttpRequest.BodyPublishers.ofString(body)).build();
            case "DELETE" -> builder.DELETE().build();
            default -> builder.GET().build();
        };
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
                .orElseThrow(() -> new AssertionError("Missing cookie " + name + " in " + response.headers().map()));
    }
}
