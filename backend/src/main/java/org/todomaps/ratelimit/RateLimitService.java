package org.todomaps.ratelimit;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.todomaps.account.AccountService;

@Service
public class RateLimitService {

    private final RateLimitProperties properties;
    private final SlidingWindowLimiter limiter = new SlidingWindowLimiter();

    public RateLimitService(RateLimitProperties properties) {
        this.properties = properties;
    }

    public void checkMagicLink(String email, String ip) {
        long now = Instant.now().toEpochMilli();
        String normalized = AccountService.normalizeEmail(email);
        acquire("magic-ip:" + ip, properties.magicIpLimit(), properties.magicIpWindow(), now);
        acquire("magic-email:" + normalized, properties.magicEmailLimit(), properties.magicEmailWindow(), now);
    }

    public void checkMagicConsume(String ip) {
        acquire(
                "magic-consume:" + ip,
                properties.magicConsumeIpLimit(),
                properties.magicConsumeIpWindow(),
                Instant.now().toEpochMilli());
    }

    public void checkTokenCreate(UUID userId) {
        acquire(
                "token-create:" + userId,
                properties.tokenCreateLimit(),
                properties.tokenCreateWindow(),
                Instant.now().toEpochMilli());
    }

    public void checkTokenAuthAllowed(String ip) {
        long now = Instant.now().toEpochMilli();
        String key = "token-auth:" + ip;
        if (!limiter.wouldAllow(key, properties.tokenAuthFailLimit(), properties.tokenAuthFailWindow(), now)) {
            throw new RateLimitExceededException(limiter.retryAfterSeconds(key, properties.tokenAuthFailWindow(), now));
        }
    }

    public void recordTokenAuthFailure(String ip) {
        long now = Instant.now().toEpochMilli();
        limiter.tryAcquire("token-auth:" + ip, properties.tokenAuthFailLimit(), properties.tokenAuthFailWindow(), now);
    }

    public void checkMcp(String subject) {
        acquire("mcp:" + subject, properties.mcpLimit(), properties.mcpWindow(), Instant.now().toEpochMilli());
    }

    public void checkCalendarCreate(UUID userId) {
        acquire(
                "calendar-create:" + userId,
                properties.calendarCreateLimit(),
                properties.calendarCreateWindow(),
                Instant.now().toEpochMilli());
    }

    public void checkCalendarFetch(String ip, String token) {
        long now = Instant.now().toEpochMilli();
        acquire("calendar-ip:" + ip, properties.calendarFetchLimit(), properties.calendarFetchWindow(), now);
        String key = token == null || token.isBlank() ? "missing" : token;
        acquire("calendar-token:" + key, properties.calendarFetchLimit(), properties.calendarFetchWindow(), now);
    }

    @Scheduled(fixedDelay = 300_000)
    void prune() {
        limiter.prune(Instant.now().toEpochMilli(), Duration.ofHours(1));
    }

    private void acquire(String key, int limit, Duration window, long now) {
        if (!limiter.tryAcquire(key, limit, window, now)) {
            throw new RateLimitExceededException(limiter.retryAfterSeconds(key, window, now));
        }
    }
}
