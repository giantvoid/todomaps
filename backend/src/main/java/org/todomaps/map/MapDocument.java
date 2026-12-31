package org.todomaps.map;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "maps")
public class MapDocument {

    @Id
    private UUID id;

    @Column(nullable = false)
    private UUID userId;

    @Column(nullable = false)
    private String title;

    @Column(nullable = false)
    private String theme;

    @Column(nullable = false)
    private boolean hideDone;

    @Column(nullable = false)
    private long version;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false, columnDefinition = "jsonb")
    private String document;

    @Column(nullable = false)
    private Instant createdAt;

    @Column(nullable = false)
    private Instant updatedAt;

    @Column(unique = true)
    private String publishSlug;

    private Instant publishedAt;

    private Instant deletedAt;

    protected MapDocument() {
    }

    public MapDocument(
            UUID id,
            UUID userId,
            String title,
            String theme,
            boolean hideDone,
            long version,
            String document,
            Instant createdAt,
            Instant updatedAt) {
        this.id = id;
        this.userId = userId;
        this.title = title;
        this.theme = theme;
        this.hideDone = hideDone;
        this.version = version;
        this.document = document;
        this.createdAt = createdAt;
        this.updatedAt = updatedAt;
    }

    public UUID getId() {
        return id;
    }

    public UUID getUserId() {
        return userId;
    }

    public String getTitle() {
        return title;
    }

    public String getTheme() {
        return theme;
    }

    public boolean isHideDone() {
        return hideDone;
    }

    public long getVersion() {
        return version;
    }

    public String getDocument() {
        return document;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void replace(String title, String theme, boolean hideDone, String document, Instant updatedAt) {
        this.title = title;
        this.theme = theme;
        this.hideDone = hideDone;
        this.document = document;
        this.version = this.version + 1;
        this.updatedAt = updatedAt;
    }

    public String getPublishSlug() {
        return publishSlug;
    }

    public Instant getPublishedAt() {
        return publishedAt;
    }

    public void bump(Instant updatedAt) {
        this.version = this.version + 1;
        this.updatedAt = updatedAt;
    }

    public void publish(String slug, Instant publishedAt) {
        this.publishSlug = slug;
        this.publishedAt = publishedAt;
    }

    public void unpublish() {
        this.publishSlug = null;
        this.publishedAt = null;
    }

    public Instant getDeletedAt() {
        return deletedAt;
    }

    public void moveToTrash(Instant deletedAt) {
        this.deletedAt = deletedAt;
        this.updatedAt = deletedAt;
        unpublish();
    }

    public void restoreFromTrash(Instant updatedAt) {
        this.deletedAt = null;
        this.updatedAt = updatedAt;
        this.version = this.version + 1;
    }
}
