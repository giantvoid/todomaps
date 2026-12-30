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
import org.todomaps.account.UserAccount;
import org.todomaps.token.ApiTokenService;

@Component
public class BearerTokenFilter extends OncePerRequestFilter {

    private final ApiTokenService tokens;

    public BearerTokenFilter(ApiTokenService tokens) {
        this.tokens = tokens;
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
                response.sendError(HttpServletResponse.SC_UNAUTHORIZED, "Invalid API token");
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
