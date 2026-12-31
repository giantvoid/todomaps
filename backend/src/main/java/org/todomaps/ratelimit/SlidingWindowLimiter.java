package org.todomaps.ratelimit;

import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;

final class SlidingWindowLimiter {

    private final ConcurrentHashMap<String, Deque<Long>> hits = new ConcurrentHashMap<>();

    synchronized boolean tryAcquire(String key, int limit, Duration window, long now) {
        if (limit <= 0) {
            return true;
        }
        Deque<Long> times = hits.computeIfAbsent(key, ignored -> new ArrayDeque<>());
        evict(times, window, now);
        if (times.size() >= limit) {
            return false;
        }
        times.addLast(now);
        return true;
    }

    synchronized boolean wouldAllow(String key, int limit, Duration window, long now) {
        if (limit <= 0) {
            return true;
        }
        Deque<Long> times = hits.get(key);
        if (times == null) {
            return true;
        }
        evict(times, window, now);
        return times.size() < limit;
    }

    synchronized long retryAfterSeconds(String key, Duration window, long now) {
        Deque<Long> times = hits.get(key);
        if (times == null || times.isEmpty()) {
            return 1;
        }
        evict(times, window, now);
        if (times.isEmpty()) {
            return 1;
        }
        long remaining = window.toMillis() - (now - times.peekFirst());
        return Math.max(1, (remaining + 999) / 1000);
    }

    synchronized void prune(long now, Duration maxWindow) {
        hits.entrySet().removeIf(entry -> {
            evict(entry.getValue(), maxWindow, now);
            return entry.getValue().isEmpty();
        });
    }

    private static void evict(Deque<Long> times, Duration window, long now) {
        long cutoff = now - window.toMillis();
        while (!times.isEmpty() && times.peekFirst() <= cutoff) {
            times.removeFirst();
        }
    }
}
