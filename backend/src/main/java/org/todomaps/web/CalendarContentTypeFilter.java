package org.todomaps.web;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpServletResponseWrapper;
import java.io.IOException;
import java.lang.reflect.Field;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Tomcat writes {@code charset} without the optional space. Successful calendar
 * responses are stored as the literal {@code text/calendar; charset=utf-8}.
 */
@Component
@Order(Ordered.LOWEST_PRECEDENCE)
public class CalendarContentTypeFilter extends OncePerRequestFilter {

    static final String CONTENT_TYPE = "text/calendar; charset=utf-8";

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String uri = request.getRequestURI();
        return uri == null || !uri.startsWith("/api/cal/");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        chain.doFilter(request, response);
        int status = response.getStatus();
        if (status == HttpServletResponse.SC_OK || status == HttpServletResponse.SC_NOT_MODIFIED) {
            writeContentType(response);
        }
    }

    private static void writeContentType(HttpServletResponse response) {
        if (response.isCommitted()) {
            return;
        }
        HttpServletResponse current = response;
        while (current instanceof HttpServletResponseWrapper wrapper) {
            ServletResponse inner = wrapper.getResponse();
            if (!(inner instanceof HttpServletResponse next)) {
                break;
            }
            current = next;
        }
        try {
            if ("org.apache.catalina.connector.ResponseFacade".equals(current.getClass().getName())) {
                Field field = current.getClass().getDeclaredField("response");
                field.setAccessible(true);
                Object catalina = field.get(current);
                if (catalina instanceof HttpServletResponse next) {
                    current = next;
                }
            }
            Object coyote = current.getClass().getMethod("getCoyoteResponse").invoke(current);
            Class<?> holderType = Class.forName("org.apache.tomcat.util.buf.CharsetHolder");
            Object empty = holderType.getField("EMPTY").get(null);
            coyote.getClass().getMethod("setCharsetHolder", holderType).invoke(coyote, empty);
            coyote.getClass().getMethod("setContentTypeNoCharset", String.class).invoke(coyote, CONTENT_TYPE);
        } catch (ReflectiveOperationException ignored) {
            // Mock responses have no Tomcat container header to rewrite.
        }
    }
}
