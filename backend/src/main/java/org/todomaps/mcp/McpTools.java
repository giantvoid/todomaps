package org.todomaps.mcp;

import io.modelcontextprotocol.spec.McpSchema.CallToolResult;
import io.modelcontextprotocol.spec.McpSchema.TextContent;
import io.modelcontextprotocol.spec.McpSchema.Tool;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.todomaps.account.AccountService;
import org.todomaps.account.UserAccount;
import org.todomaps.config.TodomapsProperties;
import org.todomaps.entitlement.EntitlementService;
import org.todomaps.entitlement.Feature;
import org.todomaps.map.MapDtos;
import org.todomaps.map.MapService;
import org.todomaps.map.MapTemplates;
import org.todomaps.map.TrashService;
import tools.jackson.databind.ObjectMapper;

@Component
public class McpTools {

    private static final Set<String> THEMES =
            Set.of("light", "dark", "ascii-light", "ascii-dark", "concrete", "cyberpunk");
    private static final int MAX_TEXT = 200;

    private final MapService maps;
    private final TrashService trash;
    private final AccountService accounts;
    private final EntitlementService entitlements;
    private final TodomapsProperties properties;
    private final ObjectMapper objectMapper;

    public McpTools(
            MapService maps,
            TrashService trash,
            AccountService accounts,
            EntitlementService entitlements,
            TodomapsProperties properties,
            ObjectMapper objectMapper) {
        this.maps = maps;
        this.trash = trash;
        this.accounts = accounts;
        this.entitlements = entitlements;
        this.properties = properties;
        this.objectMapper = objectMapper;
    }

    public List<ToolSpec> specs() {
        return List.of(
                spec(
                        "list_maps",
                        "List the signed-in user's maps. Use this first to discover map ids. "
                                + "Returns an array of {id, title, theme, version, updatedAt, publishSlug}. "
                                + "Example: {}.",
                        schema(Map.of(), List.of()),
                        this::listMaps),
                spec(
                        "get_map",
                        "Read one map, including its node tree. Use a mapId from list_maps or create_map. "
                                + "Node ids in the tree are the ids required by the other tools. The root id is not a UUID on older maps. "
                                + "Returns {id, title, theme, hideDone, version, root, createdAt, updatedAt, publishSlug}. "
                                + "Example: {\"mapId\":\"11111111-1111-1111-1111-111111111111\"}.",
                        schema(Map.of("mapId", prop("string", "Map id from list_maps or create_map.")), List.of("mapId")),
                        this::getMap),
                spec(
                        "create_map",
                        "Create a map. title is the map name. rootText is the root node text and stays independent of the title. "
                                + "theme is optional and defaults to light. template is optional: projekt, wochenplanung, umzug, or akquise. "
                                + "English names project, weekly, move, and acquisition also work. lang is de or en and defaults from the template name. "
                                + "With a template, title and rootText are optional and override the template text. "
                                + "Returns the created map, including version 1 and the root node id. "
                                + "Example: {\"title\":\"Akquise\",\"rootText\":\"Inbox\",\"theme\":\"light\"}.",
                        schema(
                                Map.of(
                                        "title", prop("string", "Map title, 1 to 200 characters. Required unless template is set."),
                                        "rootText", prop("string", "Text of the root node, 1 to 200 characters. Required unless template is set."),
                                        "theme", prop("string", "Optional theme: light, dark, ascii-light, ascii-dark, concrete, or cyberpunk."),
                                        "template", prop("string", "Optional template: projekt, wochenplanung, umzug, akquise, or the English name."),
                                        "lang", prop("string", "Optional template language: de or en.")),
                                List.of()),
                        this::createMap),
                spec(
                        "rename_map",
                        "Change a map title without changing the root node text. Bumps the map version. "
                                + "Returns the updated map. Example: {\"mapId\":\"11111111-1111-1111-1111-111111111111\",\"title\":\"Akquise\"}.",
                        schema(
                                Map.of(
                                        "mapId", prop("string", "Map id."),
                                        "title", prop("string", "New map title, 1 to 200 characters.")),
                                List.of("mapId", "title")),
                        this::renameMap),
                spec(
                        "add_child",
                        "Add a child node under parentId. The new node starts open. If the parent was a task, it becomes a group. "
                                + "The map title is not changed. Bumps the map version. Returns the updated map. "
                                + "Example: {\"mapId\":\"11111111-1111-1111-1111-111111111111\",\"parentId\":\"root\",\"text\":\"Call\"}.",
                        schema(
                                Map.of(
                                        "mapId", prop("string", "Map id."),
                                        "parentId", prop("string", "Id of the node that will receive the child. Use the root id to add a top-level node."),
                                        "text", prop("string", "Child text, 1 to 200 characters.")),
                                List.of("mapId", "parentId", "text")),
                        this::addChild),
                spec(
                        "rename_node",
                        "Change one node's text. Works for the root and for child nodes. Does not change the map title. "
                                + "Bumps the map version. Returns the updated map. "
                                + "Example: {\"mapId\":\"11111111-1111-1111-1111-111111111111\",\"nodeId\":\"root\",\"text\":\"Inbox\"}.",
                        schema(
                                Map.of(
                                        "mapId", prop("string", "Map id."),
                                        "nodeId", prop("string", "Node id from get_map."),
                                        "text", prop("string", "New node text, 1 to 200 characters.")),
                                List.of("mapId", "nodeId", "text")),
                        this::renameNode),
                spec(
                        "move_node",
                        "Move a node and its subtree under parentId. position is the zero-based index among that parent's children "
                                + "after the node has been removed from its old place. Omit position to append. "
                                + "side is left or right and applies only when the new parent is the root. "
                                + "The root cannot be moved, and a node cannot move under itself or its descendants. "
                                + "Bumps the map version. Returns the updated map. "
                                + "Example: {\"mapId\":\"11111111-1111-1111-1111-111111111111\",\"nodeId\":\"task-2\",\"parentId\":\"root\",\"position\":0}.",
                        schema(
                                Map.of(
                                        "mapId", prop("string", "Map id."),
                                        "nodeId", prop("string", "Id of the node to move."),
                                        "parentId", prop("string", "Id of the new parent node."),
                                        "position", prop("integer", "Optional zero-based index in the new parent's children. Omit to append."),
                                        "side", prop("string", "Optional left or right side when the new parent is the root.")),
                                List.of("mapId", "nodeId", "parentId")),
                        this::moveNode),
                spec(
                        "delete_node",
                        "Delete a node and its whole subtree. The root cannot be deleted; use delete_map for that. "
                                + "The subtree stays in the trash for 30 days and can be restored with restore_trash. "
                                + "Bumps the map version. Returns the updated map. "
                                + "Example: {\"mapId\":\"11111111-1111-1111-1111-111111111111\",\"nodeId\":\"task-2\"}.",
                        schema(
                                Map.of(
                                        "mapId", prop("string", "Map id."),
                                        "nodeId", prop("string", "Id of the node to delete, including its descendants.")),
                                List.of("mapId", "nodeId")),
                        this::deleteNode),
                spec(
                        "delete_map",
                        "Move a map to the trash and retract its published link. The map can be restored with restore_trash for 30 days. "
                                + "Returns {deleted:true, mapId}. Example: {\"mapId\":\"11111111-1111-1111-1111-111111111111\"}.",
                        schema(Map.of("mapId", prop("string", "Map id to delete.")), List.of("mapId")),
                        this::deleteMap),
                spec(
                        "set_done",
                        "Mark a task done or open. Only a node without children can be checked. "
                                + "Bumps the map version. Returns the updated map. "
                                + "Example: {\"mapId\":\"11111111-1111-1111-1111-111111111111\",\"nodeId\":\"task-2\",\"done\":true}.",
                        schema(
                                Map.of(
                                        "mapId", prop("string", "Map id."),
                                        "nodeId", prop("string", "Id of a node that has no children."),
                                        "done", prop("boolean", "true marks the task done. false reopens it.")),
                                List.of("mapId", "nodeId", "done")),
                        this::setDone),
                spec(
                        "search_nodes",
                        "Search node text across the user's maps. The match is case-insensitive and looks for a substring. "
                                + "mapId limits the search to one map. onlyOpen, when true, skips nodes that are done. "
                                + "Returns {hits:[{mapId, mapTitle, nodeId, path, text, done, due, dueTime, priority, note}]}. "
                                + "due, dueTime, priority, and note are null when unset. path is the node texts from the root to the hit. "
                                + "Example: {\"query\":\"call\",\"onlyOpen\":true}.",
                        schema(
                                Map.of(
                                        "query", prop("string", "Text to find inside node text."),
                                        "mapId", prop("string", "Optional map id. Omit to search every map."),
                                        "onlyOpen", prop("boolean", "Optional. true returns only nodes that are not done.")),
                                List.of("query")),
                        this::searchNodes),
                spec(
                        "list_open_tasks",
                        "List open tasks across every map. A task is a node without children whose done flag is false. "
                                + "mapId is optional and limits the list to one map. "
                                + "Returns {tasks:[{mapId, mapTitle, nodeId, path, text, done, due, dueTime, priority, note}]}. "
                                + "due, dueTime, priority, and note are null when unset. path is the node texts from the root to the task. "
                                + "Example: {}.",
                        schema(
                                Map.of("mapId", prop("string", "Optional map id. Omit to list open tasks from every map.")),
                                List.of()),
                        this::listOpenTasks),
                spec(
                        "set_due_date",
                        "Set or clear a node's due date. due is YYYY-MM-DD. An empty due clears the date and time. "
                                + "dueTime is optional HH:MM and requires a due date. Omit dueTime to keep the current time. "
                                + "Bumps the map version. Returns the updated map. "
                                + "Example: {\"mapId\":\"11111111-1111-1111-1111-111111111111\",\"nodeId\":\"task-2\",\"due\":\"2026-12-31\",\"dueTime\":\"09:30\"}.",
                        schema(
                                Map.of(
                                        "mapId", prop("string", "Map id."),
                                        "nodeId", prop("string", "Node id."),
                                        "due", prop("string", "Due date as YYYY-MM-DD. Empty string clears the due date."),
                                        "dueTime", prop("string", "Optional time as HH:MM. Empty string clears the time.")),
                                List.of("mapId", "nodeId", "due")),
                        this::setDueDate),
                spec(
                        "set_priority",
                        "Set a node's priority to none, low, medium, or high. none clears the priority. "
                                + "Bumps the map version. Returns the updated map. "
                                + "Example: {\"mapId\":\"11111111-1111-1111-1111-111111111111\",\"nodeId\":\"task-2\",\"priority\":\"high\"}.",
                        schema(
                                Map.of(
                                        "mapId", prop("string", "Map id."),
                                        "nodeId", prop("string", "Node id."),
                                        "priority", prop("string", "none, low, medium, or high.")),
                                List.of("mapId", "nodeId", "priority")),
                        this::setPriority),
                spec(
                        "set_note",
                        "Set or clear a node's note. An empty note clears it. Notes can be up to 2000 characters. "
                                + "Bumps the map version. Returns the updated map. "
                                + "Example: {\"mapId\":\"11111111-1111-1111-1111-111111111111\",\"nodeId\":\"task-2\",\"note\":\"Call after lunch\"}.",
                        schema(
                                Map.of(
                                        "mapId", prop("string", "Map id."),
                                        "nodeId", prop("string", "Node id."),
                                        "note", prop("string", "Note text. Empty string clears the note.")),
                                List.of("mapId", "nodeId", "note")),
                        this::setNote),
                spec(
                        "list_due_tasks",
                        "List nodes with a due date in an inclusive range, across maps. "
                                + "from and to are YYYY-MM-DD. When both are omitted, the range is today through the next 6 days. "
                                + "today is the client's local date and is used only when from or to is omitted. "
                                + "onlyOpen defaults to true and skips done nodes. mapId limits the list to one map. "
                                + "Returns {tasks:[{mapId, mapTitle, nodeId, path, text, done, due, dueTime, priority, note}]}. "
                                + "Example: {\"from\":\"2026-12-31\",\"to\":\"2027-01-06\"}.",
                        schema(
                                Map.of(
                                        "from", prop("string", "Optional start date, YYYY-MM-DD."),
                                        "to", prop("string", "Optional end date, YYYY-MM-DD."),
                                        "today", prop("string", "Optional local date used when from or to is omitted."),
                                        "mapId", prop("string", "Optional map id."),
                                        "onlyOpen", prop("boolean", "Optional. Defaults to true.")),
                                List.of()),
                        this::listDueTasks),
                spec(
                        "list_trash",
                        "List maps and nodes deleted in the last 30 days. "
                                + "Returns {items:[{id, kind, mapId, title, deletedAt, expiresAt}]}. "
                                + "kind is map or node. Node entries stay listed when their map is also in the trash, with mapTrashed true. "
                                + "Restore the map before restoring those nodes. Use id with restore_trash. Example: {}.",
                        schema(Map.of(), List.of()),
                        this::listTrash),
                spec(
                        "restore_trash",
                        "Restore a trashed map or node. trashId comes from list_trash. "
                                + "Restoring a map brings back the tree as it was when the map was deleted. "
                                + "Nodes deleted earlier stay in the trash and can be restored after the map is restored. "
                                + "A node returns to its old parent when that parent still exists, otherwise under the root. "
                                + "Restoring a node bumps the map version. Returns {restored:true, kind, mapId}. "
                                + "Example: {\"trashId\":\"11111111-1111-1111-1111-111111111111\"}.",
                        schema(Map.of("trashId", prop("string", "Trash item id from list_trash.")), List.of("trashId")),
                        this::restoreTrash),
                spec(
                        "publish_map",
                        "Publish a map at a stable read-only URL. Publishing an already published map returns the same link. "
                                + "The first publish bumps the map version. Returns {slug, url, publishedAt}. "
                                + "Example: {\"mapId\":\"11111111-1111-1111-1111-111111111111\"}.",
                        schema(Map.of("mapId", prop("string", "Map id to publish.")), List.of("mapId")),
                        this::publish),
                spec(
                        "export_map",
                        "Export one map as json, markdown, or opml. "
                                + "Returns {format, filename, contentType, content}. "
                                + "Markdown and OPML keep done state, due dates, priority, and notes. JSON keeps the full map. "
                                + "Example: {\"mapId\":\"11111111-1111-1111-1111-111111111111\",\"format\":\"opml\"}.",
                        schema(
                                Map.of(
                                        "mapId", prop("string", "Map id."),
                                        "format", prop("string", "json, markdown, or opml.")),
                                List.of("mapId", "format")),
                        this::exportMap),
                spec(
                        "import_map",
                        "Create a map from json, markdown, opml, FreeMind, or XMind. "
                                + "format is json, markdown, opml, freemind, or xmind. "
                                + "content is the file text. For xmind, content is the .xmind zip encoded as base64. "
                                + "Returns the created map. "
                                + "Example: {\"format\":\"markdown\",\"content\":\"# Launch\\n\\n- [ ] Ship\\n\"}.",
                        schema(
                                Map.of(
                                        "format", prop("string", "json, markdown, opml, freemind, or xmind."),
                                        "content", prop("string", "File text, or base64 for an XMind zip."),
                                        "encoding", prop("string", "Optional. Use base64 when content is base64.")),
                                List.of("format", "content")),
                        this::importMap),
                spec(
                        "set_next_action",
                        "Mark one open task as the next action of its branch, or clear a next action. "
                                + "A branch can have only one next action. nodeId is required unless clear is true and the whole map should be cleared. "
                                + "clear true with nodeId clears that task. clear true without nodeId clears every next action on the map. "
                                + "Bumps the map version. Returns the updated map. "
                                + "Example: {\"mapId\":\"11111111-1111-1111-1111-111111111111\",\"nodeId\":\"task-2\"}.",
                        schema(
                                Map.of(
                                        "mapId", prop("string", "Map id."),
                                        "nodeId", prop("string", "Open task id. Omit only when clear is true and every next action on the map should be cleared."),
                                        "clear", prop("boolean", "Optional. true clears a next action instead of setting one.")),
                                List.of("mapId")),
                        this::setNextAction),
                spec(
                        "list_next_actions",
                        "List next actions across maps. mapId is optional and limits the list to one map. "
                                + "Returns {actions:[{mapId, mapTitle, nodeId, text, path}]}. path is the node texts from the root to the task. "
                                + "Example: {}.",
                        schema(
                                Map.of("mapId", prop("string", "Optional map id. Omit to list next actions from every map.")),
                                List.of()),
                        this::listNextActions),
                spec(
                        "capture",
                        "Add a task to the user's Inbox. Creates the Inbox map on first use. "
                                + "text is required. due is optional YYYY-MM-DD. "
                                + "Returns {mapId, nodeId, text, due}. due is null when omitted. "
                                + "Example: {\"text\":\"Etengo anrufen\",\"due\":\"2027-01-15\"}.",
                        schema(
                                Map.of(
                                        "text", prop("string", "Task text, 1 to 200 characters."),
                                        "due", prop("string", "Optional due date as YYYY-MM-DD.")),
                                List.of("text")),
                        this::capture),
                spec(
                        "unpublish_map",
                        "Retract a published map so its public URL stops working. Bumps the map version when a link was active. "
                                + "Returns {unpublished:true}. Example: {\"mapId\":\"11111111-1111-1111-1111-111111111111\"}.",
                        schema(Map.of("mapId", prop("string", "Map id to retract.")), List.of("mapId")),
                        this::unpublish));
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
        return text(maps.get(user, mapId(args)));
    }

    private CallToolResult createMap(UserAccount user, Map<String, Object> args) {
        String template = optionalText(args, "template");
        String title = optionalText(args, "title");
        String rootText = optionalText(args, "rootText");
        String theme = optionalText(args, "theme");
        if (theme == null) {
            theme = "light";
        }
        if (!THEMES.contains(theme)) {
            throw new ToolArgumentException(
                    "theme must be one of light, dark, ascii-light, ascii-dark, concrete, cyberpunk");
        }
        Map<String, Object> root;
        if (template != null) {
            if (!MapTemplates.known(template)) {
                throw new ToolArgumentException("template must be projekt, wochenplanung, umzug, or akquise");
            }
            MapTemplates.TemplateMap created;
            try {
                created = MapTemplates.create(template, optionalText(args, "lang"));
            } catch (IllegalArgumentException ex) {
                throw new ToolArgumentException(ex.getMessage());
            }
            if (title == null) {
                title = created.title();
            }
            root = created.root();
            if (rootText != null) {
                root.put("text", rootText);
            }
        } else {
            if (title == null) {
                throw new ToolArgumentException("title is required.");
            }
            if (rootText == null) {
                throw new ToolArgumentException("rootText is required.");
            }
            root = new LinkedHashMap<>();
            root.put("id", UUID.randomUUID().toString());
            root.put("text", rootText);
            root.put("done", false);
            root.put("collapsed", false);
            root.put("children", new ArrayList<>());
        }
        if (title.length() > 200 || String.valueOf(root.get("text")).length() > 200) {
            throw new ToolArgumentException("title and rootText must be at most 200 characters.");
        }
        return text(maps.create(user, new MapDtos.MapWriteRequest(null, title, theme, false, root, null, null)));
    }

    private CallToolResult renameMap(UserAccount user, Map<String, Object> args) {
        UUID id = mapId(args);
        MapDtos.MapResponse current = maps.get(user, id);
        return text(maps.replaceDocument(user, id, textArg(args, "title"), write(current.root())));
    }

    @SuppressWarnings("unchecked")
    private CallToolResult addChild(UserAccount user, Map<String, Object> args) {
        UUID id = mapId(args);
        MapDtos.MapResponse current = maps.get(user, id);
        Map<String, Object> root = tree(current);
        Map<String, Object> parent = find(root, nodeId(args, "parentId"));
        if (parent == null) {
            throw new ToolArgumentException("Parent node not found. Call get_map and use a node id from that tree.");
        }
        List<Map<String, Object>> children =
                (List<Map<String, Object>>) parent.computeIfAbsent("children", key -> new ArrayList<>());
        Map<String, Object> child = new LinkedHashMap<>();
        child.put("id", UUID.randomUUID().toString());
        child.put("text", textArg(args, "text"));
        child.put("done", false);
        child.put("collapsed", false);
        child.put("children", new ArrayList<>());
        children.add(child);
        parent.put("done", false);
        parent.put("collapsed", false);
        return save(user, current, root);
    }

    private CallToolResult renameNode(UserAccount user, Map<String, Object> args) {
        UUID id = mapId(args);
        MapDtos.MapResponse current = maps.get(user, id);
        Map<String, Object> root = tree(current);
        Map<String, Object> node = find(root, nodeId(args, "nodeId"));
        if (node == null) {
            throw new ToolArgumentException("Node not found. Call get_map and use a node id from that tree.");
        }
        node.put("text", textArg(args, "text"));
        return save(user, current, root);
    }

    @SuppressWarnings("unchecked")
    private CallToolResult moveNode(UserAccount user, Map<String, Object> args) {
        UUID id = mapId(args);
        MapDtos.MapResponse current = maps.get(user, id);
        Map<String, Object> root = tree(current);
        String movingId = nodeId(args, "nodeId");
        String parentId = nodeId(args, "parentId");
        if (movingId.equals(String.valueOf(root.get("id")))) {
            throw new ToolArgumentException("The root node cannot be moved.");
        }
        Map<String, Object> node = find(root, movingId);
        Map<String, Object> newParent = find(root, parentId);
        if (node == null) {
            throw new ToolArgumentException("Node not found. Call get_map and use a node id from that tree.");
        }
        if (newParent == null) {
            throw new ToolArgumentException("Parent node not found. Call get_map and use a node id from that tree.");
        }
        if (find(node, parentId) != null) {
            throw new ToolArgumentException("A node cannot move under itself or one of its descendants.");
        }
        Map<String, Object> oldParent = findParent(root, movingId);
        if (oldParent == null) {
            throw new ToolArgumentException("Node not found. Call get_map and use a node id from that tree.");
        }
        List<Map<String, Object>> oldChildren = children(oldParent);
        oldChildren.removeIf(child -> movingId.equals(String.valueOf(child.get("id"))));
        normalize(oldParent);
        List<Map<String, Object>> newChildren = children(newParent);
        int position = newChildren.size();
        if (args.get("position") != null) {
            position = intArg(args, "position");
            if (position < 0 || position > newChildren.size()) {
                throw new ToolArgumentException(
                        "position must be between 0 and " + newChildren.size() + " for the new parent.");
            }
        }
        newChildren.add(position, node);
        newParent.put("done", false);
        newParent.put("collapsed", false);
        if (parentId.equals(String.valueOf(root.get("id")))) {
            String side = optionalText(args, "side");
            if (side != null) {
                if (!side.equals("left") && !side.equals("right")) {
                    throw new ToolArgumentException("side must be left or right.");
                }
                node.put("side", side);
            }
        } else {
            node.remove("side");
        }
        return save(user, current, root);
    }

    private CallToolResult deleteNode(UserAccount user, Map<String, Object> args) {
        UUID id = mapId(args);
        MapDtos.MapResponse current = maps.get(user, id);
        Map<String, Object> root = tree(current);
        String deletingId = nodeId(args, "nodeId");
        if (deletingId.equals(String.valueOf(root.get("id")))) {
            throw new ToolArgumentException("The root node cannot be deleted. Use delete_map to delete the map.");
        }
        Map<String, Object> parent = findParent(root, deletingId);
        if (parent == null) {
            throw new ToolArgumentException("Node not found. Call get_map and use a node id from that tree.");
        }
        children(parent).removeIf(child -> deletingId.equals(String.valueOf(child.get("id"))));
        normalize(parent);
        return save(user, current, root);
    }

    private CallToolResult deleteMap(UserAccount user, Map<String, Object> args) {
        UUID id = mapId(args);
        maps.delete(user, id);
        return text(Map.of("deleted", true, "mapId", id.toString()));
    }

    private CallToolResult setDone(UserAccount user, Map<String, Object> args) {
        UUID id = mapId(args);
        MapDtos.MapResponse current = maps.get(user, id);
        Map<String, Object> root = tree(current);
        Map<String, Object> node = find(root, nodeId(args, "nodeId"));
        if (node == null) {
            throw new ToolArgumentException("Node not found. Call get_map and use a node id from that tree.");
        }
        if (!children(node).isEmpty()) {
            throw new ToolArgumentException("Only a node without children can be checked.");
        }
        node.put("done", boolArg(args, "done"));
        return save(user, current, root);
    }

    private CallToolResult searchNodes(UserAccount user, Map<String, Object> args) {
        String query = textArg(args, "query").toLowerCase(Locale.ROOT);
        boolean onlyOpen = args.get("onlyOpen") != null && boolArg(args, "onlyOpen");
        List<MapDtos.MapResponse> selected = mapsFor(user, args);
        List<Map<String, Object>> hits = new ArrayList<>();
        for (MapDtos.MapResponse map : selected) {
            walk(tree(map), List.of(), (node, path) -> {
                String text = String.valueOf(node.get("text"));
                if (!text.toLowerCase(Locale.ROOT).contains(query)) {
                    return;
                }
                if (onlyOpen && done(node)) {
                    return;
                }
                hits.add(hit(map, node, path));
            });
        }
        return text(Map.of("hits", hits));
    }

    private CallToolResult setDueDate(UserAccount user, Map<String, Object> args) {
        MapDtos.MapResponse current = maps.get(user, mapId(args));
        Map<String, Object> root = tree(current);
        Map<String, Object> node = requireNode(root, nodeId(args, "nodeId"));
        String due = rawText(args, "due");
        String dueTime = args.containsKey("dueTime") ? rawText(args, "dueTime") : null;
        if (due == null) {
            if (dueTime != null) {
                throw new ToolArgumentException("dueTime requires a due date");
            }
            node.remove("due");
            node.remove("dueTime");
        } else {
            node.put("due", dateArg(due, "due"));
            if (args.containsKey("dueTime")) {
                if (dueTime == null) {
                    node.remove("dueTime");
                } else {
                    node.put("dueTime", timeArg(dueTime));
                }
            }
        }
        return save(user, current, root);
    }

    private CallToolResult setPriority(UserAccount user, Map<String, Object> args) {
        MapDtos.MapResponse current = maps.get(user, mapId(args));
        Map<String, Object> root = tree(current);
        Map<String, Object> node = requireNode(root, nodeId(args, "nodeId"));
        String priority = textArg(args, "priority");
        if ("none".equals(priority)) {
            node.remove("priority");
        } else if (priority.equals("low") || priority.equals("medium") || priority.equals("high")) {
            node.put("priority", priority);
        } else {
            throw new ToolArgumentException("priority must be none, low, medium, or high.");
        }
        return save(user, current, root);
    }

    private CallToolResult setNote(UserAccount user, Map<String, Object> args) {
        MapDtos.MapResponse current = maps.get(user, mapId(args));
        Map<String, Object> root = tree(current);
        Map<String, Object> node = requireNode(root, nodeId(args, "nodeId"));
        String note = rawText(args, "note");
        if (note == null) {
            node.remove("note");
        } else if (note.length() > 2000) {
            throw new ToolArgumentException("note must be at most 2000 characters.");
        } else {
            node.put("note", note);
        }
        return save(user, current, root);
    }

    private CallToolResult listDueTasks(UserAccount user, Map<String, Object> args) {
        String today = optionalText(args, "today");
        if (today == null) {
            today = java.time.LocalDate.now(java.time.ZoneOffset.UTC).toString();
        } else {
            today = dateArg(today, "today");
        }
        String fromArg = optionalText(args, "from");
        String toArg = optionalText(args, "to");
        final String from = fromArg == null ? today : dateArg(fromArg, "from");
        final String to = toArg == null ? java.time.LocalDate.parse(today).plusDays(6).toString() : dateArg(toArg, "to");
        if (from.compareTo(to) > 0) {
            throw new ToolArgumentException("from must be on or before to.");
        }
        boolean onlyOpen = args.get("onlyOpen") == null || boolArg(args, "onlyOpen");
        List<Map<String, Object>> tasks = new ArrayList<>();
        for (MapDtos.MapResponse map : mapsFor(user, args)) {
            walk(tree(map), List.of(), (node, path) -> {
                Object due = node.get("due");
                if (!(due instanceof String date) || date.compareTo(from) < 0 || date.compareTo(to) > 0) {
                    return;
                }
                if (onlyOpen && done(node)) {
                    return;
                }
                tasks.add(hit(map, node, path));
            });
        }
        return text(Map.of("tasks", tasks));
    }

    private CallToolResult setNextAction(UserAccount user, Map<String, Object> args) {
        boolean clear = args.get("clear") != null && boolArg(args, "clear");
        String nodeId = optionalText(args, "nodeId");
        if (!clear && nodeId == null) {
            throw new ToolArgumentException("nodeId is required unless clear is true.");
        }
        try {
            return text(maps.setNextAction(user, mapId(args), nodeId, clear));
        } catch (org.todomaps.map.InvalidMapException ex) {
            throw new ToolArgumentException(ex.getMessage());
        }
    }

    private CallToolResult listNextActions(UserAccount user, Map<String, Object> args) {
        String raw = optionalText(args, "mapId");
        UUID mapId = raw == null ? null : parseMapId(raw);
        return text(Map.of("actions", maps.listNextActions(user, mapId)));
    }

    private CallToolResult capture(UserAccount user, Map<String, Object> args) {
        String text = textArg(args, "text");
        String due = optionalText(args, "due");
        if (due != null) {
            due = dateArg(due, "due");
        }
        return text(maps.capture(user, text, due));
    }

    private CallToolResult listOpenTasks(UserAccount user, Map<String, Object> args) {
        List<Map<String, Object>> tasks = new ArrayList<>();
        for (MapDtos.MapResponse map : mapsFor(user, args)) {
            walk(tree(map), List.of(), (node, path) -> {
                if (children(node).isEmpty() && !Boolean.TRUE.equals(node.get("done"))) {
                    tasks.add(hit(map, node, path));
                }
            });
        }
        return text(Map.of("tasks", tasks));
    }

    private CallToolResult exportMap(UserAccount user, Map<String, Object> args) {
        return text(maps.exportOutline(user, mapId(args), textArg(args, "format")));
    }

    private CallToolResult importMap(UserAccount user, Map<String, Object> args) {
        return text(maps.importOutline(user, textArg(args, "format"), contentArg(args), optionalText(args, "encoding")));
    }

    private CallToolResult listTrash(UserAccount user, Map<String, Object> args) {
        return text(Map.of("items", trash.list(user)));
    }

    private CallToolResult restoreTrash(UserAccount user, Map<String, Object> args) {
        String raw = textArg(args, "trashId");
        UUID trashId;
        try {
            trashId = UUID.fromString(raw);
        } catch (IllegalArgumentException ex) {
            throw new ToolArgumentException("trashId must be an id from list_trash.");
        }
        return text(trash.restore(user, trashId));
    }

    private CallToolResult publish(UserAccount user, Map<String, Object> args) {
        return text(maps.publish(user, mapId(args), properties.publicUrl()));
    }

    private CallToolResult unpublish(UserAccount user, Map<String, Object> args) {
        maps.unpublish(user, mapId(args));
        return text(Map.of("unpublished", true));
    }

    private List<MapDtos.MapResponse> mapsFor(UserAccount user, Map<String, Object> args) {
        String raw = optionalText(args, "mapId");
        if (raw == null) {
            return maps.exportAll(user);
        }
        return List.of(maps.get(user, parseMapId(raw)));
    }

    private CallToolResult save(UserAccount user, MapDtos.MapResponse current, Map<String, Object> root) {
        return text(maps.replaceDocument(user, current.id(), current.title(), write(root)));
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> tree(MapDtos.MapResponse current) {
        return objectMapper.convertValue(current.root(), Map.class);
    }

    private String write(Object root) {
        return objectMapper.writeValueAsString(root);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> find(Map<String, Object> node, String id) {
        if (id.equals(String.valueOf(node.get("id")))) {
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

    private Map<String, Object> findParent(Map<String, Object> node, String id) {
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

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> children(Map<String, Object> node) {
        Object value = node.get("children");
        if (value instanceof List<?> list) {
            return (List<Map<String, Object>>) list;
        }
        List<Map<String, Object>> created = new ArrayList<>();
        node.put("children", created);
        return created;
    }

    private void normalize(Map<String, Object> node) {
        if (children(node).isEmpty()) {
            node.put("done", false);
            node.put("collapsed", false);
        } else {
            node.put("done", false);
        }
    }

    private boolean done(Map<String, Object> node) {
        List<Map<String, Object>> kids = children(node);
        if (kids.isEmpty()) {
            return Boolean.TRUE.equals(node.get("done"));
        }
        for (Map<String, Object> child : kids) {
            if (!done(child)) {
                return false;
            }
        }
        return true;
    }

    private void walk(Map<String, Object> node, List<String> parents, NodeVisitor visitor) {
        List<String> path = new ArrayList<>(parents);
        path.add(String.valueOf(node.get("text")));
        visitor.visit(node, path);
        for (Map<String, Object> child : children(node)) {
            walk(child, path, visitor);
        }
    }

    private Map<String, Object> hit(MapDtos.MapResponse map, Map<String, Object> node, List<String> path) {
        Map<String, Object> hit = new LinkedHashMap<>();
        hit.put("mapId", map.id().toString());
        hit.put("mapTitle", map.title());
        hit.put("nodeId", String.valueOf(node.get("id")));
        hit.put("path", path);
        hit.put("text", String.valueOf(node.get("text")));
        hit.put("done", done(node));
        hit.put("due", node.get("due"));
        hit.put("dueTime", node.get("dueTime"));
        hit.put("priority", node.get("priority"));
        hit.put("note", node.get("note"));
        return hit;
    }

    private Map<String, Object> requireNode(Map<String, Object> root, String id) {
        Map<String, Object> node = find(root, id);
        if (node == null) {
            throw new ToolArgumentException("Node not found. Call get_map and use a node id from that tree.");
        }
        return node;
    }

    private static String rawText(Map<String, Object> args, String name) {
        Object value = args.get(name);
        if (value == null) {
            return null;
        }
        String text = String.valueOf(value).trim();
        return text.isEmpty() ? null : text;
    }

    private static String dateArg(String value, String name) {
        try {
            return org.todomaps.map.NodeFields.requireDate(value);
        } catch (org.todomaps.map.InvalidMapException ex) {
            if (ex.getMessage() != null && ex.getMessage().endsWith("is not a valid date")) {
                throw new ToolArgumentException(ex.getMessage());
            }
            throw new ToolArgumentException(name + " must be YYYY-MM-DD.");
        }
    }

    private static String timeArg(String value) {
        try {
            return org.todomaps.map.NodeFields.requireTime(value);
        } catch (org.todomaps.map.InvalidMapException ex) {
            if (ex.getMessage() != null && ex.getMessage().endsWith("is not a valid time")) {
                throw new ToolArgumentException(ex.getMessage());
            }
            throw new ToolArgumentException("dueTime must be HH:MM.");
        }
    }

    private CallToolResult text(Object value) {
        return CallToolResult.builder()
                .content(List.of(TextContent.builder(objectMapper.writeValueAsString(value)).build()))
                .build();
    }

    private static ToolSpec spec(
            String name, String description, Map<String, Object> schema, ToolHandler handler) {
        return new ToolSpec(Tool.builder(name, schema).description(description).build(), handler);
    }

    private static Map<String, Object> schema(Map<String, Object> properties, List<String> required) {
        Map<String, Object> schema = new LinkedHashMap<>();
        schema.put("type", "object");
        schema.put("properties", properties);
        schema.put("required", required);
        schema.put("additionalProperties", false);
        return schema;
    }

    private static Map<String, Object> prop(String type, String description) {
        return Map.of("type", type, "description", description);
    }

    private static UUID mapId(Map<String, Object> args) {
        return parseMapId(textArg(args, "mapId"));
    }

    private static UUID parseMapId(String raw) {
        try {
            return UUID.fromString(raw);
        } catch (IllegalArgumentException ex) {
            throw new ToolArgumentException("mapId must be a UUID from list_maps or create_map.");
        }
    }

    private static String nodeId(Map<String, Object> args, String name) {
        return textArg(args, name);
    }

    private static String contentArg(Map<String, Object> args) {
        Object value = args.get("content");
        if (value == null) {
            throw new ToolArgumentException("content is required.");
        }
        String text = String.valueOf(value);
        if (text.isBlank()) {
            throw new ToolArgumentException("content is required.");
        }
        if (text.length() > 2_000_000) {
            throw new ToolArgumentException("content is too large.");
        }
        return text;
    }

    private static String textArg(Map<String, Object> args, String name) {
        String value = optionalText(args, name);
        if (value == null) {
            throw new ToolArgumentException(name + " is required.");
        }
        if (value.length() > MAX_TEXT && !"mapId".equals(name) && !"nodeId".equals(name) && !"parentId".equals(name)) {
            throw new ToolArgumentException(name + " must be at most 200 characters.");
        }
        return value;
    }

    private static String optionalText(Map<String, Object> args, String name) {
        Object value = args.get(name);
        if (value == null) {
            return null;
        }
        String text = String.valueOf(value).trim();
        return text.isEmpty() ? null : text;
    }

    private static boolean boolArg(Map<String, Object> args, String name) {
        Object value = args.get(name);
        if (value instanceof Boolean flag) {
            return flag;
        }
        if (value instanceof String text && ("true".equalsIgnoreCase(text) || "false".equalsIgnoreCase(text))) {
            return Boolean.parseBoolean(text);
        }
        throw new ToolArgumentException(name + " must be true or false.");
    }

    private static int intArg(Map<String, Object> args, String name) {
        Object value = args.get(name);
        if (value instanceof Number number) {
            return number.intValue();
        }
        if (value instanceof String text) {
            try {
                return Integer.parseInt(text.trim());
            } catch (NumberFormatException ex) {
                throw new ToolArgumentException(name + " must be an integer.");
            }
        }
        throw new ToolArgumentException(name + " must be an integer.");
    }

    public record ToolSpec(Tool tool, ToolHandler handler) {}

    @FunctionalInterface
    public interface ToolHandler {
        CallToolResult call(UserAccount user, Map<String, Object> arguments);
    }

    @FunctionalInterface
    private interface NodeVisitor {
        void visit(Map<String, Object> node, List<String> path);
    }
}
