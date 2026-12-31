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
import java.time.Instant;
import java.time.temporal.ChronoUnit;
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
import org.todomaps.map.MapDocument;
import org.todomaps.map.MapRepository;
import org.todomaps.map.TrashService;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

@SpringBootTest(properties = "management.health.mail.enabled=false")
@AutoConfigureMockMvc
@Testcontainers
class TrashApiTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @Autowired
    MockMvc mvc;

    @Autowired
    MapRepository maps;

    @Autowired
    TrashService trash;

    @MockitoBean
    JavaMailSender mailSender;

    @Test
    void deletedMapsAndNodesStayRestorableUntilPurge() throws Exception {
        MockHttpSession session = login("trash@example.com");
        String created = mvc.perform(post("/api/maps").session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Inbox","theme":"light","hideDone":false,
                                "root":{"id":"root","text":"Inbox","done":false,"collapsed":false,"children":[
                                  {"id":"task","text":"Call","done":false,"collapsed":false,"children":[]}
                                ]}}
                                """))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String mapId = JsonPath.read(created, "$.id");

        mvc.perform(put("/api/maps/" + mapId).session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"version":1,"title":"Inbox","theme":"light","hideDone":false,
                                "root":{"id":"root","text":"Inbox","done":false,"collapsed":false,"children":[]}}
                                """))
                .andExpect(status().isOk());

        String listed = mvc.perform(get("/api/trash").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].kind").value("node"))
                .andExpect(jsonPath("$[0].title").value("Call"))
                .andReturn()
                .getResponse()
                .getContentAsString();
        String nodeTrashId = JsonPath.read(listed, "$[0].id");

        mvc.perform(post("/api/trash/" + nodeTrashId + "/restore").session(session).with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.kind").value("node"));
        mvc.perform(get("/api/maps/" + mapId).session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.root.children[0].text").value("Call"));

        mvc.perform(put("/api/maps/" + mapId).session(session).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"version":3,"title":"Inbox","theme":"light","hideDone":false,
                                "root":{"id":"root","text":"Inbox","done":false,"collapsed":false,"children":[]}}
                                """))
                .andExpect(status().isOk());
        String deletedAgain = mvc.perform(get("/api/trash").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].kind").value("node"))
                .andExpect(jsonPath("$[0].title").value("Call"))
                .andReturn()
                .getResponse()
                .getContentAsString();
        String keptNodeId = JsonPath.read(deletedAgain, "$[0].id");

        mvc.perform(delete("/api/maps/" + mapId).session(session).with(csrf())).andExpect(status().isNoContent());
        String both = mvc.perform(get("/api/trash").session(session))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        java.util.List<String> kinds = JsonPath.read(both, "$[*].kind");
        org.junit.jupiter.api.Assertions.assertTrue(kinds.contains("map"));
        org.junit.jupiter.api.Assertions.assertTrue(kinds.contains("node"));
        mvc.perform(post("/api/trash/" + keptNodeId + "/restore").session(session).with(csrf()))
                .andExpect(status().isConflict());
        mvc.perform(post("/api/trash/" + mapId + "/restore").session(session).with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.kind").value("map"));
        mvc.perform(get("/api/maps/" + mapId).session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.root.children").isEmpty());
        mvc.perform(get("/api/trash").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].kind").value("node"))
                .andExpect(jsonPath("$[0].mapTrashed").value(false));
        mvc.perform(post("/api/trash/" + keptNodeId + "/restore").session(session).with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.kind").value("node"));
        mvc.perform(get("/api/maps/" + mapId).session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.root.children[0].text").value("Call"));

        mvc.perform(delete("/api/maps/" + mapId).session(session).with(csrf())).andExpect(status().isNoContent());
        mvc.perform(get("/api/maps/" + mapId).session(session)).andExpect(status().isNotFound());
        mvc.perform(get("/api/trash").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].kind").value("map"));
        mvc.perform(post("/api/trash/" + mapId + "/restore").session(session).with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.kind").value("map"));
        mvc.perform(get("/api/maps/" + mapId).session(session)).andExpect(status().isOk());

        mvc.perform(delete("/api/maps/" + mapId).session(session).with(csrf())).andExpect(status().isNoContent());
        MapDocument stored = maps.findById(java.util.UUID.fromString(mapId)).orElseThrow();
        stored.moveToTrash(Instant.now().minus(31, ChronoUnit.DAYS));
        maps.save(stored);
        trash.purge(Instant.now());
        mvc.perform(get("/api/trash").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isEmpty());
        mvc.perform(post("/api/trash/" + mapId + "/restore").session(session).with(csrf()))
                .andExpect(status().isNotFound());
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
