package org.todomaps;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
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
import org.todomaps.calendar.CalendarFeedRepository;
import org.todomaps.calendar.CalendarFeedService;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

@SpringBootTest(properties = "management.health.mail.enabled=false")
@AutoConfigureMockMvc
@Testcontainers
class CalendarApiTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @Autowired
    MockMvc mvc;

    @Autowired
    CalendarFeedRepository feeds;

    @MockitoBean
    JavaMailSender mailSender;

    @Test
    void calendarFeedIsPrivateHashedAndRevocable() throws Exception {
        Cookie session = login("calendar@example.com");

        mvc.perform(get("/api/calendar").cookie(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(false));

        MvcResult created = mvc.perform(post("/api/calendar").cookie(session).with(csrf()))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.url").value(org.hamcrest.Matchers.startsWith("http://localhost:5173/api/cal/")))
                .andExpect(jsonPath("$.webcal").value(org.hamcrest.Matchers.startsWith("webcal://localhost:5173/api/cal/")))
                .andReturn();
        String url = JsonPath.read(created.getResponse().getContentAsString(), "$.url");
        String token = url.substring(url.lastIndexOf('/') + 1, url.length() - 4);
        String stored = feeds.findAll().getFirst().getTokenHash();
        org.junit.jupiter.api.Assertions.assertEquals(CalendarFeedService.hash(token), stored);
        org.junit.jupiter.api.Assertions.assertNotEquals(token, stored);

        mvc.perform(post("/api/maps/import").cookie(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"maps":[{"id":"11111111-1111-1111-1111-111111111111","title":"Inbox","theme":"light","hideDone":false,
                                "root":{"id":"root","text":"Inbox","done":false,"collapsed":false,"children":[
                                  {"id":"task","text":"Call","done":false,"collapsed":false,"due":"2026-12-31","dueTime":"09:30","children":[]}
                                ]}}]}
                                """))
                .andExpect(status().isOk());

        MvcResult feed = mvc.perform(get("/api/cal/" + token + ".ics"))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "text/calendar; charset=utf-8"))
                .andExpect(header().doesNotExist("Set-Cookie"))
                .andExpect(header().string("Cache-Control", "max-age=300, private"))
                .andExpect(header().exists("ETag"))
                .andExpect(content().string(org.hamcrest.Matchers.containsString("SUMMARY:Call")))
                .andExpect(content().string(org.hamcrest.Matchers.containsString("DTSTART:20261231T083000Z")))
                .andExpect(content().string(org.hamcrest.Matchers.containsString("node=task")))
                .andReturn();
        String etag = feed.getResponse().getHeader("ETag");
        mvc.perform(get("/api/cal/" + token + ".ics").header("If-None-Match", etag))
                .andExpect(status().isNotModified());

        mvc.perform(get("/api/cal/" + "0".repeat(64) + ".ics")).andExpect(status().isNotFound());

        MvcResult rotated = mvc.perform(post("/api/calendar").cookie(session).with(csrf()))
                .andExpect(status().isCreated())
                .andReturn();
        String nextUrl = JsonPath.read(rotated.getResponse().getContentAsString(), "$.url");
        String nextToken = nextUrl.substring(nextUrl.lastIndexOf('/') + 1, nextUrl.length() - 4);
        mvc.perform(get("/api/cal/" + token + ".ics")).andExpect(status().isNotFound());
        mvc.perform(get("/api/cal/" + nextToken + ".ics")).andExpect(status().isOk());

        mvc.perform(delete("/api/calendar").cookie(session).with(csrf())).andExpect(status().isNoContent());
        mvc.perform(get("/api/cal/" + nextToken + ".ics")).andExpect(status().isNotFound());
        mvc.perform(get("/api/calendar").cookie(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(false));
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
