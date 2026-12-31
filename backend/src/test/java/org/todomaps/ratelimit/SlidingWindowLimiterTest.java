package org.todomaps.ratelimit;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Duration;
import org.junit.jupiter.api.Test;

class SlidingWindowLimiterTest {

    @Test
    void windowDropsOldHitsAndKeepsTheLimit() {
        SlidingWindowLimiter limiter = new SlidingWindowLimiter();
        Duration window = Duration.ofMillis(1000);
        assertTrue(limiter.tryAcquire("email", 2, window, 0));
        assertTrue(limiter.tryAcquire("email", 2, window, 10));
        assertFalse(limiter.tryAcquire("email", 2, window, 20));
        assertTrue(limiter.wouldAllow("email", 2, window, 1010));
        assertTrue(limiter.tryAcquire("email", 2, window, 1010));
    }
}
