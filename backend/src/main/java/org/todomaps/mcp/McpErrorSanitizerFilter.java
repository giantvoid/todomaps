package org.todomaps.mcp;

import jakarta.servlet.AsyncEvent;
import jakarta.servlet.AsyncListener;
import jakarta.servlet.FilterChain;
import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.ServletOutputStream;
import jakarta.servlet.WriteListener;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpServletResponseWrapper;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStreamWriter;
import java.io.PrintWriter;
import java.nio.charset.StandardCharsets;
import org.springframework.web.filter.OncePerRequestFilter;
import tools.jackson.databind.ObjectMapper;

public class McpErrorSanitizerFilter extends OncePerRequestFilter {

    private final ObjectMapper objectMapper;

    public McpErrorSanitizerFilter(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !mcpUri(request);
    }

    @Override
    protected boolean shouldNotFilterErrorDispatch() {
        return false;
    }

    @Override
    protected boolean shouldNotFilterAsyncDispatch() {
        return false;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        // Error dispatches reuse the request after the first pass, so allow this filter to run again.
        request.removeAttribute(getAlreadyFilteredAttributeName());
        byte[] requestBody = request.getInputStream().readAllBytes();
        CachedRequest cachedRequest = new CachedRequest(request, requestBody);
        BufferedResponse buffered = new BufferedResponse(response);
        chain.doFilter(cachedRequest, buffered);
        if (request.isAsyncStarted()) {
            request.getAsyncContext().addListener(new AsyncListener() {
                @Override
                public void onComplete(AsyncEvent event) throws IOException {
                    buffered.finish(requestBody, objectMapper);
                }

                @Override
                public void onTimeout(AsyncEvent event) throws IOException {
                    buffered.finish(requestBody, objectMapper);
                }

                @Override
                public void onError(AsyncEvent event) throws IOException {
                    buffered.finish(requestBody, objectMapper);
                }

                @Override
                public void onStartAsync(AsyncEvent event) {
                }
            });
            return;
        }
        buffered.finish(requestBody, objectMapper);
    }

    private static boolean mcpUri(HttpServletRequest request) {
        String uri = request.getRequestURI();
        Object original = request.getAttribute(RequestDispatcher.ERROR_REQUEST_URI);
        if (original instanceof String errorUri) {
            uri = errorUri;
        }
        return uri != null && (uri.equals("/mcp") || uri.startsWith("/mcp/"));
    }

    static final class CachedRequest extends HttpServletRequestWrapper {
        private final byte[] body;

        CachedRequest(HttpServletRequest request, byte[] body) {
            super(request);
            this.body = body;
        }

        @Override
        public ServletInputStream getInputStream() {
            ByteArrayInputStream input = new ByteArrayInputStream(body);
            return new ServletInputStream() {
                @Override
                public int read() {
                    return input.read();
                }

                @Override
                public boolean isFinished() {
                    return input.available() == 0;
                }

                @Override
                public boolean isReady() {
                    return true;
                }

                @Override
                public void setReadListener(ReadListener listener) {
                }
            };
        }

        @Override
        public int getContentLength() {
            return body.length;
        }

        @Override
        public long getContentLengthLong() {
            return body.length;
        }
    }

    static final class BufferedResponse extends HttpServletResponseWrapper {
        private final ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        private ServletOutputStream stream;
        private PrintWriter writer;
        private boolean finished;

        BufferedResponse(HttpServletResponse response) {
            super(response);
        }

        @Override
        public ServletOutputStream getOutputStream() {
            if (stream == null) {
                stream = new ServletOutputStream() {
                    @Override
                    public void write(int b) {
                        buffer.write(b);
                    }

                    @Override
                    public boolean isReady() {
                        return true;
                    }

                    @Override
                    public void setWriteListener(WriteListener listener) {
                    }
                };
            }
            return stream;
        }

        @Override
        public PrintWriter getWriter() {
            if (writer == null) {
                writer = new PrintWriter(new OutputStreamWriter(buffer, StandardCharsets.UTF_8));
            }
            return writer;
        }

        @Override
        public void flushBuffer() {
            if (writer != null) {
                writer.flush();
            }
        }

        synchronized void finish(byte[] requestBody, ObjectMapper mapper) throws IOException {
            if (finished) {
                return;
            }
            finished = true;
            if (writer != null) {
                writer.flush();
            }
            byte[] raw = buffer.toByteArray();
            int status = getStatus();
            if (status >= 400 && raw.length == 0) {
                return;
            }
            byte[] body = raw;
            String contentType = getContentType();
            boolean eventStream = contentType != null && contentType.contains("text/event-stream");
            if (eventStream) {
                body = sanitizeEventStream(raw, requestBody, status, mapper);
            } else if (status >= 400 || McpErrorSanitizer.containsLeak(new String(raw, StandardCharsets.UTF_8))) {
                body = McpErrorSanitizer.sanitize(raw, requestBody, status, mapper);
                setContentType("application/json");
            }
            HttpServletResponse rawResponse = (HttpServletResponse) getResponse();
            if (!rawResponse.isCommitted()) {
                rawResponse.setStatus(status);
                rawResponse.setContentLength(body.length);
            }
            if (body.length > 0) {
                rawResponse.getOutputStream().write(body);
            }
            rawResponse.flushBuffer();
        }

        private static byte[] sanitizeEventStream(
                byte[] raw, byte[] requestBody, int status, ObjectMapper mapper) {
            String text = new String(raw, StandardCharsets.UTF_8);
            String[] lines = text.split("\n", -1);
            StringBuilder rewritten = new StringBuilder(text.length());
            for (int i = 0; i < lines.length; i++) {
                String line = lines[i];
                boolean cr = line.endsWith("\r");
                String content = cr ? line.substring(0, line.length() - 1) : line;
                if (content.startsWith("data:")) {
                    String payload = content.substring(5).trim();
                    byte[] sanitized = McpErrorSanitizer.sanitize(
                            payload.getBytes(StandardCharsets.UTF_8), requestBody, status, mapper);
                    content = "data: " + new String(sanitized, StandardCharsets.UTF_8);
                }
                rewritten.append(content);
                if (cr) {
                    rewritten.append('\r');
                }
                if (i < lines.length - 1) {
                    rewritten.append('\n');
                }
            }
            return rewritten.toString().getBytes(StandardCharsets.UTF_8);
        }
    }
}
