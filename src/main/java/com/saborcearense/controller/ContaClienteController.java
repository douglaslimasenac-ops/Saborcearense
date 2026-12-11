package com.saborcearense.controller;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.saborcearense.model.ContaCliente;
import com.saborcearense.model.EnderecoCliente;
import com.saborcearense.model.Pedido;
import com.saborcearense.model.Produto;
import com.saborcearense.repository.ContaClienteRepository;
import com.saborcearense.repository.EnderecoClienteRepository;
import com.saborcearense.repository.ItemCardapioRepository;
import com.saborcearense.repository.PedidoRepository;
import com.saborcearense.service.ContaClienteService;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

@RestController
@RequestMapping("/api/conta")
@Validated
public class ContaClienteController {
    private final ContaClienteService service;
    private final ContaClienteRepository contas;
    private final PedidoRepository pedidos;
    private final ItemCardapioRepository produtos;
    private final EnderecoClienteRepository enderecos;

    public ContaClienteController(ContaClienteService service, ContaClienteRepository contas,
            PedidoRepository pedidos, ItemCardapioRepository produtos, EnderecoClienteRepository enderecos) {
        this.service = service;
        this.contas = contas;
        this.pedidos = pedidos;
        this.produtos = produtos;
        this.enderecos = enderecos;
    }

    record EmailRequest(@NotBlank @Email @Size(max = 254) String email) {}
    record LoginRequest(@NotBlank @Email @Size(max = 254) String email, String senha) {}
    record TokenRequest(String token, String senha) {}
    record PerfilRequest(@Size(max = 150) String nome, @Size(max = 30) String telefone,
            @Size(max = 250) String endereco, @Size(max = 100) String bairro,
            @Size(max = 250) String referencia) {}
    record Perfil(String email, String nome, String telefone, String endereco, String bairro,
            String referencia, Set<Long> favoritos) {}
    record EnderecoRequest(@NotBlank @Size(max = 50) String apelido,
            @NotBlank @Size(max = 250) String endereco, @NotBlank @Size(max = 100) String bairro,
            @Size(max = 250) String referencia, boolean principal) {}
    record EnderecoResposta(Long id, String apelido, String endereco, String bairro, String referencia, boolean principal) {}
    record PedidoConta(Long numeroPedido, String status, LocalDateTime dataCriacao,
            java.math.BigDecimal valorTotal, String itens, boolean retirada) {}

    @PostMapping("/auth/cadastro")
    public ResponseEntity<Void> cadastrar(@Valid @RequestBody LoginRequest dados) {
        service.cadastrar(dados.email(), dados.senha());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/auth/confirmar")
    public ResponseEntity<Void> confirmar(@Valid @RequestBody TokenRequest dados) {
        service.confirmarEmail(dados.token(), dados.senha());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/auth/recuperar")
    public ResponseEntity<Void> recuperar(@Valid @RequestBody EmailRequest dados) {
        service.solicitarRecuperacao(dados.email());
        return ResponseEntity.accepted().build();
    }

    @PostMapping("/auth/redefinir")
    public ResponseEntity<Void> redefinir(@Valid @RequestBody TokenRequest dados) {
        service.redefinirSenha(dados.token(), dados.senha());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/auth/login")
    public ResponseEntity<Void> entrar(@Valid @RequestBody LoginRequest dados, HttpServletRequest request) {
        String token = service.entrar(dados.email(), dados.senha());
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, cookie(token, request, Duration.ofDays(30)).toString()).build();
    }

    @PostMapping("/sair")
    public ResponseEntity<Void> sair(@CookieValue(value = "sc_conta", required = false) String token,
            @RequestHeader(value = "X-Conta-Cliente", required = false) String marcador, HttpServletRequest request) {
        validarMarcador(marcador);
        service.sair(token);
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, cookie("", request, Duration.ZERO).toString()).build();
    }

    @GetMapping("/perfil")
    @Transactional(readOnly = true)
    public Perfil perfil(@CookieValue(value = "sc_conta", required = false) String token) {
        return perfilDe(exigirConta(token));
    }

    @PutMapping("/perfil")
    @Transactional
    public Perfil atualizarPerfil(@CookieValue(value = "sc_conta", required = false) String token,
            @RequestHeader(value = "X-Conta-Cliente", required = false) String marcador,
            @Valid @RequestBody PerfilRequest dados) {
        validarMarcador(marcador);
        ContaCliente conta = exigirConta(token);
        conta.setNome(limpar(dados.nome()));
        conta.setTelefone(limpar(dados.telefone()));
        conta.setEndereco(limpar(dados.endereco()));
        conta.setBairro(limpar(dados.bairro()));
        conta.setReferencia(limpar(dados.referencia()));
        return perfilDe(contas.save(conta));
    }

    @GetMapping("/enderecos")
    @Transactional
    public List<EnderecoResposta> listarEnderecos(@CookieValue(value = "sc_conta", required = false) String token) {
        ContaCliente conta = prepararEnderecos(token);
        return enderecos.findByContaIdOrderByIdAsc(conta.getId()).stream().map(ContaClienteController::enderecoDe).toList();
    }

    @PostMapping("/enderecos")
    @Transactional
    public EnderecoResposta criarEndereco(@CookieValue(value = "sc_conta", required = false) String token,
            @RequestHeader(value = "X-Conta-Cliente", required = false) String marcador,
            @Valid @RequestBody EnderecoRequest dados) {
        validarMarcador(marcador);
        ContaCliente conta = prepararEnderecos(token);
        List<EnderecoCliente> existentes = enderecos.findByContaIdOrderByIdAsc(conta.getId());
        EnderecoCliente endereco = new EnderecoCliente();
        endereco.setContaId(conta.getId());
        preencherEndereco(endereco, dados);
        if (existentes.isEmpty() || dados.principal()) {
            existentes.forEach(item -> item.setPrincipal(false));
            endereco.setPrincipal(true);
        }
        return enderecoDe(enderecos.save(endereco));
    }

    @PutMapping("/enderecos/{id}")
    @Transactional
    public EnderecoResposta atualizarEndereco(@CookieValue(value = "sc_conta", required = false) String token,
            @RequestHeader(value = "X-Conta-Cliente", required = false) String marcador, @PathVariable Long id,
            @Valid @RequestBody EnderecoRequest dados) {
        validarMarcador(marcador);
        ContaCliente conta = prepararEnderecos(token);
        EnderecoCliente endereco = enderecos.findByIdAndContaId(id, conta.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Endereço não encontrado"));
        preencherEndereco(endereco, dados);
        if (dados.principal()) {
            enderecos.findByContaIdOrderByIdAsc(conta.getId()).forEach(item -> item.setPrincipal(item.getId().equals(id)));
        }
        return enderecoDe(enderecos.save(endereco));
    }

    @DeleteMapping("/enderecos/{id}")
    @Transactional
    public ResponseEntity<Void> excluirEndereco(@CookieValue(value = "sc_conta", required = false) String token,
            @RequestHeader(value = "X-Conta-Cliente", required = false) String marcador, @PathVariable Long id) {
        validarMarcador(marcador);
        ContaCliente conta = prepararEnderecos(token);
        EnderecoCliente endereco = enderecos.findByIdAndContaId(id, conta.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Endereço não encontrado"));
        enderecos.delete(endereco);
        if (endereco.isPrincipal()) {
            enderecos.flush();
            enderecos.findByContaIdOrderByIdAsc(conta.getId()).stream().findFirst().ifPresent(item -> item.setPrincipal(true));
        }
        return ResponseEntity.noContent().build();
    }

    private ContaCliente prepararEnderecos(String token) {
        ContaCliente autenticada = exigirConta(token);
        ContaCliente conta = contas.bloquearPorId(autenticada.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Entre na sua conta"));
        if (!Boolean.TRUE.equals(conta.getEnderecosMigrados())) {
            if (java.util.stream.Stream.of(conta.getEndereco(), conta.getBairro(), conta.getReferencia())
                    .anyMatch(valor -> valor != null && !valor.isBlank())) {
                EnderecoCliente anterior = new EnderecoCliente();
                anterior.setContaId(conta.getId());
                anterior.setApelido("Endereço salvo");
                anterior.setEndereco(conta.getEndereco() == null ? "" : conta.getEndereco());
                anterior.setBairro(conta.getBairro() == null ? "" : conta.getBairro());
                anterior.setReferencia(conta.getReferencia());
                anterior.setPrincipal(true);
                enderecos.save(anterior);
            }
            conta.setEnderecosMigrados(true);
        }
        return conta;
    }

    private static void preencherEndereco(EnderecoCliente endereco, EnderecoRequest dados) {
        endereco.setApelido(dados.apelido().trim());
        endereco.setEndereco(dados.endereco().trim());
        endereco.setBairro(dados.bairro().trim());
        endereco.setReferencia(limpar(dados.referencia()));
    }

    private static EnderecoResposta enderecoDe(EnderecoCliente endereco) {
        return new EnderecoResposta(endereco.getId(), endereco.getApelido(), endereco.getEndereco(),
                endereco.getBairro(), endereco.getReferencia(), endereco.isPrincipal());
    }

    @GetMapping("/pedidos")
    @Transactional(readOnly = true)
    public List<PedidoConta> historico(@CookieValue(value = "sc_conta", required = false) String token) {
        return pedidos.findByContaClienteIdOrderByDataCriacaoDesc(exigirConta(token).getId()).stream()
                .map(ContaClienteController::resumoPedido).toList();
    }

    @PutMapping("/favoritos/{id}")
    @Transactional
    public Perfil favoritar(@CookieValue(value = "sc_conta", required = false) String token,
            @RequestHeader(value = "X-Conta-Cliente", required = false) String marcador, @PathVariable Long id) {
        validarMarcador(marcador);
        ContaCliente conta = exigirConta(token);
        if (!produtos.existsById(id)) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Produto não encontrado");
        conta.getFavoritos().add(id);
        return perfilDe(contas.save(conta));
    }

    @DeleteMapping("/favoritos/{id}")
    @Transactional
    public Perfil desfavoritar(@CookieValue(value = "sc_conta", required = false) String token,
            @RequestHeader(value = "X-Conta-Cliente", required = false) String marcador, @PathVariable Long id) {
        validarMarcador(marcador);
        ContaCliente conta = exigirConta(token);
        conta.getFavoritos().remove(id);
        return perfilDe(contas.save(conta));
    }

    @GetMapping("/sugestoes")
    @Transactional(readOnly = true)
    public List<Produto> sugestoes(@CookieValue(value = "sc_conta", required = false) String token) {
        ContaCliente conta = exigirConta(token);
        int dia = java.time.LocalDate.now(java.time.ZoneId.of("America/Sao_Paulo")).getDayOfWeek().getValue();
        String diaAtual = List.of("SEGUNDA", "TERCA", "QUARTA", "QUINTA", "SEXTA", "SABADO", "DOMINGO").get(dia - 1);
        List<Produto> disponiveis = produtos.findAll().stream().filter(Produto::isDisponivel)
                .filter(p -> !"PRATOS_DO_DIA".equalsIgnoreCase(p.getCategoria())
                        || diaAtual.equalsIgnoreCase(p.getDiaSemana())).toList();
        Set<String> categorias = disponiveis.stream().filter(p -> conta.getFavoritos().contains(p.getId()))
                .map(Produto::getCategoria).collect(java.util.stream.Collectors.toSet());
        return disponiveis.stream()
                .filter(p -> !conta.getFavoritos().contains(p.getId()))
                .sorted(java.util.Comparator.comparing((Produto p) -> !categorias.contains(p.getCategoria()))
                        .thenComparing(Produto::getNome))
                .limit(6).toList();
    }

    private ContaCliente exigirConta(String token) {
        ContaCliente conta = service.autenticar(token);
        if (conta == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Entre na sua conta");
        return conta;
    }

    private static Perfil perfilDe(ContaCliente conta) {
        return new Perfil(conta.getEmail(), conta.getNome(), conta.getTelefone(), conta.getEndereco(),
                conta.getBairro(), conta.getReferencia(), Set.copyOf(conta.getFavoritos()));
    }

    private static PedidoConta resumoPedido(Pedido pedido) {
        boolean retirada = pedido.getEndereco() != null
                && pedido.getEndereco().trim().regionMatches(true, 0, "RETIRADA", 0, "RETIRADA".length());
        return new PedidoConta(pedido.getNumeroPedido(), pedido.getStatus(), pedido.getDataCriacao(),
                pedido.getValorTotal(), pedido.getItens(), retirada);
    }

    private static String limpar(String valor) {
        return valor == null ? null : valor.trim();
    }

    public static void validarMarcador(String marcador) {
        if (!"1".equals(marcador)) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Requisição inválida");
    }

    private static ResponseCookie cookie(String valor, HttpServletRequest request, Duration validade) {
        boolean seguro = request.isSecure() || "https".equalsIgnoreCase(request.getHeader("X-Forwarded-Proto"));
        return ResponseCookie.from("sc_conta", valor).httpOnly(true).secure(seguro).sameSite("Strict")
                .path("/").maxAge(validade).build();
    }
}
