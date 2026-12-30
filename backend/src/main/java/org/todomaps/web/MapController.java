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
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.todomaps.auth.CurrentUser;
import org.todomaps.map.MapDtos;
import org.todomaps.map.MapService;

@RestController
@RequestMapping("/api/maps")
public class MapController {

    private final MapService maps;
    private final CurrentUser currentUser;

    public MapController(MapService maps, CurrentUser currentUser) {
        this.maps = maps;
        this.currentUser = currentUser;
    }

    @GetMapping
    public List<MapDtos.MapSummary> list() {
        return maps.list(currentUser.require());
    }

    @GetMapping("/{id}")
    public MapDtos.MapResponse get(@PathVariable UUID id) {
        return maps.get(currentUser.require(), id);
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
}
