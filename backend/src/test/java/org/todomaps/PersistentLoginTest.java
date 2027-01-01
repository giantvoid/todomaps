package org.todomaps;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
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
        properties = {
            "management.health.mail.enabled=false",
            "server.servlet.session.cookie.secure=true"
        })
@Testcontainers
class PersistentLoginTest {

    private static final int THIRTY_DAYS = 30 * 24 * 60 * 60;

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @LocalServerPort
    int port;

    @Autowired
    JdbcTemplate jdbc;

    @MockitoBean
    JavaMailSender mailSender;

    private final HttpClient http = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).build();
    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    void magicLinkStaysSignedInForThirtyRollingDaysAndLogoutClearsTheServerSession() throws Exception {
        HttpResponse<String> csrfResponse = get("/api/me", null);
        String csrf = cookieValue(csrfResponse, "XSRF-TOKEN");
        assertNotNull(csrf);

        AtomicReference<String> body = new AtomicReference<>();
        doAnswer(invocation -> {
            body.set(invocation.getArgument(0, SimpleMailMessage.class).getText());
            return null;
        }).when(mailSender).send(any(SimpleMailMessage.class));

        HttpResponse<String> requested = http.send(
                HttpRequest.newBuilder(URI.create(url("/api/auth/magic-link")))
                        .header("Content-Type", "application/json")
                        .header("X-XSRF-TOKEN", csrf)
                        .header("Cookie", "XSRF-TOKEN=" + csrf)
                        .POST(HttpRequest.BodyPublishers.ofString("{\"email\":\"persist@example.com\"}"))
                        .build(),
                HttpResponse.BodyHandlers.ofString());
        assertEquals(202, requested.statusCode());

        String token = body.get().substring(body.get().indexOf("token=") + 6).trim();
        HttpResponse<String> login = get("/api/auth/magic?token=" + token, null);
        assertEquals(302, login.statusCode());

        String sessionCookie = sessionSetCookie(login);
        String hintCookie = hintSetCookie(login);
        assertTrue(hintCookie.startsWith("tm_signed_in=1"), hintCookie);
        assertFalse(hintCookie.toLowerCase(Locale.ROOT).contains("httponly"), hintCookie);
        assertTrue(hintCookie.contains("Max-Age=" + THIRTY_DAYS), hintCookie);
        assertTrue(sessionCookie.toLowerCase(Locale.ROOT).contains("httponly"), sessionCookie);
        assertTrue(sessionCookie.toLowerCase(Locale.ROOT).contains("secure"), sessionCookie);
        assertTrue(sessionCookie.toLowerCase(Locale.ROOT).contains("samesite=lax"), sessionCookie);
        assertTrue(sessionCookie.contains("Max-Age=" + THIRTY_DAYS), sessionCookie);

        String session = cookieValue(login, "TODOMAPS_SESSION");
        assertNotNull(session);
        String cookie = "TODOMAPS_SESSION=" + session + "; XSRF-TOKEN=" + csrf;

        JsonNode me = mapper.readTree(get("/api/me", cookie).body());
        assertTrue(me.get("authenticated").asBoolean());
        assertEquals("persist@example.com", me.get("email").asString());

        Map<String, Object> stored = jdbc.queryForMap(
                "select max_inactive_interval, last_access_time, expiry_time from spring_session where principal_name = ?",
                "persist@example.com");
        assertEquals(THIRTY_DAYS, ((Number) stored.get("max_inactive_interval")).intValue());
        long firstAccess = ((Number) stored.get("last_access_time")).longValue();
        long firstExpiry = ((Number) stored.get("expiry_time")).longValue();
        assertEquals(firstAccess + THIRTY_DAYS * 1000L, firstExpiry);

        Thread.sleep(20);
        HttpResponse<String> again = get("/api/me", cookie);
        assertTrue(mapper.readTree(again.body()).get("authenticated").asBoolean());
        String refreshed = sessionSetCookie(again);
        assertTrue(refreshed.contains("Max-Age=" + THIRTY_DAYS), refreshed);

        Map<String, Object> rolled = jdbc.queryForMap(
                "select last_access_time, expiry_time from spring_session where principal_name = ?",
                "persist@example.com");
        long laterAccess = ((Number) rolled.get("last_access_time")).longValue();
        long laterExpiry = ((Number) rolled.get("expiry_time")).longValue();
        assertTrue(laterAccess >= firstAccess);
        assertEquals(laterAccess + THIRTY_DAYS * 1000L, laterExpiry);
        assertTrue(laterExpiry >= firstExpiry);

        HttpResponse<String> logout = http.send(
                HttpRequest.newBuilder(URI.create(url("/api/auth/logout")))
                        .header("Cookie", cookie)
                        .header("X-XSRF-TOKEN", csrf)
                        .POST(HttpRequest.BodyPublishers.noBody())
                        .build(),
                HttpResponse.BodyHandlers.ofString());
        assertEquals(204, logout.statusCode());
        assertTrue(clearedHint(logout), logout.headers().allValues("set-cookie").toString());

        Integer remaining = jdbc.queryForObject(
                "select count(*) from spring_session where principal_name = ?",
                Integer.class,
                "persist@example.com");
        assertEquals(0, remaining);

        JsonNode afterLogout = mapper.readTree(get("/api/me", cookie).body());
        assertFalse(afterLogout.get("authenticated").asBoolean());
    }

    private HttpResponse<String> get(String path, String cookie) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(url(path))).GET();
        if (cookie != null) {
            builder.header("Cookie", cookie);
        }
        return http.send(builder.build(), HttpResponse.BodyHandlers.ofString());
    }

    private String url(String path) {
        return "http://127.0.0.1:" + port + path;
    }

    private static String hintSetCookie(HttpResponse<?> response) {
        for (String cookie : response.headers().allValues("set-cookie")) {
            if (cookie.regionMatches(true, 0, "tm_signed_in=", 0, "tm_signed_in=".length())
                    && !cookie.toLowerCase(Locale.ROOT).contains("max-age=0")) {
                return cookie;
            }
        }
        throw new AssertionError(response.headers().allValues("set-cookie").toString());
    }

    private static boolean clearedHint(HttpResponse<?> response) {
        for (String cookie : response.headers().allValues("set-cookie")) {
            String lower = cookie.toLowerCase(Locale.ROOT);
            if (cookie.regionMatches(true, 0, "tm_signed_in=", 0, "tm_signed_in=".length())
                    && (lower.contains("max-age=0") || lower.contains("expires=thu, 01 jan 1970"))) {
                return true;
            }
        }
        return false;
    }

    private static String sessionSetCookie(HttpResponse<?> response) {
        List<String> cookies = response.headers().allValues("set-cookie");
        String found = null;
        for (String cookie : cookies) {
            if (cookie.regionMatches(true, 0, "TODOMAPS_SESSION=", 0, "TODOMAPS_SESSION=".length())
                    && !cookie.toLowerCase(Locale.ROOT).contains("max-age=0")) {
                found = cookie;
            }
        }
        assertNotNull(found, cookies.toString());
        return found;
    }

    private static String cookieValue(HttpResponse<?> response, String name) {
        for (String cookie : response.headers().allValues("set-cookie")) {
            if (cookie.regionMatches(true, 0, name + "=", 0, name.length() + 1)) {
                int start = name.length() + 1;
                int end = cookie.indexOf(';', start);
                return end < 0 ? cookie.substring(start) : cookie.substring(start, end);
            }
        }
        return null;
    }
}
