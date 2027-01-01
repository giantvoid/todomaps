package org.todomaps.map;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import javax.xml.parsers.DocumentBuilderFactory;
import org.springframework.stereotype.Component;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Component
public class MapExchange {

    public static final int MAX_NODES = 5000;
    public static final int MAX_TEXT = 200;
    public static final int MAX_BYTES = 2_000_000;

    private final ObjectMapper objectMapper;

    public MapExchange(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public Map<String, Object> exportMap(MapDtos.MapResponse map, String format) {
        String normalized = normalize(format);
        String content = switch (normalized) {
            case "json" -> json(map);
            case "markdown" -> markdown(map);
            case "opml" -> opml(map);
            default -> throw new InvalidMapException("format must be json, markdown, or opml");
        };
        String extension = switch (normalized) {
            case "json" -> "json";
            case "markdown" -> "md";
            default -> "opml";
        };
        String type = switch (normalized) {
            case "json" -> "application/json";
            case "markdown" -> "text/markdown";
            default -> "text/x-opml";
        };
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("format", normalized);
        payload.put("filename", slug(map.title()) + "." + extension);
        payload.put("contentType", type);
        payload.put("content", content);
        return payload;
    }

    public Imported importMap(String format, String content, String encoding) {
        if (content == null || content.isBlank()) {
            throw new InvalidMapException("content is required");
        }
        if (content.length() > MAX_BYTES) {
            throw new InvalidMapException("content is too large");
        }
        String normalized = normalize(format);
        String text = content;
        if ("xmind".equals(normalized)) {
            text = xmindJson(decode(content, encoding));
            normalized = "xmind-json";
        } else if ("base64".equalsIgnoreCase(encoding)) {
            text = new String(decode(content, encoding), StandardCharsets.UTF_8);
        }
        Outline outline = switch (normalized) {
            case "json" -> fromJson(text);
            case "markdown" -> fromMarkdown(text);
            case "opml" -> fromOpml(text);
            case "freemind", "mm" -> fromFreemind(text);
            case "xmind-json" -> fromXmind(text);
            default -> throw new InvalidMapException("format must be json, markdown, opml, freemind, or xmind");
        };
        if (count(outline.root) > MAX_NODES) {
            throw new InvalidMapException("Import is limited to 5000 nodes");
        }
        return new Imported(outline.title, outline.root);
    }

    public record Imported(String title, Map<String, Object> root) {}

    private record Outline(String title, Map<String, Object> root) {}

    private String normalize(String format) {
        if (format == null || format.isBlank()) {
            throw new InvalidMapException("format is required");
        }
        String value = format.trim().toLowerCase(Locale.ROOT);
        if (value.equals("md")) {
            return "markdown";
        }
        if (value.equals("mm")) {
            return "freemind";
        }
        return value;
    }

    private byte[] decode(String content, String encoding) {
        if (!"base64".equalsIgnoreCase(encoding) && !"xmind".equalsIgnoreCase(encoding)) {
            // XMind callers send base64 even when encoding is omitted.
        }
        try {
            return Base64.getDecoder().decode(content.replaceAll("\\s", ""));
        } catch (IllegalArgumentException ex) {
            throw new InvalidMapException("content must be base64");
        }
    }

    private String json(MapDtos.MapResponse map) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("id", map.id().toString());
        body.put("title", map.title());
        body.put("theme", map.theme());
        body.put("hideDone", map.hideDone());
        body.put("root", map.root());
        body.put("createdAt", map.createdAt().toString());
        body.put("updatedAt", map.updatedAt().toString());
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("format", "todomaps");
        payload.put("version", 1);
        payload.put("map", body);
        return objectMapper.writeValueAsString(payload);
    }

    private String markdown(MapDtos.MapResponse map) {
        JsonNode root = objectMapper.valueToTree(map.root());
        StringBuilder out = new StringBuilder();
        out.append("# ").append(map.title()).append("\n\n");
        JsonNode children = root.path("children");
        if (!children.isArray() || children.isEmpty()) {
            writeMarkdownNode(out, root, 0);
        } else {
            writeMeta(out, root, 0);
            for (JsonNode child : children) {
                writeMarkdownNode(out, child, 0);
            }
        }
        return out.toString();
    }

    private void writeMarkdownNode(StringBuilder out, JsonNode node, int level) {
        out.append("  ".repeat(level))
                .append("- [")
                .append(done(node) ? "x" : " ")
                .append("] ")
                .append(text(node))
                .append('\n');
        writeMeta(out, node, level + 1);
        JsonNode children = node.path("children");
        if (children.isArray()) {
            for (JsonNode child : children) {
                writeMarkdownNode(out, child, level + 1);
            }
        }
    }

    private void writeMeta(StringBuilder out, JsonNode node, int level) {
        String due = node.path("due").asString("");
        if (!due.isBlank()) {
            out.append("  ".repeat(level)).append("due: ").append(due);
            String time = node.path("dueTime").asString("");
            if (!time.isBlank()) {
                out.append(' ').append(time);
            }
            out.append('\n');
        }
        String priority = node.path("priority").asString("");
        if (!priority.isBlank()) {
            out.append("  ".repeat(level)).append("priority: ").append(priority).append('\n');
        }
        String note = node.path("note").asString("");
        if (!note.isBlank()) {
            out.append("  ".repeat(level)).append("note: ").append(note.replaceAll("\\s+", " ").trim()).append('\n');
        }
        if (node.path("next").asBoolean(false)) {
            out.append("  ".repeat(level)).append("next: true\n");
        }
    }

    private String opml(MapDtos.MapResponse map) {
        JsonNode root = objectMapper.valueToTree(map.root());
        StringBuilder out = new StringBuilder();
        out.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<opml version=\"2.0\">\n  <head>\n    <title>")
                .append(escape(map.title()))
                .append("</title>\n  </head>\n  <body>\n");
        JsonNode children = root.path("children");
        if (!children.isArray() || children.isEmpty()) {
            writeOpml(out, root, 2);
        } else {
            for (JsonNode child : children) {
                writeOpml(out, child, 2);
            }
        }
        out.append("  </body>\n</opml>\n");
        return out.toString();
    }

    private void writeOpml(StringBuilder out, JsonNode node, int level) {
        String indent = "  ".repeat(level);
        out.append(indent).append("<outline text=\"").append(escape(text(node))).append('"');
        if (done(node) && !hasChildren(node)) {
            out.append(" done=\"true\"");
        }
        if (node.path("collapsed").asBoolean(false)) {
            out.append(" collapsed=\"true\"");
        }
        appendAttr(out, "due", node.path("due").asString(""));
        appendAttr(out, "dueTime", node.path("dueTime").asString(""));
        appendAttr(out, "priority", node.path("priority").asString(""));
        appendAttr(out, "note", node.path("note").asString(""));
        if (node.path("next").asBoolean(false)) {
            appendAttr(out, "next", "true");
        }
        if (!hasChildren(node)) {
            out.append(" />\n");
            return;
        }
        out.append(">\n");
        for (JsonNode child : node.path("children")) {
            writeOpml(out, child, level + 1);
        }
        out.append(indent).append("</outline>\n");
    }

    private Outline fromJson(String text) {
        JsonNode parsed = objectMapper.readTree(text);
        JsonNode source = parsed.path("map").isObject() ? parsed.path("map") : parsed;
        JsonNode rootNode = source.path("root").isObject() ? source.path("root") : source;
        Map<String, Object> root = readJsonNode(rootNode);
        String title = source.path("title").asString(text(rootNode));
        if (title == null || title.isBlank()) {
            title = "Imported map";
        }
        return new Outline(clip(title), root);
    }

    private Map<String, Object> readJsonNode(JsonNode node) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", UUID.randomUUID().toString());
        out.put("text", clip(node.path("text").asString("")));
        out.put("done", node.path("done").asBoolean(false) || node.path("checked").asBoolean(false));
        out.put("collapsed", node.path("collapsed").asBoolean(false));
        putMeta(out, node.path("due").asString(null), node.path("dueTime").asString(null), node.path("priority").asString(null), node.path("note").asString(null));
        List<Map<String, Object>> children = new ArrayList<>();
        if (node.path("children").isArray()) {
            for (JsonNode child : node.path("children")) {
                children.add(readJsonNode(child));
            }
        }
        out.put("children", children);
        if (!children.isEmpty()) {
            out.put("done", false);
        }
        return out;
    }

    private Outline fromMarkdown(String markdown) {
        String title = "Imported map";
        Map<String, Object> root = node("Imported map");
        List<Level> stack = new ArrayList<>();
        stack.add(new Level(-1, root));
        Map<String, Object> last = root;
        boolean titled = false;
        for (String raw : markdown.replace("\r\n", "\n").split("\n")) {
            if (!titled && raw.startsWith("# ") && children(root).isEmpty()) {
                title = clip(raw.substring(2));
                titled = true;
                continue;
            }
            var item = java.util.regex.Pattern.compile("^(\\s*)-\\s+\\[([ xX])\\]\\s+(.*)$").matcher(raw);
            if (!item.matches()) {
                applyMeta(last, raw.trim());
                continue;
            }
            int level = item.group(1).replace("\t", "  ").length() / 2;
            Map<String, Object> created = node(item.group(3).replaceFirst("\\s+\\(\\d+/\\d+\\)\\s*$", "").trim());
            created.put("done", item.group(2).equalsIgnoreCase("x"));
            while (stack.size() > 1 && stack.get(stack.size() - 1).level >= level) {
                stack.remove(stack.size() - 1);
            }
            Map<String, Object> parent = stack.get(stack.size() - 1).node;
            children(parent).add(created);
            parent.put("done", false);
            stack.add(new Level(level, created));
            last = created;
        }
        root.put("text", title);
        return new Outline(title, root);
    }

    private Outline fromOpml(String xml) {
        Document document = parse(xml);
        String title = textOf(document, "title");
        if (title.isBlank()) {
            title = "Imported map";
        }
        Element body = first(document.getDocumentElement(), "body");
        if (body == null) {
            throw new InvalidMapException("OPML has no outline");
        }
        List<Element> outlines = childrenNamed(body, "outline");
        Map<String, Object> root = node(title);
        if (outlines.size() == 1 && title.equals(attr(outlines.get(0), "text"))) {
            root = readOpml(outlines.get(0));
        } else {
            for (Element outline : outlines) {
                children(root).add(readOpml(outline));
            }
        }
        return new Outline(clip(title), root);
    }

    private Map<String, Object> readOpml(Element element) {
        Map<String, Object> node = node(attr(element, "text").isBlank() ? attr(element, "title") : attr(element, "text"));
        node.put("done", "true".equals(attr(element, "done")) || "true".equals(attr(element, "checked")));
        node.put("collapsed", "true".equals(attr(element, "collapsed")));
        String note = attr(element, "note");
        if (note.isBlank()) {
            note = attr(element, "_note");
        }
        String dueTime = attr(element, "dueTime");
        if (dueTime.isBlank()) {
            dueTime = attr(element, "due-time");
        }
        putMeta(node, blankToNull(attr(element, "due")), blankToNull(dueTime), blankToNull(attr(element, "priority")), blankToNull(note));
        if ("true".equals(attr(element, "next"))) {
            node.put("next", true);
        }
        for (Element child : childrenNamed(element, "outline")) {
            children(node).add(readOpml(child));
        }
        if (!children(node).isEmpty()) {
            node.put("done", false);
        }
        return node;
    }

    private Outline fromFreemind(String xml) {
        Document document = parse(xml);
        Element rootElement = first(document.getDocumentElement(), "node");
        if (rootElement == null && "node".equalsIgnoreCase(document.getDocumentElement().getTagName())) {
            rootElement = document.getDocumentElement();
        }
        if (rootElement == null) {
            throw new InvalidMapException("FreeMind file has no root node");
        }
        Map<String, Object> root = readFreemind(rootElement);
        String title = String.valueOf(root.get("text"));
        if (title.isBlank()) {
            title = "Imported map";
        }
        return new Outline(title, root);
    }

    private Map<String, Object> readFreemind(Element element) {
        Map<String, Object> node = node(attr(element, "TEXT").isBlank() ? attr(element, "text") : attr(element, "TEXT"));
        node.put("collapsed", "true".equals(attr(element, "FOLDED")) || "true".equals(attr(element, "folded")));
        for (Element child : elementChildren(element)) {
            String tag = child.getTagName().toLowerCase(Locale.ROOT);
            if ("icon".equals(tag)) {
                String icon = attr(child, "BUILTIN").toLowerCase(Locale.ROOT);
                if ("button_ok".equals(icon) || "checked".equals(icon)) {
                    node.put("done", true);
                }
            } else if ("richcontent".equals(tag) && "NOTE".equalsIgnoreCase(attr(child, "TYPE"))) {
                String note = child.getTextContent().replaceAll("\\s+", " ").trim();
                if (!note.isBlank()) {
                    node.put("note", note.length() > NodeFields.NOTE_LIMIT ? note.substring(0, NodeFields.NOTE_LIMIT) : note);
                }
            } else if ("node".equals(tag)) {
                children(node).add(readFreemind(child));
            }
        }
        if (!children(node).isEmpty()) {
            node.put("done", false);
        }
        return node;
    }

    private Outline fromXmind(String json) {
        JsonNode parsed = objectMapper.readTree(json);
        JsonNode sheet = parsed.isArray() && !parsed.isEmpty() ? parsed.get(0) : parsed;
        JsonNode topic = sheet.path("rootTopic");
        if (!topic.isObject()) {
            throw new InvalidMapException("XMind file has no root topic");
        }
        Map<String, Object> root = readXmind(topic);
        String title = String.valueOf(root.get("text"));
        return new Outline(title.isBlank() ? "Imported map" : title, root);
    }

    private Map<String, Object> readXmind(JsonNode topic) {
        Map<String, Object> node = node(topic.path("title").asString(""));
        node.put("collapsed", "folded".equals(topic.path("branch").asString("")));
        JsonNode markers = topic.path("markers");
        if (markers.isArray()) {
            for (JsonNode marker : markers) {
                if ("task-done".equals(marker.path("markerId").asString(""))) {
                    node.put("done", true);
                }
            }
        }
        String note = topic.path("notes").path("plain").path("content").asString("");
        if (note.isBlank()) {
            note = topic.path("notes").path("realHTML").path("content").asString("").replaceAll("<[^>]+>", " ").replaceAll("\\s+", " ").trim();
        }
        if (!note.isBlank()) {
            node.put("note", note.length() > NodeFields.NOTE_LIMIT ? note.substring(0, NodeFields.NOTE_LIMIT) : note);
        }
        JsonNode attached = topic.path("children").path("attached");
        if (attached.isArray()) {
            for (JsonNode child : attached) {
                children(node).add(readXmind(child));
            }
        }
        if (!children(node).isEmpty()) {
            node.put("done", false);
        }
        return node;
    }

    private String xmindJson(byte[] zip) {
        if (zip.length > MAX_BYTES) {
            throw new InvalidMapException("content is too large");
        }
        try (ZipInputStream input = new ZipInputStream(new ByteArrayInputStream(zip))) {
            ZipEntry entry;
            while ((entry = input.getNextEntry()) != null) {
                String name = entry.getName();
                if (!name.equals("content.json") && !name.endsWith("/content.json")) {
                    continue;
                }
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buffer = new byte[4096];
                int read;
                int total = 0;
                while ((read = input.read(buffer)) >= 0) {
                    total += read;
                    if (total > MAX_BYTES) {
                        throw new InvalidMapException("content is too large");
                    }
                    out.write(buffer, 0, read);
                }
                return out.toString(StandardCharsets.UTF_8);
            }
        } catch (InvalidMapException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new InvalidMapException("Invalid XMind file");
        }
        throw new InvalidMapException("XMind file has no content.json");
    }

    private Document parse(String xml) {
        try {
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setNamespaceAware(false);
            factory.setExpandEntityReferences(false);
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
            factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
            Document document = factory.newDocumentBuilder().parse(new ByteArrayInputStream(xml.getBytes(StandardCharsets.UTF_8)));
            document.getDocumentElement().normalize();
            return document;
        } catch (Exception ex) {
            throw new InvalidMapException("Invalid XML");
        }
    }

    private void applyMeta(Map<String, Object> node, String line) {
        if (line.isBlank()) {
            return;
        }
        var due = java.util.regex.Pattern.compile("(?i)^due:\\s*(\\d{4}-\\d{2}-\\d{2})(?:\\s+([0-2]\\d:[0-5]\\d))?$").matcher(line);
        if (due.matches()) {
            putMeta(node, due.group(1), due.group(2), string(node.get("priority")), string(node.get("note")));
            return;
        }
        var priority = java.util.regex.Pattern.compile("(?i)^priority:\\s*(low|medium|high)$").matcher(line);
        if (priority.matches()) {
            putMeta(node, string(node.get("due")), string(node.get("dueTime")), priority.group(1).toLowerCase(Locale.ROOT), string(node.get("note")));
            return;
        }
        var note = java.util.regex.Pattern.compile("(?i)^note:\\s*(.+)$").matcher(line);
        if (note.matches()) {
            putMeta(node, string(node.get("due")), string(node.get("dueTime")), string(node.get("priority")), note.group(1));
            return;
        }
        if (line.matches("(?i)^next:\\s*true$")) {
            node.put("next", true);
        }
    }

    private void putMeta(Map<String, Object> node, String due, String dueTime, String priority, String note) {
        if (due != null && !due.isBlank()) {
            node.put("due", NodeFields.requireDate(due));
            if (dueTime != null && !dueTime.isBlank()) {
                node.put("dueTime", NodeFields.requireTime(dueTime));
            }
        }
        if (priority != null && (priority.equals("low") || priority.equals("medium") || priority.equals("high"))) {
            node.put("priority", priority);
        }
        if (note != null && !note.isBlank()) {
            String clipped = note.trim();
            node.put("note", clipped.length() > NodeFields.NOTE_LIMIT ? clipped.substring(0, NodeFields.NOTE_LIMIT) : clipped);
        }
    }

    private Map<String, Object> node(String text) {
        Map<String, Object> node = new LinkedHashMap<>();
        node.put("id", UUID.randomUUID().toString());
        node.put("text", clip(text));
        node.put("done", false);
        node.put("collapsed", false);
        node.put("children", new ArrayList<Map<String, Object>>());
        return node;
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> children(Map<String, Object> node) {
        return (List<Map<String, Object>>) node.get("children");
    }

    private int count(Map<String, Object> node) {
        int total = 1;
        for (Map<String, Object> child : children(node)) {
            total += count(child);
        }
        return total;
    }

    private static boolean done(JsonNode node) {
        return node.path("done").asBoolean(false);
    }

    private static boolean hasChildren(JsonNode node) {
        return node.path("children").isArray() && !node.path("children").isEmpty();
    }

    private static String text(JsonNode node) {
        return node.path("text").asString("");
    }

    private static String clip(String text) {
        String value = text == null ? "" : text.trim();
        return value.length() > MAX_TEXT ? value.substring(0, MAX_TEXT) : value;
    }

    private static String escape(String value) {
        return value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
    }

    private static void appendAttr(StringBuilder out, String name, String value) {
        if (value != null && !value.isBlank()) {
            out.append(' ').append(name).append("=\"").append(escape(value)).append('"');
        }
    }

    private static String slug(String title) {
        String slug = title.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("^-|-$", "");
        return slug.isBlank() ? "map" : slug;
    }

    private static String textOf(Document document, String tag) {
        NodeList nodes = document.getElementsByTagName(tag);
        if (nodes.getLength() == 0) {
            return "";
        }
        return nodes.item(0).getTextContent().trim();
    }

    private static Element first(Element parent, String tag) {
        for (Element child : elementChildren(parent)) {
            if (child.getTagName().equalsIgnoreCase(tag)) {
                return child;
            }
        }
        return null;
    }

    private static List<Element> childrenNamed(Element parent, String tag) {
        List<Element> found = new ArrayList<>();
        for (Element child : elementChildren(parent)) {
            if (child.getTagName().equalsIgnoreCase(tag)) {
                found.add(child);
            }
        }
        return found;
    }

    private static List<Element> elementChildren(Element parent) {
        List<Element> found = new ArrayList<>();
        NodeList nodes = parent.getChildNodes();
        for (int i = 0; i < nodes.getLength(); i++) {
            Node node = nodes.item(i);
            if (node instanceof Element element) {
                found.add(element);
            }
        }
        return found;
    }

    private static String attr(Element element, String name) {
        String value = element.getAttribute(name);
        return value == null ? "" : value.trim();
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value;
    }

    private static String string(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private record Level(int level, Map<String, Object> node) {}
}
