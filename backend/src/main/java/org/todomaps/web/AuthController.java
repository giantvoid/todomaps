package org.todomaps.web;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.todomaps.account.LoginIdentityRepository;
import org.todomaps.auth.CurrentUser;
import org.todomaps.auth.MagicLinkService;
import org.todomaps.auth.SessionLogin;
import org.todomaps.auth.TodomapsPrincipal;
import org.todomaps.config.TodomapsProperties;
import org.todomaps.entitlement.EntitlementService;
import org.todomaps.entitlement.Feature;

@RestController
@RequestMapping("/api")
public class AuthController {

    private final MagicLinkService magicLinks;
    private final SessionLogin sessionLogin;
    private final CurrentUser currentUser;
    private final LoginIdentityRepository identities;
    private final EntitlementService entitlements;
    private final TodomapsProperties properties;
    private final boolean googleEnabled;
    private final boolean githubEnabled;

    public AuthController(
            MagicLinkService magicLinks,
            SessionLogin sessionLogin,
            CurrentUser currentUser,
            LoginIdentityRepository identities,
            EntitlementService entitlements,
            TodomapsProperties properties,
            @Value("${TODOMAPS_GOOGLE_CLIENT_ID:}") String googleId,
            @Value("${TODOMAPS_GOOGLE_CLIENT_SECRET:}") String googleSecret,
            @Value("${TODOMAPS_GITHUB_CLIENT_ID:}") String githubId,
            @Value("${TODOMAPS_GITHUB_CLIENT_SECRET:}") String githubSecret) {
        this.magicLinks = magicLinks;
        this.sessionLogin = sessionLogin;
        this.currentUser = currentUser;
        this.identities = identities;
        this.entitlements = entitlements;
        this.properties = properties;
        this.googleEnabled = configured(googleId) && configured(googleSecret);
        this.githubEnabled = configured(githubId) && configured(githubSecret);
    }

    private static boolean configured(String value) {
        return value != null && !value.isBlank();
    }

    @GetMapping("/health")
    public Map<String, String> health() {
        return Map.of("status", "ok");
    }

    @GetMapping("/me")
    public MeResponse me() {
        TodomapsPrincipal principal = currentUser.principalOrNull();
        if (principal == null) {
            return new MeResponse(false, null, null, null, List.of(), providers());
        }
        var user = currentUser.require();
        List<String> linked = identities.findByUserId(user.getId()).stream().map(identity -> identity.getProvider()).toList();
        return new MeResponse(true, user.getId().toString(), user.getEmail(), user.getPlan().name(), linked, providers());
    }

    @PostMapping("/auth/magic-link")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public Map<String, String> magicLink(@Valid @RequestBody MagicLinkRequest request) {
        magicLinks.request(request.email());
        return Map.of("message", "If the address is valid, a sign-in link is on its way.");
    }

    @GetMapping("/auth/magic")
    public void consumeMagic(
            @RequestParam String token, HttpServletRequest request, HttpServletResponse response) throws IOException {
        var user = magicLinks.consume(token);
        sessionLogin.login(user, request, response);
        response.sendRedirect(properties.publicUrl() + "/app");
    }

    @GetMapping("/entitlements")
    public Map<String, Boolean> entitlements() {
        var user = currentUser.require();
        return Map.of(
                "maps", entitlements.allows(user, Feature.MAPS),
                "sync", entitlements.allows(user, Feature.SYNC),
                "publish", entitlements.allows(user, Feature.PUBLISH),
                "apiTokens", entitlements.allows(user, Feature.API_TOKENS),
                "mcp", entitlements.allows(user, Feature.MCP));
    }

    private Map<String, Boolean> providers() {
        return Map.of("google", googleEnabled, "github", githubEnabled, "magicLink", true);
    }

    public record MagicLinkRequest(@NotBlank @Email String email) {
    }

    public record MeResponse(
            boolean authenticated,
            String id,
            String email,
            String plan,
            List<String> providers,
            Map<String, Boolean> loginMethods) {
    }
}
