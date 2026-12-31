package org.todomaps;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

@SpringBootTest(properties = {
        "management.health.mail.enabled=false",
        "todomaps.rate-limit.token-create-limit=2",
        "todomaps.rate-limit.token-auth-fail-limit=2",
        "todomaps.rate-limit.mcp-limit=2"
})
@AutoConfigureMockMvc
@Testcontainers
class RateLimitApiTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @Autowired
    MockMvc mvc;

    @MockitoBean
    JavaMailSender mailSender;

    @Test
    void magicLinkStaysGenericUntilTheEmailLimit() throws Exception {
        for (int i = 0; i < 3; i++) {
            magic("rate-email@example.com", "198.51.100.10")
                    .andExpect(status().isAccepted())
                    .andExpect(jsonPath("$.message").value("If the address is valid, a sign-in link is on its way."));
        }
        magic("nobody-here@example.com", "198.51.100.11")
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.message").value("If the address is valid, a sign-in link is on its way."));
        magic("rate-email@example.com", "198.51.100.12")
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"))
                .andExpect(jsonPath("$.status").value(429))
                .andExpect(jsonPath("$.title").value("Too many requests"))
                .andExpect(jsonPath("$.detail").value("Too many requests"))
                .andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("rate-email"))))
                .andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("limit"))));
        verify(mailSender, times(4)).send(any(SimpleMailMessage.class));
    }

    @Test
    void magicLinkLimitsAnIpEvenWhenEmailsChange() throws Exception {
        for (int i = 0; i < 10; i++) {
            magic("ip-" + i + "@example.com", "198.51.100.40").andExpect(status().isAccepted());
        }
        magic("ip-extra@example.com", "198.51.100.40")
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.detail").value("Too many requests"));
        magic("other-ip@example.com", "198.51.100.41").andExpect(status().isAccepted());
    }

    @Test
    void forwardedForIsIgnoredUnlessThePeerIsLoopback() throws Exception {
        for (int i = 0; i < 10; i++) {
            magic("direct-" + i + "@example.com", "203.0.113.8", "203.0.113.8", "198.51.100.77")
                    .andExpect(status().isAccepted());
        }
        magic("direct-over@example.com", "203.0.113.8", "203.0.113.8", "198.51.100.88")
                .andExpect(status().isTooManyRequests());
        magic("direct-other@example.com", "203.0.113.9", "203.0.113.9", "198.51.100.77")
                .andExpect(status().isAccepted());
    }

    @Test
    void tokenCreateAndBadBearerAndMcpAreLimited() throws Exception {
        MockHttpSession session = login("tokens-limit@example.com", "198.51.100.90");
        createToken(session).andExpect(status().isCreated());
        createToken(session).andExpect(status().isCreated());
        createToken(session)
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.detail").value("Too many requests"));

        mvc.perform(get("/api/maps").header("Authorization", "Bearer tm_not-a-token").with(remote("203.0.113.50")))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/maps").header("Authorization", "Bearer tm_still-bad").with(remote("203.0.113.50")))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/maps").header("Authorization", "Bearer tm_third").with(remote("203.0.113.50")))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.title").value("Too many requests"));

        String secret = createToken(login("mcp-limit@example.com", "198.51.100.91"))
                .andReturn()
                .getResponse()
                .getContentAsString();
        String token = secret.substring(secret.indexOf("\"secret\":\"") + 10);
        token = token.substring(0, token.indexOf('"'));
        for (int i = 0; i < 2; i++) {
            mvc.perform(post("/mcp")
                            .header("Authorization", "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{}"))
                    .andExpect(status().is(org.hamcrest.Matchers.not(429)));
        }
        mvc.perform(post("/mcp")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error.message").value("Too many requests"));
    }

    private ResultActions magic(String email, String clientIp) throws Exception {
        return magic(email, "127.0.0.1", clientIp, null);
    }

    private ResultActions magic(String email, String remote, String clientIp, String spoofed) throws Exception {
        String forwarded = spoofed == null ? clientIp : spoofed + ", " + clientIp;
        return mvc.perform(post("/api/auth/magic-link")
                .with(csrf())
                .with(remote(remote))
                .header("X-Forwarded-For", forwarded)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email + "\"}"));
    }

    private ResultActions createToken(MockHttpSession session) throws Exception {
        return mvc.perform(post("/api/tokens")
                .session(session)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"cli\"}"));
    }

    private MockHttpSession login(String email, String ip) throws Exception {
        AtomicReference<String> body = new AtomicReference<>();
        org.mockito.Mockito.doAnswer(invocation -> {
            body.set(invocation.getArgument(0, SimpleMailMessage.class).getText());
            return null;
        }).when(mailSender).send(any(SimpleMailMessage.class));
        magic(email, ip).andExpect(status().isAccepted());
        String token = body.get().substring(body.get().indexOf("token=") + 6).trim();
        MvcResult login = mvc.perform(get("/api/auth/magic")
                        .param("token", token)
                        .with(remote("127.0.0.1"))
                        .header("X-Forwarded-For", ip))
                .andExpect(status().is3xxRedirection())
                .andReturn();
        return (MockHttpSession) login.getRequest().getSession();
    }

    private static org.springframework.test.web.servlet.request.RequestPostProcessor remote(String address) {
        return request -> {
            request.setRemoteAddr(address);
            return request;
        };
    }
}
