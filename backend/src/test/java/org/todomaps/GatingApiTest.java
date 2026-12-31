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
import org.todomaps.account.Plan;
import org.todomaps.account.PlanAssignmentService;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

@SpringBootTest(properties = {"management.health.mail.enabled=false", "todomaps.gating-enabled=true"})
@AutoConfigureMockMvc
@Testcontainers
class GatingApiTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @Autowired
    MockMvc mvc;

    @Autowired
    PlanAssignmentService plans;

    @MockitoBean
    JavaMailSender mailSender;

    @Test
    void gatingOnLimitsFreeMapsAndPremiumStaysOpen() throws Exception {
        MockHttpSession session = login("plans-on@example.com");
        mvc.perform(get("/api/entitlements").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.plan").value("free"))
                .andExpect(jsonPath("$.gating").value(true))
                .andExpect(jsonPath("$.features.maps").value(true))
                .andExpect(jsonPath("$.features.versionHistory").value(false))
                .andExpect(jsonPath("$.limits.maxMaps").value(3));
        createMap(session, "One", 201);
        createMap(session, "Two", 201);
        createMap(session, "Three", 201);
        createMap(session, "Four", 403);

        plans.assign("plans-on@example.com", Plan.PREMIUM);
        mvc.perform(get("/api/entitlements").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.plan").value("premium"))
                .andExpect(jsonPath("$.features.versionHistory").value(true))
                .andExpect(jsonPath("$.limits.maxMaps").value(org.hamcrest.Matchers.nullValue()));
        createMap(session, "Four", 201);
    }

    private void createMap(MockHttpSession session, String title, int status) throws Exception {
        mvc.perform(post("/api/maps").session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"%s","theme":"light","hideDone":false,
                                "root":{"id":"root","text":"%s","done":false,"collapsed":false,"children":[]}}
                                """.formatted(title, title)))
                .andExpect(status().is(status));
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
