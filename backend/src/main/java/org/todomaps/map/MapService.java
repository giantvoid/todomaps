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

    public MapService(MapRepository maps, EntitlementService entitlements, ObjectMapper objectMapper) {
        this.maps = maps;
        this.entitlements = entitlements;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public List<MapDtos.MapSummary> list(UserAccount user) {
        entitlements.require(user, Feature.MAPS);
        return maps.findByUserIdOrderByUpdatedAtDesc(user.getId()).stream()
                .map(map -> new MapDtos.MapSummary(map.getId(), map.getTitle(), map.getTheme(), map.getVersion(), map.getUpdatedAt()))
                .toList();
    }

    @Transactional(readOnly = true)
    public MapDtos.MapResponse get(UserAccount user, UUID id) {
        entitlements.require(user, Feature.MAPS);
        return toResponse(requireOwned(user, id));
    }

    @Transactional
    public MapDtos.MapResponse create(UserAccount user, MapDtos.MapWriteRequest request) {
        entitlements.require(user, Feature.SYNC);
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
        map.replace(request.title().trim(), request.theme(), request.hideDone(), writeRoot(request.root()), Instant.now());
        return toResponse(map);
    }

    @Transactional
    public void delete(UserAccount user, UUID id) {
        entitlements.require(user, Feature.MAPS);
        MapDocument map = requireOwned(user, id);
        maps.delete(map);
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
        return maps.findByUserIdOrderByUpdatedAtDesc(user.getId()).stream().map(this::toResponse).toList();
    }

    @Transactional(readOnly = true)
    public List<MapDtos.MapResponse> exportAll(UserAccount user) {
        return maps.findByUserIdOrderByUpdatedAtDesc(user.getId()).stream().map(this::toResponse).toList();
    }

    private MapDocument requireOwned(UserAccount user, UUID id) {
        return maps.findByIdAndUserId(id, user.getId()).orElseThrow(() -> new MapNotFoundException(id));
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
                map.getUpdatedAt());
    }

    private String writeRoot(Object root) {
        return objectMapper.writeValueAsString(root);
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
