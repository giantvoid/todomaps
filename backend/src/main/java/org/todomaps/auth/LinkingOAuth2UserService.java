package org.todomaps.auth;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.Map;
import org.springframework.security.oauth2.client.userinfo.DefaultOAuth2UserService;
import org.springframework.security.oauth2.client.userinfo.OAuth2UserRequest;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.user.DefaultOAuth2User;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.stereotype.Service;
import org.todomaps.account.AccountService;
import org.todomaps.account.UserAccount;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Service
public class LinkingOAuth2UserService extends DefaultOAuth2UserService {

    private final AccountService accounts;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient = HttpClient.newHttpClient();

    public LinkingOAuth2UserService(AccountService accounts, ObjectMapper objectMapper) {
        this.accounts = accounts;
        this.objectMapper = objectMapper;
    }

    @Override
    public OAuth2User loadUser(OAuth2UserRequest userRequest) throws OAuth2AuthenticationException {
        OAuth2User oauthUser = super.loadUser(userRequest);
        String provider = userRequest.getClientRegistration().getRegistrationId();
        String subject = subjectOf(provider, oauthUser);
        String email = emailOf(provider, userRequest, oauthUser);
        UserAccount user = accounts.findOrCreate(provider, subject, email);
        return new DefaultOAuth2User(
                oauthUser.getAuthorities(),
                Map.of(
                        "userId", user.getId().toString(),
                        "email", user.getEmail(),
                        "sub", subject),
                "email");
    }

    private static String subjectOf(String provider, OAuth2User user) {
        Object id = user.getAttribute("sub");
        if (id == null) {
            id = user.getAttribute("id");
        }
        if (id == null) {
            throw new OAuth2AuthenticationException("OAuth subject missing for " + provider);
        }
        return String.valueOf(id);
    }

    private String emailOf(String provider, OAuth2UserRequest userRequest, OAuth2User user) {
        Object email = user.getAttribute("email");
        if (email != null && !String.valueOf(email).isBlank()) {
            return String.valueOf(email);
        }
        if ("github".equals(provider)) {
            return githubPrimaryEmail(userRequest);
        }
        throw new OAuth2AuthenticationException("OAuth email missing");
    }

    private String githubPrimaryEmail(OAuth2UserRequest userRequest) {
        try {
            HttpRequest request = HttpRequest.newBuilder(URI.create("https://api.github.com/user/emails"))
                    .header("Authorization", "Bearer " + userRequest.getAccessToken().getTokenValue())
                    .header("Accept", "application/vnd.github+json")
                    .GET()
                    .build();
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() >= 300) {
                throw new OAuth2AuthenticationException("GitHub email lookup failed");
            }
            JsonNode emails = objectMapper.readTree(response.body());
            String fallback = null;
            for (JsonNode entry : emails) {
                String value = entry.path("email").asString(null);
                if (value == null || value.isBlank()) {
                    continue;
                }
                boolean verified = entry.path("verified").asBoolean(false);
                if (entry.path("primary").asBoolean(false) && verified) {
                    return value;
                }
                if (verified && fallback == null) {
                    fallback = value;
                }
            }
            if (fallback != null) {
                return fallback;
            }
        } catch (OAuth2AuthenticationException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new OAuth2AuthenticationException("GitHub email lookup failed");
        }
        throw new OAuth2AuthenticationException("OAuth email missing");
    }
}
