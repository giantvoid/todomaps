package org.todomaps.auth;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.todomaps.account.AccountService;
import org.todomaps.account.UserAccount;

@Component
public class CurrentUser {

    private final AccountService accounts;

    public CurrentUser(AccountService accounts) {
        this.accounts = accounts;
    }

    public UserAccount require() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !(authentication.getPrincipal() instanceof TodomapsPrincipal principal)) {
            throw new UnauthenticatedException();
        }
        return accounts.require(principal.getUserId());
    }

    public TodomapsPrincipal principalOrNull() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof TodomapsPrincipal principal) {
            return principal;
        }
        return null;
    }
}
