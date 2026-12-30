package org.todomaps.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.UUID;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.security.web.authentication.AuthenticationSuccessHandler;
import org.springframework.stereotype.Component;
import org.todomaps.account.AccountService;
import org.todomaps.account.UserAccount;
import org.todomaps.config.TodomapsProperties;

@Component
public class OAuthLoginSuccessHandler implements AuthenticationSuccessHandler {

    private final AccountService accounts;
    private final SessionLogin sessionLogin;
    private final TodomapsProperties properties;

    public OAuthLoginSuccessHandler(AccountService accounts, SessionLogin sessionLogin, TodomapsProperties properties) {
        this.accounts = accounts;
        this.sessionLogin = sessionLogin;
        this.properties = properties;
    }

    @Override
    public void onAuthenticationSuccess(
            HttpServletRequest request, HttpServletResponse response, Authentication authentication) throws IOException {
        OAuth2User oauthUser = (OAuth2User) authentication.getPrincipal();
        UUID userId = UUID.fromString(String.valueOf(oauthUser.getAttribute("userId")));
        UserAccount user = accounts.require(userId);
        sessionLogin.login(user, request, response);
        response.sendRedirect(properties.publicUrl() + "/app");
    }
}
