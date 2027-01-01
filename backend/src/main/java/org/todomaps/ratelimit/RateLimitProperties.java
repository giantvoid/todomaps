package org.todomaps.ratelimit;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "todomaps.rate-limit")
public record RateLimitProperties(
        int magicEmailLimit,
        Duration magicEmailWindow,
        int magicIpLimit,
        Duration magicIpWindow,
        int magicConsumeIpLimit,
        Duration magicConsumeIpWindow,
        int tokenCreateLimit,
        Duration tokenCreateWindow,
        int tokenAuthFailLimit,
        Duration tokenAuthFailWindow,
        int mcpLimit,
        Duration mcpWindow,
        int calendarCreateLimit,
        Duration calendarCreateWindow,
        int calendarFetchLimit,
        Duration calendarFetchWindow) {

    public RateLimitProperties {
        if (magicEmailLimit <= 0) magicEmailLimit = 3;
        if (magicEmailWindow == null) magicEmailWindow = Duration.ofMinutes(15);
        if (magicIpLimit <= 0) magicIpLimit = 10;
        if (magicIpWindow == null) magicIpWindow = Duration.ofHours(1);
        if (magicConsumeIpLimit <= 0) magicConsumeIpLimit = 20;
        if (magicConsumeIpWindow == null) magicConsumeIpWindow = Duration.ofMinutes(15);
        if (tokenCreateLimit <= 0) tokenCreateLimit = 10;
        if (tokenCreateWindow == null) tokenCreateWindow = Duration.ofHours(1);
        if (tokenAuthFailLimit <= 0) tokenAuthFailLimit = 30;
        if (tokenAuthFailWindow == null) tokenAuthFailWindow = Duration.ofMinutes(15);
        if (mcpLimit <= 0) mcpLimit = 120;
        if (mcpWindow == null) mcpWindow = Duration.ofMinutes(1);
        if (calendarCreateLimit <= 0) calendarCreateLimit = 10;
        if (calendarCreateWindow == null) calendarCreateWindow = Duration.ofHours(1);
        if (calendarFetchLimit <= 0) calendarFetchLimit = 60;
        if (calendarFetchWindow == null) calendarFetchWindow = Duration.ofMinutes(1);
    }
}
