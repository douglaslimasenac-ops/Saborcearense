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
            id, hidden: true, values: {}, botao: { disabled: false }, eventos: {}, atributos: {},
            addEventListener(tipo, funcao) { this.eventos[tipo] = funcao; },
            setAttribute(nome, valor) { this.atributos[nome] = valor; },
            getAttribute(nome) { return this.atributos[nome]; },
            classList: { toggle() {} },
            focus() {},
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

test("menu do celular abre, fecha ao trocar de seção e aceita Escape", () => {
    const codigo = ler("conta.js");
    const trecho = codigo.slice(codigo.indexOf("function iniciarMenuCliente()"), codigo.indexOf("function avisar("));
    const estado = {};
    const menu = { classList: { toggle(_nome, aberto) { estado.aberto = aberto; } },
        addEventListener(tipo, funcao) { this[tipo] = funcao; } };
    const botao = { atributos: { "aria-expanded": "false" },
        addEventListener(tipo, funcao) { this[tipo] = funcao; },
        setAttribute(nome, valor) { this.atributos[nome] = valor; },
        getAttribute(nome) { return this.atributos[nome]; },
        focus() { estado.foco = true; } };
    const link = { addEventListener(_tipo, funcao) { this.clicar = funcao; } };
    const sair = { addEventListener() {} };
    const contexto = { linksCliente: [link], window: { addEventListener() {} },
        document: { getElementById: id => ({ "menu-cliente": menu, "botao-menu-cliente": botao, sair })[id] } };
    vm.runInNewContext(trecho, contexto);
    botao.click();
    assert.equal(estado.aberto, true);
    assert.equal(botao.atributos["aria-expanded"], "true");
    assert.equal(botao.atributos["aria-label"], "Fechar menu");
    link.clicar();
    assert.equal(estado.aberto, false);
    assert.equal(botao.atributos["aria-expanded"], "false");
    botao.click();
    menu.keydown({ key: "Escape" });
    assert.equal(estado.aberto, false);
    assert.equal(estado.foco, true);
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
    assert.equal(elementos["saudacao-cliente"].textContent, "Maria Silva");
    assert.equal(elementos["perfil-inicial"].textContent, "MS");
    assert.equal(elementos["telefone-cliente"].hidden, true);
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
    assert.equal(elementos["telefone-cliente"].textContent, "123");
    assert.equal(elementos["telefone-cliente"].hidden, false);
    assert.equal(elementos["total-favoritos"].textContent, "1 prato salvo");
    assert.equal(elementos["resumo-perfil"].textContent, "Dados de contato e entrega");
});

test("favoritos oferecem link para o produto no cardápio", () => {
    const codigo = ler("conta.js");
    const trecho = codigo.slice(codigo.indexOf("function criarTexto("), codigo.indexOf("async function carregarProdutos()"));
    function elemento(tag) {
        return { tag, filhos: [], appendChild(filho) { this.filhos.push(filho); },
            replaceChildren() { this.filhos = []; }, setAttribute() {}, addEventListener() {} };
    }
    const lista = elemento("div");
    const contexto = {
        perfilAtual: { favoritos: [] },
        document: { getElementById: () => lista, createElement: elemento }
    };
    vm.runInNewContext(trecho, contexto);
    contexto.mostrarProdutos("favoritos", [{ id: 12, nome: "Frango", preco: 25, disponivel: true }]);
    const link = lista.filhos[0].filhos[1].filhos.find(filho => filho.tag === "a");
    assert.equal(link.href, "index.html?produto=12");
    assert.equal(link.textContent, "Ver no cardápio");
});

test("busca encontra pratos inclusive indisponíveis e permite favoritar e remover", async () => {
    const codigo = ler("conta.js");
    const trecho = codigo.slice(codigo.indexOf("function criarTexto("), codigo.indexOf("async function repetirPedido("));
    function elemento(tag = "div") {
        return { tag, filhos: [], eventos: {}, appendChild(filho) { this.filhos.push(filho); },
            replaceChildren() { this.filhos = []; }, addEventListener(tipo, funcao) { this.eventos[tipo] = funcao; },
            setAttribute() {} };
    }
    const listas = { favoritos: elemento(), catalogo: elemento(), "busca-favoritos": { value: "" } };
    const chamadas = [];
    let favoritos = [];
    const contexto = {
        perfilAtual: { favoritos }, geracaoConta: 0, catalogoProdutosConta: null,
        document: { getElementById: id => listas[id], createElement: elemento },
        atualizarResumoPerfil() {}, avisar(mensagem) { throw new Error(mensagem); }, console,
        api: async (url, opcoes = {}) => {
            chamadas.push(url);
            if (url === "/api/cardapio") return [
                { id: 12, nome: "Baião de dois", preco: 25, disponivel: false },
                { id: 13, nome: "Frango", preco: 20, disponivel: true }
            ];
            assert.equal(url, "/api/conta/favoritos/12");
            favoritos = opcoes.method === "PUT" ? [12] : [];
            return { favoritos };
        }
    };
    vm.runInNewContext(trecho, contexto);
    await contexto.carregarProdutos();
    assert.match(listas.catalogo.filhos[0].textContent, /Digite o nome/);
    listas["busca-favoritos"].value = "BAIAO";
    contexto.filtrarCatalogoFavoritos();
    assert.equal(listas.catalogo.filhos.length, 1);
    assert.match(listas.catalogo.filhos[0].filhos[0].filhos[1].textContent, /Indisponível/);
    await listas.catalogo.filhos[0].filhos[1].filhos.find(filho => filho.tag === "button").eventos.click();
    assert.equal(listas.favoritos.filhos[0].filhos[0].filhos[0].textContent, "Baião de dois");
    await listas.favoritos.filhos[0].filhos[1].filhos.find(filho => filho.tag === "button").eventos.click();
    assert.equal(listas.favoritos.filhos[0].textContent, "Você ainda não salvou favoritos.");
    listas["busca-favoritos"].value = "inexistente";
    contexto.filtrarCatalogoFavoritos();
    assert.equal(listas.catalogo.filhos[0].textContent, "Nenhum prato encontrado.");
    assert.equal(chamadas.includes("/api/conta/sugestoes"), false);
});

test("consulta de favoritos atrasada não atualiza a conta depois da saída", async () => {
    const codigo = ler("conta.js");
    const trecho = codigo.slice(codigo.indexOf("async function carregarProdutos()"), codigo.indexOf("async function repetirPedido("));
    let resolver;
    const contexto = {
        geracaoConta: 0,
        api: () => new Promise(resolve => { resolver = resolve; }),
        mostrarProdutos() { throw new Error("Não deve atualizar a página após sair"); }
    };
    vm.runInNewContext(trecho, contexto);
    const carregando = contexto.carregarProdutos();
    contexto.geracaoConta++;
    resolver([]);
    await carregando;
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
        "aviso-conta-cliente": { hidden: true },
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
    assert.equal(campos["aviso-conta-cliente"].hidden, true);
    assert.equal(campos.nome.value, "Ana");
    assert.equal(campos.endereco.value, "Rua A");
    assert.equal(taxa, "Tijuca|6.00");
    assert.equal(campos["grupo-endereco-salvo"].hidden, false);
});

test("checkout convida visitante a entrar e informa falha de consulta", async () => {
    const codigo = ler("carrinho.js");
    const trecho = codigo.slice(codigo.indexOf("async function carregarDadosConta("),
        codigo.indexOf("function selecionarEnderecoSalvo()"));
    const aviso = { hidden: true };
    let status = 401;
    const contexto = {
        URL_API_BACKEND: "", falhaContaCliente: false,
        document: { getElementById: () => aviso },
        fetch: async () => ({ status, ok: false }),
        console: { error() {} }
    };
    vm.runInNewContext(trecho, contexto);
    await contexto.carregarDadosConta(Promise.resolve());
    assert.equal(aviso.hidden, false);
    assert.equal(contexto.falhaContaCliente, false);
    status = 500;
    aviso.hidden = true;
    await contexto.carregarDadosConta(Promise.resolve());
    assert.equal(aviso.hidden, false);
    assert.match(aviso.textContent, /Não foi possível verificar sua conta/);
    assert.equal(contexto.falhaContaCliente, true);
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

test("finalizar pedido mantém os dados da conta e envia a forma de pagamento escolhida", async () => {
    const codigo = ler("carrinho.js");
    const trecho = codigo.slice(codigo.indexOf("async function enviarPedido(e)"));
    const chamadas = [];
    const campos = {
        nome: { value: "Ana" }, telefone: { value: "123" }, endereco: { value: "Rua nova, 10" },
        "bairro-entrega": { value: "Tijuca|6.00" }, "ponto-referencia": { value: "" },
        observacao: { value: "" }, "tipo-cartao": { value: "Cartão de Crédito" },
        "precisa-troco": { checked: true },
        "troco-para": { value: "50", checkValidity: () => true }
    };
    const carrinho = { 1: { nome: "Prato", preco: 20, quantidade: 1 } };
    let opcao = "Pix";
    const contexto = {
        URL_API_BACKEND: "http://localhost", envioEmAndamento: false, modoPedidoAdmin: false,
        preparacaoCategoriasCarrinho: Promise.resolve(), preparacaoContaCliente: Promise.resolve(),
        falhaContaCliente: false, contaClienteAtiva: true, tipoRecebimentoSelecionado: "ENTREGA",
        taxaEntregaSelecionada: 6, catalogoProdutosCarrinho: [], chaveCarrinho: "carrinho",
        armazenamentoCarrinho: { getItem: () => JSON.stringify(carrinho), removeItem() {} },
        sessionStorage: { getItem: () => null }, localStorage: { setItem() {} },
        document: { getElementById: id => campos[id], querySelector: () => ({ value: opcao }) },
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
    const funcaoPagamento = codigo.slice(codigo.indexOf("function formaPagamentoSelecionada()"),
        codigo.indexOf("function atualizarCampoTroco()"));
    vm.runInNewContext(funcaoPagamento + trecho, contexto);
    for (const [selecionada, tipoCartao, esperada] of [
        ["Pix", "", "Pix"], ["Cartão", "Cartão de Crédito", "Cartão de Crédito"],
        ["Cartão", "Cartão de Débito", "Cartão de Débito"], ["Dinheiro", "", "Dinheiro"]
    ]) {
        opcao = selecionada;
        campos["tipo-cartao"].value = tipoCartao;
        chamadas.length = 0;
        await contexto.enviarPedido();
        assert.deepEqual(chamadas.map(chamada => chamada.url), [
            "http://localhost/api/funcionamento", "http://localhost/api/pedidos"
        ]);
        assert.equal(chamadas[1].opcoes.headers["X-Conta-Cliente"], "1");
        const pedido = JSON.parse(await chamadas[1].opcoes.body.get("pedido").text());
        assert.match(pedido.endereco, /Rua nova, 10/);
        assert.equal(pedido.formaPagamento, esperada);
        assert.equal(pedido.trocoPara, esperada === "Dinheiro" ? 50 : null);
        assert.equal(contexto.window.location.href, "acompanhar.html?numero=42");
    }
});

test("seleção de pagamento mostra opções de cartão e troco somente quando necessárias", () => {
    const codigo = ler("carrinho.js");
    const trecho = codigo.slice(codigo.indexOf("function controlarExibicaoPagamento("),
        codigo.indexOf("function atualizarEtapaCheckout("));
    const campos = {
        "container-pix-dinamico": { style: {} }, "container-troco": {}, "grupo-tipo-cartao": {},
        "tipo-cartao": { value: "Cartão de Débito" }, "precisa-troco": { checked: false },
        "campos-troco": {}, "troco-para": {}
    };
    let opcao = "Cartão";
    const contexto = { document: { getElementById: id => campos[id], querySelector: () => ({ value: opcao }) } };
    vm.runInNewContext(trecho, contexto);
    contexto.controlarExibicaoPagamento(opcao);
    assert.equal(campos["grupo-tipo-cartao"].hidden, false);
    assert.equal(campos["container-troco"].hidden, true);
    assert.equal(contexto.formaPagamentoSelecionada(), "Cartão de Débito");
    opcao = "Dinheiro";
    contexto.controlarExibicaoPagamento(opcao);
    assert.equal(campos["grupo-tipo-cartao"].hidden, true);
    assert.equal(campos["container-troco"].hidden, false);
    assert.equal(campos["campos-troco"].hidden, true);
    assert.equal(campos["troco-para"].required, false);
    campos["precisa-troco"].checked = true;
    contexto.atualizarCampoTroco();
    assert.equal(campos["campos-troco"].hidden, false);
    assert.equal(campos["troco-para"].required, true);
    campos["precisa-troco"].checked = false;
    contexto.atualizarCampoTroco();
    assert.equal(campos["campos-troco"].hidden, true);
    opcao = "Pix";
    contexto.controlarExibicaoPagamento(opcao);
    assert.equal(campos["container-pix-dinamico"].style.display, "block");
    assert.equal(campos["troco-para"].required, false);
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
        acompanhamentos: ["Arroz"], itensSeparados: ["Farofa"], querTalher: true, talheresExtras: 2 }]) };
    await contexto.repetirPedido(pedido);
    const item = Object.values(JSON.parse(salvo.valor))[0];
    assert.equal(item.preco, 31);
    assert.match(item.id, /^8-p-/);
    assert.equal(item.querTalher, true);
    assert.equal(item.talheresExtras, 2);
    assert.match(item.nome, /TALHERES: 3$/);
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
        return { tag, children: [], textContent: "", style: {}, atributos: {},
            appendChild(filho) { this.children.push(filho); },
            replaceChildren() { this.children = []; }, addEventListener() {},
            setAttribute(nome, valor) { this.atributos[nome] = valor; } };
    }
    const elementos = {};
    let pedidos = [
        { numeroPedido: 1, status: "RECEBIDO", retirada: false, dataCriacao: "2026-01-01", valorTotal: 10,
            itens: '[{"quantidade":1,"nome":"Prato"}]' },
        { numeroPedido: 2, status: "ENTREGA", retirada: true, dataCriacao: "2026-01-01", valorTotal: 20, itens: "[]" },
        { numeroPedido: 3, status: "ENTREGUE", retirada: false, dataCriacao: "2026-01-01T12:15:00", valorTotal: 30,
            itens: '[{"quantidade":1,"nome":"Baião de dois"},{"quantidade":2,"nome":"Suco"}]' }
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
    const ativo = elementos["pedidos-ativos"].children[0];
    assert.match(ativo.children[0].children[0].textContent, /^#1 · /);
    assert.equal(ativo.children[1].textContent, "1x Prato");
    assert.equal(ativo.children[2].children[0].atributos["aria-current"], "step");
    assert.equal(ativo.children[2].children[2].children[1].textContent, "A caminho");
    assert.equal(ativo.children[3].children[0].style.width, "25%");
    assert.equal(ativo.children[4].children[0].textContent, "Total: R$ 10,00");
    assert.equal(ativo.children[4].children[1].children.length, 1);
    assert.equal(ativo.children[4].children[1].children[0].textContent, "Pedir novamente");
    const retirada = elementos["pedidos-ativos"].children[1];
    assert.equal(retirada.children[2].children[2].children[1].textContent, "Pronto para retirada");
    assert.equal(retirada.children[2].children[3].children[1].textContent, "Retirado");
    assert.equal(retirada.children[3].children[0].style.width, "75%");
    pedidos = [{ ...pedidos[0], status: "ENTREGUE" }, { ...pedidos[1], status: "PREPARO" }, pedidos[2]];
    await proximaAtualizacao();
    assert.equal(elementos["pedidos-ativos"].children.length, 1);
    assert.equal(elementos["pedidos-ativos"].children[0].children[0].children[1].textContent, "Em preparo");
    assert.equal(elementos["pedidos-ativos"].children[0].children[2].children[1].atributos["aria-current"], "step");
    assert.equal(elementos["pedidos-ativos"].children[0].children[3].children[0].style.width, "50%");
    assert.equal(elementos.pedidos.children.length, 3);
    const entregue = elementos.pedidos.children[2];
    assert.match(entregue.children[0].children[0].textContent, /^#3 · /);
    assert.equal(entregue.children[0].children[1].textContent, "Entregue");
    assert.equal(entregue.children[1].textContent, "1x Baião de dois, 2x Suco");
    assert.equal(entregue.children[2].children[0].textContent, "Total: R$ 30,00");
    assert.equal(entregue.children[2].children[1].children[0].href, "acompanhar.html?numero=3");
    assert.equal(entregue.children[2].children[1].children[1].textContent, "Pedir novamente");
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
        document: { body: { classList: { remove() {} } }, getElementById: () => ({ value: "busca anterior" }) },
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
