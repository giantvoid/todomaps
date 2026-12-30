package org.todomaps.auth;

public class InvalidMagicLinkException extends RuntimeException {
    public InvalidMagicLinkException(String message) {
        super(message);
    }
}
