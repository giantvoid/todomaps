package org.todomaps.account;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "users")
public class UserAccount {

    @Id
    private UUID id;

    @Column(nullable = false, unique = true)
    private String email;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Plan plan;

    @Column(nullable = false)
    private Instant createdAt;

    @Column(nullable = false)
    private Instant updatedAt;

    private Instant lastReviewAt;

    protected UserAccount() {
    }

    public UserAccount(UUID id, String email, Plan plan, Instant createdAt, Instant updatedAt) {
        this.id = id;
        this.email = email;
        this.plan = plan;
        this.createdAt = createdAt;
        this.updatedAt = updatedAt;
    }

    public UUID getId() {
        return id;
    }

    public String getEmail() {
        return email;
    }

    public Plan getPlan() {
        return plan;
    }

    public void assignPlan(Plan plan, Instant updatedAt) {
        this.plan = plan;
        this.updatedAt = updatedAt;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public Instant getLastReviewAt() {
        return lastReviewAt;
    }

    public void recordReview(Instant lastReviewAt) {
        this.lastReviewAt = lastReviewAt;
        this.updatedAt = lastReviewAt;
    }
}
