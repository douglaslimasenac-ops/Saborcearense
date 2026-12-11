const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function ler(nome) {
    return fs.readFileSync(path.join(__dirname, "../../main/resources/static", nome), "utf8");
}

test("cardápio oferece acesso à conta fora do aviso administrativo", () => {
    const html = ler("index.html");
    const areaPublica = html.slice(0, html.indexOf('id="aviso-modo-admin"'));
    assert.match(areaPublica, /<a\b[^>]*href="conta\.html"[^>]*>[\s\S]*?Minha conta[\s\S]*?<\/a>/);
    const aviso = html.slice(html.indexOf('id="aviso-modo-admin"'), html.indexOf('<section class="info-operacional"'));
    assert.doesNotMatch(aviso, /href="conta\.html"/);
});

test("abre no cardápio o prato escolhido na conta e avisa quando não está no cardápio", () => {
    const codigo = ler("index.js");
    const trecho = codigo.slice(codigo.indexOf("function abrirProdutoDaConta()"),
        codigo.indexOf("function alternarAba("));
    let clicou = false;
    let rolou = false;
    const aviso = { hidden: true };
    const produto = {
        closest: () => ({ id: "aba-PRINCIPAIS" }),
        scrollIntoView: () => { rolou = true; }
    };
    const contexto = {
        window: { location: { search: "?produto=12" } }, URLSearchParams,
        document: {
            getElementById: id => id === "item-12" ? produto : id === "aviso-produto-conta" ? aviso : null,
            querySelector: seletor => seletor === '[data-aba="PRINCIPAIS"]' ? { click: () => { clicou = true; } } : null
        }
    };
    vm.runInNewContext(trecho, contexto);
    contexto.abrirProdutoDaConta();
    assert.equal(clicou, true);
    assert.equal(rolou, true);
    assert.equal(aviso.hidden, true);
    contexto.window.location.search = "?produto=99";
    contexto.abrirProdutoDaConta();
    assert.equal(aviso.hidden, false);
});

test("busca filtra todas as categorias sem diferenciar acentos", () => {
    const codigo = ler("index.js");
    const trecho = codigo.slice(codigo.indexOf("function filtrarCardapio("),
        codigo.indexOf("function abrirAbaRastreioOculta("));
    const prato = { textContent: "Bife acebolado", hidden: false };
    const bebida = { textContent: "Água", hidden: false };
    const secoes = {};
    for (const [nome, itens] of Object.entries({
        PRATOS_DO_DIA: [prato], PRINCIPAIS: [], SOBREMESA: [], BEBIDA: [bebida]
    })) {
        secoes[`aba-${nome}`] = { style: {}, querySelectorAll: seletor => seletor === ".menu-item" ? itens : [] };
    }
    secoes["aba-RASTREIO"] = { style: {} };
    secoes["barra-flutuante"] = { style: {} };
    secoes["busca-sem-resultados"] = { hidden: true };
    let abaRestaurada;
    const contexto = {
        document: {
            getElementById: id => secoes[id],
            querySelectorAll: () => [],
            querySelector: () => ({ classList: { add() {} } })
        },
        alternarAba: aba => { abaRestaurada = aba; }
    };
    vm.runInNewContext(trecho, contexto);
    contexto.filtrarCardapio("agua");
    assert.equal(prato.hidden, true);
    assert.equal(bebida.hidden, false);
    assert.equal(secoes["aba-BEBIDA"].style.display, "block");
    contexto.filtrarCardapio("inexistente");
    assert.equal(secoes["busca-sem-resultados"].hidden, false);
    contexto.filtrarCardapio("");
    assert.equal(prato.hidden, false);
    assert.equal(bebida.hidden, false);
    assert.equal(abaRestaurada, "PRATOS_DO_DIA");
});

test("botão de adicionar acompanha a quantidade na sacola", () => {
    const codigo = ler("index.js");
    const trecho = codigo.slice(codigo.indexOf("function atualizarContadoresCardapio()"),
        codigo.indexOf("function executarMudarQuantidadeReal("));
    const estado = {};
    const botao = {};
    const seletor = {
        classList: { toggle: (classe, ativo) => { estado[classe] = ativo; } },
        querySelector: () => botao
    };
    const contador = { closest: () => seletor };
    const contexto = { catalogoProdutos: [{ id: 1 }], carrinho: {},
        document: { getElementById: () => contador } };
    vm.runInNewContext(trecho, contexto);
    contexto.atualizarContadoresCardapio();
    assert.equal(estado.vazio, true);
    assert.equal(botao.textContent, "+ Adicionar");
    contexto.carrinho[1] = { id: 1, quantidade: 2 };
    contexto.atualizarContadoresCardapio();
    assert.equal(contador.innerText, 2);
    assert.equal(estado.vazio, false);
    assert.equal(botao.textContent, "+");
});

test("descrições de produtos são exibidas como texto", () => {
    const codigo = ler("index.js");
    const trecho = codigo.slice(codigo.indexOf("function escaparDescricao("),
        codigo.indexOf("async function carregarCardapio()"));
    const contexto = {};
    vm.runInNewContext(trecho, contexto);
    assert.equal(contexto.escaparDescricao('<img src=x onerror="alert(1)">'),
        "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
});

test("controle de funcionamento aparece somente na aba de pedidos em andamento", () => {
    const html = ler("admin.html");
    const secoes = [...html.matchAll(/<section\b[^>]*id="([^"]+)"[^>]*>[\s\S]*?<\/section>/g)];
    const secoesComBotao = secoes.filter(secao => secao[0].includes('id="botao-funcionamento-admin"'));
    assert.equal(secoesComBotao.length, 1);
    assert.equal(secoesComBotao[0][1], "sec-ativos");
    assert.equal((html.match(/id="botao-funcionamento-admin"/g) || []).length, 1);
});

test("cardápio bloqueia e libera os controles conforme o funcionamento manual", async () => {
    const codigo = ler("index.js");
    const trecho = codigo.slice(codigo.indexOf("async function verificarHorarioFuncionamento()"),
        codigo.indexOf("function irParaCheckout()", codigo.indexOf("async function verificarHorarioFuncionamento()")));
    const quantidade = { style: {} };
    const avancar = {};
    const statusLoja = {};
    let status = { aberto: false, modo: "MANUAL" };
    const contexto = {
        URL_BACKEND: "",
        estabelecimentoAberto: false,
        modoTesteCardapio: false,
        verificandoModoAdmin: false,
        localStorage: { getItem: () => "token-admin" },
        document: {
            getElementById: () => statusLoja,
            querySelectorAll: seletor => seletor === ".btn-qtd" ? [quantidade] : [avancar]
        },
        fetch: async () => ({ ok: true, json: async () => status }),
        console
    };
    vm.runInNewContext(trecho, contexto);
    await contexto.verificarHorarioFuncionamento();
    assert.equal(quantidade.disabled, true);
    assert.equal(avancar.disabled, true);
    assert.match(statusLoja.innerHTML, /FECHADO/);
    status = { aberto: true, modo: "MANUAL" };
    await contexto.verificarHorarioFuncionamento();
    assert.equal(quantidade.disabled, false);
    assert.equal(avancar.disabled, false);
    assert.match(statusLoja.innerHTML, /ABERTO/);
    status = { aberto: false, modo: "AUTOMATICO" };
    await contexto.verificarHorarioFuncionamento();
    assert.equal(quantidade.disabled, true);
    assert.equal(avancar.disabled, true);
    assert.match(statusLoja.innerHTML, /FECHADO/);
});

test("modo administrativo autenticado usa sacola separada e libera o checkout", async () => {
    const codigo = ler("index.js");
    const inicio = codigo.indexOf("async function verificarModoAdmin()");
    const fim = codigo.indexOf("function irParaCheckout()", inicio);
    const quantidade = { style: {} };
    const avancar = {};
    const elementos = {
        "aviso-modo-admin": { hidden: true },
        "mensagem-modo-admin": {}
    };
    const gravacoes = [];
    const contexto = {
        URL_BACKEND: "",
        estabelecimentoAberto: false,
        modoTesteCardapio: false,
        verificandoModoAdmin: true,
        carrinho: { cliente: { quantidade: 1 } },
        localStorage: {
            getItem: () => "token-valido",
            setItem: (...args) => gravacoes.push(args)
        },
        sessionStorage: {
            getItem: () => null,
            setItem: (chave, valor) => gravacoes.push([chave, valor])
        },
        document: {
            getElementById: id => elementos[id],
            querySelectorAll: seletor => seletor === ".btn-qtd" ? [quantidade] : [avancar]
        },
        fetch: async (_url, opcoes) => {
            assert.equal(opcoes.headers.Authorization, "Bearer token-valido");
            return { ok: true };
        },
        atualizarValoresBarraFixo() {},
        renderizarItensSacola() {},
        atualizarContadoresCardapio() {},
        console
    };
    vm.runInNewContext(codigo.slice(inicio, fim), contexto);
    const inicioSalvar = codigo.indexOf("function salvarCarrinho()");
    const fimSalvar = codigo.indexOf("function atualizarContadoresCardapio()", inicioSalvar);
    vm.runInNewContext(codigo.slice(inicioSalvar, fimSalvar), contexto);
    await contexto.verificarModoAdmin();
    assert.equal(contexto.modoTesteCardapio, true);
    assert.equal(Object.keys(contexto.carrinho).length, 0);
    assert.equal(quantidade.disabled, false);
    assert.equal(avancar.disabled, false);
    assert.match(elementos["mensagem-modo-admin"].textContent, /pedido será real/);
    contexto.carrinho.teste = { quantidade: 1 };
    contexto.salvarCarrinho();
    assert.equal(gravacoes.length, 1);
    assert.equal(gravacoes[0][0], "carrinhoAdminSaborCearense");
});

test("modo de teste não é ativado com token inválido", async () => {
    const codigo = ler("index.js");
    const inicio = codigo.indexOf("async function verificarModoAdmin()");
    const fim = codigo.indexOf("function irParaCheckout()", inicio);
    const quantidade = { style: {} };
    const avancar = {};
    const elementos = { "aviso-modo-admin": {}, "mensagem-modo-admin": {} };
    const contexto = {
        URL_BACKEND: "",
        estabelecimentoAberto: false,
        modoTesteCardapio: false,
        verificandoModoAdmin: true,
        carrinho: { cliente: { quantidade: 1 } },
        localStorage: { getItem: () => "token-invalido" },
        document: {
            getElementById: id => elementos[id],
            querySelectorAll: seletor => seletor === ".btn-qtd" ? [quantidade] : [avancar]
        },
        fetch: async () => ({ ok: false, status: 401 }),
        console: { error() {} }
    };
    vm.runInNewContext(codigo.slice(inicio, fim), contexto);
    await contexto.verificarModoAdmin();
    assert.equal(contexto.modoTesteCardapio, false);
    assert.equal(quantidade.disabled, true);
    assert.equal(avancar.disabled, true);
    assert.equal(contexto.carrinho.cliente.quantidade, 1);
    assert.match(elementos["mensagem-modo-admin"].textContent, /Entre no painel/);
});

test("painel consulta status e envia mudança autenticada", async () => {
    const codigo = ler("admin.js");
    const trecho = codigo.slice(codigo.indexOf("let funcionamentoAdmin = null;"),
        codigo.indexOf("async function fetchAdmin("));
    const campos = {
        "botao-funcionamento-admin": {
            atributos: {},
            setAttribute(nome, valor) { this.atributos[nome] = valor; },
            removeAttribute(nome) { delete this.atributos[nome]; }
        }
    };
    let requisicao;
    const contexto = {
        URL_BACKEND: "",
        document: { getElementById: id => campos[id] },
        fetch: async () => ({ ok: true, json: async () => ({ aberto: true, modo: "AUTOMATICO" }) }),
        fetchAdmin: async (url, opcoes) => {
            requisicao = { url, opcoes };
            return { ok: true, json: async () => ({ aberto: false, modo: "MANUAL" }) };
        },
        confirm: () => true,
        console
    };
    vm.runInNewContext(trecho, contexto);
    await contexto.carregarFuncionamentoAdmin();
    assert.equal(campos["botao-funcionamento-admin"].textContent, "Aberto");
    assert.match(campos["botao-funcionamento-admin"].atributos["aria-label"], /Clique para fechar/);
    assert.equal(campos["botao-funcionamento-admin"].atributos["aria-pressed"], "true");
    await contexto.alternarFuncionamentoAdmin();
    assert.equal(requisicao.url, "/api/admin/funcionamento");
    assert.equal(JSON.parse(requisicao.opcoes.body).aberto, false);
    assert.equal(campos["botao-funcionamento-admin"].textContent, "Fechado");
    assert.match(campos["botao-funcionamento-admin"].atributos["aria-label"], /Clique para abrir/);
    assert.equal(campos["botao-funcionamento-admin"].atributos["aria-pressed"], "false");
});

test("checkout impede envio quando o restaurante é fechado manualmente", async () => {
    const codigo = ler("carrinho.js");
    const trecho = codigo.slice(codigo.indexOf("async function enviarPedido(e)"));
    const alertas = [];
    const urls = [];
    const contexto = {
        URL_API_BACKEND: "",
        envioEmAndamento: false,
        modoPedidoAdmin: false,
        preparacaoCategoriasCarrinho: Promise.resolve(),
        preparacaoContaCliente: Promise.resolve(),
        falhaContaCliente: false,
        localStorage: { getItem: () => "token-admin" },
        sessionStorage: { getItem: () => null },
        fetch: async url => {
            urls.push(url);
            return { ok: true, json: async () => ({ aberto: false, modo: "MANUAL" }) };
        },
        alert: mensagem => alertas.push(mensagem),
        console
    };
    vm.runInNewContext(trecho, contexto);
    await contexto.enviarPedido();
    assert.deepEqual(urls, ["/api/funcionamento"]);
    assert.match(alertas[0], /fechado/);
});

test("checkout respeita fechamento automático mesmo com sessão administrativa", async () => {
    const codigo = ler("carrinho.js");
    const trecho = codigo.slice(codigo.indexOf("async function enviarPedido(e)"));
    const alertas = [];
    const urls = [];
    const contexto = {
        URL_API_BACKEND: "",
        envioEmAndamento: false,
        modoPedidoAdmin: false,
        preparacaoCategoriasCarrinho: Promise.resolve(),
        preparacaoContaCliente: Promise.resolve(),
        falhaContaCliente: false,
        localStorage: { getItem: () => "token-admin" },
        sessionStorage: { getItem: () => null },
        fetch: async url => {
            urls.push(url);
            return { ok: true, json: async () => ({ aberto: false, modo: "AUTOMATICO" }) };
        },
        alert: mensagem => alertas.push(mensagem),
        console
    };
    vm.runInNewContext(trecho, contexto);
    await contexto.enviarPedido();
    assert.deepEqual(urls, ["/api/funcionamento"]);
    assert.match(alertas[0], /fechado/);
});

test("checkout impede novo pedido enquanto há pagamento online anterior", async () => {
    const codigo = ler("carrinho.js");
    const trecho = codigo.slice(codigo.indexOf("async function enviarPedido(e)"));
    const alertas = [];
    const contexto = {
        envioEmAndamento: false,
        modoPedidoAdmin: false,
        sessionStorage: { getItem: chave => chave === "pedidoOnlineNumero" ? "1234" : null },
        alert: mensagem => alertas.push(mensagem)
    };
    vm.runInNewContext(trecho, contexto);
    await contexto.enviarPedido();
    assert.match(alertas[0], /pagamento online anterior/);
});
