package org.todomaps.map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

class MapExchangeTest {

    private final MapExchange exchange = new MapExchange(new ObjectMapper());

    @Test
    void markdownAndOpmlRoundTripTaskFields() {
        Map<String, Object> ship = Map.of(
                "id", "ship",
                "text", "Ship",
                "done", false,
                "collapsed", false,
                "due", "2026-12-31",
                "dueTime", "09:30",
                "priority", "high",
                "note", "Bring the contract",
                "children", List.of());
        Map<String, Object> root = Map.of(
                "id", "root",
                "text", "Launch",
                "done", false,
                "collapsed", false,
                "children", List.of(ship));
        MapDtos.MapResponse map = new MapDtos.MapResponse(
                UUID.randomUUID(), "Launch", "light", false, 1, root, Instant.now(), Instant.now(), null);

        String markdown = String.valueOf(exchange.exportMap(map, "markdown").get("content"));
        MapExchange.Imported fromMarkdown = exchange.importMap("markdown", markdown, null);
        @SuppressWarnings("unchecked")
        Map<String, Object> markdownShip = ((List<Map<String, Object>>) fromMarkdown.root().get("children")).get(0);
        assertEquals("Ship", markdownShip.get("text"));
        assertEquals("2026-12-31", markdownShip.get("due"));
        assertEquals("high", markdownShip.get("priority"));
        assertEquals("Bring the contract", markdownShip.get("note"));

        String opml = String.valueOf(exchange.exportMap(map, "opml").get("content"));
        MapExchange.Imported fromOpml = exchange.importMap("opml", opml, null);
        @SuppressWarnings("unchecked")
        Map<String, Object> opmlShip = ((List<Map<String, Object>>) fromOpml.root().get("children")).get(0);
        assertEquals("Launch", fromOpml.title());
        assertEquals("09:30", opmlShip.get("dueTime"));
        assertTrue(String.valueOf(exchange.exportMap(map, "json").get("content")).contains("todomaps"));
    }
}
