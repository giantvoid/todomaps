package org.todomaps.mcp;

import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

final class McpErrorSanitizer {

    private static final String PLACEHOLDER_TOOL = "invalid_tool_name";

    private McpErrorSanitizer() {
    }

    static byte[] sanitize(byte[] responseBody, byte[] requestBody, int status, ObjectMapper mapper) {
        String responseText = new String(responseBody, StandardCharsets.UTF_8);
        String requestedTool = requestedTool(requestBody, mapper);
        if (responseText.isBlank()) {
            if (status >= 400) {
                return jsonRpc(null, codeFor(status), messageFor(status), mapper);
            }
            return responseBody;
        }
        try {
            JsonNode root = mapper.readTree(responseText);
            if (looksLikeLeak(root, responseText)) {
                return rewriteLeak(root, requestBody, status, requestedTool, mapper);
            }
            if (root.isObject() && root.path("error").isObject() && root.path("jsonrpc").isString()) {
                ObjectNode copy = (ObjectNode) root.deepCopy();
                ObjectNode error = (ObjectNode) copy.get("error");
                if (rewriteUnknownTool(error, requestedTool)) {
                    return mapper.writeValueAsBytes(copy);
                }
                return responseBody;
            }
            if (status >= 400) {
                return jsonRpc(requestId(requestBody, mapper), codeFor(status), messageFor(status), mapper);
            }
            return responseBody;
        } catch (RuntimeException ex) {
            if (status >= 400 || containsLeak(responseText)) {
                return jsonRpc(requestId(requestBody, mapper), codeFor(status), messageFor(status), mapper);
            }
            return responseBody;
        }
    }

    private static byte[] rewriteLeak(
            JsonNode root, byte[] requestBody, int status, String requestedTool, ObjectMapper mapper) {
        Object id = requestId(requestBody, mapper);
        int code = codeFor(status);
        String message = messageFor(status);
        JsonNode rpc = root.path("jsonRpcError");
        if (rpc.isMissingNode() || rpc.isNull()) {
            rpc = root.path("error");
        }
        if (rpc.isObject()) {
            if (rpc.path("code").isNumber()) {
                code = rpc.path("code").asInt();
            }
            if (rpc.path("message").isString() && !rpc.path("message").asString().isBlank()) {
                message = rpc.path("message").asString();
            }
        } else if (root.path("detail").isString() && !root.path("detail").asString().isBlank()) {
            message = root.path("detail").asString();
        }
        if (message.contains(PLACEHOLDER_TOOL) || message.startsWith("Tool not found:")) {
            message = unknownToolMessage(requestedTool);
        }
        if (containsLeak(message)) {
            message = messageFor(status);
        }
        return jsonRpc(id, code, message, mapper);
    }

    private static boolean rewriteUnknownTool(ObjectNode error, String requestedTool) {
        String message = error.path("message").asString("");
        String data = error.path("data").isString() ? error.path("data").asString() : "";
        if (!message.contains(PLACEHOLDER_TOOL) && !data.startsWith("Tool not found:") && !message.startsWith("Tool not found:")) {
            return false;
        }
        error.put("message", unknownToolMessage(requestedTool));
        if (error.has("data")) {
            error.put("data", unknownToolMessage(requestedTool));
        }
        return true;
    }

    private static String unknownToolMessage(String requestedTool) {
        if (requestedTool == null || requestedTool.isBlank()) {
            return "Unknown tool";
        }
        return "Unknown tool: " + requestedTool;
    }

    private static boolean looksLikeLeak(JsonNode root, String text) {
        if (containsLeak(text)) {
            return true;
        }
        return root.isObject()
                && (root.has("stackTrace")
                        || root.has("suppressed")
                        || root.has("localizedMessage")
                        || root.has("jsonRpcError")
                        || root.has("cause"));
    }

    static boolean containsLeak(String text) {
        return text.contains("stackTrace")
                || text.contains("java.lang.")
                || text.contains("org.springframework.")
                || text.contains("io.modelcontextprotocol.")
                || text.contains("\tat ");
    }

    private static String requestedTool(byte[] requestBody, ObjectMapper mapper) {
        try {
            JsonNode root = mapper.readTree(requestBody);
            JsonNode name = root.path("params").path("name");
            return name.isString() ? name.asString() : null;
        } catch (RuntimeException ex) {
            return null;
        }
    }

    private static Object requestId(byte[] requestBody, ObjectMapper mapper) {
        try {
            JsonNode id = mapper.readTree(requestBody).get("id");
            if (id == null || id.isNull() || id.isMissingNode()) {
                return null;
            }
            if (id.isNumber()) {
                return id.numberValue();
            }
            return id.asString();
        } catch (RuntimeException ex) {
            return null;
        }
    }

    private static int codeFor(int status) {
        if (status == 401 || status == 403) {
            return -32001;
        }
        if (status == 404) {
            return -32601;
        }
        if (status >= 500) {
            return -32603;
        }
        return -32600;
    }

    private static String messageFor(int status) {
        if (status == 401) {
            return "Sign in required";
        }
        if (status == 403) {
            return "Forbidden";
        }
        if (status == 404) {
            return "Not found";
        }
        if (status >= 500) {
            return "Request failed";
        }
        return "Invalid request";
    }

    private static byte[] jsonRpc(Object id, int code, String message, ObjectMapper mapper) {
        Map<String, Object> error = new LinkedHashMap<>();
        error.put("code", code);
        error.put("message", message);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("jsonrpc", "2.0");
        body.put("id", id);
        body.put("error", error);
        return mapper.writeValueAsBytes(body);
    }
}
