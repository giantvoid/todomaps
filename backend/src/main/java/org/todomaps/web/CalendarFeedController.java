package org.todomaps.web;

import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.todomaps.auth.ClientIp;
import org.todomaps.calendar.CalendarFeedService;
import org.todomaps.ratelimit.RateLimitService;

@RestController
public class CalendarFeedController {

    private static final MediaType CALENDAR = new MediaType("text", "calendar", StandardCharsets.UTF_8);

    private final CalendarFeedService feeds;
    private final RateLimitService limits;

    public CalendarFeedController(CalendarFeedService feeds, RateLimitService limits) {
        this.feeds = feeds;
        this.limits = limits;
    }

    @GetMapping("/cal/{token}.ics")
    public ResponseEntity<String> feed(@PathVariable String token, HttpServletRequest request) {
        limits.checkCalendarFetch(ClientIp.of(request), token);
        String body = feeds.render(token);
        if (body == null) {
            return ResponseEntity.notFound().build();
        }
        String etag = "\"" + sha256(body) + "\"";
        String incoming = request.getHeader(HttpHeaders.IF_NONE_MATCH);
        HttpHeaders headers = headers(etag);
        if (etag.equals(incoming)) {
            return new ResponseEntity<>(null, headers, HttpStatus.NOT_MODIFIED);
        }
        return new ResponseEntity<>(body, headers, HttpStatus.OK);
    }

    private static HttpHeaders headers(String etag) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(CALENDAR);
        headers.set(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"todomaps.ics\"");
        headers.setCacheControl(CacheControl.maxAge(java.time.Duration.ofMinutes(5)).cachePrivate());
        headers.setETag(etag);
        headers.set("X-Content-Type-Options", "nosniff");
        return headers;
    }

    private static String sha256(String body) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(body.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }
}
