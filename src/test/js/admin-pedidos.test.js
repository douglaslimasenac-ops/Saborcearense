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
