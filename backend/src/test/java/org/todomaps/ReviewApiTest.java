package org.todomaps;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import jakarta.servlet.http.Cookie;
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
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

@SpringBootTest(properties = "management.health.mail.enabled=false")
@AutoConfigureMockMvc
@Testcontainers
class ReviewApiTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @Autowired
    MockMvc mvc;

    @MockitoBean
    JavaMailSender mailSender;

    @Test
    void reviewDateAndNodeActivityAreStored() throws Exception {
        mvc.perform(get("/api/review")).andExpect(status().isUnauthorized());

        Cookie session = login("review@example.com");
        mvc.perform(get("/api/review").cookie(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lastReviewAt").value(org.hamcrest.Matchers.nullValue()));

        mvc.perform(post("/api/review/complete").cookie(session).with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lastReviewAt").isString());

        mvc.perform(get("/api/review").cookie(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lastReviewAt").isString());

        mvc.perform(post("/api/maps").cookie(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Akquise","theme":"light","hideDone":false,
                                "root":{"id":"root","text":"Akquise","done":false,"collapsed":false,
                                "touchedAt":"2026-12-01T00:00:00Z","children":[
                                  {"id":"task","text":"Call","done":false,"collapsed":false,
                                   "touchedAt":"2026-12-02T08:00:00Z","children":[]}
                                ]}}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.root.touchedAt").value("2026-12-01T00:00:00Z"))
                .andExpect(jsonPath("$.root.children[0].touchedAt").value("2026-12-02T08:00:00Z"));
    }

    private Cookie login(String email) throws Exception {
        AtomicReference<String> body = new AtomicReference<>();
        doAnswer(invocation -> {
            SimpleMailMessage message = invocation.getArgument(0);
            body.set(message.getText());
            return null;
        }).when(mailSender).send(any(SimpleMailMessage.class));

        mvc.perform(post("/api/auth/magic-link")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\"}"))
                .andExpect(status().isAccepted());
        String magic = body.get().substring(body.get().indexOf("token=") + 6).trim();
        MvcResult login = mvc.perform(get("/api/auth/magic").param("token", magic))
                .andExpect(status().is3xxRedirection())
                .andReturn();
        return login.getResponse().getCookie("TODOMAPS_SESSION");
    }
}
