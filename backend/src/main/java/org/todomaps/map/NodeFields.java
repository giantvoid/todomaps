package org.todomaps.map;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.format.ResolverStyle;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

public final class NodeFields {

    public static final int NOTE_LIMIT = 2000;

    private static final Pattern DATE = Pattern.compile("\\d{4}-\\d{2}-\\d{2}");
    private static final Pattern TIME = Pattern.compile("\\d{2}:\\d{2}");
    private static final DateTimeFormatter DATE_FORMAT =
            DateTimeFormatter.ofPattern("uuuu-MM-dd").withResolverStyle(ResolverStyle.STRICT);
    private static final DateTimeFormatter TIME_FORMAT =
            DateTimeFormatter.ofPattern("HH:mm").withResolverStyle(ResolverStyle.STRICT);

    private NodeFields() {}

    public static Object sanitizeRoot(Object root, ObjectMapper mapper) {
        Object tree = root;
        if (root instanceof JsonNode node) {
            tree = mapper.convertValue(node, Map.class);
        }
        if (!(tree instanceof Map<?, ?> map)) {
            throw new InvalidMapException("root must be an object");
        }
        @SuppressWarnings("unchecked")
        Map<String, Object> node = (Map<String, Object>) map;
        sanitize(node);
        return node;
    }

    @SuppressWarnings("unchecked")
    public static void sanitize(Map<String, Object> node) {
        String due = text(node.get("due"));
        String dueTime = text(node.get("dueTime"));
        if (due == null) {
            if (dueTime != null) {
                throw new InvalidMapException("dueTime requires a due date");
            }
            node.remove("due");
            node.remove("dueTime");
        } else {
            node.put("due", requireDate(due));
            if (dueTime == null) {
                node.remove("dueTime");
            } else {
                node.put("dueTime", requireTime(dueTime));
            }
        }
        String priority = text(node.get("priority"));
        if (priority == null || "none".equals(priority)) {
            node.remove("priority");
        } else if (!priority.equals("low") && !priority.equals("medium") && !priority.equals("high")) {
            throw new InvalidMapException("priority must be none, low, medium, or high");
        } else {
            node.put("priority", priority);
        }
        String note = text(node.get("note"));
        if (note == null) {
            node.remove("note");
        } else if (note.length() > NOTE_LIMIT) {
            throw new InvalidMapException("note must be at most 2000 characters");
        } else {
            node.put("note", note);
        }
        Object next = node.get("next");
        if (next == null || Boolean.FALSE.equals(next) || "false".equals(String.valueOf(next))) {
            node.remove("next");
        } else if (Boolean.TRUE.equals(next) || "true".equals(String.valueOf(next))) {
            node.put("next", true);
        } else {
            throw new InvalidMapException("next must be true or false");
        }
        String touchedAt = text(node.get("touchedAt"));
        if (touchedAt == null) {
            node.remove("touchedAt");
        } else {
            try {
                node.put("touchedAt", Instant.parse(touchedAt).toString());
            } catch (RuntimeException ex) {
                throw new InvalidMapException("touchedAt must be an ISO-8601 instant");
            }
        }
        Object inbox = node.get("inbox");
        if (inbox == null || Boolean.FALSE.equals(inbox) || "false".equals(String.valueOf(inbox))) {
            node.remove("inbox");
        } else if (Boolean.TRUE.equals(inbox) || "true".equals(String.valueOf(inbox))) {
            node.put("inbox", true);
        } else {
            throw new InvalidMapException("inbox must be true or false");
        }
        String side = text(node.get("side"));
        if (side == null) {
            node.remove("side");
        } else if (!side.equals("left") && !side.equals("right")) {
            throw new InvalidMapException("side must be left or right");
        } else {
            node.put("side", side);
        }
        Object children = node.get("children");
        if (children instanceof List<?> list) {
            for (Object child : list) {
                if (child instanceof Map<?, ?> childMap) {
                    sanitize((Map<String, Object>) childMap);
                }
            }
        }
        boolean leaf = !(children instanceof List<?> list) || list.isEmpty();
        boolean done = Boolean.TRUE.equals(node.get("done"));
        if (!leaf || done) {
            node.remove("next");
        }
        if (children instanceof List<?> list) {
            int marked = 0;
            for (Object child : list) {
                if (child instanceof Map<?, ?> childMap && Boolean.TRUE.equals(childMap.get("next"))) {
                    marked++;
                    if (marked > 1) {
                        throw new InvalidMapException("a branch can have only one next action");
                    }
                }
            }
        }
    }

    public static String requireDate(String value) {
        if (!DATE.matcher(value).matches()) {
            throw new InvalidMapException("due must be YYYY-MM-DD");
        }
        try {
            return LocalDate.parse(value, DATE_FORMAT).toString();
        } catch (DateTimeParseException ex) {
            throw new InvalidMapException(value + " is not a valid date");
        }
    }

    public static String requireTime(String value) {
        if (!TIME.matcher(value).matches()) {
            throw new InvalidMapException("dueTime must be HH:MM");
        }
        try {
            return LocalTime.parse(value, TIME_FORMAT).toString();
        } catch (DateTimeParseException ex) {
            throw new InvalidMapException(value + " is not a valid time");
        }
    }

    private static String text(Object value) {
        if (value == null) {
            return null;
        }
        String text = String.valueOf(value).trim();
        return text.isEmpty() ? null : text;
    }
}
