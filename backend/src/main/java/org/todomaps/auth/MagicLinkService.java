package org.todomaps.auth;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.HexFormat;
import java.util.UUID;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.todomaps.account.AccountService;
import org.todomaps.account.UserAccount;
import org.todomaps.config.TodomapsProperties;

@Service
public class MagicLinkService {

    private final MagicLinkRepository links;
    private final JavaMailSender mailSender;
    private final TodomapsProperties properties;
    private final AccountService accounts;
    private final SecureRandom random = new SecureRandom();

    public MagicLinkService(
            MagicLinkRepository links,
            JavaMailSender mailSender,
            TodomapsProperties properties,
            AccountService accounts) {
        this.links = links;
        this.mailSender = mailSender;
        this.properties = properties;
        this.accounts = accounts;
    }

    @Transactional
    public void request(String email) {
        String normalized = AccountService.normalizeEmail(email);
        String token = newToken();
        Instant now = Instant.now();
        links.save(new MagicLink(
                UUID.randomUUID(),
                normalized,
                hash(token),
                now.plus(properties.magicLinkTtl() == null ? java.time.Duration.ofMinutes(15) : properties.magicLinkTtl()),
                now));
        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(properties.mailFrom());
        message.setTo(normalized);
        message.setSubject("Your todomaps sign-in link");
        message.setText("Open this link to sign in. It expires in 15 minutes and works once.\n\n"
                + properties.publicUrl() + "/api/auth/magic?token=" + token + "\n");
        mailSender.send(message);
    }

    @Transactional
    public UserAccount consume(String token) {
        MagicLink link = links.findByTokenHash(hash(token))
                .orElseThrow(() -> new InvalidMagicLinkException("This sign-in link is invalid."));
        Instant now = Instant.now();
        if (link.getConsumedAt() != null) {
            throw new InvalidMagicLinkException("This sign-in link was already used.");
        }
        if (link.getExpiresAt().isBefore(now)) {
            throw new InvalidMagicLinkException("This sign-in link has expired.");
        }
        link.consume(now);
        return accounts.findOrCreate("magic", link.getEmail(), link.getEmail());
    }

    private String newToken() {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        return HexFormat.of().formatHex(bytes);
    }

    static String hash(String token) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }
}
