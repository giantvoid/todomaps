package org.todomaps.map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class MapTemplatesTest {

    @Test
    void buildsGermanAndEnglishTrees() {
        MapTemplates.TemplateMap german = MapTemplates.create("umzug", null);
        MapTemplates.TemplateMap english = MapTemplates.create("move", null);
        assertEquals("Umzug", german.title());
        assertEquals("Move", english.title());
        assertEquals("Vorbereitung", firstChild(german.root()));
        assertEquals("Preparation", firstChild(english.root()));
        assertEquals("Weekly planning", MapTemplates.create("wochenplanung", "en").title());
        assertEquals("Akquise", MapTemplates.create("acquisition", "de").title());
        assertTrue(MapTemplates.known("projekt"));
        assertThrows(IllegalArgumentException.class, () -> MapTemplates.create("unknown", "de"));
        assertThrows(IllegalArgumentException.class, () -> MapTemplates.create("projekt", "fr"));
    }

    @SuppressWarnings("unchecked")
    private static String firstChild(Map<String, Object> root) {
        List<Map<String, Object>> children = (List<Map<String, Object>>) root.get("children");
        return String.valueOf(children.get(0).get("text"));
    }
}
