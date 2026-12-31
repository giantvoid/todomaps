package org.todomaps.map;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MapRepository extends JpaRepository<MapDocument, UUID> {
    List<MapDocument> findByUserIdAndDeletedAtIsNullOrderByUpdatedAtDesc(UUID userId);

    List<MapDocument> findByUserIdAndDeletedAtIsNotNullOrderByDeletedAtDesc(UUID userId);

    Optional<MapDocument> findByIdAndUserIdAndDeletedAtIsNull(UUID id, UUID userId);

    Optional<MapDocument> findByIdAndUserId(UUID id, UUID userId);

    List<MapDocument> findByDeletedAtBefore(Instant cutoff);

    Optional<MapDocument> findByPublishSlug(String publishSlug);

    long countByUserIdAndDeletedAtIsNull(UUID userId);

    void deleteByUserId(UUID userId);
}
