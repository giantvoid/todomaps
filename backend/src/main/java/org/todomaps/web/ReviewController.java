package org.todomaps.web;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.todomaps.account.UserAccount;
import org.todomaps.account.UserAccountRepository;
import org.todomaps.auth.CurrentUser;

@RestController
@RequestMapping("/api/review")
public class ReviewController {

    private final CurrentUser currentUser;
    private final UserAccountRepository users;

    public ReviewController(CurrentUser currentUser, UserAccountRepository users) {
        this.currentUser = currentUser;
        this.users = users;
    }

    @GetMapping
    public Map<String, Object> status() {
        return body(currentUser.require());
    }

    @PostMapping("/complete")
    public Map<String, Object> complete() {
        UserAccount user = currentUser.require();
        Instant now = Instant.now();
        user.recordReview(now);
        users.save(user);
        return body(user);
    }

    private static Map<String, Object> body(UserAccount user) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("lastReviewAt", user.getLastReviewAt() == null ? null : user.getLastReviewAt().toString());
        return body;
    }
}
