package org.todomaps.account;

import java.util.Locale;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.stereotype.Component;

@Component
public class PlanAssignmentRunner implements ApplicationRunner {

    private final PlanAssignmentService plans;
    private final ConfigurableApplicationContext context;

    public PlanAssignmentRunner(PlanAssignmentService plans, ConfigurableApplicationContext context) {
        this.plans = plans;
        this.context = context;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (!args.containsOption("assign-plan")) {
            return;
        }
        String email = args.getOptionValues("assign-plan").getFirst();
        String rawPlan = args.containsOption("plan") ? args.getOptionValues("plan").getFirst() : "";
        Plan plan = Plan.valueOf(rawPlan.trim().toUpperCase(Locale.ROOT));
        UserAccount user = plans.assign(email, plan);
        System.out.println("Assigned " + user.getPlan().name().toLowerCase(Locale.ROOT) + " to " + user.getEmail());
        int code = SpringApplication.exit(context, () -> 0);
        System.exit(code);
    }
}
