const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function criarPainel() {
    const elementos = new Map();
    const contexto = vm.createContext({
        window: { location: { origin: "http://localhost" }, addEventListener() {} },
        localStorage: { getItem() { return null; } },
        document: { getElementById(id) { return elementos.get(id) || null; } },
        URL, console, alert() {}, WebSocket: { OPEN: 1 }
    });
    const arquivo = path.join(__dirname, "..", "..", "main", "resources", "static", "admin.js");
    vm.runInContext(fs.readFileSync(arquivo, "utf8"), contexto);
    return { contexto, elementos };
}

function resposta(dados, ok = true) {
    return { ok, status: ok ? 200 : 500, json: async () => dados };
}

test("ignora histórico desatualizado durante finalização e refaz a consulta", async () => {
    const { contexto } = criarPainel();
    let resolverHistorico;
    let solicitarHistorico;
    const historicoSolicitado = new Promise(resolve => { solicitarHistorico = resolve; });
    const historicoAntigo = new Promise(resolve => { resolverHistorico = resolve; });
    const ativo = { id: 1, status: "RECEBIDO" };
    const finalizado = { id: 1, status: "ENTREGUE" };
    let consultasHistorico = 0;
    contexto.fetchAdmin = async (url, options) => {
        if (options?.method === "PUT") return resposta(finalizado);
        if (url.endsWith("/ativos")) return resposta([]);
        consultasHistorico++;
        if (consultasHistorico === 1) {
            solicitarHistorico();
            return historicoAntigo;
        }
        return resposta([finalizado]);
    };
    contexto.atualizarResumoFinanceiro = () => {};
    contexto.renderizarHistoricoFiltrado = () => {};
    contexto.renderizarAtivosFiltrados = () => {};
    contexto.carregarChatsAdmin = () => new Promise(() => {});
    vm.runInContext("pedidosAtivosLocal = [{ id: 1, status: 'RECEBIDO' }]", contexto);

    const consulta = contexto.carregarPedidosAtivos();
    await historicoSolicitado;
    await contexto.mudarStatusPedido(1, "ENTREGUE");
    assert.equal(vm.runInContext("pedidosAtivosLocal.length", contexto), 0);
    assert.equal(vm.runInContext("pedidosHistoricoLocal[0].status", contexto), "ENTREGUE");
    resolverHistorico(resposta([ativo]));
    await consulta;
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(consultasHistorico, 2);
    assert.equal(vm.runInContext("pedidosHistoricoLocal[0].status", contexto), "ENTREGUE");
});

test("histórico mostra primeiro os pedidos mais recentes", () => {
    const { contexto } = criarPainel();
    let ids;
    contexto.atualizarContagemPedidos = () => {};
    contexto.atualizarListaPedidos = (_container, pedidos) => { ids = Array.from(pedidos, pedido => pedido.id); };
    vm.runInContext(`pedidosHistoricoLocal = [
        { id: 1, status: "ENTREGUE", dataCriacao: "2026-01-01T10:00:00" },
        { id: 2, status: "CANCELADO", dataCriacao: "2026-01-02T10:00:00" }
    ]`, contexto);
    contexto.renderizarHistoricoFiltrado();
    assert.deepEqual(ids, [2, 1]);
});

test("impressão discrimina o valor dos talheres extras e soma no subtotal", () => {
    const { contexto } = criarPainel();
    function elemento(tag) {
        return {
            tagName: tag,
            children: [],
            style: {},
            appendChild(child) { this.children.push(child); },
            querySelector(seletor) {
                if (this.tagName === "table" && seletor === "tbody") {
                    if (!this.tbody) this.tbody = elemento("tbody");
                    return this.tbody;
                }
                return null;
            }
        };
    }
    const documento = {
        head: elemento("head"),
        body: elemento("body"),
        createElement: elemento,
        getElementById() { return null; }
    };
    contexto.document = documento;
    contexto.obterItensPedido = pedidoAtual => JSON.parse(pedidoAtual.itens);
    contexto.numeroExibicaoPedido = () => 123;
    const janela = { document: documento };
    const pedido = {
        endereco: "RETIRADA NO ESTABELECIMENTO",
        formaPagamento: "Pix",
        valorTotal: 76,
        itens: JSON.stringify([
            {
                nome: "Prato — SEPARADO: Arroz, Farofa — TALHERES: 3",
                quantidade: 2,
                preco: 28,
                itensSeparados: ["Arroz", "Farofa"],
                adicionalSeparados: 4,
                querTalher: true,
                talheresExtras: 2,
                adicionalTalheres: 4
            },
            { nome: "Prato simples", quantidade: 1, preco: 20, querTalher: false, talheresExtras: 0 }
        ])
    };

    contexto.renderizarCupomIFood(pedido, janela);

    const elementos = [];
    function percorrer(elementoAtual) {
        elementos.push(elementoAtual);
        elementoAtual.children.forEach(percorrer);
        if (elementoAtual.tbody) percorrer(elementoAtual.tbody);
    }
    percorrer(documento.body);
    const linhas = elementos.find(elementoAtual => elementoAtual.tagName === "tbody").children;
    assert.match(linhas[0].innerHTML, /R\$ 40,00/);
    assert.match(linhas[1].innerHTML, /R\$ 8,00/);
    assert.match(linhas[2].innerHTML, /R\$ 8,00/);
    assert.match(linhas[2].innerHTML, /Talheres: 3/);
    assert.match(linhas[3].innerHTML, /PRATO SIMPLES/);
    assert.doesNotMatch(linhas[3].innerHTML, /talher/i);
    const fechamento = elementos.find(elementoAtual => String(elementoAtual.innerHTML).includes("linha-total"));
    assert.match(fechamento.innerHTML, /Subtotal.*R\$ 76,00/);
    assert.match(fechamento.innerHTML, /TOTAL.*R\$ 76,00/);
});

test("falha ao carregar histórico é exibida e removida após recuperação", async () => {
    const { contexto, elementos } = criarPainel();
    const erro = { hidden: true, textContent: "" };
    elementos.set("erro-pedidos-historico", erro);
    let falhar = true;
    contexto.fetchAdmin = async url => url.endsWith("/ativos") ? resposta([]) : resposta([], !falhar);
    contexto.atualizarResumoFinanceiro = () => {};
    contexto.renderizarHistoricoFiltrado = () => {};
    contexto.renderizarAtivosFiltrados = () => {};
    await contexto.carregarPedidosAtivos();
    assert.equal(erro.hidden, false);
    assert.match(erro.textContent, /Não foi possível atualizar o histórico/);
    falhar = false;
    await contexto.carregarPedidosAtivos();
    assert.equal(erro.hidden, true);
});
