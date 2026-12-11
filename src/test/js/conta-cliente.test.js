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
        document: { getElementById: campo, querySelectorAll: () => [], body: { classList: { remove() {} } } },
        window: { addEventListener() {} },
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
        codigo.indexOf("const linksCliente ="));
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

test("menu da conta mostra apenas a seção escolhida e respeita navegação pelo endereço", () => {
    const codigo = ler("conta.js");
    const trecho = codigo.slice(codigo.indexOf("const linksCliente ="),
        codigo.indexOf("function validarSenhas("));
    const paineis = [{ id: "painel-pedidos" }, { id: "secao-dados" }, { id: "secao-favoritos" }];
    const links = paineis.map(painel => ({
        dataset: { secaoCliente: painel.id }, atributos: {},
        addEventListener(_tipo, funcao) { this.clicar = funcao; },
        classList: { toggle(_classe, ativa) { this.ativa = ativa; } },
        setAttribute(nome, valor) { this.atributos[nome] = valor; },
        removeAttribute(nome) { delete this.atributos[nome]; }
    }));
    let mudouHash;
    const location = { hash: "" };
    const contexto = { location, window: { addEventListener(_tipo, fn) { mudouHash = fn; } },
        document: { querySelectorAll: seletor => seletor === "[data-secao-cliente]" ? links : paineis } };
    vm.runInNewContext(trecho, contexto);
    assert.deepEqual(paineis.map(painel => painel.hidden), [false, true, true]);
    links[1].clicar();
    assert.deepEqual(paineis.map(painel => painel.hidden), [true, false, true]);
    assert.equal(links[1].atributos["aria-current"], "location");
    location.hash = "#secao-favoritos";
    mudouHash();
    assert.deepEqual(paineis.map(painel => painel.hidden), [true, true, false]);
});

test("resumo da conta usa nome e favoritos reais e incentiva completar dados", () => {
    const codigo = ler("conta.js");
    const trecho = codigo.slice(codigo.indexOf("function atualizarResumoPerfil()"), codigo.indexOf("async function api("));
    const elementos = {};
    const contexto = {
        perfilAtual: { nome: "Maria Silva", telefone: "", endereco: "", bairro: "", favoritos: [1, 2] }, enderecosSalvos: [],
        document: { getElementById: id => elementos[id] || (elementos[id] = {}) }
    };
    vm.runInNewContext(trecho, contexto);
    contexto.atualizarResumoPerfil();
    assert.equal(elementos["saudacao-cliente"].textContent, "Olá, Maria!");
    assert.equal(elementos["perfil-inicial"].textContent, "M");
    assert.equal(elementos["total-favoritos"].textContent, "2 pratos salvos");
    assert.match(elementos["resumo-perfil"].textContent, /Complete seus dados/);
    contexto.perfilAtual = { nome: "", favoritos: [], telefone: "", endereco: "", bairro: "" };
    contexto.atualizarResumoPerfil();
    assert.match(elementos["saudacao-cliente"].textContent, /^Olá!/);
    assert.equal(elementos["perfil-inicial"].textContent, "☺");
    assert.equal(elementos["total-favoritos"].textContent, "0 pratos salvos");
    contexto.perfilAtual = { nome: "Ana", favoritos: [1], telefone: "123", endereco: "Rua A", bairro: "Centro" };
    contexto.enderecosSalvos = [{ id: 1 }];
    contexto.atualizarResumoPerfil();
    assert.equal(elementos["total-favoritos"].textContent, "1 prato salvo");
    assert.equal(elementos["resumo-perfil"].textContent, "Dados de contato e entrega");
});

test("favoritos e sugestões oferecem link para o produto no cardápio", () => {
    const codigo = ler("conta.js");
    const trecho = codigo.slice(codigo.indexOf("function criarTexto("), codigo.indexOf("async function carregarProdutos()"));
    function elemento(tag) {
        return { tag, filhos: [], appendChild(filho) { this.filhos.push(filho); }, replaceChildren() { this.filhos = []; } };
    }
    const lista = elemento("div");
    const contexto = {
        perfilAtual: { favoritos: [] },
        document: { getElementById: () => lista, createElement: elemento }
    };
    vm.runInNewContext(trecho, contexto);
    contexto.mostrarProdutos("sugestoes", [{ id: 12, nome: "Frango", preco: 25 }], false);
    const link = lista.filhos[0].filhos.find(filho => filho.tag === "a");
    assert.equal(link.href, "index.html?produto=12");
    assert.equal(link.textContent, "Ver no cardápio");
});

test("cardápio mostra o primeiro nome somente para conta autenticada", async () => {
    const codigo = ler("index.js");
    const trecho = codigo.slice(codigo.indexOf("async function carregarPerfilNoCardapio()"),
        codigo.indexOf("const DIAS_SEMANA"));
    const link = { textContent: "👤 Minha conta", setAttribute() {} };
    let resposta = { status: 401 };
    const contexto = {
        URL_BACKEND: "", document: { querySelector: () => link, getElementById: () => ({ hidden: true }) },
        fetch: async () => resposta, console
    };
    vm.runInNewContext(trecho, contexto);
    await contexto.carregarPerfilNoCardapio();
    assert.equal(link.textContent, "👤 Minha conta");
    resposta = { status: 200, ok: true, json: async () => ({ nome: "Maria Silva" }) };
    await contexto.carregarPerfilNoCardapio();
    assert.equal(link.textContent, "👤 Conta · Maria");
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

test("checkout preenche os dados da conta e usa a taxa atual do bairro", async () => {
    const codigo = ler("carrinho.js");
    const trecho = codigo.slice(codigo.indexOf("async function carregarDadosConta("),
        codigo.indexOf("async function prepararCategoriasCarrinho("));
    const campos = {
        "aviso-conta-cliente": {},
        "grupo-endereco-salvo": { hidden: true }, "aviso-endereco-salvo": {},
        "endereco-salvo": { value: "", options: [], replaceChildren(opcao) { this.options = [opcao]; },
            add(opcao) { this.options.push(opcao); }, addEventListener() {} },
        nome: { value: "" }, telefone: { value: "" }, endereco: { value: "" },
        "ponto-referencia": { value: "" },
        "bairro-entrega": { value: "", options: [{ value: "Tijuca|6.00" }] }
    };
    const perfil = { email: "teste@example.test", nome: "Ana", telefone: "123", endereco: "Rua A",
        bairro: "Tijuca", referencia: "Perto da praça" };
    let taxa;
    const contexto = {
        URL_API_BACKEND: "", contaClienteAtiva: false, falhaContaCliente: false, enderecosCliente: [],
        document: { getElementById: id => campos[id] },
        Option: function(texto, valor) { this.text = texto; this.value = valor; },
        atualizarTaxaEntrega(valor) { taxa = valor; },
        atualizarResumoFinanceiroTela() {},
        fetch: async url => {
            if (url.endsWith("/enderecos")) return { ok: true, json: async () => [
                { id: 1, apelido: "Casa", principal: true, endereco: "Rua A", bairro: "Tijuca", referencia: "Perto da praça" }
            ] };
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
    assert.equal(campos["grupo-endereco-salvo"].hidden, false);
});

test("endereço salvo em bairro indisponível não mantém taxa anterior", () => {
    const codigo = ler("carrinho.js");
    const trecho = codigo.slice(codigo.indexOf("function selecionarEnderecoSalvo()"), codigo.indexOf("async function prepararCategoriasCarrinho("));
    const campos = {
        "endereco-salvo": { value: "2" }, endereco: {}, "ponto-referencia": {},
        "bairro-entrega": { options: [{ value: "Tijuca|6.00" }], value: "Tijuca|6.00" },
        "aviso-endereco-salvo": {}
    };
    let atualizou = false;
    const contexto = {
        enderecosCliente: [{ id: 2, endereco: "Rua B", bairro: "Indisponível", referencia: "" }],
        taxaEntregaSelecionada: 6, bairroTextoSelecionado: "Tijuca",
        document: { getElementById: id => campos[id] },
        atualizarTaxaEntrega() { throw new Error("Bairro inválido"); },
        atualizarResumoFinanceiroTela() { atualizou = true; }
    };
    vm.runInNewContext(trecho, contexto);
    contexto.selecionarEnderecoSalvo();
    assert.equal(contexto.taxaEntregaSelecionada, 0);
    assert.equal(contexto.bairroTextoSelecionado, "");
    assert.equal(atualizou, true);
    assert.match(campos["aviso-endereco-salvo"].textContent, /não está disponível/);
});

test("finalizar pedido não altera os dados nem os endereços salvos na conta", async () => {
    const codigo = ler("carrinho.js");
    const trecho = codigo.slice(codigo.indexOf("async function enviarPedido(e)"));
    const chamadas = [];
    const campos = {
        nome: { value: "Ana" }, telefone: { value: "123" }, endereco: { value: "Rua nova, 10" },
        "bairro-entrega": { value: "Tijuca|6.00" }, "ponto-referencia": { value: "" },
        observacao: { value: "" }, pagamento: { value: "Pix" }
    };
    const carrinho = { 1: { nome: "Prato", preco: 20, quantidade: 1 } };
    const contexto = {
        URL_API_BACKEND: "http://localhost", envioEmAndamento: false, modoPedidoAdmin: false,
        preparacaoCategoriasCarrinho: Promise.resolve(), preparacaoContaCliente: Promise.resolve(),
        falhaContaCliente: false, contaClienteAtiva: true, tipoRecebimentoSelecionado: "ENTREGA",
        taxaEntregaSelecionada: 6, catalogoProdutosCarrinho: [], chaveCarrinho: "carrinho",
        armazenamentoCarrinho: { getItem: () => JSON.stringify(carrinho), removeItem() {} },
        sessionStorage: { getItem: () => null }, localStorage: { setItem() {} },
        document: { getElementById: id => campos[id] },
        ordenarItensPorCategoria: itens => itens, FormData, Blob,
        window: { location: {} }, console,
        alert: mensagem => { throw new Error(mensagem); },
        fetch: async (url, opcoes = {}) => {
            chamadas.push({ url, opcoes });
            return url.endsWith("/api/funcionamento")
                ? { ok: true, json: async () => ({ aberto: true }) }
                : { ok: true, json: async () => ({ numeroPedido: 42 }) };
        }
    };
    vm.runInNewContext(trecho, contexto);
    await contexto.enviarPedido();
    assert.deepEqual(chamadas.map(chamada => chamada.url), [
        "http://localhost/api/funcionamento", "http://localhost/api/pedidos"
    ]);
    assert.equal(chamadas[1].opcoes.headers["X-Conta-Cliente"], "1");
    const pedido = JSON.parse(await chamadas[1].opcoes.body.get("pedido").text());
    assert.match(pedido.endereco, /Rua nova, 10/);
    assert.equal(contexto.window.location.href, "acompanhar.html?numero=42");
});

test("repetir pedido usa preços atuais e bloqueia produtos indisponíveis", async () => {
    const codigo = ler("conta.js");
    const trecho = codigo.slice(codigo.indexOf("async function repetirPedido("), codigo.indexOf("function pararAtualizacaoPedidos()"));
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

test("conta mostra todos os pedidos ativos e atualiza o status automaticamente", async () => {
    const codigo = ler("conta.js");
    const trecho = codigo.slice(codigo.indexOf("function pararAtualizacaoPedidos()"), codigo.indexOf("async function carregarConta()"));
    function elemento(tag = "div") {
        return { tag, children: [], textContent: "", appendChild(filho) { this.children.push(filho); },
            replaceChildren() { this.children = []; }, addEventListener() {} };
    }
    const elementos = {};
    let pedidos = [
        { numeroPedido: 1, status: "RECEBIDO", retirada: false, dataCriacao: "2026-01-01", valorTotal: 10, itens: "[]" },
        { numeroPedido: 2, status: "ENTREGA", retirada: true, dataCriacao: "2026-01-01", valorTotal: 20, itens: "[]" },
        { numeroPedido: 3, status: "ENTREGUE", retirada: false, dataCriacao: "2026-01-01", valorTotal: 30, itens: "[]" }
    ];
    let proximaAtualizacao;
    const contexto = {
        geracaoPedidos: 0, timerPedidos: null, ultimaListaPedidos: null,
        document: { getElementById: id => elementos[id] || (elementos[id] = elemento()), createElement: elemento },
        api: async () => pedidos, setTimeout: funcao => { proximaAtualizacao = funcao; return 1; }, clearTimeout() {},
        criarTexto(pai, tag, texto) { const filho = elemento(tag); filho.textContent = texto; pai.appendChild(filho); return filho; },
        console
    };
    vm.runInNewContext(trecho, contexto);
    await contexto.iniciarAtualizacaoPedidos();
    assert.equal(elementos["pedidos-ativos"].children.length, 2);
    assert.equal(elementos["pedidos-ativos"].children[1].children[0].children[1].textContent, "Pronto para retirada");
    assert.equal(elementos["pedidos-ativos"].children[0].children[1].href, "acompanhar.html?numero=1");
    pedidos = [{ ...pedidos[0], status: "ENTREGUE" }, { ...pedidos[1], status: "PREPARO" }, pedidos[2]];
    await proximaAtualizacao();
    assert.equal(elementos["pedidos-ativos"].children.length, 1);
    assert.equal(elementos["pedidos-ativos"].children[0].children[0].children[1].textContent, "Em preparo");
    assert.equal(elementos.pedidos.children.length, 3);
});

test("atualização atrasada não exibe pedidos após sair da conta", async () => {
    const codigo = ler("conta.js");
    const trecho = codigo.slice(codigo.indexOf("function pararAtualizacaoPedidos()"), codigo.indexOf("async function carregarConta()"));
    let resolver;
    let agendou = false;
    const contexto = {
        geracaoPedidos: 0, timerPedidos: null, ultimaListaPedidos: null,
        api: () => new Promise(resolve => { resolver = resolve; }),
        document: { getElementById: () => { throw new Error("Não deve atualizar a página"); } },
        setTimeout() { agendou = true; }, clearTimeout() {}, console
    };
    vm.runInNewContext(trecho, contexto);
    const atualizando = contexto.iniciarAtualizacaoPedidos();
    contexto.pararAtualizacaoPedidos();
    resolver([{ numeroPedido: 1, status: "RECEBIDO" }]);
    await atualizando;
    assert.equal(agendou, false);
});

test("sessão expirada encerra o acompanhamento e pede novo login", async () => {
    const codigo = ler("conta.js");
    const trecho = codigo.slice(codigo.indexOf("function pararAtualizacaoPedidos()"), codigo.indexOf("async function carregarConta()"));
    let aviso;
    let tela;
    const contexto = {
        geracaoPedidos: 0, geracaoConta: 0, timerPedidos: null, ultimaListaPedidos: null, perfilAtual: {},
        areaCliente: { hidden: false }, areaAcesso: { hidden: true },
        document: { body: { classList: { remove() {} } } },
        api: async () => { const erro = new Error("Sessão expirada"); erro.status = 401; throw erro; },
        mostrarTelaAcesso: valor => { tela = valor; }, avisar: valor => { aviso = valor; },
        setTimeout() { throw new Error("Não deve reagendar"); }, clearTimeout() {}, console
    };
    vm.runInNewContext(trecho, contexto);
    await contexto.iniciarAtualizacaoPedidos();
    assert.equal(contexto.areaCliente.hidden, true);
    assert.equal(contexto.areaAcesso.hidden, false);
    assert.equal(tela, "entrar");
    assert.match(aviso, /sessão terminou/);
});
