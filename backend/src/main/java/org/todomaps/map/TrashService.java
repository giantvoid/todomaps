package org.todomaps.map;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.todomaps.account.UserAccount;
import org.todomaps.entitlement.EntitlementService;
import org.todomaps.entitlement.Feature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Service
public class TrashService {

    public static final Duration RETENTION = Duration.ofDays(30);

    private final TrashRepository items;
    private final MapRepository maps;
    private final EntitlementService entitlements;
    private final ObjectMapper objectMapper;

    public TrashService(
            TrashRepository items, MapRepository maps, EntitlementService entitlements, ObjectMapper objectMapper) {
        this.items = items;
        this.maps = maps;
        this.entitlements = entitlements;
        this.objectMapper = objectMapper;
    }

    @Transactional
    public void rememberRemovedNodes(UUID userId, UUID mapId, String previousJson, String nextJson, Instant now) {
        JsonNode previous = objectMapper.readTree(previousJson);
        JsonNode next = objectMapper.readTree(nextJson);
        Set<String> remaining = new HashSet<>();
        collectIds(next, remaining);
        rememberMissing(userId, mapId, previous, null, 0, remaining, now);
    }

    private void forgetNode(UUID userId, UUID mapId, String nodeId) {
        for (TrashItem existing : items.findByUserIdAndMapId(userId, mapId)) {
            if (nodeId.equals(objectMapper.readTree(existing.getNode()).path("id").asString())) {
                items.delete(existing);
            }
        }
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> list(UserAccount user) {
        entitlements.require(user, Feature.MAPS);
        Instant cutoff = Instant.now().minus(RETENTION);
        List<Map<String, Object>> listed = new ArrayList<>();
        for (MapDocument map : maps.findByUserIdAndDeletedAtIsNotNullOrderByDeletedAtDesc(user.getId())) {
            if (map.getDeletedAt() == null || !map.getDeletedAt().isAfter(cutoff)) {
                continue;
            }
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", map.getId().toString());
            item.put("kind", "map");
            item.put("mapId", map.getId().toString());
            item.put("title", map.getTitle());
            item.put("deletedAt", map.getDeletedAt().toString());
            item.put("expiresAt", map.getDeletedAt().plus(RETENTION).toString());
            listed.add(item);
        }
        Set<String> listedNodes = new HashSet<>();
        for (TrashItem item : items.findByUserIdAndDeletedAtAfterOrderByDeletedAtDesc(user.getId(), cutoff)) {
            MapDocument map = maps.findByIdAndUserId(item.getMapId(), user.getId()).orElse(null);
            if (map == null) {
                continue;
            }
            if (map.getDeletedAt() != null && !map.getDeletedAt().isAfter(cutoff)) {
                continue;
            }
            JsonNode node = objectMapper.readTree(item.getNode());
            String nodeId = node.path("id").asString();
            if (!listedNodes.add(item.getMapId() + ":" + nodeId)) {
                continue;
            }
            if (containsId(objectMapper.readTree(map.getDocument()), nodeId)) {
                continue;
            }
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("id", item.getId().toString());
            row.put("kind", "node");
            row.put("mapId", item.getMapId().toString());
            row.put("mapTitle", map.getTitle());
            row.put("parentId", item.getParentId());
            row.put("title", node.path("text").asString());
            row.put("deletedAt", item.getDeletedAt().toString());
            row.put("expiresAt", item.getDeletedAt().plus(RETENTION).toString());
            row.put("mapTrashed", map.getDeletedAt() != null);
            listed.add(row);
        }
        return listed;
    }

    @Transactional
    public Map<String, Object> restore(UserAccount user, UUID trashId) {
        entitlements.require(user, Feature.SYNC);
        Instant cutoff = Instant.now().minus(RETENTION);
        MapDocument trashedMap = maps.findByIdAndUserId(trashId, user.getId()).orElse(null);
        if (trashedMap != null && trashedMap.getDeletedAt() != null) {
            if (!trashedMap.getDeletedAt().isAfter(cutoff)) {
                throw new MapNotFoundException(trashId);
            }
            entitlements.requireMapSlot(user, maps.countByUserIdAndDeletedAtIsNull(user.getId()));
            trashedMap.restoreFromTrash(Instant.now());
            return Map.of("restored", true, "kind", "map", "mapId", trashedMap.getId().toString());
        }
        TrashItem item = items.findByIdAndUserId(trashId, user.getId()).orElseThrow(() -> new MapNotFoundException(trashId));
        if (!item.getDeletedAt().isAfter(cutoff)) {
            throw new MapNotFoundException(trashId);
        }
        MapDocument map = maps.findByIdAndUserId(item.getMapId(), user.getId())
                .orElseThrow(() -> new MapNotFoundException(item.getMapId()));
        if (map.getDeletedAt() != null) {
            throw new TrashRestoreException("Restore the map before restoring this node.");
        }
        JsonNode node = objectMapper.readTree(item.getNode());
        @SuppressWarnings("unchecked")
        Map<String, Object> root = objectMapper.convertValue(objectMapper.readTree(map.getDocument()), Map.class);
        if (!containsId(objectMapper.valueToTree(root), node.path("id").asString())) {
            insert(root, item.getParentId(), item.getPosition(), objectMapper.convertValue(node, Map.class));
            map.replace(map.getTitle(), map.getTheme(), map.isHideDone(), objectMapper.writeValueAsString(root), Instant.now());
        }
        items.delete(item);
        return Map.of("restored", true, "kind", "node", "mapId", map.getId().toString(), "nodeId", node.path("id").asString());
    }

    @Transactional
    public int purge(Instant now) {
        Instant cutoff = now.minus(RETENTION);
        items.deleteByDeletedAtBefore(cutoff);
        List<MapDocument> expired = maps.findByDeletedAtBefore(cutoff);
        for (MapDocument map : expired) {
            items.deleteByMapId(map.getId());
        }
        maps.deleteAll(expired);
        return expired.size();
    }

    private void rememberMissing(
            UUID userId,
            UUID mapId,
            JsonNode node,
            String parentId,
            int position,
            Set<String> remaining,
            Instant now) {
        String id = node.path("id").asString();
        if (!id.isBlank() && !remaining.contains(id)) {
            forgetNode(userId, mapId, id);
            items.save(new TrashItem(
                    UUID.randomUUID(),
                    userId,
                    mapId,
                    parentId,
                    position,
                    objectMapper.writeValueAsString(node),
                    now));
            return;
        }
        JsonNode children = node.get("children");
        if (children == null || !children.isArray()) {
            return;
        }
        int index = 0;
        for (JsonNode child : children) {
            rememberMissing(userId, mapId, child, id, index, remaining, now);
            index += 1;
        }
    }

    private void collectIds(JsonNode node, Set<String> ids) {
        String id = node.path("id").asString();
        if (!id.isBlank()) {
            ids.add(id);
        }
        JsonNode children = node.get("children");
        if (children != null && children.isArray()) {
            for (JsonNode child : children) {
                collectIds(child, ids);
            }
        }
    }

    private boolean containsId(JsonNode node, String id) {
        if (id.equals(node.path("id").asString())) {
            return true;
        }
        JsonNode children = node.get("children");
        if (children != null && children.isArray()) {
            for (JsonNode child : children) {
                if (containsId(child, id)) {
                    return true;
                }
            }
        }
        return false;
    }

    @SuppressWarnings("unchecked")
    private void insert(Map<String, Object> root, String parentId, int position, Map<String, Object> node) {
        Map<String, Object> parent = parentId == null ? root : find(root, parentId);
        if (parent == null) {
            parent = root;
        }
        List<Map<String, Object>> children = (List<Map<String, Object>>) parent.computeIfAbsent("children", key -> new ArrayList<>());
        int index = Math.max(0, Math.min(position, children.size()));
        children.add(index, node);
        parent.put("done", false);
        parent.put("collapsed", false);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> find(Map<String, Object> node, String id) {
        if (id.equals(String.valueOf(node.get("id")))) {
            return node;
        }
        Object children = node.get("children");
        if (children instanceof List<?> list) {
            for (Object child : list) {
                if (child instanceof Map<?, ?> childMap) {
                    Map<String, Object> found = find((Map<String, Object>) childMap, id);
                    if (found != null) {
                        return found;
                    }
                }
            }
        }
        return null;
    }
}
