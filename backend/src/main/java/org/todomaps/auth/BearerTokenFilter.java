package org.todomaps.auth;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.http.HttpStatus;
import org.todomaps.account.UserAccount;
import org.todomaps.ratelimit.RateLimitExceededException;
import org.todomaps.ratelimit.RateLimitService;
import org.todomaps.token.ApiTokenService;
import org.todomaps.web.ApiErrorWriter;
import tools.jackson.databind.ObjectMapper;

@Component
public class BearerTokenFilter extends OncePerRequestFilter {

    private final ApiTokenService tokens;
    private final RateLimitService limits;
    private final ObjectMapper objectMapper;

    public BearerTokenFilter(ApiTokenService tokens, RateLimitService limits, ObjectMapper objectMapper) {
        this.tokens = tokens;
        this.limits = limits;
        this.objectMapper = objectMapper;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        var current = SecurityContextHolder.getContext().getAuthentication();
        boolean sessionUser = current != null && current.getPrincipal() instanceof TodomapsPrincipal;
        if (header != null && header.regionMatches(true, 0, "Bearer ", 0, 7) && !sessionUser) {
            String ip = ClientIp.of(request);
            try {
                limits.checkTokenAuthAllowed(ip);
            } catch (RateLimitExceededException ex) {
                writeLimited(request, response, ex);
                return;
            }
            UserAccount user = tokens.authenticate(header.substring(7).trim());
            if (user == null) {
                limits.recordTokenAuthFailure(ip);
                if (request.getRequestURI().startsWith("/mcp")) {
                    ApiErrorWriter.writeJsonRpc(response, 401, -32001, "Invalid API token");
                } else {
                    ApiErrorWriter.writeProblem(response, objectMapper, HttpStatus.UNAUTHORIZED, "Invalid API token");
                }
                return;
            }
            TodomapsPrincipal principal = new TodomapsPrincipal(user.getId(), user.getEmail());
            UsernamePasswordAuthenticationToken authentication =
                    new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities());
            SecurityContextHolder.getContext().setAuthentication(authentication);
        }
        chain.doFilter(request, response);
    }

    private void writeLimited(HttpServletRequest request, HttpServletResponse response, RateLimitExceededException ex)
            throws IOException {
        response.setHeader("Retry-After", Long.toString(ex.retryAfterSeconds()));
        if (request.getRequestURI().startsWith("/mcp")) {
            ApiErrorWriter.writeJsonRpc(response, 429, -32000, "Too many requests");
        } else {
            ApiErrorWriter.writeProblem(response, objectMapper, HttpStatus.TOO_MANY_REQUESTS, "Too many requests");
        }
    }
}
