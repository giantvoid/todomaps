package org.todomaps.entitlement;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;
import org.todomaps.account.Plan;

class EntitlementServiceTest {

    @Test
    void gatingOffLeavesEveryPlanUnrestricted() {
        EntitlementService entitlements = new EntitlementService(false);
        for (Plan plan : Plan.values()) {
            for (Feature feature : Feature.values()) {
                assertTrue(entitlements.allows(plan, feature), plan + " " + feature);
            }
            assertNull(entitlements.maxMaps(plan));
        }
        entitlements.requireMapSlot(freeUser(), 20);
    }

    @Test
    void gatingOnAppliesFreeLimitsAndPremiumKeepsAccess() {
        EntitlementService entitlements = new EntitlementService(true);
        assertTrue(entitlements.allows(Plan.FREE, Feature.MAPS));
        assertTrue(entitlements.allows(Plan.FREE, Feature.MCP));
        assertFalse(entitlements.allows(Plan.FREE, Feature.VERSION_HISTORY));
        assertFalse(entitlements.allows(Plan.FREE, Feature.CUSTOM_THEMES));
        assertFalse(entitlements.allows(Plan.FREE, Feature.ICS_FEED));
        assertTrue(entitlements.allows(Plan.PREMIUM, Feature.ICS_FEED));
        assertTrue(entitlements.allows(Plan.PREMIUM, Feature.VERSION_HISTORY));
        assertTrue(entitlements.maxMaps(Plan.FREE) == 3);
        assertNull(entitlements.maxMaps(Plan.PREMIUM));
        entitlements.requireMapSlot(freeUser(), 2);
        assertThrows(EntitlementDeniedException.class, () -> entitlements.requireMapSlot(freeUser(), 3));
    }

    private static org.todomaps.account.UserAccount freeUser() {
        java.time.Instant now = java.time.Instant.now();
        return new org.todomaps.account.UserAccount(
                java.util.UUID.randomUUID(), "free@example.com", Plan.FREE, now, now);
    }
}
