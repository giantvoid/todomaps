package org.todomaps.map;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

public final class NodeFields {

    public static final int NOTE_LIMIT = 2000;

    private static final Pattern DATE = Pattern.compile("\\d{4}-\\d{2}-\\d{2}");
    private static final Pattern TIME = Pattern.compile("([01]\\d|2[0-3]):[0-5]\\d");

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
        if (due == null) {
            node.remove("due");
            node.remove("dueTime");
        } else {
            node.put("due", requireDate(due));
            String dueTime = text(node.get("dueTime"));
            if (dueTime == null) {
                node.remove("dueTime");
            } else {
                node.put("dueTime", requireTime(dueTime));
            }
        }
        if (node.containsKey("dueTime") && !node.containsKey("due")) {
            throw new InvalidMapException("dueTime requires due");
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
    }

    public static String requireDate(String value) {
        if (!DATE.matcher(value).matches()) {
            throw new InvalidMapException("due must be YYYY-MM-DD");
        }
        try {
            return LocalDate.parse(value).toString();
        } catch (DateTimeParseException ex) {
            throw new InvalidMapException("due must be a real calendar date");
        }
    }

    public static String requireTime(String value) {
        if (!TIME.matcher(value).matches()) {
            throw new InvalidMapException("dueTime must be HH:MM");
        }
        return value;
    }

    private static String text(Object value) {
        if (value == null) {
            return null;
        }
        String text = String.valueOf(value).trim();
        return text.isEmpty() ? null : text;
    }
}
