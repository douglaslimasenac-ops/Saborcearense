const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function ler(nome) {
    return fs.readFileSync(path.join(__dirname, "../../main/resources/static", nome), "utf8");
}

function paginaConta(fragmento, chamadas, busca = "") {
    const campos = {};
    function campo(id) {
        if (!campos[id]) campos[id] = {
            id, hidden: true, values: {}, botao: { disabled: false }, eventos: {},
            addEventListener(tipo, funcao) { this.eventos[tipo] = funcao; },
            querySelector() { return this.botao; },
            reset() {}
        };
        return campos[id];
    }
    let urlLimpa;
    const localizacao = { hash: fragmento, search: busca, pathname: "/conta.html" };
    const contexto = {
        document: { getElementById: campo, querySelectorAll: () => [] },
        location: localizacao,
        history: { replaceState(_estado, _titulo, url) { urlLimpa = url; } },
        URLSearchParams, TextEncoder,
        FormData: class { constructor(form) { this.form = form; } get(nome) { return this.form.values[nome]; } },
        fetch: async (url, opcoes) => {
            chamadas.push({ url, opcoes });
            if (url === "/api/conta/perfil") return { ok: false, status: 401 };
            return { ok: true, status: 204 };
        },
        console
    };
    vm.runInNewContext(ler("conta.js"), contexto);
    return { campos, urlLimpa, localizacao };
}

test("cadastro envia e-mail e senha sem solicitar confirmação por e-mail", async () => {
    const chamadas = [];
    const { campos } = paginaConta("", chamadas, "?tela=cadastro");
    assert.equal(campos["tela-cadastro"].hidden, false);
    assert.equal(campos["tela-entrar"].hidden, true);
    campos["form-cadastro"].values = { email: "cliente@example.test", senha: "minha-senha", repeticao: "minha-senha" };
    await campos["form-cadastro"].eventos.submit({ preventDefault() {} });
    const envio = chamadas.find(chamada => chamada.url === "/api/conta/auth/cadastro");
    assert.deepEqual(JSON.parse(envio.opcoes.body), { email: "cliente@example.test", senha: "minha-senha" });
    assert.match(campos.mensagem.textContent, /Conta criada/);
    assert.equal(campos["tela-entrar"].hidden, false);
    assert.equal(campos["tela-cadastro"].hidden, true);
    assert.equal(campos["login-email"].value, "cliente@example.test");
});

test("login e recuperação abrem em telas separadas", () => {
    const entrar = paginaConta("", []);
    assert.equal(entrar.campos["tela-entrar"].hidden, false);
    assert.equal(entrar.campos["tela-cadastro"].hidden, true);
    assert.equal(entrar.campos["tela-recuperar"].hidden, true);
    const recuperar = paginaConta("", [], "?tela=recuperar");
    assert.equal(recuperar.campos["tela-entrar"].hidden, true);
    assert.equal(recuperar.campos["tela-recuperar"].hidden, false);
});

test("controle de senha alterna visibilidade e estado acessível", () => {
    const codigo = ler("conta.js");
    const trecho = codigo.slice(codigo.indexOf('document.querySelectorAll("[data-mostrar-senha]")'),
        codigo.indexOf("function validarSenhas("));
    const campo = { type: "password" };
    const atributos = {};
    const botao = {
        dataset: { mostrarSenha: "senha" },
        addEventListener(_tipo, funcao) { this.clicar = funcao; },
        setAttribute(nome, valor) { atributos[nome] = valor; }
    };
    const contexto = { document: { querySelectorAll: () => [botao], getElementById: () => campo } };
    vm.runInNewContext(trecho, contexto);
    botao.clicar();
    assert.equal(campo.type, "text");
    assert.equal(atributos["aria-pressed"], "true");
    botao.clicar();
    assert.equal(campo.type, "password");
    assert.equal(atributos["aria-pressed"], "false");
});

test("resumo da conta usa nome e favoritos reais e incentiva completar dados", () => {
    const codigo = ler("conta.js");
    const trecho = codigo.slice(codigo.indexOf("function atualizarResumoPerfil()"), codigo.indexOf("async function api("));
    const elementos = {};
    const contexto = {
        perfilAtual: { nome: "Maria Silva", telefone: "", endereco: "", bairro: "", favoritos: [1, 2] },
        document: { getElementById: id => elementos[id] || (elementos[id] = {}) }
    };
    vm.runInNewContext(trecho, contexto);
    contexto.atualizarResumoPerfil();
    assert.equal(elementos["saudacao-cliente"].textContent, "Olá, Maria!");
    assert.equal(elementos["total-favoritos"].textContent, 2);
    assert.match(elementos["resumo-perfil"].textContent, /Complete seus dados/);
    contexto.perfilAtual = { nome: "", favoritos: [], telefone: "", endereco: "", bairro: "" };
    contexto.atualizarResumoPerfil();
    assert.match(elementos["saudacao-cliente"].textContent, /^Olá!/);
    assert.equal(elementos["total-favoritos"].textContent, 0);
});

test("cardápio mostra o primeiro nome somente para conta autenticada", async () => {
    const codigo = ler("index.js");
    const trecho = codigo.slice(codigo.indexOf("async function carregarPerfilNoCardapio()"),
        codigo.indexOf("const DIAS_SEMANA"));
    const link = { textContent: "👤 Entrar ou criar conta" };
    let resposta = { status: 401 };
    const contexto = {
        URL_BACKEND: "", document: { querySelector: () => link },
        fetch: async () => resposta, console
    };
    vm.runInNewContext(trecho, contexto);
    await contexto.carregarPerfilNoCardapio();
    assert.equal(link.textContent, "👤 Entrar ou criar conta");
    resposta = { status: 200, ok: true, json: async () => ({ nome: "Maria Silva" }) };
    await contexto.carregarPerfilNoCardapio();
    assert.equal(link.textContent, "👤 Olá, Maria");
    resposta = { status: 200, ok: true, json: async () => ({ nome: "" }) };
    await contexto.carregarPerfilNoCardapio();
    assert.equal(link.textContent, "👤 Minha conta");
});

test("cadastro não envia senhas diferentes", async () => {
    const chamadas = [];
    const { campos } = paginaConta("", chamadas);
    campos["form-cadastro"].values = { email: "cliente@example.test", senha: "minha-senha", repeticao: "outra-senha" };
    await campos["form-cadastro"].eventos.submit({ preventDefault() {} });
    assert.equal(chamadas.some(chamada => chamada.url === "/api/conta/auth/cadastro"), false);
    assert.match(campos.mensagem.textContent, /não coincidem/);
});

test("cadastro informa senhas que excedem o limite de bytes", async () => {
    const chamadas = [];
    const { campos } = paginaConta("", chamadas, "?tela=cadastro");
    campos["form-cadastro"].values = { email: "cliente@example.test", senha: "á".repeat(37), repeticao: "á".repeat(37) };
    await campos["form-cadastro"].eventos.submit({ preventDefault() {} });
    assert.equal(chamadas.some(chamada => chamada.url === "/api/conta/auth/cadastro"), false);
    assert.match(campos.mensagem.textContent, /72 bytes/);
});

test("continuar sem conta limpa a sessão e retorna ao cardápio", async () => {
    const chamadas = [];
    const { campos, localizacao } = paginaConta("", chamadas);
    await campos["limpar-sessao"].eventos.click();
    assert.equal(chamadas.some(chamada => chamada.url === "/api/conta/sair"), true);
    assert.equal(localizacao.href, "index.html");
});

test("confirmação remove o token da barra e envia a senha escolhida pelo titular", async () => {
    const chamadas = [];
    const token = "a".repeat(64);
    const { campos, urlLimpa } = paginaConta(`#confirmar=${token}`, chamadas);
    assert.equal(urlLimpa, "/conta.html");
    campos["form-senha"].values = { senha: "minha-senha", repeticao: "minha-senha" };
    await campos["form-senha"].eventos.submit({ preventDefault() {} });
    const envio = chamadas.find(chamada => chamada.url === "/api/conta/auth/confirmar");
    assert.deepEqual(JSON.parse(envio.opcoes.body), { token, senha: "minha-senha" });
    assert.match(campos.mensagem.textContent, /Senha salva/);
});

test("checkout preenche e salva os dados da conta com a taxa atual do bairro", async () => {
    const codigo = ler("carrinho.js");
    const trecho = codigo.slice(codigo.indexOf("async function carregarDadosConta("),
        codigo.indexOf("async function prepararCategoriasCarrinho("));
    const campos = {
        "aviso-conta-cliente": {},
        "opcao-salvar-dados": { hidden: true },
        "salvar-dados-conta": { checked: true },
        nome: { value: "" }, telefone: { value: "" }, endereco: { value: "" },
        "ponto-referencia": { value: "" },
        "bairro-entrega": { value: "", options: [{ value: "Tijuca|6.00" }] }
    };
    const perfil = { email: "teste@example.test", nome: "Ana", telefone: "123", endereco: "Rua A",
        bairro: "Tijuca", referencia: "Perto da praça" };
    let gravacao;
    let taxa;
    const contexto = {
        URL_API_BACKEND: "", perfilCliente: null, contaClienteAtiva: false, falhaContaCliente: false,
        document: { getElementById: id => campos[id] },
        atualizarTaxaEntrega(valor) { taxa = valor; },
        fetch: async (_url, opcoes) => {
            if (opcoes.method === "PUT") gravacao = JSON.parse(opcoes.body);
            return { ok: true, json: async () => perfil };
        },
        console
    };
    vm.runInNewContext(trecho, contexto);
    await contexto.carregarDadosConta(Promise.resolve());
    assert.equal(contexto.contaClienteAtiva, true);
    assert.equal(campos.nome.value, "Ana");
    assert.equal(campos.endereco.value, "Rua A");
    assert.equal(taxa, "Tijuca|6.00");
    await contexto.salvarDadosDaConta("Ana", "123", "Rua B", "Tijuca", "Padaria", false);
    assert.equal(gravacao.endereco, "Rua B");
    assert.equal(gravacao.referencia, "Padaria");
    await contexto.salvarDadosDaConta("Ana", "123", "RETIRADA", "Retirada", "", true);
    assert.equal(gravacao.endereco, "Rua A");
});

test("repetir pedido usa preços atuais e bloqueia produtos indisponíveis", async () => {
    const codigo = ler("conta.js");
    const trecho = codigo.slice(codigo.indexOf("async function repetirPedido("), codigo.indexOf("async function carregarPedidos()"));
    let disponivel = true;
    let salvo;
    const contexto = {
        api: async rota => rota === "/api/cardapio"
            ? [{ id: 8, nome: "Prato", categoria: "FRANGO", preco: 25, disponivel }]
            : [{ nome: "Arroz", disponivel: true }],
        confirm: () => true,
        localStorage: { setItem: (chave, valor) => { salvo = { chave, valor }; } },
        location: { href: "" }
    };
    vm.runInNewContext(trecho, contexto);
    const pedido = { itens: JSON.stringify([{ id: "8-antigo", quantidade: 1, preco: 10,
        acompanhamentos: ["Arroz"], itensSeparados: ["Farofa"] }]) };
    await contexto.repetirPedido(pedido);
    const item = Object.values(JSON.parse(salvo.valor))[0];
    assert.equal(item.preco, 27);
    assert.match(item.id, /^8-p-/);
    assert.equal(contexto.location.href, "index.html");
    disponivel = false;
    salvo = null;
    await assert.rejects(contexto.repetirPedido(pedido), /não está disponível/);
    assert.equal(salvo, null);
});
