package org.todomaps.map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

class NodeFieldsTest {

    @Test
    void rejectsTimeWithoutDateAndImpossibleDatesAndTimes() {
        Map<String, Object> timeOnly = new LinkedHashMap<>();
        timeOnly.put("due", "");
        timeOnly.put("dueTime", "10:00");
        InvalidMapException missingDate = assertThrows(InvalidMapException.class, () -> NodeFields.sanitize(timeOnly));
        assertEquals("dueTime requires a due date", missingDate.getMessage());

        InvalidMapException badDate = assertThrows(InvalidMapException.class, () -> NodeFields.requireDate("2027-02-30"));
        assertEquals("2027-02-30 is not a valid date", badDate.getMessage());

        InvalidMapException badFormat = assertThrows(InvalidMapException.class, () -> NodeFields.requireDate("31-12-2026"));
        assertEquals("due must be YYYY-MM-DD", badFormat.getMessage());

        InvalidMapException badTime = assertThrows(InvalidMapException.class, () -> NodeFields.requireTime("25:00"));
        assertEquals("25:00 is not a valid time", badTime.getMessage());

        InvalidMapException badTimeFormat = assertThrows(InvalidMapException.class, () -> NodeFields.requireTime("9:30"));
        assertEquals("dueTime must be HH:MM", badTimeFormat.getMessage());

        assertEquals("2024-02-29", NodeFields.requireDate("2024-02-29"));
        assertEquals("09:30", NodeFields.requireTime("09:30"));
    }
}
