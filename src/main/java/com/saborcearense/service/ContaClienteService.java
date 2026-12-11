package com.saborcearense.service;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Locale;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.saborcearense.model.ContaCliente;
import com.saborcearense.model.CredencialCliente;
import com.saborcearense.repository.ContaClienteRepository;
import com.saborcearense.repository.CredencialClienteRepository;

@Service
public class ContaClienteService {
    private static final String SESSAO = "SESSAO";
    private static final String CONFIRMACAO = "CONFIRMACAO";
    private static final String REDEFINICAO = "REDEFINICAO";
    private final ContaClienteRepository contas;
    private final CredencialClienteRepository credenciais;
    private final ObjectProvider<JavaMailSender> email;
    private final String urlPublica;
    private final String remetente;
    private final BCryptPasswordEncoder senhas = new BCryptPasswordEncoder();
    private final String senhaFicticia = senhas.encode("senha-ficticia-para-comparacao");
    private final SecureRandom aleatorio = new SecureRandom();

    public ContaClienteService(ContaClienteRepository contas, CredencialClienteRepository credenciais,
            ObjectProvider<JavaMailSender> email,
            @Value("${app.contas.public-url:}") String urlPublica,
            @Value("${app.contas.email-from:}") String remetente) {
        this.contas = contas;
        this.credenciais = credenciais;
        this.email = email;
        this.urlPublica = urlPublica;
        this.remetente = remetente;
    }

    @Transactional
    public void cadastrar(String endereco, String senha) {
        validarSenha(senha);
        String normalizado = normalizarEmail(endereco);
        if (contas.findByEmail(normalizado).isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "E-mail já cadastrado");
        }
        ContaCliente conta = new ContaCliente();
        conta.setEmail(normalizado);
        conta.setSenhaHash(senhas.encode(senha));
        conta.setCadastroSemConfirmacao(true);
        contas.saveAndFlush(conta);
    }

    @Transactional
    public void confirmarEmail(String token, String senha) {
        validarSenha(senha);
        CredencialCliente credencial = consumir(token, CONFIRMACAO);
        ContaCliente conta = contas.findById(credencial.getContaId())
                .orElseThrow(() -> invalido("Link inválido ou expirado"));
        conta.setSenhaHash(senhas.encode(senha));
        conta.setEmailConfirmado(true);
        credenciais.delete(credencial);
    }

    @Transactional
    public String entrar(String endereco, String senha) {
        ContaCliente conta = contas.findByEmail(normalizarEmail(endereco)).orElse(null);
        boolean senhaValida = senha != null && senha.getBytes(StandardCharsets.UTF_8).length <= 72
                && senhas.matches(senha, conta == null ? senhaFicticia : conta.getSenhaHash());
        if (conta == null || !acessoLiberado(conta) || !senhaValida) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "E-mail ou senha inválidos");
        }
        return criarCredencial(conta.getId(), SESSAO, Duration.ofDays(30));
    }

    @Transactional(readOnly = true)
    public ContaCliente autenticar(String token) {
        if (token == null || token.isBlank()) return null;
        CredencialCliente credencial = credenciais.findById(hash(token)).orElse(null);
        if (credencial == null || !SESSAO.equals(credencial.getTipo())
                || !credencial.getExpiraEm().isAfter(Instant.now())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sessão expirada");
        }
        return contas.findById(credencial.getContaId())
                .filter(ContaClienteService::acessoLiberado)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sessão inválida"));
    }

    @Transactional
    public void sair(String token) {
        if (token != null && !token.isBlank()) credenciais.deleteById(hash(token));
    }

    @Transactional
    public void solicitarRecuperacao(String endereco) {
        validarConfiguracaoEmail();
        contas.findByEmail(normalizarEmail(endereco)).ifPresent(conta -> {
            if (conta.isEmailConfirmado()) enviarToken(conta, REDEFINICAO);
            else if (!Boolean.TRUE.equals(conta.getCadastroSemConfirmacao())) enviarToken(conta, CONFIRMACAO);
        });
    }

    @Transactional
    public void redefinirSenha(String token, String senha) {
        validarSenha(senha);
        CredencialCliente credencial = consumir(token, REDEFINICAO);
        ContaCliente conta = contas.findById(credencial.getContaId())
                .orElseThrow(() -> invalido("Link inválido ou expirado"));
        conta.setSenhaHash(senhas.encode(senha));
        credenciais.deleteByContaIdAndTipo(conta.getId(), SESSAO);
        credenciais.deleteByContaIdAndTipo(conta.getId(), REDEFINICAO);
    }

    private CredencialCliente consumir(String token, String tipo) {
        if (token == null || !token.matches("[0-9a-f]{64}")) throw invalido("Link inválido ou expirado");
        CredencialCliente credencial = credenciais.bloquearPorHash(hash(token))
                .orElseThrow(() -> invalido("Link inválido ou expirado"));
        if (!tipo.equals(credencial.getTipo()) || !credencial.getExpiraEm().isAfter(Instant.now())) {
            throw invalido("Link inválido ou expirado");
        }
        return credencial;
    }

    private void enviarToken(ContaCliente conta, String tipo) {
        JavaMailSender remetenteEmail = validarConfiguracaoEmail();
        credenciais.deleteByContaIdAndTipo(conta.getId(), tipo);
        String token = criarCredencial(conta.getId(), tipo, Duration.ofHours(1));
        String acao = CONFIRMACAO.equals(tipo) ? "confirmar" : "redefinir";
        SimpleMailMessage mensagem = new SimpleMailMessage();
        mensagem.setFrom(remetente);
        mensagem.setTo(conta.getEmail());
        mensagem.setSubject(CONFIRMACAO.equals(tipo) ? "Confirme sua conta Sabor Cearense" : "Redefina sua senha Sabor Cearense");
        mensagem.setText("Abra o link abaixo em até uma hora:\n\n" + urlPublica.replaceAll("/+$", "")
                + "/conta.html#" + acao + "=" + token + "\n\nSe você não solicitou, ignore esta mensagem.");
        remetenteEmail.send(mensagem);
    }

    private JavaMailSender validarConfiguracaoEmail() {
        JavaMailSender sender = email.getIfAvailable();
        try {
            URI url = URI.create(urlPublica);
            boolean local = "localhost".equals(url.getHost()) || "127.0.0.1".equals(url.getHost());
            if (sender != null && !remetente.isBlank() && url.getHost() != null
                    && ("https".equalsIgnoreCase(url.getScheme()) || (local && "http".equalsIgnoreCase(url.getScheme())))) {
                return sender;
            }
        } catch (IllegalArgumentException erro) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Cadastro de clientes não configurado", erro);
        }
        throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Cadastro de clientes não configurado");
    }

    private String criarCredencial(Long contaId, String tipo, Duration validade) {
        credenciais.deleteByExpiraEmBefore(Instant.now());
        byte[] bytes = new byte[32];
        aleatorio.nextBytes(bytes);
        String token = HexFormat.of().formatHex(bytes);
        CredencialCliente credencial = new CredencialCliente();
        credencial.setHash(hash(token));
        credencial.setContaId(contaId);
        credencial.setTipo(tipo);
        credencial.setExpiraEm(Instant.now().plus(validade));
        credenciais.save(credencial);
        return token;
    }

    private static String hash(String valor) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(valor.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException erro) {
            throw new IllegalStateException("SHA-256 indisponível", erro);
        }
    }

    private static String normalizarEmail(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }

    private static boolean acessoLiberado(ContaCliente conta) {
        return conta.isEmailConfirmado() || Boolean.TRUE.equals(conta.getCadastroSemConfirmacao());
    }

    private static void validarSenha(String senha) {
        if (senha == null || senha.length() < 8 || senha.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw invalido("A senha deve ter ao menos 8 caracteres e no máximo 72 bytes");
        }
    }

    private static ResponseStatusException invalido(String mensagem) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, mensagem);
    }
}
