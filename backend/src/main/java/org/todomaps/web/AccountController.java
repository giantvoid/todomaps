package org.todomaps.web;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.todomaps.account.AccountService;
import org.todomaps.account.LoginIdentityRepository;
import org.todomaps.auth.CurrentUser;
import org.todomaps.auth.SignedInHint;
import org.todomaps.map.MapDtos;
import org.todomaps.map.MapService;
import org.todomaps.token.ApiTokenService;

@RestController
@RequestMapping("/api/account")
public class AccountController {

    private final CurrentUser currentUser;
    private final AccountService accounts;
    private final MapService maps;
    private final LoginIdentityRepository identities;
    private final ApiTokenService tokens;
    private final SignedInHint signedInHint;

    public AccountController(
            CurrentUser currentUser,
            AccountService accounts,
            MapService maps,
            LoginIdentityRepository identities,
            ApiTokenService tokens,
            SignedInHint signedInHint) {
        this.currentUser = currentUser;
        this.accounts = accounts;
        this.maps = maps;
        this.identities = identities;
        this.tokens = tokens;
        this.signedInHint = signedInHint;
    }

    @GetMapping("/export")
    public Map<String, Object> export() {
        var user = currentUser.require();
        List<String> providers = identities.findByUserId(user.getId()).stream().map(identity -> identity.getProvider()).toList();
        List<MapDtos.MapResponse> exportedMaps = maps.exportAll(user);
        return Map.of(
                "exportedAt", Instant.now().toString(),
                "account", Map.of(
                        "id", user.getId().toString(),
                        "email", user.getEmail(),
                        "plan", user.getPlan().name(),
                        "createdAt", user.getCreatedAt().toString(),
                        "lastReviewAt", user.getLastReviewAt() == null ? "" : user.getLastReviewAt().toString(),
                        "loginMethods", providers),
                "maps", exportedMaps,
                "tokens", tokens.list(user));
    }

    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(HttpServletRequest request, HttpServletResponse response) {
        var user = currentUser.require();
        accounts.delete(user.getId());
        SecurityContextHolder.clearContext();
        var session = request.getSession(false);
        if (session != null) {
            session.invalidate();
        }
        signedInHint.clear(response);
    }
}
