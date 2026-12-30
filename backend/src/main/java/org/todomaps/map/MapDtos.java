package org.todomaps.map;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class MapDtos {

    private MapDtos() {
    }

    public record MapSummary(UUID id, String title, String theme, long version, Instant updatedAt) {
    }

    public record MapResponse(
            UUID id,
            String title,
            String theme,
            boolean hideDone,
            long version,
            Object root,
            Instant createdAt,
            Instant updatedAt) {
    }

    public record MapWriteRequest(
            Long version,
            @NotBlank String title,
            @NotBlank String theme,
            boolean hideDone,
            @NotNull Object root,
            Instant createdAt,
            Instant updatedAt) {
    }

    public record ImportRequest(@NotNull List<ImportedMap> maps) {
    }

    public record ImportedMap(
            String id,
            @NotBlank String title,
            String theme,
            boolean hideDone,
            @NotNull Object root,
            Instant createdAt,
            Instant updatedAt) {
    }

    public record ConflictResponse(String message, MapResponse server) {
    }
}
