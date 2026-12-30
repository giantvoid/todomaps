package org.todomaps.map;

public class MapConflictException extends RuntimeException {
    private final MapDtos.MapResponse server;

    public MapConflictException(MapDtos.MapResponse server) {
        super("This map changed on another device. Choose which version to keep.");
        this.server = server;
    }

    public MapDtos.MapResponse getServer() {
        return server;
    }
}
