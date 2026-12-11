package com.saborcearense.controller;

import static org.hamcrest.Matchers.hasSize;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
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
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saborcearense.repository.PedidoRepository;
import com.saborcearense.repository.ItemCardapioRepository;
import com.saborcearense.repository.ContaClienteRepository;
import com.saborcearense.model.ContaCliente;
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
    @Autowired private ContaClienteRepository contas;
    @MockBean private JavaMailSender email;

    @BeforeEach
    void abrirRestaurante() {
        funcionamento.alterar(true);
    }

    @Test
    void contaProtegeDadosEConservaHistoricoAoLimparPainel() throws Exception {
        cadastrar("cliente@example.test");
        verifyNoInteractions(email);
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
                .andExpect(jsonPath("$[0].numeroPedido").value(numero))
                .andExpect(jsonPath("$[0].retirada").value(true));
        mvc.perform(get("/api/conta/pedidos")).andExpect(status().isUnauthorized());
        cadastrar("outra-conta@example.test");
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
    void enderecosSaoPrivadosMigradosEPermitemEscolherPrincipal() throws Exception {
        cadastrar("enderecos@example.test");
        Cookie conta = entrar("enderecos@example.test");
        mvc.perform(put("/api/conta/perfil").cookie(conta).header("X-Conta-Cliente", "1")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"nome\":\"Cliente\",\"endereco\":\"Rua Antiga, 1\",\"bairro\":\"Tijuca\",\"referencia\":\"Praça\"}"))
                .andExpect(status().isOk());
        String migrados = mvc.perform(get("/api/conta/enderecos").cookie(conta))
                .andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].endereco").value("Rua Antiga, 1"))
                .andExpect(jsonPath("$[0].principal").value(true)).andReturn().getResponse().getContentAsString();
        long antigo = mapper.readTree(migrados).get(0).get("id").asLong();
        String trabalho = "{\"apelido\":\"Trabalho\",\"endereco\":\"Rua Nova, 2\",\"bairro\":\"Tijuca\",\"referencia\":\"\",\"principal\":true}";
        mvc.perform(post("/api/conta/enderecos").cookie(conta).contentType(MediaType.APPLICATION_JSON).content(trabalho))
                .andExpect(status().isForbidden());
        String criado = mvc.perform(post("/api/conta/enderecos").cookie(conta).header("X-Conta-Cliente", "1")
                .contentType(MediaType.APPLICATION_JSON).content(trabalho))
                .andExpect(status().isOk()).andExpect(jsonPath("$.principal").value(true)).andReturn().getResponse().getContentAsString();
        long novo = mapper.readTree(criado).get("id").asLong();
        mvc.perform(get("/api/conta/enderecos").cookie(conta)).andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].principal").value(false)).andExpect(jsonPath("$[1].principal").value(true));
        cadastrar("endereco-outra@example.test");
        Cookie outra = entrar("endereco-outra@example.test");
        mvc.perform(delete("/api/conta/enderecos/{id}", novo).cookie(outra).header("X-Conta-Cliente", "1"))
                .andExpect(status().isNotFound());
        mvc.perform(put("/api/conta/enderecos/{id}", novo).cookie(outra).header("X-Conta-Cliente", "1")
                .contentType(MediaType.APPLICATION_JSON).content(trabalho)).andExpect(status().isNotFound());
        mvc.perform(get("/api/conta/enderecos")).andExpect(status().isUnauthorized());
        mvc.perform(delete("/api/conta/enderecos/{id}", novo).cookie(conta).header("X-Conta-Cliente", "1"))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/conta/enderecos").cookie(conta)).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].principal").value(true));
        mvc.perform(delete("/api/conta/enderecos/{id}", antigo).cookie(conta).header("X-Conta-Cliente", "1"))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/conta/enderecos").cookie(conta)).andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void redefinicaoDeSenhaRevogaSessoes() throws Exception {
        cadastrar("outra@example.test");
        ContaCliente verificada = contas.findByEmail("outra@example.test").orElseThrow();
        verificada.setEmailConfirmado(true);
        contas.saveAndFlush(verificada);
        Cookie conta = entrar("outra@example.test");
        mvc.perform(post("/api/conta/auth/recuperar").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"outra@example.test\"}"))
                .andExpect(status().isAccepted());
        ArgumentCaptor<SimpleMailMessage> mensagens = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(email).send(mensagens.capture());
        Matcher matcher = Pattern.compile("#redefinir=([0-9a-f]{64})").matcher(mensagens.getValue().getText());
        assertTrue(matcher.find());
        String corpo = "{\"token\":\"" + matcher.group(1) + "\",\"senha\":\"nova-senha\"}";
        mvc.perform(post("/api/conta/auth/redefinir").contentType(MediaType.APPLICATION_JSON).content(corpo))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/conta/perfil").cookie(conta)).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/conta/auth/redefinir").contentType(MediaType.APPLICATION_JSON).content(corpo))
                .andExpect(status().isBadRequest());
    }

    @Test
    void cadastroSemConfirmacaoProtegeSenhaERecusaDuplicatas() throws Exception {
        mvc.perform(post("/api/conta/auth/cadastro").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"cliente@example.test\",\"senha\":\"curta\"}"))
                .andExpect(status().isBadRequest());
        cadastrar("cliente@example.test");
        ContaCliente conta = contas.findByEmail("cliente@example.test").orElseThrow();
        assertFalse(conta.isEmailConfirmado());
        assertTrue(Boolean.TRUE.equals(conta.getCadastroSemConfirmacao()));
        assertTrue(new BCryptPasswordEncoder().matches("minha-senha", conta.getSenhaHash()));
        mvc.perform(post("/api/conta/auth/cadastro").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"CLIENTE@example.test\",\"senha\":\"outra-senha\"}"))
                .andExpect(status().isConflict());
        entrar("cliente@example.test");
        mvc.perform(post("/api/conta/auth/recuperar").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"cliente@example.test\"}"))
                .andExpect(status().isAccepted());
        verifyNoInteractions(email);
    }

    @Test
    void cadastroAntigoPendenteNaoPermiteSenhaFicticia() throws Exception {
        ContaCliente pendente = new ContaCliente();
        pendente.setEmail("pendente@example.test");
        pendente.setSenhaHash(new BCryptPasswordEncoder().encode("senha-ficticia-para-comparacao"));
        contas.saveAndFlush(pendente);
        mvc.perform(post("/api/conta/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"pendente@example.test\",\"senha\":\"senha-ficticia-para-comparacao\"}"))
                .andExpect(status().isUnauthorized());
        mvc.perform(post("/api/conta/auth/cadastro").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"pendente@example.test\",\"senha\":\"outra-senha\"}"))
                .andExpect(status().isConflict());
    }

    private void cadastrar(String endereco) throws Exception {
        mvc.perform(post("/api/conta/auth/cadastro").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + endereco + "\",\"senha\":\"minha-senha\"}"))
                .andExpect(status().isNoContent());
    }

    private Produto pratoDoDia(String nome, String dia) {
        Produto produto = new Produto();
        produto.setNome(nome);
        produto.setCategoria("PRATOS_DO_DIA");
        produto.setDiaSemana(dia);
        produto.setPreco(BigDecimal.TEN);
        return produtos.saveAndFlush(produto);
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
