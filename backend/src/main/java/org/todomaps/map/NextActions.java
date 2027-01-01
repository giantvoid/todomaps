package org.todomaps.map;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class NextActions {

    private NextActions() {}

    public static List<Map<String, Object>> list(MapDtos.MapResponse map) {
        List<Map<String, Object>> actions = new ArrayList<>();
        walk(asMap(map.root()), List.of(), (node, path) -> {
            if (Boolean.TRUE.equals(node.get("next")) && children(node).isEmpty() && !Boolean.TRUE.equals(node.get("done"))) {
                Map<String, Object> hit = new LinkedHashMap<>();
                hit.put("mapId", map.id().toString());
                hit.put("mapTitle", map.title());
                hit.put("nodeId", String.valueOf(node.get("id")));
                hit.put("text", String.valueOf(node.get("text")));
                hit.put("path", path);
                actions.add(hit);
            }
        });
        return actions;
    }

    public static void set(Map<String, Object> root, String nodeId, boolean clear) {
        if (clear && (nodeId == null || nodeId.isBlank())) {
            clearAll(root);
            return;
        }
        Map<String, Object> node = find(root, nodeId);
        if (node == null) {
            throw new InvalidMapException("Node not found");
        }
        if (clear) {
            node.remove("next");
            return;
        }
        if (!children(node).isEmpty() || Boolean.TRUE.equals(node.get("done"))) {
            throw new InvalidMapException("next action must be an open task");
        }
        Map<String, Object> parent = findParent(root, nodeId);
        if (parent == null) {
            throw new InvalidMapException("next action must be an open task");
        }
        for (Map<String, Object> sibling : children(parent)) {
            sibling.remove("next");
        }
        node.put("next", true);
    }

    private static void clearAll(Map<String, Object> node) {
        node.remove("next");
        for (Map<String, Object> child : children(node)) {
            clearAll(child);
        }
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> asMap(Object root) {
        if (root instanceof Map<?, ?> map) {
            return (Map<String, Object>) map;
        }
        throw new InvalidMapException("root must be an object");
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> children(Map<String, Object> node) {
        Object value = node.get("children");
        if (value instanceof List<?> list) {
            return (List<Map<String, Object>>) list;
        }
        return List.of();
    }

    private static Map<String, Object> find(Map<String, Object> node, String id) {
        if (id != null && id.equals(String.valueOf(node.get("id")))) {
            return node;
        }
        for (Map<String, Object> child : children(node)) {
            Map<String, Object> found = find(child, id);
            if (found != null) {
                return found;
            }
        }
        return null;
    }

    private static Map<String, Object> findParent(Map<String, Object> node, String id) {
        for (Map<String, Object> child : children(node)) {
            if (id.equals(String.valueOf(child.get("id")))) {
                return node;
            }
            Map<String, Object> found = findParent(child, id);
            if (found != null) {
                return found;
            }
        }
        return null;
    }

    private static void walk(Map<String, Object> node, List<String> parents, Visitor visitor) {
        List<String> path = new ArrayList<>(parents);
        path.add(String.valueOf(node.get("text")));
        visitor.visit(node, path);
        for (Map<String, Object> child : children(node)) {
            walk(child, path, visitor);
        }
    }

    private interface Visitor {
        void visit(Map<String, Object> node, List<String> path);
    }
}
