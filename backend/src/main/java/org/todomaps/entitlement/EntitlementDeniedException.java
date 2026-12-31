package org.todomaps.entitlement;

public class EntitlementDeniedException extends RuntimeException {
    public EntitlementDeniedException(Feature feature) {
        super("Feature not available: " + feature);
    }

    public EntitlementDeniedException(String message) {
        super(message);
    }
}
