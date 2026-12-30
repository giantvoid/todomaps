package org.todomaps.map;

import java.util.UUID;

public class MapNotFoundException extends RuntimeException {
    public MapNotFoundException(UUID id) {
        super(id == null ? "Map not found" : "Map not found: " + id);
    }
}
