package org.todomaps.auth;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.session.web.http.SessionRepositoryFilter;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Reissues the login cookie on later requests so Max-Age stays 30 days from the
 * latest visit. Spring Session writes the cookie when the session is created and
 * does not rewrite it on every request.
 */
@Component
@Order(SessionRepositoryFilter.DEFAULT_ORDER - 1)
public class PersistentSessionCookie extends OncePerRequestFilter {

    static final String COOKIE_NAME = "TODOMAPS_SESSION";
    static final Duration MAX_AGE = Duration.ofDays(30);

    private final boolean secure;

    public PersistentSessionCookie(@Value("${server.servlet.session.cookie.secure:false}") boolean secure) {
        this.secure = secure;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String existing = requestCookie(request);
        if (existing != null && !existing.isBlank() && !logout(request)) {
            response.addHeader(HttpHeaders.SET_COOKIE, persistentCookie(existing).toString());
        }
        chain.doFilter(request, response);
    }

    private boolean logout(HttpServletRequest request) {
        return "POST".equalsIgnoreCase(request.getMethod()) && "/api/auth/logout".equals(request.getRequestURI());
    }

    private ResponseCookie persistentCookie(String value) {
        return ResponseCookie.from(COOKIE_NAME, value)
                .httpOnly(true)
                .secure(secure)
                .sameSite("Lax")
                .path("/")
                .maxAge(MAX_AGE)
                .build();
    }

    private static String requestCookie(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return null;
        }
        for (Cookie cookie : cookies) {
            if (COOKIE_NAME.equals(cookie.getName())) {
                return cookie.getValue();
            }
        }
        return null;
    }
}
