package com.saborcearense.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import com.saborcearense.DeliveryApplication;
import com.saborcearense.model.BairroEntrega;
import com.saborcearense.model.ContaCliente;
import com.saborcearense.model.Pedido;
import com.saborcearense.model.Produto;
import com.saborcearense.repository.AcompanhamentoRepository;
import com.saborcearense.repository.BairroEntregaRepository;
import com.saborcearense.repository.ContaClienteRepository;
import com.saborcearense.repository.ItemCardapioRepository;
import com.saborcearense.repository.InicializacaoDadosRepository;
import com.saborcearense.repository.PedidoRepository;
import com.saborcearense.service.FuncionamentoRestauranteService;
import com.saborcearense.service.ContaClienteService;

class PersistenciaReinicioTest {
    @TempDir Path diretorio;

    @Test
    void contasESeusPedidosPersistemAposReiniciarComBancoEmDisco() {
        String url = "jdbc:h2:file:" + diretorio.resolve("contas").toAbsolutePath() + ";MODE=PostgreSQL";
        long contaId;
        long outraContaId;
        long produtoId;
        String sessao;
        try (ConfigurableApplicationContext contexto = iniciar(url)) {
            produtoId = contexto.getBean(ItemCardapioRepository.class).findAll().get(0).getId();
            ContaClienteRepository contas = contexto.getBean(ContaClienteRepository.class);
            ContaCliente conta = new ContaCliente();
            conta.setEmail("cliente@example.test");
            conta.setSenhaHash(new BCryptPasswordEncoder().encode("minha-senha"));
            conta.setEmailConfirmado(true);
            conta.setNome("Cliente");
            conta.setTelefone("12345678");
            conta.setEndereco("Rua A, 12");
            conta.setBairro("Tijuca");
            conta.setReferencia("Próximo à praça");
            conta.getFavoritos().add(produtoId);
            contaId = contas.saveAndFlush(conta).getId();
            ContaCliente outra = new ContaCliente();
            outra.setEmail("outra@example.test");
            outra.setSenhaHash(new BCryptPasswordEncoder().encode("outra-senha"));
            outra.setEmailConfirmado(true);
            outraContaId = contas.saveAndFlush(outra).getId();

            Pedido pedido = new Pedido();
            pedido.setClienteNome("Cliente");
            pedido.setTelefone("12345678");
            pedido.setEndereco("Rua A, 12");
            pedido.setFormaPagamento("Pix");
            pedido.setValorTotal(new BigDecimal("25.00"));
            pedido.setContaClienteId(contaId);
            contexto.getBean(PedidoRepository.class).saveAndFlush(pedido);
            sessao = contexto.getBean(ContaClienteService.class).entrar("cliente@example.test", "minha-senha");
        }
        try (ConfigurableApplicationContext contexto = iniciar(url)) {
            ContaClienteService service = contexto.getBean(ContaClienteService.class);
            ContaCliente conta = service.autenticar(sessao);
            assertEquals(contaId, conta.getId());
            assertEquals("cliente@example.test", conta.getEmail());
            assertEquals("Cliente", conta.getNome());
            assertEquals("12345678", conta.getTelefone());
            assertEquals("Rua A, 12", conta.getEndereco());
            assertEquals("Tijuca", conta.getBairro());
            assertEquals("Próximo à praça", conta.getReferencia());
            assertTrue(conta.getFavoritos().contains(produtoId));
            assertEquals(contaId, service.autenticar(service.entrar("cliente@example.test", "minha-senha")).getId());
            assertEquals(outraContaId, service.autenticar(service.entrar("outra@example.test", "outra-senha")).getId());
            PedidoRepository pedidos = contexto.getBean(PedidoRepository.class);
            assertEquals(1, pedidos.findByContaClienteIdOrderByDataCriacaoDesc(contaId).size());
            assertTrue(pedidos.findByContaClienteIdOrderByDataCriacaoDesc(outraContaId).isEmpty());
        }
    }

    @Test
    void cadastrosEAlteracoesPersistemAposReiniciarComBancoEmDisco() {
        String url = "jdbc:h2:file:" + diretorio.resolve("teste").toAbsolutePath() + ";MODE=PostgreSQL";
        long pratoId;
        long pedidoId;
        try (ConfigurableApplicationContext contexto = iniciar(url)) {
            BairroEntregaRepository bairros = contexto.getBean(BairroEntregaRepository.class);
            bairros.save(new BairroEntrega("Bairro persistente", new BigDecimal("8.50")));
            bairros.delete(bairros.findByNomeIgnoreCase("Tijuca").orElseThrow());
            Produto prato = new Produto();
            prato.setNome("Prato persistente");
            prato.setCategoria("CARNE");
            prato.setPreco(new BigDecimal("42.00"));
            prato.setDisponivel(true);
            pratoId = contexto.getBean(ItemCardapioRepository.class).save(prato).getId();
            AcompanhamentoRepository acompanhamentos = contexto.getBean(AcompanhamentoRepository.class);
            var acompanhamento = acompanhamentos.findByNomeIgnoreCase("Maionese").orElseThrow();
            acompanhamento.setDisponivel(false);
            acompanhamentos.save(acompanhamento);
            Pedido pedido = new Pedido();
            pedido.setClienteNome("Cliente");
            pedido.setTelefone("000");
            pedido.setEndereco("Rua Teste, 123");
            pedido.setFormaPagamento("Pix");
            pedido.setValorTotal(new BigDecimal("25.00"));
            pedido.setPrevisaoEntregaInicio(LocalDateTime.of(2026, 10, 29, 12, 10));
            pedido.setPrevisaoEntregaFim(LocalDateTime.of(2026, 10, 29, 12, 20));
            pedidoId = contexto.getBean(PedidoRepository.class).save(pedido).getId();
            contexto.getBean(FuncionamentoRestauranteService.class).alterar(false);
        }
        try (ConfigurableApplicationContext contexto = iniciar(url)) {
            var bairro = contexto.getBean(BairroEntregaRepository.class)
                    .findByNomeIgnoreCase("Bairro persistente").orElseThrow();
            assertEquals(0, bairro.getTaxa().compareTo(new BigDecimal("8.50")));
            assertFalse(contexto.getBean(BairroEntregaRepository.class).findByNomeIgnoreCase("Tijuca").isPresent());
            var prato = contexto.getBean(ItemCardapioRepository.class).findById(pratoId).orElseThrow();
            assertEquals("Prato persistente", prato.getNome());
            assertEquals(0, prato.getPreco().compareTo(new BigDecimal("42.00")));
            assertFalse(contexto.getBean(AcompanhamentoRepository.class)
                    .findByNomeIgnoreCase("Maionese").orElseThrow().isDisponivel());
            Pedido pedido = contexto.getBean(PedidoRepository.class).findById(pedidoId).orElseThrow();
            assertEquals(LocalDateTime.of(2026, 10, 29, 12, 10), pedido.getPrevisaoEntregaInicio());
            assertEquals(LocalDateTime.of(2026, 10, 29, 12, 20), pedido.getPrevisaoEntregaFim());
            var funcionamento = contexto.getBean(FuncionamentoRestauranteService.class).obterStatus();
            assertEquals("MANUAL", funcionamento.modo());
            assertFalse(funcionamento.aberto());
        }
    }

    @Test
    void cardapioEListaDeBairrosVaziosPermanecemVaziosAposReiniciar() {
        String url = "jdbc:h2:file:" + diretorio.resolve("vazio").toAbsolutePath() + ";MODE=PostgreSQL";
        try (ConfigurableApplicationContext contexto = iniciar(url)) {
            contexto.getBean(ItemCardapioRepository.class).deleteAll();
            contexto.getBean(BairroEntregaRepository.class).deleteAll();
        }
        try (ConfigurableApplicationContext contexto = iniciar(url)) {
            assertEquals(0, contexto.getBean(ItemCardapioRepository.class).count());
            assertEquals(0, contexto.getBean(BairroEntregaRepository.class).count());
        }
    }

    @Test
    void listaDeBairrosAtualizaUmaVezEPreservaAlteracoesPosteriores() {
        String url = "jdbc:h2:file:" + diretorio.resolve("lista-bairros").toAbsolutePath() + ";MODE=PostgreSQL";
        Map<String, String> taxas = Map.ofEntries(
                Map.entry("Andaraí", "5.00"), Map.entry("MEIER", "3.00"),
                Map.entry("Engenho Novo", "0.00"), Map.entry("Todos os Santos", "6.00"),
                Map.entry("Grajaú", "4.00"), Map.entry("Encantado", "7.00"),
                Map.entry("Engenho de Dentro", "6.00"), Map.entry("Tijuca", "7.00"),
                Map.entry("Sampaio", "3.00"), Map.entry("Lins de Vasconcelos", "3.00"),
                Map.entry("Jacaré", "5.00"), Map.entry("Mangueira", "6.00"),
                Map.entry("Rocha", "4.00"), Map.entry("Cachambi", "5.00"),
                Map.entry("Maracanã", "6.00"), Map.entry("Vila Isabel", "6.00"));
        long meierId;
        try (ConfigurableApplicationContext contexto = iniciar(url)) {
            BairroEntregaRepository bairros = contexto.getBean(BairroEntregaRepository.class);
            assertEquals(16, bairros.count());
            assertFalse(bairros.findByNomeIgnoreCase("Fátima").isPresent());
            BairroEntrega meier = bairros.findByNomeIgnoreCase("Méier").orElseThrow();
            meier.setNome("MEIER");
            meier.setTaxa(new BigDecimal("9.00"));
            meierId = bairros.save(meier).getId();
            BairroEntrega andarai = bairros.findByNomeIgnoreCase("Andaraí").orElseThrow();
            andarai.setTaxa(new BigDecimal("9.00"));
            bairros.save(andarai);
            bairros.delete(bairros.findByNomeIgnoreCase("Sampaio").orElseThrow());
            bairros.save(new BairroEntrega("Fatima", new BigDecimal("3.00")));
            bairros.save(new BairroEntrega("Bairro preservado", new BigDecimal("8.50")));
            contexto.getBean(InicializacaoDadosRepository.class).deleteById("bairros-lista-20261029");
        }

        try (ConfigurableApplicationContext contexto = iniciar(url)) {
            BairroEntregaRepository bairros = contexto.getBean(BairroEntregaRepository.class);
            assertEquals(17, bairros.count());
            assertFalse(bairros.findByNomeIgnoreCase("Fatima").isPresent());
            assertEquals(meierId, bairros.findByNomeIgnoreCase("MEIER").orElseThrow().getId());
            assertFalse(bairros.findByNomeIgnoreCase("Méier").isPresent());
            taxas.forEach((nome, valor) -> assertEquals(0,
                    bairros.findByNomeIgnoreCase(nome).orElseThrow().getTaxa().compareTo(new BigDecimal(valor))));
            assertEquals(0, bairros.findByNomeIgnoreCase("Bairro preservado").orElseThrow()
                    .getTaxa().compareTo(new BigDecimal("8.50")));
            BairroEntrega andarai = bairros.findByNomeIgnoreCase("Andaraí").orElseThrow();
            andarai.setTaxa(new BigDecimal("12.00"));
            bairros.save(andarai);
            bairros.delete(bairros.findByNomeIgnoreCase("Sampaio").orElseThrow());
        }
        try (ConfigurableApplicationContext contexto = iniciar(url)) {
            BairroEntregaRepository bairros = contexto.getBean(BairroEntregaRepository.class);
            assertEquals(0, bairros.findByNomeIgnoreCase("Andaraí").orElseThrow()
                    .getTaxa().compareTo(new BigDecimal("12.00")));
            assertFalse(bairros.findByNomeIgnoreCase("Sampaio").isPresent());
        }
    }

    @Test
    void taxaDeVilaIsabelAtualizaCadastroExistenteUmaVez() {
        String url = "jdbc:h2:file:" + diretorio.resolve("vila-isabel").toAbsolutePath() + ";MODE=PostgreSQL";
        long id;
        try (ConfigurableApplicationContext contexto = iniciar(url)) {
            BairroEntregaRepository bairros = contexto.getBean(BairroEntregaRepository.class);
            BairroEntrega vila = bairros.findByNomeIgnoreCase("Vila Isabel").orElseThrow();
            assertEquals(0, vila.getTaxa().compareTo(new BigDecimal("6.00")));
            vila.setTaxa(new BigDecimal("3.00"));
            id = bairros.save(vila).getId();
            BairroEntrega tijuca = bairros.findByNomeIgnoreCase("Tijuca").orElseThrow();
            tijuca.setTaxa(new BigDecimal("9.00"));
            bairros.save(tijuca);
            contexto.getBean(InicializacaoDadosRepository.class).deleteById("bairros-vila-isabel-6-reais");
        }
        try (ConfigurableApplicationContext contexto = iniciar(url)) {
            BairroEntregaRepository bairros = contexto.getBean(BairroEntregaRepository.class);
            BairroEntrega vila = bairros.findByNomeIgnoreCase("Vila Isabel").orElseThrow();
            assertEquals(id, vila.getId());
            assertEquals(0, vila.getTaxa().compareTo(new BigDecimal("6.00")));
            assertEquals(0, bairros.findByNomeIgnoreCase("Tijuca").orElseThrow()
                    .getTaxa().compareTo(new BigDecimal("9.00")));
            vila.setTaxa(new BigDecimal("8.00"));
            bairros.save(vila);
        }
        try (ConfigurableApplicationContext contexto = iniciar(url)) {
            BairroEntregaRepository bairros = contexto.getBean(BairroEntregaRepository.class);
            BairroEntrega vila = bairros.findByNomeIgnoreCase("Vila Isabel").orElseThrow();
            assertEquals(0, vila.getTaxa().compareTo(new BigDecimal("8.00")));
            bairros.delete(vila);
        }
        try (ConfigurableApplicationContext contexto = iniciar(url)) {
            assertFalse(contexto.getBean(BairroEntregaRepository.class)
                    .findByNomeIgnoreCase("Vila Isabel").isPresent());
        }
    }

    @Test
    void migracaoCadastraVilaIsabelQuandoAindaNaoExiste() {
        String url = "jdbc:h2:file:" + diretorio.resolve("vila-ausente").toAbsolutePath() + ";MODE=PostgreSQL";
        try (ConfigurableApplicationContext contexto = iniciar(url)) {
            BairroEntregaRepository bairros = contexto.getBean(BairroEntregaRepository.class);
            bairros.delete(bairros.findByNomeIgnoreCase("Vila Isabel").orElseThrow());
            contexto.getBean(InicializacaoDadosRepository.class).deleteById("bairros-vila-isabel-6-reais");
        }
        try (ConfigurableApplicationContext contexto = iniciar(url)) {
            var vila = contexto.getBean(BairroEntregaRepository.class)
                    .findByNomeIgnoreCase("Vila Isabel").orElseThrow();
            assertEquals(0, vila.getTaxa().compareTo(new BigDecimal("6.00")));
        }
    }

    private ConfigurableApplicationContext iniciar(String url) {
        return new SpringApplicationBuilder(DeliveryApplication.class).run(
                "--server.port=0",
                "--spring.datasource.url=" + url,
                "--spring.datasource.driver-class-name=org.h2.Driver",
                "--spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
                "--spring.jpa.hibernate.ddl-auto=update",
                "--spring.jpa.show-sql=false");
    }
}
