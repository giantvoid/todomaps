package org.todomaps;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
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
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

@SpringBootTest(properties = "management.health.mail.enabled=false")
@AutoConfigureMockMvc
@Testcontainers
class MapApiTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @Autowired
    MockMvc mvc;

    @MockitoBean
    JavaMailSender mailSender;

    @Test
    void magicLinkLoginSyncConflictExportAndDelete() throws Exception {
        AtomicReference<String> body = new AtomicReference<>();
        doAnswer(invocation -> {
            SimpleMailMessage message = invocation.getArgument(0);
            body.set(message.getText());
            return null;
        }).when(mailSender).send(any(SimpleMailMessage.class));

        mvc.perform(post("/api/auth/magic-link")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"andriy@example.com\"}"))
                .andExpect(status().isAccepted());

        String token = body.get().substring(body.get().indexOf("token=") + 6).trim();
        MvcResult login = mvc.perform(get("/api/auth/magic").param("token", token))
                .andExpect(status().is3xxRedirection())
                .andReturn();
        Cookie session = login.getResponse().getCookie("TODOMAPS_SESSION");

        mvc.perform(get("/api/me"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.loginMethods.magicLink").value(true))
                .andExpect(jsonPath("$.loginMethods.google").value(false))
                .andExpect(jsonPath("$.loginMethods.github").value(false));

        mvc.perform(get("/api/me").cookie(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.authenticated").value(true))
                .andExpect(jsonPath("$.email").value("andriy@example.com"));

        String importJson = """
                {"maps":[{"id":"11111111-1111-1111-1111-111111111111","title":"Inbox","theme":"light","hideDone":false,
                "root":{"id":"root","text":"Inbox","done":false,"collapsed":false,"children":[]}}]}
                """;
        mvc.perform(post("/api/maps/import").cookie(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(importJson))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].title").value("Inbox"))
                .andExpect(jsonPath("$[0].version").value(1));

        String update = """
                {"version":1,"title":"Inbox","theme":"dark","hideDone":false,
                "root":{"id":"root","text":"Inbox","done":false,"collapsed":false,"children":[{"id":"a","text":"Task","done":false,"collapsed":false,"children":[]}]}}
                """;
        mvc.perform(put("/api/maps/11111111-1111-1111-1111-111111111111").cookie(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(update))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(2))
                .andExpect(jsonPath("$.theme").value("dark"));

        String dated = """
                {"version":2,"title":"Inbox","theme":"dark","hideDone":false,
                "root":{"id":"root","text":"Inbox","done":false,"collapsed":false,"children":[
                  {"id":"a","text":"Task","done":false,"collapsed":false,"due":"2026-12-31","dueTime":"09:30","priority":"high","note":"Bring the contract","side":"left","children":[]}
                ]}}
                """;
        mvc.perform(put("/api/maps/11111111-1111-1111-1111-111111111111").cookie(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(dated))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.root.children[0].due").value("2026-12-31"))
                .andExpect(jsonPath("$.root.children[0].dueTime").value("09:30"))
                .andExpect(jsonPath("$.root.children[0].priority").value("high"))
                .andExpect(jsonPath("$.root.children[0].note").value("Bring the contract"))
                .andExpect(jsonPath("$.root.children[0].side").value("left"));

        String cleared = """
                {"version":3,"title":"Inbox","theme":"dark","hideDone":false,
                "root":{"id":"root","text":"Inbox","done":false,"collapsed":false,"children":[
                  {"id":"a","text":"Task","done":false,"collapsed":false,"children":[]}
                ]}}
                """;
        mvc.perform(put("/api/maps/11111111-1111-1111-1111-111111111111").cookie(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(cleared))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.root.children[0].due").doesNotExist());

        String invalid = """
                {"version":4,"title":"Inbox","theme":"dark","hideDone":false,
                "root":{"id":"root","text":"Inbox","done":false,"collapsed":false,"due":"tomorrow","children":[]}}
                """;
        mvc.perform(put("/api/maps/11111111-1111-1111-1111-111111111111").cookie(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(invalid))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("due must be YYYY-MM-DD"));

        String impossible = """
                {"version":4,"title":"Inbox","theme":"dark","hideDone":false,
                "root":{"id":"root","text":"Inbox","done":false,"collapsed":false,"due":"2027-02-30","children":[]}}
                """;
        mvc.perform(put("/api/maps/11111111-1111-1111-1111-111111111111").cookie(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(impossible))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("2027-02-30 is not a valid date"));

        String badTime = """
                {"version":4,"title":"Inbox","theme":"dark","hideDone":false,
                "root":{"id":"root","text":"Inbox","done":false,"collapsed":false,"due":"2026-12-31","dueTime":"25:00","children":[]}}
                """;
        mvc.perform(put("/api/maps/11111111-1111-1111-1111-111111111111").cookie(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(badTime))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("25:00 is not a valid time"));

        String timeWithoutDate = """
                {"version":4,"title":"Inbox","theme":"dark","hideDone":false,
                "root":{"id":"root","text":"Inbox","done":false,"collapsed":false,"due":"","dueTime":"10:00","children":[]}}
                """;
        mvc.perform(put("/api/maps/11111111-1111-1111-1111-111111111111").cookie(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(timeWithoutDate))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("dueTime requires a due date"));

        mvc.perform(put("/api/maps/11111111-1111-1111-1111-111111111111").cookie(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(update))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.server.version").value(4));

        mvc.perform(put("/api/maps/11111111-1111-1111-1111-111111111111/next-action").cookie(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nodeId\":\"a\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.root.children[0].next").value(true));
        mvc.perform(get("/api/maps/next-actions").cookie(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.actions[0].nodeId").value("a"))
                .andExpect(jsonPath("$.actions[0].path[1]").value("Task"));
        mvc.perform(put("/api/maps/11111111-1111-1111-1111-111111111111/next-action").cookie(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nodeId\":\"a\",\"clear\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.root.children[0].next").doesNotExist());

        MvcResult exported = mvc.perform(get("/api/account/export").cookie(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.account.email").value("andriy@example.com"))
                .andExpect(jsonPath("$.maps[0].title").value("Inbox"))
                .andReturn();
        JsonPath.read(exported.getResponse().getContentAsString(), "$.maps");

        mvc.perform(delete("/api/account").cookie(session).with(csrf()))
                .andExpect(status().isNoContent());

        mvc.perform(get("/api/maps").cookie(session))
                .andExpect(status().isUnauthorized());
    }
}
