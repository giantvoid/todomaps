package org.todomaps.web;

import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.todomaps.auth.CurrentUser;
import org.todomaps.config.TodomapsProperties;
import org.todomaps.map.MapDtos;
import org.todomaps.map.MapService;

@RestController
@RequestMapping("/api/maps")
public class MapController {

    private final MapService maps;
    private final CurrentUser currentUser;
    private final TodomapsProperties properties;

    public MapController(MapService maps, CurrentUser currentUser, TodomapsProperties properties) {
        this.maps = maps;
        this.currentUser = currentUser;
        this.properties = properties;
    }

    @GetMapping
    public List<MapDtos.MapSummary> list() {
        return maps.list(currentUser.require());
    }

    @GetMapping("/next-actions")
    public java.util.Map<String, Object> nextActions(@RequestParam(required = false) UUID mapId) {
        return java.util.Map.of("actions", maps.listNextActions(currentUser.require(), mapId));
    }

    @GetMapping("/{id}")
    public MapDtos.MapResponse get(@PathVariable UUID id) {
        return maps.get(currentUser.require(), id);
    }

    @PutMapping("/{id}/next-action")
    public MapDtos.MapResponse setNextAction(@PathVariable UUID id, @RequestBody NextActionRequest request) {
        return maps.setNextAction(
                currentUser.require(), id, request.nodeId(), Boolean.TRUE.equals(request.clear()));
    }

    public record NextActionRequest(String nodeId, Boolean clear) {
    }

    @GetMapping("/{id}/export")
    public java.util.Map<String, Object> export(@PathVariable UUID id, @RequestParam String format) {
        return maps.exportOutline(currentUser.require(), id, format);
    }

    @PostMapping("/import-outline")
    @ResponseStatus(HttpStatus.CREATED)
    public MapDtos.MapResponse importOutline(@RequestBody OutlineImport request) {
        return maps.importOutline(currentUser.require(), request.format(), request.content(), request.encoding());
    }

    public record OutlineImport(String format, String content, String encoding) {
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public MapDtos.MapResponse create(@Valid @RequestBody MapDtos.MapWriteRequest request) {
        return maps.create(currentUser.require(), request);
    }

    @PutMapping("/{id}")
    public MapDtos.MapResponse update(@PathVariable UUID id, @Valid @RequestBody MapDtos.MapWriteRequest request) {
        return maps.update(currentUser.require(), id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable UUID id) {
        maps.delete(currentUser.require(), id);
    }

    @PostMapping("/import")
    public List<MapDtos.MapResponse> importMaps(@Valid @RequestBody MapDtos.ImportRequest request) {
        return maps.importMaps(currentUser.require(), request);
    }

    @PostMapping("/{id}/publish")
    public MapDtos.PublishResponse publish(@PathVariable UUID id) {
        return maps.publish(currentUser.require(), id, properties.publicUrl());
    }

    @DeleteMapping("/{id}/publish")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unpublish(@PathVariable UUID id) {
        maps.unpublish(currentUser.require(), id);
    }
}
