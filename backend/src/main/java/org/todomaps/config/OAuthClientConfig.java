package org.todomaps.config;

import java.util.ArrayList;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.oauth2.client.CommonOAuth2Provider;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository;
import org.springframework.security.oauth2.core.AuthorizationGrantType;
import org.springframework.security.oauth2.core.ClientAuthenticationMethod;

@Configuration
public class OAuthClientConfig {

    @Bean
    ClientRegistrationRepository clientRegistrationRepository(
            TodomapsProperties properties,
            @Value("${TODOMAPS_GOOGLE_CLIENT_ID:}") String googleId,
            @Value("${TODOMAPS_GOOGLE_CLIENT_SECRET:}") String googleSecret,
            @Value("${TODOMAPS_GITHUB_CLIENT_ID:}") String githubId,
            @Value("${TODOMAPS_GITHUB_CLIENT_SECRET:}") String githubSecret) {
        String publicUrl = properties.publicUrl();
        List<ClientRegistration> registrations = new ArrayList<>();
        if (!googleId.isBlank() && !googleSecret.isBlank()) {
            registrations.add(CommonOAuth2Provider.GOOGLE.getBuilder("google")
                    .clientId(googleId)
                    .clientSecret(googleSecret)
                    .redirectUri("{baseUrl}/login/oauth2/code/{registrationId}")
                    .build());
        }
        if (!githubId.isBlank() && !githubSecret.isBlank()) {
            registrations.add(ClientRegistration.withRegistrationId("github")
                    .clientId(githubId)
                    .clientSecret(githubSecret)
                    .clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_BASIC)
                    .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
                    .redirectUri("{baseUrl}/login/oauth2/code/{registrationId}")
                    .scope("read:user", "user:email")
                    .authorizationUri("https://github.com/login/oauth/authorize")
                    .tokenUri("https://github.com/login/oauth/access_token")
                    .userInfoUri("https://api.github.com/user")
                    .userNameAttributeName("id")
                    .clientName("GitHub")
                    .build());
        }
        if (registrations.isEmpty()) {
            registrations.add(ClientRegistration.withRegistrationId("disabled")
                    .clientId("disabled")
                    .clientSecret("disabled")
                    .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
                    .redirectUri(publicUrl + "/login/oauth2/code/disabled")
                    .authorizationUri("https://localhost/disabled")
                    .tokenUri("https://localhost/disabled")
                    .build());
        }
        return new InMemoryClientRegistrationRepository(registrations);
    }
}
