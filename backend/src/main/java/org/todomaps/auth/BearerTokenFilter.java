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
import org.todomaps.token.ApiTokenService;
import org.todomaps.web.ApiErrorWriter;
import tools.jackson.databind.ObjectMapper;

@Component
public class BearerTokenFilter extends OncePerRequestFilter {

    private final ApiTokenService tokens;
    private final ObjectMapper objectMapper;

    public BearerTokenFilter(ApiTokenService tokens, ObjectMapper objectMapper) {
        this.tokens = tokens;
        this.objectMapper = objectMapper;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        var current = SecurityContextHolder.getContext().getAuthentication();
        boolean sessionUser = current != null && current.getPrincipal() instanceof TodomapsPrincipal;
        if (header != null && header.regionMatches(true, 0, "Bearer ", 0, 7) && !sessionUser) {
            UserAccount user = tokens.authenticate(header.substring(7).trim());
            if (user == null) {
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
}
