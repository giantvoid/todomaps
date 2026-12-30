package org.todomaps.entitlement;

import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;
import org.todomaps.account.Plan;

class EntitlementServiceTest {

    private final EntitlementService entitlements = new EntitlementService();

    @Test
    void freePlanAllowsEveryFeatureToday() {
        for (Feature feature : Feature.values()) {
            assertTrue(entitlements.allows(Plan.FREE, feature));
        }
    }
}
