package org.todomaps.entitlement;

import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.todomaps.account.Plan;
import org.todomaps.account.UserAccount;

@Service
public class EntitlementService {

    private final boolean gatingEnabled;

    public EntitlementService(@Value("${todomaps.gating-enabled:false}") boolean gatingEnabled) {
        this.gatingEnabled = gatingEnabled;
    }

    public boolean gatingEnabled() {
        return gatingEnabled;
    }

    public boolean allows(UserAccount user, Feature feature) {
        return allows(user.getPlan(), feature);
    }

    public boolean allows(Plan plan, Feature feature) {
        if (!gatingEnabled) {
            return true;
        }
        return PlanCatalog.allows(plan, feature);
    }

    public Integer maxMaps(UserAccount user) {
        return maxMaps(user.getPlan());
    }

    public Integer maxMaps(Plan plan) {
        if (!gatingEnabled) {
            return null;
        }
        return PlanCatalog.maxMaps(plan);
    }

    public void require(UserAccount user, Feature feature) {
        if (!allows(user, feature)) {
            throw new EntitlementDeniedException(feature);
        }
    }

    public void requireMapSlot(UserAccount user, long currentMaps) {
        Integer max = maxMaps(user);
        if (max != null && currentMaps >= max) {
            throw new EntitlementDeniedException("Map limit reached: " + max);
        }
    }

    public Map<String, Object> snapshot(UserAccount user) {
        Map<String, Object> features = new LinkedHashMap<>();
        for (Feature feature : Feature.values()) {
            features.put(key(feature), allows(user, feature));
        }
        Map<String, Object> limits = new LinkedHashMap<>();
        limits.put("maxMaps", maxMaps(user));
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("plan", user.getPlan().name().toLowerCase());
        body.put("gating", gatingEnabled);
        body.put("maps", allows(user, Feature.MAPS));
        body.put("sync", allows(user, Feature.SYNC));
        body.put("publish", allows(user, Feature.PUBLISH));
        body.put("apiTokens", allows(user, Feature.API_TOKENS));
        body.put("mcp", allows(user, Feature.MCP));
        body.put("features", features);
        body.put("limits", limits);
        return body;
    }

    private static String key(Feature feature) {
        String[] parts = feature.name().toLowerCase().split("_");
        StringBuilder key = new StringBuilder(parts[0]);
        for (int i = 1; i < parts.length; i++) {
            key.append(Character.toUpperCase(parts[i].charAt(0))).append(parts[i].substring(1));
        }
        return key.toString();
    }
}
