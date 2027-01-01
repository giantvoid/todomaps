package org.todomaps.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.AnonymousAuthenticationFilter;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.todomaps.auth.BearerTokenFilter;
import org.todomaps.auth.SignedInHint;
import org.todomaps.auth.SignedInHintFilter;
import org.todomaps.auth.LinkingOAuth2UserService;
import org.todomaps.auth.LinkingOidcUserService;
import org.todomaps.auth.OAuthLoginSuccessHandler;
import org.todomaps.web.ApiErrorWriter;
import tools.jackson.databind.ObjectMapper;

@Configuration
public class SecurityConfig {

    @Bean
    @Order(1)
    SecurityFilterChain calendarFeedSecurityFilterChain(HttpSecurity http) throws Exception {
        http
                .securityMatcher("/api/cal/**")
                .csrf(AbstractHttpConfigurer::disable)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth.anyRequest().permitAll())
                .requestCache(AbstractHttpConfigurer::disable)
                .securityContext(AbstractHttpConfigurer::disable);
        return http.build();
    }

    @Bean
    @Order(2)
    SecurityFilterChain securityFilterChain(
            HttpSecurity http,
            LinkingOAuth2UserService oauth2UserService,
            LinkingOidcUserService oidcUserService,
            OAuthLoginSuccessHandler successHandler,
            BearerTokenFilter bearerTokenFilter,
            SignedInHint signedInHint,
            ObjectMapper objectMapper) throws Exception {
        CookieCsrfTokenRepository csrfRepository = CookieCsrfTokenRepository.withHttpOnlyFalse();
        csrfRepository.setCookieName("XSRF-TOKEN");
        CsrfTokenRequestAttributeHandler csrfHandler = new CsrfTokenRequestAttributeHandler();
        csrfHandler.setCsrfRequestAttributeName(null);

        http
                .csrf(csrf -> csrf
                        .csrfTokenRepository(csrfRepository)
                        .csrfTokenRequestHandler(csrfHandler)
                        .ignoringRequestMatchers("/mcp", "/mcp/**", "/api/cal/**")
                        .ignoringRequestMatchers(request -> {
                            String authorization = request.getHeader("Authorization");
                            return authorization != null && authorization.regionMatches(true, 0, "Bearer ", 0, 7);
                        }))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(
                                "/api/health",
                                "/api/auth/**",
                                "/api/public/**",
                                "/api/openapi/**",
                                "/api/docs/**",
                                "/swagger-ui/**",
                                "/v3/api-docs/**",
                                "/actuator/health",
                                "/oauth2/**",
                                "/login/**")
                        .permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/me", "/api/cal/**")
                        .permitAll()
                        .requestMatchers("/api/**", "/mcp", "/mcp/**")
                        .authenticated()
                        .anyRequest()
                        .permitAll())
                .addFilterBefore(bearerTokenFilter, UsernamePasswordAuthenticationFilter.class)
                .addFilterAfter(new SignedInHintFilter(signedInHint), AnonymousAuthenticationFilter.class)
                .oauth2Login(oauth -> oauth
                        .userInfoEndpoint(userInfo -> userInfo
                                .userService(oauth2UserService)
                                .oidcUserService(oidcUserService))
                        .successHandler(successHandler))
                .logout(logout -> logout
                        .logoutUrl("/api/auth/logout")
                        .invalidateHttpSession(true)
                        .clearAuthentication(true)
                        .logoutSuccessHandler((request, response, authentication) -> {
                            signedInHint.clear(response);
                            response.setStatus(204);
                        })
                        .deleteCookies("TODOMAPS_SESSION", "tm_signed_in"))
                .httpBasic(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .exceptionHandling(ex -> ex
                        .authenticationEntryPoint((request, response, authException) -> {
                            if (request.getRequestURI().startsWith("/mcp")) {
                                ApiErrorWriter.writeJsonRpc(response, 401, -32001, "Sign in required");
                            } else if (request.getRequestURI().startsWith("/api/")) {
                                ApiErrorWriter.writeProblem(response, objectMapper, HttpStatus.UNAUTHORIZED, "Sign in required");
                            } else {
                                response.sendRedirect("/login");
                            }
                        })
                        .accessDeniedHandler((request, response, denied) -> {
                            if (request.getRequestURI().startsWith("/mcp")) {
                                ApiErrorWriter.writeJsonRpc(response, 403, -32001, "Forbidden");
                            } else {
                                ApiErrorWriter.writeProblem(response, objectMapper, HttpStatus.FORBIDDEN, "Forbidden");
                            }
                        }));
        return http.build();
    }
}
