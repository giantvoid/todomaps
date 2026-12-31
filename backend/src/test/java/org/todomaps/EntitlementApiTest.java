package org.todomaps;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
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
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

@SpringBootTest(properties = "management.health.mail.enabled=false")
@AutoConfigureMockMvc
@Testcontainers
class EntitlementApiTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @Autowired
    MockMvc mvc;

    @MockitoBean
    JavaMailSender mailSender;

    @Test
    void gatingOffLeavesMapsAndFeaturesOpen() throws Exception {
        MockHttpSession session = login("plans-off@example.com");
        mvc.perform(get("/api/entitlements").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.plan").value("free"))
                .andExpect(jsonPath("$.gating").value(false))
                .andExpect(jsonPath("$.features.versionHistory").value(true))
                .andExpect(jsonPath("$.features.customThemes").value(true))
                .andExpect(jsonPath("$.limits.maxMaps").value(org.hamcrest.Matchers.nullValue()));
        for (int i = 0; i < 4; i++) {
            createMap(session, "Map " + i);
        }
        mvc.perform(get("/api/maps").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(4));
    }

    private void createMap(MockHttpSession session, String title) throws Exception {
        mvc.perform(post("/api/maps").session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"%s","theme":"light","hideDone":false,
                                "root":{"id":"root","text":"%s","done":false,"collapsed":false,"children":[]}}
                                """.formatted(title, title)))
                .andExpect(status().isCreated());
    }

    private MockHttpSession login(String email) throws Exception {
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
        String token = body.get().substring(body.get().indexOf("token=") + 6).trim();
        MvcResult login = mvc.perform(get("/api/auth/magic").param("token", token))
                .andExpect(status().is3xxRedirection())
                .andReturn();
        return (MockHttpSession) login.getRequest().getSession();
    }
}
