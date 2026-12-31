package org.todomaps.map;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface TrashRepository extends JpaRepository<TrashItem, UUID> {
    List<TrashItem> findByUserIdAndDeletedAtAfterOrderByDeletedAtDesc(UUID userId, Instant cutoff);

    List<TrashItem> findByUserIdAndMapId(UUID userId, UUID mapId);

    Optional<TrashItem> findByIdAndUserId(UUID id, UUID userId);

    void deleteByDeletedAtBefore(Instant cutoff);

    void deleteByMapId(UUID mapId);

    void deleteByUserId(UUID userId);
}
