package org.todomaps.mcp;

import io.modelcontextprotocol.spec.McpSchema.CallToolResult;
import io.modelcontextprotocol.spec.McpSchema.TextContent;
import io.modelcontextprotocol.spec.McpSchema.Tool;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.todomaps.account.AccountService;
import org.todomaps.account.UserAccount;
import org.todomaps.config.TodomapsProperties;
import org.todomaps.entitlement.EntitlementService;
import org.todomaps.entitlement.Feature;
import org.todomaps.map.MapDtos;
import org.todomaps.map.MapService;
import tools.jackson.databind.ObjectMapper;

@Component
public class McpTools {

    private final MapService maps;
    private final AccountService accounts;
    private final EntitlementService entitlements;
    private final TodomapsProperties properties;
    private final ObjectMapper objectMapper;

    public McpTools(
            MapService maps,
            AccountService accounts,
            EntitlementService entitlements,
            TodomapsProperties properties,
            ObjectMapper objectMapper) {
        this.maps = maps;
        this.accounts = accounts;
        this.entitlements = entitlements;
        this.properties = properties;
        this.objectMapper = objectMapper;
    }

    public List<ToolSpec> specs() {
        return List.of(
                new ToolSpec(
                        tool("list_maps", "List the signed-in user's maps.", Map.of("type", "object", "properties", Map.of())),
                        this::listMaps),
                new ToolSpec(tool("get_map", "Read one map, including its node tree.", required("mapId")), this::getMap),
                new ToolSpec(
                        tool("add_child", "Add a child todo under a node.", required("mapId", "parentId", "text")),
                        this::addChild),
                new ToolSpec(tool("set_done", "Mark a todo done or open.", required("mapId", "nodeId", "done")), this::setDone),
                new ToolSpec(tool("publish_map", "Publish a map at a stable read-only URL.", required("mapId")), this::publish),
                new ToolSpec(tool("unpublish_map", "Retract a published map.", required("mapId")), this::unpublish));
    }

    public UserAccount user(String userId) {
        UserAccount account = accounts.require(UUID.fromString(userId));
        entitlements.require(account, Feature.MCP);
        return account;
    }

    private CallToolResult listMaps(UserAccount user, Map<String, Object> args) {
        return text(maps.list(user));
    }

    private CallToolResult getMap(UserAccount user, Map<String, Object> args) {
        return text(maps.get(user, UUID.fromString(stringArg(args, "mapId"))));
    }

    @SuppressWarnings("unchecked")
    private CallToolResult addChild(UserAccount user, Map<String, Object> args) {
        UUID mapId = UUID.fromString(stringArg(args, "mapId"));
        MapDtos.MapResponse current = maps.get(user, mapId);
        Map<String, Object> root = objectMapper.convertValue(current.root(), Map.class);
        Map<String, Object> parent = find(root, stringArg(args, "parentId"));
        if (parent == null) {
            return error("Parent node not found");
        }
        List<Map<String, Object>> children =
                (List<Map<String, Object>>) parent.computeIfAbsent("children", key -> new ArrayList<>());
        Map<String, Object> child = new LinkedHashMap<>();
        child.put("id", UUID.randomUUID().toString());
        child.put("text", stringArg(args, "text"));
        child.put("done", false);
        child.put("collapsed", false);
        child.put("children", new ArrayList<>());
        children.add(child);
        parent.put("done", false);
        String title = String.valueOf(root.getOrDefault("text", current.title()));
        return text(maps.replaceDocument(user, mapId, title, objectMapper.writeValueAsString(root)));
    }

    private CallToolResult setDone(UserAccount user, Map<String, Object> args) {
        UUID mapId = UUID.fromString(stringArg(args, "mapId"));
        MapDtos.MapResponse current = maps.get(user, mapId);
        Map<String, Object> root = objectMapper.convertValue(current.root(), Map.class);
        Map<String, Object> node = find(root, stringArg(args, "nodeId"));
        if (node == null) {
            return error("Node not found");
        }
        List<?> children = (List<?>) node.get("children");
        if (children != null && !children.isEmpty()) {
            return error("Only a node without children can be checked");
        }
        node.put("done", Boolean.parseBoolean(String.valueOf(args.get("done"))));
        return text(maps.replaceDocument(user, mapId, current.title(), objectMapper.writeValueAsString(root)));
    }

    private CallToolResult publish(UserAccount user, Map<String, Object> args) {
        return text(maps.publish(user, UUID.fromString(stringArg(args, "mapId")), properties.publicUrl()));
    }

    private CallToolResult unpublish(UserAccount user, Map<String, Object> args) {
        maps.unpublish(user, UUID.fromString(stringArg(args, "mapId")));
        return text(Map.of("unpublished", true));
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> find(Map<String, Object> node, String id) {
        if (id.equals(String.valueOf(node.get("id")))) {
            return node;
        }
        Object children = node.get("children");
        if (children instanceof List<?> list) {
            for (Object child : list) {
                if (child instanceof Map<?, ?> map) {
                    Map<String, Object> found = find((Map<String, Object>) map, id);
                    if (found != null) {
                        return found;
                    }
                }
            }
        }
        return null;
    }

    private CallToolResult text(Object value) {
        return CallToolResult.builder()
                .content(List.of(TextContent.builder(objectMapper.writeValueAsString(value)).build()))
                .build();
    }

    private CallToolResult error(String message) {
        return CallToolResult.builder()
                .isError(true)
                .content(List.of(TextContent.builder(message).build()))
                .build();
    }

    private static Tool tool(String name, String description, Map<String, Object> schema) {
        return Tool.builder(name, schema).description(description).build();
    }

    private static Map<String, Object> required(String... names) {
        Map<String, Object> properties = new LinkedHashMap<>();
        for (String name : names) {
            properties.put(name, Map.of("type", "boolean".equals(name) || "done".equals(name) ? "boolean" : "string"));
        }
        return Map.of("type", "object", "properties", properties, "required", List.of(names));
    }

    private static String stringArg(Map<String, Object> args, String name) {
        Object value = args.get(name);
        if (value == null || String.valueOf(value).isBlank()) {
            throw new IllegalArgumentException(name + " is required");
        }
        return String.valueOf(value);
    }

    public record ToolSpec(Tool tool, ToolHandler handler) {
    }

    @FunctionalInterface
    public interface ToolHandler {
        CallToolResult call(UserAccount user, Map<String, Object> arguments);
    }
}
