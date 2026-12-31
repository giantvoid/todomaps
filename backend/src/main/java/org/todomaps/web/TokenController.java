package org.todomaps.web;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.todomaps.auth.CurrentUser;
import org.todomaps.ratelimit.RateLimitService;
import org.todomaps.token.ApiTokenService;

@RestController
@RequestMapping("/api/tokens")
public class TokenController {

    private final ApiTokenService tokens;
    private final CurrentUser currentUser;
    private final RateLimitService limits;

    public TokenController(ApiTokenService tokens, CurrentUser currentUser, RateLimitService limits) {
        this.tokens = tokens;
        this.currentUser = currentUser;
        this.limits = limits;
    }

    @GetMapping
    public List<ApiTokenService.TokenView> list() {
        return tokens.list(currentUser.require());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public CreatedTokenResponse create(@Valid @RequestBody CreateTokenRequest request) {
        var user = currentUser.require();
        limits.checkTokenCreate(user.getId());
        ApiTokenService.CreatedToken created = tokens.create(user, request.name());
        return new CreatedTokenResponse(created.token(), created.secret());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void revoke(@PathVariable UUID id) {
        tokens.revoke(currentUser.require(), id);
    }

    public record CreateTokenRequest(@Size(max = 80) String name) {
    }

    public record CreatedTokenResponse(ApiTokenService.TokenView token, String secret) {
    }
}
