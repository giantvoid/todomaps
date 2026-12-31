package org.todomaps.account;

import java.time.Instant;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PlanAssignmentService {

    private final UserAccountRepository users;

    public PlanAssignmentService(UserAccountRepository users) {
        this.users = users;
    }

    @Transactional
    public UserAccount assign(String email, Plan plan) {
        UserAccount user = users.findByEmailIgnoreCase(AccountService.normalizeEmail(email))
                .orElseThrow(() -> new IllegalArgumentException("No account for that email"));
        user.assignPlan(plan, Instant.now());
        return user;
    }
}
