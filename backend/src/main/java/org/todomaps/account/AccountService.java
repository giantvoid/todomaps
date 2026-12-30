package org.todomaps.account;

import java.time.Instant;
import java.util.Locale;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AccountService {

    private final UserAccountRepository users;
    private final LoginIdentityRepository identities;

    public AccountService(UserAccountRepository users, LoginIdentityRepository identities) {
        this.users = users;
        this.identities = identities;
    }

    @Transactional
    public UserAccount findOrCreate(String provider, String subject, String email) {
        String normalized = normalizeEmail(email);
        return identities.findByProviderAndSubject(provider, subject)
                .map(identity -> users.findById(identity.getUserId()).orElseThrow())
                .orElseGet(() -> linkOrCreate(provider, subject, normalized));
    }

    private UserAccount linkOrCreate(String provider, String subject, String email) {
        Instant now = Instant.now();
        UserAccount user = users.findByEmailIgnoreCase(email).orElseGet(() ->
                users.save(new UserAccount(UUID.randomUUID(), email, Plan.FREE, now, now)));
        identities.save(new LoginIdentity(UUID.randomUUID(), user.getId(), provider, subject, email, now));
        return user;
    }

    public UserAccount require(UUID id) {
        return users.findById(id).orElseThrow(() -> new AccountNotFoundException(id));
    }

    @Transactional
    public void delete(UUID userId) {
        users.deleteById(userId);
    }

    public static String normalizeEmail(String email) {
        if (email == null || email.isBlank() || !email.contains("@")) {
            throw new IllegalArgumentException("A valid email address is required");
        }
        return email.trim().toLowerCase(Locale.ROOT);
    }
}
