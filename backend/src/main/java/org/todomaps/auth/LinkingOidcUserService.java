package org.todomaps.auth;

import java.util.HashMap;
import java.util.Map;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserRequest;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserService;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Service;
import org.todomaps.account.AccountService;
import org.todomaps.account.UserAccount;

@Service
public class LinkingOidcUserService extends OidcUserService {

    private final AccountService accounts;

    public LinkingOidcUserService(AccountService accounts) {
        this.accounts = accounts;
    }

    @Override
    public OidcUser loadUser(OidcUserRequest userRequest) throws OAuth2AuthenticationException {
        OidcUser oidcUser = super.loadUser(userRequest);
        String provider = userRequest.getClientRegistration().getRegistrationId();
        String subject = oidcUser.getSubject();
        String email = oidcUser.getEmail();
        if (subject == null || subject.isBlank()) {
            throw new OAuth2AuthenticationException("OAuth subject missing for " + provider);
        }
        if (email == null || email.isBlank()) {
            throw new OAuth2AuthenticationException("OAuth email missing");
        }
        UserAccount user = accounts.findOrCreate(provider, subject, email);
        Map<String, Object> claims = new HashMap<>(oidcUser.getClaims());
        claims.put("userId", user.getId().toString());
        claims.put("email", user.getEmail());
        return new DefaultOidcUser(oidcUser.getAuthorities(), oidcUser.getIdToken(), oidcUser.getUserInfo(), "email") {
            @Override
            public Map<String, Object> getAttributes() {
                return claims;
            }

            @Override
            public Map<String, Object> getClaims() {
                return claims;
            }
        };
    }
}
