package org.todomaps.map;

import java.time.Instant;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class TrashPurgeJob {

    private final TrashService trash;

    public TrashPurgeJob(TrashService trash) {
        this.trash = trash;
    }

    @Scheduled(cron = "0 15 3 * * *")
    public void purgeExpiredTrash() {
        trash.purge(Instant.now());
    }
}
