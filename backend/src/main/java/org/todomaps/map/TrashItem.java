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
@Table(name = "trash_items")
public class TrashItem {

    @Id
    private UUID id;

    @Column(nullable = false)
    private UUID userId;

    @Column(nullable = false)
    private UUID mapId;

    private String parentId;

    @Column(nullable = false)
    private int position;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false, columnDefinition = "jsonb")
    private String node;

    @Column(nullable = false)
    private Instant deletedAt;

    protected TrashItem() {
    }

    public TrashItem(UUID id, UUID userId, UUID mapId, String parentId, int position, String node, Instant deletedAt) {
        this.id = id;
        this.userId = userId;
        this.mapId = mapId;
        this.parentId = parentId;
        this.position = position;
        this.node = node;
        this.deletedAt = deletedAt;
    }

    public UUID getId() {
        return id;
    }

    public UUID getUserId() {
        return userId;
    }

    public UUID getMapId() {
        return mapId;
    }

    public String getParentId() {
        return parentId;
    }

    public int getPosition() {
        return position;
    }

    public String getNode() {
        return node;
    }

    public Instant getDeletedAt() {
        return deletedAt;
    }
}
