package org.todomaps.web;

import jakarta.servlet.FilterChain;
import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.springframework.http.HttpStatus;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.ContentCachingResponseWrapper;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

public class ApiErrorSanitizerFilter extends OncePerRequestFilter {

    private final ObjectMapper objectMapper;

    public ApiErrorSanitizerFilter(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !apiUri(request);
    }

    @Override
    protected boolean shouldNotFilterErrorDispatch() {
        return false;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        request.removeAttribute(getAlreadyFilteredAttributeName());
        ContentCachingResponseWrapper buffered = new ContentCachingResponseWrapper(response);
        chain.doFilter(request, buffered);
        byte[] raw = buffered.getContentAsByteArray();
        int status = buffered.getStatus();
        String text = new String(raw, StandardCharsets.UTF_8);
        if (status >= 400 && needsRewrite(text, buffered.getContentType())) {
            HttpStatus httpStatus = HttpStatus.resolve(status);
            if (httpStatus == null) {
                httpStatus = HttpStatus.INTERNAL_SERVER_ERROR;
            }
            response.resetBuffer();
            ApiErrorWriter.writeProblem(response, objectMapper, httpStatus, detailFor(httpStatus, text));
            return;
        }
        buffered.copyBodyToResponse();
    }

    private boolean needsRewrite(String text, String contentType) {
        if (contentType != null && contentType.contains("application/problem+json") && !leaks(text)) {
            return false;
        }
        return true;
    }

    private String detailFor(HttpStatus status, String text) {
        if (!leaks(text)) {
            try {
                JsonNode body = objectMapper.readTree(text);
                if (body.path("detail").isString() && !body.path("detail").asString().isBlank()) {
                    return body.path("detail").asString();
                }
            } catch (RuntimeException ignored) {
                // Fall through to the status text.
            }
        }
        if (status == HttpStatus.UNAUTHORIZED) {
            return "Sign in required";
        }
        if (status == HttpStatus.FORBIDDEN) {
            return "Forbidden";
        }
        if (status == HttpStatus.TOO_MANY_REQUESTS) {
            return "Too many requests";
        }
        if (status == HttpStatus.NOT_FOUND) {
            return "Not found";
        }
        if (status.is5xxServerError()) {
            return "Request failed";
        }
        return "Invalid request";
    }

    private static boolean leaks(String text) {
        return text.contains("stackTrace")
                || text.contains("java.lang.")
                || text.contains("org.springframework.")
                || text.contains("\tat ");
    }

    private static boolean apiUri(HttpServletRequest request) {
        String uri = request.getRequestURI();
        Object original = request.getAttribute(RequestDispatcher.ERROR_REQUEST_URI);
        if (original instanceof String errorUri) {
            uri = errorUri;
        }
        return uri != null && uri.startsWith("/api/");
    }
}
