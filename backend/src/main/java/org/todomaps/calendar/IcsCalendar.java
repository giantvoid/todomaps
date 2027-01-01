package org.todomaps.calendar;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.format.ResolverStyle;
import java.util.ArrayList;
import java.util.List;
import tools.jackson.databind.JsonNode;

public final class IcsCalendar {

    static final ZoneId BERLIN = ZoneId.of("Europe/Berlin");
    private static final DateTimeFormatter DATE =
            DateTimeFormatter.ofPattern("uuuu-MM-dd").withResolverStyle(ResolverStyle.STRICT);
    private static final DateTimeFormatter TIME =
            DateTimeFormatter.ofPattern("HH:mm").withResolverStyle(ResolverStyle.STRICT);
    private static final DateTimeFormatter UTC = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'").withZone(ZoneOffset.UTC);
    private static final DateTimeFormatter DAY = DateTimeFormatter.BASIC_ISO_DATE;

    private IcsCalendar() {
    }

    public record SourceMap(String id, String title, JsonNode root) {
    }

    public static String render(List<SourceMap> maps, String publicUrl, Instant now) {
        StringBuilder out = new StringBuilder();
        line(out, "BEGIN:VCALENDAR");
        line(out, "VERSION:2.0");
        line(out, "PRODID:-//todomaps//Calendar Feed//EN");
        line(out, "CALSCALE:GREGORIAN");
        line(out, "METHOD:PUBLISH");
        line(out, "X-WR-CALNAME:todomaps");
        line(out, "X-WR-TIMEZONE:Europe/Berlin");
        String stamp = UTC.format(now);
        for (SourceMap map : maps) {
            walk(map, map.root(), List.of(map.title()), publicUrl, stamp, out);
        }
        line(out, "END:VCALENDAR");
        return out.toString();
    }

    private static void walk(
            SourceMap map, JsonNode node, List<String> path, String publicUrl, String stamp, StringBuilder out) {
        if (node == null || !node.isObject()) {
            return;
        }
        JsonNode children = node.path("children");
        boolean leaf = !children.isArray() || children.isEmpty();
        if (leaf) {
            event(map, node, path, publicUrl, stamp, out);
            return;
        }
        for (JsonNode child : children) {
            String text = child.path("text").asString("");
            List<String> next = new ArrayList<>(path);
            next.add(text);
            walk(map, child, next, publicUrl, stamp, out);
        }
    }

    private static void event(
            SourceMap map, JsonNode node, List<String> path, String publicUrl, String stamp, StringBuilder out) {
        if (node.path("done").asBoolean(false)) {
            return;
        }
        LocalDate due = parseDate(node.path("due").asString(""));
        if (due == null) {
            return;
        }
        String nodeId = node.path("id").asString("");
        if (nodeId.isBlank()) {
            return;
        }
        String summary = node.path("text").asString("");
        String link = trimSlash(publicUrl) + "/app?map=" + map.id() + "&node=" + nodeId;
        String description = String.join(" / ", path) + "\n" + link;
        line(out, "BEGIN:VEVENT");
        line(out, "UID:" + map.id() + "-" + nodeId + "@todomaps.org");
        line(out, "DTSTAMP:" + stamp);
        LocalTime time = parseTime(node.path("dueTime").asString(""));
        if (time == null) {
            line(out, "DTSTART;VALUE=DATE:" + DAY.format(due));
            line(out, "DTEND;VALUE=DATE:" + DAY.format(due.plusDays(1)));
        } else {
            Instant start = LocalDateTime.of(due, time).atZone(BERLIN).toInstant();
            Instant end = start.plusSeconds(30 * 60);
            line(out, "DTSTART:" + UTC.format(start));
            line(out, "DTEND:" + UTC.format(end));
        }
        line(out, "SUMMARY:" + escape(summary));
        line(out, "DESCRIPTION:" + escape(description));
        line(out, "URL:" + link);
        line(out, "END:VEVENT");
    }

    static LocalDate parseDate(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return LocalDate.parse(value, DATE);
        } catch (DateTimeParseException ex) {
            return null;
        }
    }

    static LocalTime parseTime(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return LocalTime.parse(value, TIME);
        } catch (DateTimeParseException ex) {
            return null;
        }
    }

    static String escape(String value) {
        return value.replace("\\", "\\\\")
                .replace(";", "\\;")
                .replace(",", "\\,")
                .replace("\r\n", "\\n")
                .replace("\n", "\\n")
                .replace("\r", "\\n");
    }

    static void line(StringBuilder out, String value) {
        byte[] bytes = value.getBytes(StandardCharsets.UTF_8);
        if (bytes.length <= 75) {
            out.append(value).append("\r\n");
            return;
        }
        int index = 0;
        boolean first = true;
        while (index < value.length()) {
            int budget = first ? 75 : 74;
            int end = index;
            int used = 0;
            while (end < value.length()) {
                int codePoint = value.codePointAt(end);
                int width = utf8Width(codePoint);
                int chars = Character.charCount(codePoint);
                if (used + width > budget) {
                    break;
                }
                used += width;
                end += chars;
            }
            if (!first) {
                out.append(' ');
            }
            out.append(value, index, end).append("\r\n");
            index = end;
            first = false;
        }
    }

    private static int utf8Width(int codePoint) {
        if (codePoint < 0x80) {
            return 1;
        }
        if (codePoint < 0x800) {
            return 2;
        }
        if (codePoint < 0x10000) {
            return 3;
        }
        return 4;
    }

    private static String trimSlash(String publicUrl) {
        if (publicUrl.endsWith("/")) {
            return publicUrl.substring(0, publicUrl.length() - 1);
        }
        return publicUrl;
    }
}
