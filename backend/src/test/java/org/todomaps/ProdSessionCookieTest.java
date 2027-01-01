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
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "management.health.mail.enabled=false")
@ActiveProfiles("prod")
@Testcontainers
class ProdSessionCookieTest {

    private static final int THIRTY_DAYS = 30 * 24 * 60 * 60;

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @LocalServerPort
    int port;

    @MockitoBean
    JavaMailSender mailSender;

    private final HttpClient http = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).build();

    @Test
    void prodProfileMarksTheSessionCookieSecureWithoutAnEnvOverride() throws Exception {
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
                        .POST(HttpRequest.BodyPublishers.ofString("{\"email\":\"prod-cookie@example.com\"}"))
                        .build(),
                HttpResponse.BodyHandlers.ofString());
        assertEquals(202, requested.statusCode());

        String token = body.get().substring(body.get().indexOf("token=") + 6).trim();
        HttpResponse<String> login = get("/api/auth/magic?token=" + token, null);
        assertEquals(302, login.statusCode());

        String loginCookie = sessionSetCookie(login);
        assertSessionCookie(loginCookie);
        String hintCookie = hintSetCookie(login);
        String hintLower = hintCookie.toLowerCase(Locale.ROOT);
        assertTrue(hintCookie.startsWith("tm_signed_in=1"), hintCookie);
        assertFalse(hintLower.contains("httponly"), hintCookie);
        assertTrue(hintLower.contains("secure"), hintCookie);
        assertTrue(hintLower.contains("samesite=lax"), hintCookie);
        assertTrue(hintCookie.contains("Max-Age=" + THIRTY_DAYS), hintCookie);

        String session = cookieValue(login, "TODOMAPS_SESSION");
        assertNotNull(session);
        HttpResponse<String> again = get("/api/me", "TODOMAPS_SESSION=" + session);
        assertEquals(200, again.statusCode());
        assertSessionCookie(sessionSetCookie(again));
    }

    private static void assertSessionCookie(String header) {
        String lower = header.toLowerCase(Locale.ROOT);
        assertTrue(header.startsWith("TODOMAPS_SESSION="), header);
        assertTrue(lower.contains("httponly"), header);
        assertTrue(lower.contains("secure"), header);
        assertTrue(lower.contains("samesite=lax"), header);
        assertTrue(header.contains("Max-Age=" + THIRTY_DAYS), header);
        assertFalse(header.startsWith("SESSION="), header);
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
