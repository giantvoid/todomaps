package org.todomaps.calendar;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "calendar_feeds")
public class CalendarFeed {

    @Id
    private UUID userId;

    @Column(nullable = false, unique = true)
    private String tokenHash;

    @Column(nullable = false)
    private String tokenPrefix;

    @Column(nullable = false)
    private Instant createdAt;

    private Instant revokedAt;

    protected CalendarFeed() {
    }

    public CalendarFeed(UUID userId, String tokenHash, String tokenPrefix, Instant createdAt) {
        this.userId = userId;
        this.tokenHash = tokenHash;
        this.tokenPrefix = tokenPrefix;
        this.createdAt = createdAt;
    }

    public UUID getUserId() {
        return userId;
    }

    public String getTokenHash() {
        return tokenHash;
    }

    public String getTokenPrefix() {
        return tokenPrefix;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getRevokedAt() {
        return revokedAt;
    }

    public void replace(String tokenHash, String tokenPrefix, Instant createdAt) {
        this.tokenHash = tokenHash;
        this.tokenPrefix = tokenPrefix;
        this.createdAt = createdAt;
        this.revokedAt = null;
    }

    public void revoke(Instant when) {
        this.revokedAt = when;
    }
}
