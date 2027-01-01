package org.todomaps.calendar;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

class IcsCalendarTest {

    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    void rendersOpenDueTasksInBerlinTimeAndSkipsTheRest() throws Exception {
        var root = mapper.readTree("""
                {"id":"root","text":"Inbox","done":false,"children":[
                  {"id":"group","text":"Work","done":false,"due":"2026-12-01","children":[
                    {"id":"timed","text":"Call, client","done":false,"due":"2026-01-15","dueTime":"09:30","children":[]},
                    {"id":"summer","text":"Review","done":false,"due":"2026-07-15","dueTime":"09:30","children":[]},
                    {"id":"day","text":"File taxes","done":false,"due":"2026-12-31","children":[]},
                    {"id":"done","text":"Already done","done":true,"due":"2026-12-02","children":[]},
                    {"id":"open","text":"No date","done":false,"children":[]}
                  ]}
                ]}
                """);
        String ics = IcsCalendar.render(
                List.of(new IcsCalendar.SourceMap("11111111-1111-1111-1111-111111111111", "Inbox", root)),
                "https://todomaps.org",
                Instant.parse("2026-01-01T00:00:00Z"))
                .replace("\r\n ", "");

        assertTrue(ics.contains("BEGIN:VCALENDAR\r\n"));
        assertTrue(ics.contains("UID:11111111-1111-1111-1111-111111111111-timed@todomaps.org"));
        assertTrue(ics.contains("DTSTART:20260115T083000Z"));
        assertTrue(ics.contains("DTEND:20260115T090000Z"));
        assertTrue(ics.contains("DTSTART:20260715T073000Z"));
        assertTrue(ics.contains("DTEND:20260715T080000Z"));
        assertTrue(ics.contains("DTSTART;VALUE=DATE:20261231"));
        assertTrue(ics.contains("DTEND;VALUE=DATE:20270101"));
        assertTrue(ics.contains("SUMMARY:Call\\, client"));
        assertTrue(ics.contains("DESCRIPTION:Inbox / Work / Call\\, client\\nhttps://todomaps.org/app?map=11111111-1111-1111-1111-111111111111&node=timed"));
        assertTrue(ics.contains("URL:https://todomaps.org/app?map=11111111-1111-1111-1111-111111111111&node=timed"));
        assertFalse(ics.contains("Already done"));
        assertFalse(ics.contains("No date"));
        assertFalse(ics.contains("node=group"));
        assertTrue(ics.endsWith("END:VCALENDAR\r\n"));
    }

    @Test
    void foldsLongLines() {
        StringBuilder out = new StringBuilder();
        IcsCalendar.line(out, "SUMMARY:" + "a".repeat(80));
        String folded = out.toString();
        assertTrue(folded.startsWith("SUMMARY:"));
        assertTrue(folded.contains("\r\n "));
        for (String line : folded.split("\r\n")) {
            assertTrue(line.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 75, line);
        }
    }
}
