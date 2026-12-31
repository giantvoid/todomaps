package org.todomaps.web;

import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import tools.jackson.databind.ObjectMapper;

public final class ApiErrorWriter {

    private ApiErrorWriter() {
    }

    public static void writeProblem(HttpServletResponse response, ObjectMapper mapper, HttpStatus status, String detail)
            throws IOException {
        String title = status == HttpStatus.TOO_MANY_REQUESTS ? "Too many requests" : status.getReasonPhrase();
        ProblemDetail problem = ApiExceptionHandler.problem(status, title, detail);
        byte[] body = mapper.writeValueAsBytes(problem);
        response.setStatus(status.value());
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        response.setContentLength(body.length);
        response.getOutputStream().write(body);
    }

    public static void writeJsonRpc(HttpServletResponse response, int status, int code, String message) throws IOException {
        String body = "{\"jsonrpc\":\"2.0\",\"id\":null,\"error\":{\"code\":" + code + ",\"message\":" + quote(message) + "}}";
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        response.setStatus(status);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setContentLength(bytes.length);
        response.getOutputStream().write(bytes);
    }

    private static String quote(String value) {
        String escaped = value.replace("\\", "\\\\").replace("\"", "\\\"");
        return "\"" + escaped + "\"";
    }
}
