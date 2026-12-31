package org.todomaps.entitlement;

import org.todomaps.account.Plan;

public final class PlanCatalog {

    public static final int FREE_MAX_MAPS = 3;

    private PlanCatalog() {
    }

    public static boolean allows(Plan plan, Feature feature) {
        if (plan == Plan.PREMIUM) {
            return true;
        }
        return switch (feature) {
            case MAPS, SYNC, PUBLISH, API_TOKENS, MCP -> true;
            case VERSION_HISTORY, SHARED_EDITING, EMAIL_REMINDERS, ICS_FEED, AI_BREAKDOWN, API_MCP_ACCESS, CUSTOM_THEMES ->
                false;
        };
    }

    public static Integer maxMaps(Plan plan) {
        return plan == Plan.PREMIUM ? null : FREE_MAX_MAPS;
    }
}
