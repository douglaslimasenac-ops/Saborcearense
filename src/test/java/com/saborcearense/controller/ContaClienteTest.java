package com.saborcearense.controller;

import static org.hamcrest.Matchers.hasSize;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDateTime;
import java.time.LocalDate;
import java.time.ZoneId;
import java.math.BigDecimal;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saborcearense.repository.PedidoRepository;
import com.saborcearense.repository.ItemCardapioRepository;
import com.saborcearense.model.Produto;
import com.saborcearense.service.FuncionamentoRestauranteService;

import jakarta.servlet.http.Cookie;

@SpringBootTest(properties = {
        "app.admin.password=teste-local",
        "app.contas.public-url=https://example.test",
        "app.contas.email-from=restaurante@example.test",
        "spring.datasource.url=jdbc:h2:mem:conta_teste;DB_CLOSE_DELAY=-1;MODE=PostgreSQL"
})
@AutoConfigureMockMvc
@Transactional
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class ContaClienteTest {
    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper mapper;
    @Autowired private FuncionamentoRestauranteService funcionamento;
    @Autowired private PedidoRepository pedidos;
    @Autowired private ItemCardapioRepository produtos;
    @MockBean private JavaMailSender email;

    @BeforeEach
    void abrirRestaurante() {
        funcionamento.alterar(true);
    }

    @Test
    void contaProtegeDadosEConservaHistoricoAoLimparPainel() throws Exception {
        String confirmacao = cadastrar("cliente@example.test");
        mvc.perform(post("/api/conta/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"cliente@example.test\",\"senha\":\"minha-senha\"}"))
                .andExpect(status().isUnauthorized());
        confirmar(confirmacao);
        mvc.perform(post("/api/conta/auth/confirmar").contentType(MediaType.APPLICATION_JSON)
                .content("{\"token\":\"" + confirmacao + "\",\"senha\":\"outra-senha\"}"))
                .andExpect(status().isBadRequest());
        Cookie conta = entrar("cliente@example.test");

        mvc.perform(put("/api/conta/perfil").cookie(conta).contentType(MediaType.APPLICATION_JSON)
                .content("{\"nome\":\"Cliente\"}")).andExpect(status().isForbidden());
        mvc.perform(put("/api/conta/perfil").cookie(conta).header("X-Conta-Cliente", "1")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"nome\":\"Cliente\",\"telefone\":\"12345678\",\"endereco\":\"Rua A, 12\",\"bairro\":\"Tijuca\",\"referencia\":\"Próximo à praça\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.endereco").value("Rua A, 12"));
        String[] dias = {"SEGUNDA", "TERCA", "QUARTA", "QUINTA", "SEXTA", "SABADO", "DOMINGO"};
        int hoje = LocalDate.now(ZoneId.of("America/Sao_Paulo")).getDayOfWeek().getValue() - 1;
        Produto pratoHoje = pratoDoDia("AAA prato hoje", dias[hoje]);
        Produto pratoOutroDia = pratoDoDia("AAA prato outro dia", dias[(hoje + 1) % 7]);
        mvc.perform(get("/api/conta/sugestoes").cookie(conta)).andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == " + pratoHoje.getId() + ")]", hasSize(1)))
                .andExpect(jsonPath("$[?(@.id == " + pratoOutroDia.getId() + ")]", hasSize(0)));
        String catalogo = mvc.perform(get("/api/cardapio")).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        long produto = mapper.readTree(catalogo).get(0).get("id").asLong();
        mvc.perform(put("/api/conta/favoritos/{id}", produto).cookie(conta).header("X-Conta-Cliente", "1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.favoritos", hasSize(1)));
        mvc.perform(get("/api/conta/sugestoes").cookie(conta)).andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == " + produto + ")]", hasSize(0)));

        String pedido = "{\"clienteNome\":\"Cliente\",\"telefone\":\"12345678\",\"endereco\":\"RETIRADA\","
                + "\"formaPagamento\":\"Pix\",\"valorTotal\":25,\"contaClienteId\":999,"
                + "\"itens\":\"[{\\\"nome\\\":\\\"Prato\\\",\\\"quantidade\\\":1,\\\"preco\\\":25}]\"}";
        mvc.perform(post("/api/pedidos").cookie(conta).contentType(MediaType.APPLICATION_JSON).content(pedido))
                .andExpect(status().isForbidden());
        String resposta = mvc.perform(post("/api/pedidos").cookie(conta).header("X-Conta-Cliente", "1")
                .contentType(MediaType.APPLICATION_JSON).content(pedido))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        long numero = mapper.readTree(resposta).get("numeroPedido").asLong();
        mvc.perform(post("/api/pedidos").contentType(MediaType.APPLICATION_JSON).content(pedido))
                .andExpect(status().isOk());
        mvc.perform(get("/api/conta/pedidos").cookie(conta))
                .andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].numeroPedido").value(numero));
        mvc.perform(get("/api/conta/pedidos")).andExpect(status().isUnauthorized());
        String confirmacaoOutra = cadastrar("outra-conta@example.test");
        confirmar(confirmacaoOutra);
        Cookie outraConta = entrar("outra-conta@example.test");
        mvc.perform(get("/api/conta/pedidos").cookie(outraConta))
                .andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(0)));
        mvc.perform(get("/api/conta/perfil").cookie(outraConta))
                .andExpect(status().isOk()).andExpect(jsonPath("$.favoritos", hasSize(0)));

        var registro = pedidos.findByNumeroPedido(numero).orElseThrow();
        registro.setStatus("ENTREGUE");
        registro.setDataCriacao(LocalDateTime.now().minusDays(3));
        registro.setImpressaoPendente(false);
        pedidos.saveAndFlush(registro);
        String loginAdmin = mvc.perform(post("/api/admin/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"admin\",\"password\":\"teste-local\"}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String admin = "Bearer " + mapper.readTree(loginAdmin).get("token").asText();
        mvc.perform(delete("/api/pedidos/historico-antigo").header("Authorization", admin))
                .andExpect(status().isOk());
        mvc.perform(get("/api/pedidos").header("Authorization", admin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.numeroPedido == " + numero + ")]", hasSize(0)));
        mvc.perform(get("/api/conta/pedidos").cookie(conta))
                .andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(1)));
    }

    @Test
    void redefinicaoDeSenhaRevogaSessoes() throws Exception {
        String confirmacao = cadastrar("outra@example.test");
        confirmar(confirmacao);
        Cookie conta = entrar("outra@example.test");
        mvc.perform(post("/api/conta/auth/recuperar").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"outra@example.test\"}"))
                .andExpect(status().isAccepted());
        ArgumentCaptor<SimpleMailMessage> mensagens = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(email, org.mockito.Mockito.times(2)).send(mensagens.capture());
        Matcher matcher = Pattern.compile("#redefinir=([0-9a-f]{64})").matcher(mensagens.getAllValues().get(1).getText());
        assertTrue(matcher.find());
        String corpo = "{\"token\":\"" + matcher.group(1) + "\",\"senha\":\"nova-senha\"}";
        mvc.perform(post("/api/conta/auth/redefinir").contentType(MediaType.APPLICATION_JSON).content(corpo))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/conta/perfil").cookie(conta)).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/conta/auth/redefinir").contentType(MediaType.APPLICATION_JSON).content(corpo))
                .andExpect(status().isBadRequest());
    }

    private String cadastrar(String endereco) throws Exception {
        mvc.perform(post("/api/conta/auth/cadastro").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + endereco + "\"}")).andExpect(status().isAccepted());
        ArgumentCaptor<SimpleMailMessage> mensagem = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(email, org.mockito.Mockito.atLeastOnce()).send(mensagem.capture());
        var mensagens = mensagem.getAllValues();
        Matcher matcher = Pattern.compile("#confirmar=([0-9a-f]{64})").matcher(mensagens.get(mensagens.size() - 1).getText());
        assertTrue(matcher.find());
        return matcher.group(1);
    }

    private Produto pratoDoDia(String nome, String dia) {
        Produto produto = new Produto();
        produto.setNome(nome);
        produto.setCategoria("PRATOS_DO_DIA");
        produto.setDiaSemana(dia);
        produto.setPreco(BigDecimal.TEN);
        return produtos.saveAndFlush(produto);
    }

    private void confirmar(String token) throws Exception {
        mvc.perform(post("/api/conta/auth/confirmar").contentType(MediaType.APPLICATION_JSON)
                .content("{\"token\":\"" + token + "\",\"senha\":\"minha-senha\"}"))
                .andExpect(status().isNoContent());
    }

    private Cookie entrar(String endereco) throws Exception {
        var resposta = mvc.perform(post("/api/conta/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + endereco + "\",\"senha\":\"minha-senha\"}"))
                .andExpect(status().isNoContent()).andReturn().getResponse();
        assertTrue(resposta.getHeader("Set-Cookie").contains("HttpOnly"));
        assertTrue(resposta.getHeader("Set-Cookie").contains("SameSite=Strict"));
        Cookie cookie = resposta.getCookie("sc_conta");
        assertNotNull(cookie);
        return cookie;
    }
}
