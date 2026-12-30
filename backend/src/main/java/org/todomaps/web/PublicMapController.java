package org.todomaps.web;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.todomaps.map.MapDtos;
import org.todomaps.map.MapService;

@RestController
@RequestMapping("/api/public/maps")
public class PublicMapController {

    private final MapService maps;

    public PublicMapController(MapService maps) {
        this.maps = maps;
    }

    @GetMapping("/{slug}")
    public MapDtos.PublicMapResponse get(@PathVariable String slug) {
        return maps.getPublished(slug);
    }
}
