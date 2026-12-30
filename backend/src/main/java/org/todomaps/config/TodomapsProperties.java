package org.todomaps.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "todomaps")
public record TodomapsProperties(String publicUrl, String mailFrom, Duration magicLinkTtl) {
    public TodomapsProperties {
        if (publicUrl == null || publicUrl.isBlank()) publicUrl = "http://localhost:5173";
        if (mailFrom == null || mailFrom.isBlank()) mailFrom = "todomaps@localhost";
        if (magicLinkTtl == null) magicLinkTtl = Duration.ofMinutes(15);
    }
}
