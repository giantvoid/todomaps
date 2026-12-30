package org.todomaps.mcp;

import io.modelcontextprotocol.server.McpServer;
import io.modelcontextprotocol.server.McpSyncServer;
import io.modelcontextprotocol.server.transport.HttpServletStreamableServerTransportProvider;
import io.modelcontextprotocol.server.transport.DefaultServerTransportSecurityValidator;
import io.modelcontextprotocol.server.transport.ServerHttpHeaderValidator;
import io.modelcontextprotocol.common.McpTransportContext;
import io.modelcontextprotocol.spec.McpSchema.CallToolRequest;
import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import java.util.Map;
import org.springframework.boot.web.servlet.ServletRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.todomaps.auth.TodomapsPrincipal;
import org.todomaps.config.TodomapsProperties;

@Configuration
public class McpConfiguration {

    @Bean
    HttpServletStreamableServerTransportProvider mcpTransport(TodomapsProperties properties) {
        URI publicUri = URI.create(properties.publicUrl());
        String host = publicUri.getHost() == null ? "localhost" : publicUri.getHost();
        String apex = host.startsWith("www.") ? host.substring(4) : host;
        ServerHttpHeaderValidator validator = DefaultServerTransportSecurityValidator.builder()
                .allowedOrigin(properties.publicUrl())
                .allowedOrigin(publicUri.getScheme() + "://www." + apex)
                .allowedOrigin("http://localhost:*")
                .allowedOrigin("http://127.0.0.1:*")
                .allowedHost(apex)
                .allowedHost(apex + ":*")
                .allowedHost("www." + apex)
                .allowedHost("www." + apex + ":*")
                .allowedHost("localhost")
                .allowedHost("localhost:*")
                .allowedHost("127.0.0.1")
                .allowedHost("127.0.0.1:*")
                .build();
        return HttpServletStreamableServerTransportProvider.builder()
                .mcpEndpoint("/mcp")
                .httpHeaderValidator(validator)
                .contextExtractor(McpConfiguration::userContext)
                .build();
    }

    @Bean
    McpSyncServer mcpServer(HttpServletStreamableServerTransportProvider transport, McpTools tools) {
        var builder = McpServer.sync(transport).serverInfo("todomaps", "0.3.0");
        for (McpTools.ToolSpec spec : tools.specs()) {
            builder.toolCall(spec.tool(), (exchange, request) -> call(tools, exchange.transportContext(), request));
        }
        return builder.build();
    }

    @Bean
    ServletRegistrationBean<HttpServletStreamableServerTransportProvider> mcpServlet(
            HttpServletStreamableServerTransportProvider transport) {
        ServletRegistrationBean<HttpServletStreamableServerTransportProvider> registration =
                new ServletRegistrationBean<>(transport, "/mcp", "/mcp/*");
        registration.setAsyncSupported(true);
        registration.setLoadOnStartup(1);
        return registration;
    }

    private static McpTransportContext userContext(HttpServletRequest request) {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof TodomapsPrincipal principal) {
            return McpTransportContext.create(Map.of("userId", principal.getUserId().toString()));
        }
        return McpTransportContext.EMPTY;
    }

    private static io.modelcontextprotocol.spec.McpSchema.CallToolResult call(
            McpTools tools, McpTransportContext context, CallToolRequest request) {
        Object userId = context.get("userId");
        if (userId == null) {
            return io.modelcontextprotocol.spec.McpSchema.CallToolResult.builder()
                    .isError(true)
                    .content(java.util.List.of(io.modelcontextprotocol.spec.McpSchema.TextContent.builder("Sign in required").build()))
                    .build();
        }
        try {
            return tools.specs().stream()
                    .filter(spec -> spec.tool().name().equals(request.name()))
                    .findFirst()
                    .orElseThrow()
                    .handler()
                    .call(tools.user(String.valueOf(userId)), request.arguments() == null ? Map.of() : request.arguments());
        } catch (RuntimeException ex) {
            return io.modelcontextprotocol.spec.McpSchema.CallToolResult.builder()
                    .isError(true)
                    .content(java.util.List.of(
                            io.modelcontextprotocol.spec.McpSchema.TextContent.builder(
                                            ex.getMessage() == null ? "Request failed" : ex.getMessage())
                                    .build()))
                    .build();
        }
    }
}
