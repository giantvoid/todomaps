package org.todomaps.auth;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MagicLinkRepository extends JpaRepository<MagicLink, UUID> {
    Optional<MagicLink> findByTokenHash(String tokenHash);
}
