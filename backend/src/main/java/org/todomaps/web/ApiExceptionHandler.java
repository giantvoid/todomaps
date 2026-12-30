package org.todomaps.web;

import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.todomaps.account.AccountNotFoundException;
import org.todomaps.auth.InvalidMagicLinkException;
import org.todomaps.auth.UnauthenticatedException;
import org.todomaps.entitlement.EntitlementDeniedException;
import org.todomaps.map.MapConflictException;
import org.todomaps.map.MapDtos;
import org.todomaps.map.MapNotFoundException;

@RestControllerAdvice
public class ApiExceptionHandler {

    @ExceptionHandler(MapConflictException.class)
    ResponseEntity<MapDtos.ConflictResponse> conflict(MapConflictException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(new MapDtos.ConflictResponse(ex.getMessage(), ex.getServer()));
    }

    @ExceptionHandler({MapNotFoundException.class, AccountNotFoundException.class})
    ResponseEntity<Map<String, String>> notFound(RuntimeException ex) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", ex.getMessage()));
    }

    @ExceptionHandler({InvalidMagicLinkException.class, IllegalArgumentException.class, MethodArgumentNotValidException.class})
    ResponseEntity<Map<String, String>> badRequest(Exception ex) {
        return ResponseEntity.badRequest().body(Map.of("message", ex.getMessage()));
    }

    @ExceptionHandler(UnauthenticatedException.class)
    ResponseEntity<Map<String, String>> unauthorized(UnauthenticatedException ex) {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", ex.getMessage()));
    }

    @ExceptionHandler(EntitlementDeniedException.class)
    ResponseEntity<Map<String, String>> forbidden(EntitlementDeniedException ex) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", ex.getMessage()));
    }
}
