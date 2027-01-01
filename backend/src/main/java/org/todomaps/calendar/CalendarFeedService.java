package org.todomaps.calendar;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.todomaps.account.AccountService;
import org.todomaps.account.UserAccount;
import org.todomaps.config.TodomapsProperties;
import org.todomaps.entitlement.EntitlementService;
import org.todomaps.entitlement.Feature;
import org.todomaps.map.MapDocument;
import org.todomaps.map.MapRepository;
import tools.jackson.databind.ObjectMapper;

@Service
public class CalendarFeedService {

    private static final Pattern TOKEN = Pattern.compile("[0-9a-f]{64}");

    private final CalendarFeedRepository feeds;
    private final MapRepository maps;
    private final AccountService accounts;
    private final EntitlementService entitlements;
    private final TodomapsProperties properties;
    private final ObjectMapper objectMapper;
    private final SecureRandom random = new SecureRandom();

    public CalendarFeedService(
            CalendarFeedRepository feeds,
            MapRepository maps,
            AccountService accounts,
            EntitlementService entitlements,
            TodomapsProperties properties,
            ObjectMapper objectMapper) {
        this.feeds = feeds;
        this.maps = maps;
        this.accounts = accounts;
        this.entitlements = entitlements;
        this.properties = properties;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public FeedStatus status(UserAccount user) {
        entitlements.require(user, Feature.ICS_FEED);
        return feeds.findById(user.getId())
                .filter(feed -> feed.getRevokedAt() == null)
                .map(feed -> new FeedStatus(true, feed.getTokenPrefix(), feed.getCreatedAt()))
                .orElseGet(() -> new FeedStatus(false, null, null));
    }

    @Transactional
    public CreatedFeed issue(UserAccount user) {
        entitlements.require(user, Feature.ICS_FEED);
        String secret = randomToken();
        Instant now = Instant.now();
        CalendarFeed feed = feeds.findById(user.getId()).orElse(null);
        if (feed == null) {
            feed = new CalendarFeed(user.getId(), hash(secret), secret.substring(0, 8), now);
        } else {
            feed.replace(hash(secret), secret.substring(0, 8), now);
        }
        feeds.save(feed);
        String url = publicUrl() + "/api/cal/" + secret + ".ics";
        return new CreatedFeed(url, webcal(url), feed.getTokenPrefix(), feed.getCreatedAt());
    }

    @Transactional
    public void revoke(UserAccount user) {
        entitlements.require(user, Feature.ICS_FEED);
        feeds.findById(user.getId()).ifPresent(feed -> {
            if (feed.getRevokedAt() == null) {
                feed.revoke(Instant.now());
            }
        });
    }

    @Transactional(readOnly = true)
    public String render(String token) {
        if (token == null || !TOKEN.matcher(token).matches()) {
            return null;
        }
        CalendarFeed feed = feeds.findByTokenHashAndRevokedAtIsNull(hash(token)).orElse(null);
        if (feed == null) {
            return null;
        }
        UserAccount user = accounts.require(feed.getUserId());
        entitlements.require(user, Feature.ICS_FEED);
        List<IcsCalendar.SourceMap> sources = new ArrayList<>();
        Instant stamp = Instant.EPOCH;
        for (MapDocument map : maps.findByUserIdAndDeletedAtIsNullOrderByUpdatedAtDesc(user.getId())) {
            sources.add(new IcsCalendar.SourceMap(map.getId().toString(), map.getTitle(), objectMapper.readTree(map.getDocument())));
            if (map.getUpdatedAt().isAfter(stamp)) {
                stamp = map.getUpdatedAt();
            }
        }
        return IcsCalendar.render(sources, publicUrl(), stamp);
    }

    private String publicUrl() {
        String url = properties.publicUrl();
        return url.endsWith("/") ? url.substring(0, url.length() - 1) : url;
    }

    static String webcal(String url) {
        if (url.startsWith("https://")) {
            return "webcal://" + url.substring("https://".length());
        }
        if (url.startsWith("http://")) {
            return "webcal://" + url.substring("http://".length());
        }
        return url;
    }

    private String randomToken() {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        return HexFormat.of().formatHex(bytes);
    }

    public static String hash(String token) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }

    public record FeedStatus(boolean active, String prefix, Instant createdAt) {
    }

    public record CreatedFeed(String url, String webcal, String prefix, Instant createdAt) {
    }
}
