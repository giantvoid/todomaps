package org.todomaps.auth;

public class UnauthenticatedException extends RuntimeException {
    public UnauthenticatedException() {
        super("Sign in required");
    }
}
