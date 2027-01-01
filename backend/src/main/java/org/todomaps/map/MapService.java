package org.todomaps.map;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.todomaps.account.UserAccount;
import org.todomaps.entitlement.EntitlementService;
import org.todomaps.entitlement.Feature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Service
public class MapService {

    private final MapRepository maps;
    private final EntitlementService entitlements;
    private final ObjectMapper objectMapper;
    private final TrashService trash;
    private final MapExchange exchange;

    public MapService(
            MapRepository maps,
            EntitlementService entitlements,
            ObjectMapper objectMapper,
            TrashService trash,
            MapExchange exchange) {
        this.maps = maps;
        this.entitlements = entitlements;
        this.objectMapper = objectMapper;
        this.trash = trash;
        this.exchange = exchange;
    }

    @Transactional(readOnly = true)
    public java.util.Map<String, Object> exportOutline(UserAccount user, UUID id, String format) {
        entitlements.require(user, Feature.MAPS);
        return exchange.exportMap(get(user, id), format);
    }

    @Transactional
    public MapDtos.MapResponse importOutline(UserAccount user, String format, String content, String encoding) {
        entitlements.require(user, Feature.SYNC);
        entitlements.requireMapSlot(user, maps.countByUserIdAndDeletedAtIsNull(user.getId()));
        MapExchange.Imported imported = exchange.importMap(format, content, encoding);
        Instant now = Instant.now();
        MapDocument created = maps.save(new MapDocument(
                UUID.randomUUID(),
                user.getId(),
                imported.title(),
                "light",
                false,
                1,
                writeRoot(imported.root()),
                now,
                now));
        return toResponse(created);
    }

    @Transactional(readOnly = true)
    public List<MapDtos.MapSummary> list(UserAccount user) {
        entitlements.require(user, Feature.MAPS);
        return maps.findByUserIdAndDeletedAtIsNullOrderByUpdatedAtDesc(user.getId()).stream()
                .map(map -> new MapDtos.MapSummary(
                        map.getId(),
                        map.getTitle(),
                        map.getTheme(),
                        map.getVersion(),
                        map.getUpdatedAt(),
                        map.getPublishSlug()))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<java.util.Map<String, Object>> listNextActions(UserAccount user, UUID mapId) {
        entitlements.require(user, Feature.MAPS);
        List<java.util.Map<String, Object>> actions = new java.util.ArrayList<>();
        if (mapId == null) {
            for (MapDtos.MapSummary summary : list(user)) {
                actions.addAll(NextActions.list(mutable(get(user, summary.id()))));
            }
        } else {
            actions.addAll(NextActions.list(mutable(get(user, mapId))));
        }
        return actions;
    }

    @Transactional
    public MapDtos.MapResponse setNextAction(UserAccount user, UUID id, String nodeId, boolean clear) {
        entitlements.require(user, Feature.SYNC);
        MapDtos.MapResponse current = get(user, id);
        MapDtos.MapResponse mutable = mutable(current);
        @SuppressWarnings("unchecked")
        java.util.Map<String, Object> root = (java.util.Map<String, Object>) mutable.root();
        NextActions.set(root, nodeId, clear);
        return replaceDocument(user, id, current.title(), writeRoot(root));
    }

    private MapDtos.MapResponse mutable(MapDtos.MapResponse map) {
        return new MapDtos.MapResponse(
                map.id(),
                map.title(),
                map.theme(),
                map.hideDone(),
                map.version(),
                objectMapper.convertValue(map.root(), java.util.Map.class),
                map.createdAt(),
                map.updatedAt(),
                map.publishSlug());
    }

    @Transactional(readOnly = true)
    public MapDtos.MapResponse get(UserAccount user, UUID id) {
        entitlements.require(user, Feature.MAPS);
        return toResponse(requireOwned(user, id));
    }

    @Transactional
    public java.util.Map<String, Object> capture(UserAccount user, String text, String due) {
        entitlements.require(user, Feature.SYNC);
        String trimmed = text == null ? "" : text.trim();
        if (trimmed.isEmpty() || trimmed.length() > 200) {
            throw new InvalidMapException("text must be 1 to 200 characters");
        }
        String dueDate = due == null || due.isBlank() ? null : NodeFields.requireDate(due.trim());
        MapDocument inbox = findInbox(user);
        Instant now = Instant.now();
        if (inbox == null) {
            java.util.Map<String, Object> root = new java.util.LinkedHashMap<>();
            root.put("id", "root");
            root.put("text", "Inbox");
            root.put("done", false);
            root.put("collapsed", false);
            root.put("inbox", true);
            root.put("children", new java.util.ArrayList<>());
            inbox = maps.save(new MapDocument(
                    UUID.randomUUID(),
                    user.getId(),
                    "Inbox",
                    "light",
                    false,
                    1,
                    writeRoot(root),
                    now,
                    now));
        }
        @SuppressWarnings("unchecked")
        java.util.Map<String, Object> root = objectMapper.convertValue(readRoot(inbox.getDocument()), java.util.Map.class);
        root.put("inbox", true);
        @SuppressWarnings("unchecked")
        java.util.List<java.util.Map<String, Object>> children =
                (java.util.List<java.util.Map<String, Object>>) root.computeIfAbsent("children", key -> new java.util.ArrayList<>());
        java.util.Map<String, Object> task = new java.util.LinkedHashMap<>();
        String nodeId = UUID.randomUUID().toString();
        task.put("id", nodeId);
        task.put("text", trimmed);
        task.put("done", false);
        task.put("collapsed", false);
        task.put("children", new java.util.ArrayList<>());
        if (dueDate != null) {
            task.put("due", dueDate);
        }
        children.add(task);
        inbox.replace("Inbox", inbox.getTheme(), inbox.isHideDone(), writeRoot(root), now);
        java.util.Map<String, Object> result = new java.util.LinkedHashMap<>();
        result.put("mapId", inbox.getId().toString());
        result.put("nodeId", nodeId);
        result.put("text", trimmed);
        result.put("due", dueDate);
        return result;
    }

    private MapDocument findInbox(UserAccount user) {
        for (MapDocument map : maps.findByUserIdAndDeletedAtIsNullOrderByUpdatedAtDesc(user.getId())) {
            JsonNode root = readRoot(map.getDocument());
            if (root.path("inbox").asBoolean(false)) {
                return map;
            }
        }
        return null;
    }

    @Transactional
    public MapDtos.MapResponse create(UserAccount user, MapDtos.MapWriteRequest request) {
        entitlements.require(user, Feature.SYNC);
        entitlements.requireMapSlot(user, maps.countByUserIdAndDeletedAtIsNull(user.getId()));
        Instant now = Instant.now();
        MapDocument created = maps.save(new MapDocument(
                UUID.randomUUID(),
                user.getId(),
                request.title().trim(),
                request.theme(),
                request.hideDone(),
                1,
                writeRoot(request.root()),
                request.createdAt() == null ? now : request.createdAt(),
                now));
        return toResponse(created);
    }

    @Transactional
    public MapDtos.MapResponse update(UserAccount user, UUID id, MapDtos.MapWriteRequest request) {
        entitlements.require(user, Feature.SYNC);
        MapDocument map = requireOwned(user, id);
        if (request.version() == null || request.version() != map.getVersion()) {
            throw new MapConflictException(toResponse(map));
        }
        String previous = map.getDocument();
        String next = writeRoot(request.root());
        trash.rememberRemovedNodes(user.getId(), map.getId(), previous, next, Instant.now());
        map.replace(request.title().trim(), request.theme(), request.hideDone(), next, Instant.now());
        return toResponse(map);
    }

    @Transactional
    public void delete(UserAccount user, UUID id) {
        entitlements.require(user, Feature.MAPS);
        MapDocument map = requireOwned(user, id);
        map.moveToTrash(Instant.now());
    }

    @Transactional
    public List<MapDtos.MapResponse> importMaps(UserAccount user, MapDtos.ImportRequest request) {
        entitlements.require(user, Feature.SYNC);
        Instant now = Instant.now();
        for (MapDtos.ImportedMap imported : request.maps()) {
            UUID id = parseId(imported.id());
            if (maps.findById(id).isPresent()) {
                continue;
            }
            entitlements.requireMapSlot(user, maps.countByUserIdAndDeletedAtIsNull(user.getId()));
            maps.save(new MapDocument(
                    id,
                    user.getId(),
                    imported.title().trim(),
                    imported.theme() == null || imported.theme().isBlank() ? "light" : imported.theme(),
                    imported.hideDone(),
                    1,
                    writeRoot(imported.root()),
                    imported.createdAt() == null ? now : imported.createdAt(),
                    imported.updatedAt() == null ? now : imported.updatedAt()));
        }
        return maps.findByUserIdAndDeletedAtIsNullOrderByUpdatedAtDesc(user.getId()).stream().map(this::toResponse).toList();
    }

    @Transactional(readOnly = true)
    public List<MapDtos.MapResponse> exportAll(UserAccount user) {
        return maps.findByUserIdAndDeletedAtIsNullOrderByUpdatedAtDesc(user.getId()).stream().map(this::toResponse).toList();
    }

    @Transactional
    public MapDtos.PublishResponse publish(UserAccount user, UUID id, String publicUrl) {
        entitlements.require(user, Feature.PUBLISH);
        MapDocument map = requireOwned(user, id);
        Instant now = Instant.now();
        if (map.getPublishSlug() == null) {
            map.publish(newSlug(), now);
            map.bump(now);
        }
        return new MapDtos.PublishResponse(map.getPublishSlug(), publicUrl + "/p/" + map.getPublishSlug(), map.getPublishedAt());
    }

    @Transactional
    public void unpublish(UserAccount user, UUID id) {
        entitlements.require(user, Feature.PUBLISH);
        MapDocument map = requireOwned(user, id);
        if (map.getPublishSlug() != null) {
            map.unpublish();
            map.bump(Instant.now());
        }
    }

    @Transactional(readOnly = true)
    public MapDtos.PublicMapResponse getPublished(String slug) {
        MapDocument map = maps.findByPublishSlug(slug).orElseThrow(() -> new MapNotFoundException(null));
        return new MapDtos.PublicMapResponse(
                map.getPublishSlug(),
                map.getTitle(),
                map.getTheme(),
                map.isHideDone(),
                map.getVersion(),
                readRoot(map.getDocument()),
                map.getUpdatedAt());
    }

    @Transactional
    public MapDtos.MapResponse replaceDocument(UserAccount user, UUID id, String title, String documentJson) {
        entitlements.require(user, Feature.SYNC);
        MapDocument map = requireOwned(user, id);
        Object root = NodeFields.sanitizeRoot(objectMapper.readTree(documentJson), objectMapper);
        String next = objectMapper.writeValueAsString(root);
        trash.rememberRemovedNodes(user.getId(), map.getId(), map.getDocument(), next, Instant.now());
        map.replace(title, map.getTheme(), map.isHideDone(), next, Instant.now());
        return toResponse(map);
    }

    private MapDocument requireOwned(UserAccount user, UUID id) {
        return maps.findByIdAndUserIdAndDeletedAtIsNull(id, user.getId()).orElseThrow(() -> new MapNotFoundException(id));
    }

    private MapDtos.MapResponse toResponse(MapDocument map) {
        return new MapDtos.MapResponse(
                map.getId(),
                map.getTitle(),
                map.getTheme(),
                map.isHideDone(),
                map.getVersion(),
                readRoot(map.getDocument()),
                map.getCreatedAt(),
                map.getUpdatedAt(),
                map.getPublishSlug());
    }

    private String newSlug() {
        final String alphabet = "abcdefghijkmnopqrstuvwxyz23456789";
        java.security.SecureRandom random = new java.security.SecureRandom();
        for (int attempt = 0; attempt < 8; attempt++) {
            StringBuilder slug = new StringBuilder(12);
            for (int i = 0; i < 12; i++) {
                slug.append(alphabet.charAt(random.nextInt(alphabet.length())));
            }
            if (maps.findByPublishSlug(slug.toString()).isEmpty()) {
                return slug.toString();
            }
        }
        throw new IllegalStateException("Could not allocate a publish slug");
    }

    private String writeRoot(Object root) {
        return objectMapper.writeValueAsString(NodeFields.sanitizeRoot(root, objectMapper));
    }

    private JsonNode readRoot(String document) {
        return objectMapper.readTree(document);
    }

    static UUID parseId(String raw) {
        if (raw == null || raw.isBlank()) {
            return UUID.randomUUID();
        }
        try {
            return UUID.fromString(raw);
        } catch (IllegalArgumentException ex) {
            return UUID.nameUUIDFromBytes(raw.getBytes());
        }
    }
}
