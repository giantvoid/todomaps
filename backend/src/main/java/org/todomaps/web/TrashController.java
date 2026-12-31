package org.todomaps.web;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.todomaps.auth.CurrentUser;
import org.todomaps.map.TrashService;

@RestController
@RequestMapping("/api/trash")
public class TrashController {

    private final TrashService trash;
    private final CurrentUser currentUser;

    public TrashController(TrashService trash, CurrentUser currentUser) {
        this.trash = trash;
        this.currentUser = currentUser;
    }

    @GetMapping
    public List<Map<String, Object>> list() {
        return trash.list(currentUser.require());
    }

    @PostMapping("/{id}/restore")
    public Map<String, Object> restore(@PathVariable UUID id) {
        return trash.restore(currentUser.require(), id);
    }
}
