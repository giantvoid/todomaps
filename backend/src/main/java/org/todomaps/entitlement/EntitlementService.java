package org.todomaps.entitlement;

import org.springframework.stereotype.Service;
import org.todomaps.account.Plan;
import org.todomaps.account.UserAccount;

@Service
public class EntitlementService {

    public boolean allows(UserAccount user, Feature feature) {
        return allows(user.getPlan(), feature);
    }

    public boolean allows(Plan plan, Feature feature) {
        // FREE currently includes every feature. Limits and paid plans come later.
        return plan == Plan.FREE;
    }

    public void require(UserAccount user, Feature feature) {
        if (!allows(user, feature)) {
            throw new EntitlementDeniedException(feature);
        }
    }
}
