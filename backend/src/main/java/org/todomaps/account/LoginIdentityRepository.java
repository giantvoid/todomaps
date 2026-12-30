package org.todomaps.account;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface LoginIdentityRepository extends JpaRepository<LoginIdentity, UUID> {
    Optional<LoginIdentity> findByProviderAndSubject(String provider, String subject);

    List<LoginIdentity> findByUserId(UUID userId);
}
