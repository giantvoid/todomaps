package org.todomaps.token;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.todomaps.account.AccountService;
import org.todomaps.account.UserAccount;
import org.todomaps.entitlement.EntitlementService;
import org.todomaps.entitlement.Feature;

@Service
public class ApiTokenService {

    private final ApiTokenRepository tokens;
    private final AccountService accounts;
    private final EntitlementService entitlements;
    private final SecureRandom random = new SecureRandom();

    public ApiTokenService(ApiTokenRepository tokens, AccountService accounts, EntitlementService entitlements) {
        this.tokens = tokens;
        this.accounts = accounts;
        this.entitlements = entitlements;
    }

    @Transactional(readOnly = true)
    public List<TokenView> list(UserAccount user) {
        entitlements.require(user, Feature.API_TOKENS);
        return tokens.findByUserIdOrderByCreatedAtDesc(user.getId()).stream()
                .filter(token -> token.getRevokedAt() == null)
                .map(TokenView::from)
                .toList();
    }

    @Transactional
    public CreatedToken create(UserAccount user, String name) {
        entitlements.require(user, Feature.API_TOKENS);
        String label = name == null || name.isBlank() ? "API token" : name.trim();
        if (label.length() > 80) {
            throw new IllegalArgumentException("Token name is too long");
        }
        String secret = "tm_" + randomToken();
        ApiToken saved = tokens.save(new ApiToken(
                UUID.randomUUID(), user.getId(), label, secret.substring(0, 10), hash(secret), Instant.now()));
        return new CreatedToken(TokenView.from(saved), secret);
    }

    @Transactional
    public void revoke(UserAccount user, UUID id) {
        entitlements.require(user, Feature.API_TOKENS);
        ApiToken token = tokens.findByIdAndUserId(id, user.getId())
                .orElseThrow(() -> new IllegalArgumentException("Token not found"));
        token.revoke(Instant.now());
    }

    @Transactional
    public UserAccount authenticate(String secret) {
        if (secret == null || !secret.startsWith("tm_")) {
            return null;
        }
        return tokens.findByTokenHashAndRevokedAtIsNull(hash(secret))
                .map(token -> {
                    token.markUsed(Instant.now());
                    return accounts.require(token.getUserId());
                })
                .orElse(null);
    }

    private String randomToken() {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        return HexFormat.of().formatHex(bytes);
    }

    static String hash(String token) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }

    public record TokenView(UUID id, String name, String prefix, Instant createdAt, Instant lastUsedAt) {
        static TokenView from(ApiToken token) {
            return new TokenView(
                    token.getId(), token.getName(), token.getTokenPrefix(), token.getCreatedAt(), token.getLastUsedAt());
        }
    }

    public record CreatedToken(TokenView token, String secret) {
    }
}
