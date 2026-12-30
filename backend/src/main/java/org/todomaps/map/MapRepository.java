package org.todomaps.map;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MapRepository extends JpaRepository<MapDocument, UUID> {
    List<MapDocument> findByUserIdOrderByUpdatedAtDesc(UUID userId);

    Optional<MapDocument> findByIdAndUserId(UUID id, UUID userId);

    Optional<MapDocument> findByPublishSlug(String publishSlug);

    void deleteByUserId(UUID userId);
}
