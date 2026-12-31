package org.todomaps.web;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;
import org.todomaps.account.AccountNotFoundException;
import org.todomaps.auth.InvalidMagicLinkException;
import org.todomaps.auth.UnauthenticatedException;
import org.todomaps.entitlement.EntitlementDeniedException;
import org.todomaps.map.InvalidMapException;
import org.todomaps.map.MapConflictException;
import org.todomaps.map.MapNotFoundException;
import org.todomaps.map.TrashRestoreException;
import org.todomaps.ratelimit.RateLimitExceededException;

@RestControllerAdvice
public class ApiExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @ExceptionHandler(MapConflictException.class)
    ResponseEntity<ProblemDetail> conflict(MapConflictException ex) {
        ProblemDetail problem = problem(HttpStatus.CONFLICT, "Conflict", ex.getMessage());
        problem.setProperty("server", ex.getServer());
        return ResponseEntity.status(HttpStatus.CONFLICT).body(problem);
    }

    @ExceptionHandler({MapNotFoundException.class, AccountNotFoundException.class, NoResourceFoundException.class})
    ResponseEntity<ProblemDetail> notFound(Exception ex) {
        String detail = ex instanceof NoResourceFoundException ? "Not found" : safe(ex.getMessage(), "Not found");
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(problem(HttpStatus.NOT_FOUND, "Not found", detail));
    }

    @ExceptionHandler(TrashRestoreException.class)
    ResponseEntity<ProblemDetail> trashRestore(TrashRestoreException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(problem(HttpStatus.CONFLICT, "Conflict", safe(ex.getMessage(), "Restore the map first")));
    }

    @ExceptionHandler(InvalidMapException.class)
    ResponseEntity<ProblemDetail> invalidMap(InvalidMapException ex) {
        return ResponseEntity.badRequest()
                .body(problem(HttpStatus.BAD_REQUEST, "Bad request", safe(ex.getMessage(), "Invalid map")));
    }

    @ExceptionHandler({
        InvalidMagicLinkException.class,
        IllegalArgumentException.class,
        MethodArgumentNotValidException.class,
        MethodArgumentTypeMismatchException.class,
        HttpMessageNotReadableException.class,
        HttpRequestMethodNotSupportedException.class
    })
    ResponseEntity<ProblemDetail> badRequest(Exception ex) {
        String detail = ex instanceof InvalidMagicLinkException ? safe(ex.getMessage(), "Invalid request") : "Invalid request";
        if (ex instanceof HttpMessageNotReadableException) {
            detail = "Malformed JSON";
        }
        return ResponseEntity.badRequest().body(problem(HttpStatus.BAD_REQUEST, "Bad request", detail));
    }

    @ExceptionHandler(UnauthenticatedException.class)
    ResponseEntity<ProblemDetail> unauthorized(UnauthenticatedException ex) {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(problem(HttpStatus.UNAUTHORIZED, "Unauthorized", safe(ex.getMessage(), "Sign in required")));
    }

    @ExceptionHandler(EntitlementDeniedException.class)
    ResponseEntity<ProblemDetail> forbidden(EntitlementDeniedException ex) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(problem(HttpStatus.FORBIDDEN, "Forbidden", safe(ex.getMessage(), "Forbidden")));
    }

    @ExceptionHandler(RateLimitExceededException.class)
    ResponseEntity<ProblemDetail> tooMany(RateLimitExceededException ex) {
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .header("Retry-After", Long.toString(ex.retryAfterSeconds()))
                .body(problem(HttpStatus.TOO_MANY_REQUESTS, "Too many requests", "Too many requests"));
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<ProblemDetail> unexpected(Exception ex) {
        log.error("Unhandled request failure", ex);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(problem(HttpStatus.INTERNAL_SERVER_ERROR, "Internal server error", "Request failed"));
    }

    static ProblemDetail problem(HttpStatus status, String title, String detail) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(status, detail);
        problem.setTitle(title);
        return problem;
    }

    private static String safe(String message, String fallback) {
        if (message == null || message.isBlank()) {
            return fallback;
        }
        return message;
    }
}
