package com.saborcearense.controller;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest(properties = "app.admin.password=teste-local")
@AutoConfigureMockMvc
class PwaAdminTest {
    @Autowired private MockMvc mvc;

    @Test
    void paginasSolicitamTemaClaroNoCelular() throws Exception {
        for (String pagina : new String[] {"/index.html", "/carrinho.html", "/acompanhar.html", "/admin.html", "/admin-offline.html"}) {
            mvc.perform(get(pagina)).andExpect(status().isOk())
                    .andExpect(content().string(containsString("name=\"color-scheme\" content=\"light\"")));
        }
        mvc.perform(get("/style.css")).andExpect(status().isOk())
                .andExpect(content().string(containsString("color-scheme: only light")));
    }

    @Test
    void recursosDoAplicativoSaoServidosPeloSpring() throws Exception {
        mvc.perform(get("/admin-manifest.json"))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith("application/json"));
        mvc.perform(get("/admin-sw.js")).andExpect(status().isOk());
        mvc.perform(get("/admin-offline.html")).andExpect(status().isOk());
        mvc.perform(get("/imagens/app/admin-192.png"))
                .andExpect(status().isOk()).andExpect(content().contentTypeCompatibleWith("image/png"));
        mvc.perform(get("/imagens/app/admin-512.png"))
                .andExpect(status().isOk()).andExpect(content().contentTypeCompatibleWith("image/png"));
        mvc.perform(get("/imagens/app/admin-maskable-512.png"))
                .andExpect(status().isOk()).andExpect(content().contentTypeCompatibleWith("image/png"));
    }
}
