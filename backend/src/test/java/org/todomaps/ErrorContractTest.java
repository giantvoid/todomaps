package org.todomaps;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Import;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "management.health.mail.enabled=false")
@Import(ErrorContractTest.BoomConfiguration.class)
@Testcontainers
class ErrorContractTest {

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
    void restErrorsAreProblemJsonWithoutInternals() throws Exception {
        String cookie = login("errors@example.com");

        HttpResponse<String> malformed = http.send(
                HttpRequest.newBuilder(URI.create(url("/api/auth/magic-link")))
                        .header("Content-Type", "application/json")
                        .header("X-XSRF-TOKEN", csrf(cookie))
                        .header("Cookie", cookie)
                        .POST(HttpRequest.BodyPublishers.ofString("{"))
                        .build(),
                HttpResponse.BodyHandlers.ofString());
        assertEquals(400, malformed.statusCode());
        assertProblem(malformed);

        HttpResponse<String> missing = authed(cookie, "GET", "/api/does-not-exist", null);
        assertEquals(404, missing.statusCode());
        assertProblem(missing);

        HttpResponse<String> boom = authed(cookie, "GET", "/api/test-internal-error", null);
        assertEquals(500, boom.statusCode());
        assertProblem(boom);
        assertFalse(boom.body().contains("secret-db-password"));
        assertFalse(boom.body().contains("IllegalStateException"));
    }

    @Test
    void mcpErrorsAreJsonRpcAndUnknownToolNamesTheRequest() throws Exception {
        String cookie = login("mcp-errors@example.com");
        String secret = mapper.readTree(send(cookie, "POST", "/api/tokens", "{\"name\":\"mcp\"}"))
                .get("secret")
                .asString();

        HttpResponse<String> missingSession = mcp(secret, null, """
                {"jsonrpc":"2.0","id":7,"method":"tools/list","params":{}}
                """);
        assertEquals(400, missingSession.statusCode());
        assertJsonRpc(missingSession);
        assertEquals(7, mapper.readTree(missingSession.body()).get("id").asInt());

        String session = initialize(secret);

        HttpResponse<String> malformed = mcp(secret, session, "{");
        assertTrue(malformed.statusCode() >= 400);
        assertJsonRpc(malformed);

        HttpResponse<String> unknownRoute = http.send(
                HttpRequest.newBuilder(URI.create(url("/mcp/missing")))
                        .header("Authorization", "Bearer " + secret)
                        .header("Accept", "application/json, text/event-stream")
                        .header("Content-Type", "application/json")
                        .header("Mcp-Session-Id", session)
                        .POST(HttpRequest.BodyPublishers.ofString(
                                "{\"jsonrpc\":\"2.0\",\"id\":8,\"method\":\"tools/list\",\"params\":{}}"))
                        .build(),
                HttpResponse.BodyHandlers.ofString());
        assertEquals(404, unknownRoute.statusCode());
        assertJsonRpc(unknownRoute);

        HttpResponse<String> unknownTool = mcp(secret, session, """
                {"jsonrpc":"2.0","id":9,"method":"tools/call","params":{"name":"does_not_exist","arguments":{}}}
                """);
        assertJsonRpc(unknownTool);
        String toolBody = unknownTool.body();
        assertTrue(toolBody.contains("does_not_exist"), toolBody);
        assertFalse(toolBody.contains("invalid_tool_name"), toolBody);
        JsonNode toolError = mapper.readTree(jsonPayload(toolBody)).path("error");
        assertEquals("Unknown tool: does_not_exist", toolError.path("message").asString());

        HttpResponse<String> internal = mcp(secret, session, """
                {"jsonrpc":"2.0","id":10,"method":"tools/call","params":{"name":"get_map","arguments":{"mapId":"not-a-uuid"}}}
                """);
        assertJsonRpcOrToolError(internal);
        assertFalse(internal.body().contains("IllegalArgumentException"));
        assertFalse(internal.body().contains("Invalid UUID"));
    }

    @Test
    void addChildKeepsMapTitleIndependentOfRootText() throws Exception {
        String cookie = login("title@example.com");
        String mapId = "33333333-3333-3333-3333-333333333333";
        send(cookie, "POST", "/api/maps/import", """
                {"maps":[{"id":"%s","title":"Akquise","theme":"light","hideDone":false,
                "root":{"id":"root","text":"Inbox","done":false,"collapsed":false,"children":[]}}]}
                """.formatted(mapId));

        JsonNode imported = mapper.readTree(send(cookie, "GET", "/api/maps/" + mapId, ""));
        assertEquals("Akquise", imported.get("title").asString());
        assertEquals("Inbox", imported.get("root").get("text").asString());

        send(cookie, "PUT", "/api/maps/" + mapId, """
                {"version":1,"title":"Akquise","theme":"light","hideDone":false,
                "root":{"id":"root","text":"Renamed root","done":false,"collapsed":false,"children":[]}}
                """);
        JsonNode updated = mapper.readTree(send(cookie, "GET", "/api/maps/" + mapId, ""));
        assertEquals("Akquise", updated.get("title").asString());
        assertEquals("Renamed root", updated.get("root").get("text").asString());

        String secret = mapper.readTree(send(cookie, "POST", "/api/tokens", "{\"name\":\"mcp\"}"))
                .get("secret")
                .asString();
        String session = initialize(secret);
        HttpResponse<String> added = mcp(secret, session, """
                {"jsonrpc":"2.0","id":11,"method":"tools/call","params":{"name":"add_child","arguments":{"mapId":"%s","parentId":"root","text":"Call"}}}
                """.formatted(mapId));
        assertEquals(200, added.statusCode(), added.body());
        assertFalse(added.body().contains("stackTrace"), added.body());

        JsonNode after = mapper.readTree(send(cookie, "GET", "/api/maps/" + mapId, ""));
        assertEquals("Akquise", after.get("title").asString());
        assertEquals("Renamed root", after.get("root").get("text").asString());
        assertTrue(after.get("root").get("children").toString().contains("Call"));
    }

    private void assertProblem(HttpResponse<String> response) throws Exception {
        String contentType = response.headers().firstValue("content-type").orElse("");
        assertTrue(contentType.contains("application/problem+json"), contentType + " " + response.body());
        assertNoLeak(response.body());
        JsonNode body = mapper.readTree(response.body());
        assertTrue(body.has("status"), response.body());
        assertTrue(body.has("title"), response.body());
        assertFalse(body.has("stackTrace"), response.body());
        assertFalse(body.has("exception"), response.body());
        assertFalse(body.has("trace"), response.body());
    }

    private void assertJsonRpc(HttpResponse<String> response) throws Exception {
        assertNoLeak(response.body());
        JsonNode body = mapper.readTree(jsonPayload(response.body()));
        assertEquals("2.0", body.path("jsonrpc").asString(), response.body());
        assertTrue(body.path("error").isObject(), response.body());
        assertTrue(body.path("error").path("message").isString(), response.body());
        assertFalse(body.has("stackTrace"), response.body());
    }

    private void assertJsonRpcOrToolError(HttpResponse<String> response) throws Exception {
        assertNoLeak(response.body());
        String payload = jsonPayload(response.body());
        JsonNode body = mapper.readTree(payload);
        boolean rpc = body.path("error").isObject();
        boolean tool = body.path("result").path("isError").asBoolean(false);
        assertTrue(rpc || tool, response.body());
    }

    private static void assertNoLeak(String body) {
        assertFalse(body.contains("stackTrace"), body);
        assertFalse(body.contains("java.lang."), body);
        assertFalse(body.contains("org.springframework."), body);
        assertFalse(body.contains("io.modelcontextprotocol."), body);
        assertFalse(body.contains("\tat "), body);
    }

    private static String jsonPayload(String body) {
        String trimmed = body.trim();
        if (trimmed.startsWith("{")) {
            return trimmed;
        }
        for (String line : trimmed.split("\n")) {
            if (line.startsWith("data:")) {
                return line.substring(5).trim();
            }
        }
        return trimmed;
    }

    private String initialize(String secret) throws Exception {
        HttpResponse<String> response = mcp(secret, null, """
                {"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"test","version":"0"}}}
                """);
        assertEquals(200, response.statusCode(), response.body());
        String session = response.headers().firstValue("mcp-session-id").orElseThrow();
        mcp(secret, session, "{\"jsonrpc\":\"2.0\",\"method\":\"notifications/initialized\"}");
        return session;
    }

    private HttpResponse<String> mcp(String secret, String session, String body) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(url("/mcp")))
                .header("Authorization", "Bearer " + secret)
                .header("Accept", "application/json, text/event-stream")
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body));
        if (session != null) {
            builder.header("Mcp-Session-Id", session);
        }
        return http.send(builder.build(), HttpResponse.BodyHandlers.ofString());
    }

    private String login(String email) throws Exception {
        AtomicReference<String> mail = new AtomicReference<>();
        doAnswer(invocation -> {
            SimpleMailMessage message = invocation.getArgument(0);
            mail.set(message.getText());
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
        String token = mail.get().substring(mail.get().indexOf("token=") + 6).trim();
        HttpResponse<String> login = http.send(
                HttpRequest.newBuilder(URI.create(url("/api/auth/magic?token=" + token))).GET().build(),
                HttpResponse.BodyHandlers.ofString());
        String session = cookieValue(login, "TODOMAPS_SESSION");
        return "TODOMAPS_SESSION=" + session + "; XSRF-TOKEN=" + csrf;
    }

    private HttpResponse<String> authed(String cookie, String method, String path, String body) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(url(path)))
                .header("Cookie", cookie)
                .header("X-XSRF-TOKEN", csrf(cookie));
        if (body != null) {
            builder.header("Content-Type", "application/json");
        }
        HttpRequest request = "GET".equals(method)
                ? builder.GET().build()
                : builder.POST(HttpRequest.BodyPublishers.ofString(body == null ? "" : body)).build();
        return http.send(request, HttpResponse.BodyHandlers.ofString());
    }

    private String send(String cookie, String method, String path, String body) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(url(path)))
                .header("Cookie", cookie)
                .header("X-XSRF-TOKEN", csrf(cookie))
                .header("Content-Type", "application/json");
        HttpRequest request = switch (method) {
            case "POST" -> builder.POST(HttpRequest.BodyPublishers.ofString(body)).build();
            case "PUT" -> builder.PUT(HttpRequest.BodyPublishers.ofString(body)).build();
            default -> builder.GET().build();
        };
        HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() >= 300) {
            throw new AssertionError(method + " " + path + " -> " + response.statusCode() + " " + response.body());
        }
        return response.body();
    }

    private HttpResponse<String> rawGet(String path) throws Exception {
        return http.send(HttpRequest.newBuilder(URI.create(url(path))).GET().build(), HttpResponse.BodyHandlers.ofString());
    }

    private String url(String path) {
        return "http://127.0.0.1:" + port + path;
    }

    private static String csrf(String cookie) {
        return cookie.substring(cookie.indexOf("XSRF-TOKEN=") + 11);
    }

    private static String cookieValue(HttpResponse<?> response, String name) {
        return response.headers().allValues("set-cookie").stream()
                .filter(value -> value.startsWith(name + "="))
                .map(value -> value.substring(name.length() + 1, value.indexOf(';') > 0 ? value.indexOf(';') : value.length()))
                .findFirst()
                .orElseThrow(() -> new AssertionError("Missing cookie " + name));
    }

    @TestConfiguration
    static class BoomConfiguration {
        @RestController
        static class BoomController {
            @GetMapping("/api/test-internal-error")
            String boom() {
                throw new IllegalStateException("secret-db-password");
            }
        }
    }
}
