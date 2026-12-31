package org.todomaps.web;

import jakarta.servlet.DispatcherType;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.todomaps.mcp.McpErrorSanitizerFilter;
import tools.jackson.databind.ObjectMapper;

@Configuration
public class ErrorFilterRegistration {

    @Bean
    FilterRegistrationBean<McpErrorSanitizerFilter> mcpErrorSanitizer(ObjectMapper objectMapper) {
        FilterRegistrationBean<McpErrorSanitizerFilter> registration =
                new FilterRegistrationBean<>(new McpErrorSanitizerFilter(objectMapper));
        registration.setOrder(Ordered.HIGHEST_PRECEDENCE + 20);
        registration.setDispatcherTypes(DispatcherType.REQUEST, DispatcherType.ERROR, DispatcherType.ASYNC);
        return registration;
    }

    @Bean
    FilterRegistrationBean<ApiErrorSanitizerFilter> apiErrorSanitizer(ObjectMapper objectMapper) {
        FilterRegistrationBean<ApiErrorSanitizerFilter> registration =
                new FilterRegistrationBean<>(new ApiErrorSanitizerFilter(objectMapper));
        registration.setOrder(Ordered.HIGHEST_PRECEDENCE + 30);
        registration.setDispatcherTypes(DispatcherType.REQUEST, DispatcherType.ERROR, DispatcherType.ASYNC);
        return registration;
    }
}
