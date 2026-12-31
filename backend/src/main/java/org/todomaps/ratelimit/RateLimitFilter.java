package org.todomaps.ratelimit;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.todomaps.auth.ClientIp;
import org.todomaps.auth.TodomapsPrincipal;
import org.todomaps.web.ApiErrorWriter;
import tools.jackson.databind.ObjectMapper;

@Component
@Order(Ordered.LOWEST_PRECEDENCE - 20)
public class RateLimitFilter extends OncePerRequestFilter {

    private final RateLimitService limits;
    private final ObjectMapper objectMapper;

    public RateLimitFilter(RateLimitService limits, ObjectMapper objectMapper) {
        this.limits = limits;
        this.objectMapper = objectMapper;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String uri = request.getRequestURI();
        return uri == null || !(uri.equals("/mcp") || uri.startsWith("/mcp/"));
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        String subject = ClientIp.of(request);
        if (authentication != null && authentication.getPrincipal() instanceof TodomapsPrincipal principal) {
            subject = principal.getUserId().toString();
        }
        try {
            limits.checkMcp(subject);
        } catch (RateLimitExceededException ex) {
            response.setHeader("Retry-After", Long.toString(ex.retryAfterSeconds()));
            ApiErrorWriter.writeJsonRpc(response, HttpStatus.TOO_MANY_REQUESTS.value(), -32000, "Too many requests");
            return;
        }
        chain.doFilter(request, response);
    }
}
