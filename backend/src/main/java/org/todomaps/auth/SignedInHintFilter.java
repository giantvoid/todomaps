package org.todomaps.auth;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Refreshes {@code tm_signed_in} while a real session is loaded, and clears a
 * leftover hint when the request is anonymous. Registered inside the security
 * chain so the authentication is still present.
 */
public class SignedInHintFilter extends OncePerRequestFilter {

    private final SignedInHint hint;

    public SignedInHintFilter(SignedInHint hint) {
        this.hint = hint;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (signedIn()) {
            hint.write(response);
        } else if (hint.present(request)) {
            hint.clear(response);
        }
        chain.doFilter(request, response);
    }

    private static boolean signedIn() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        return authentication != null
                && authentication.isAuthenticated()
                && !(authentication instanceof AnonymousAuthenticationToken);
    }
}
