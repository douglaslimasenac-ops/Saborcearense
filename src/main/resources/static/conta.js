"use strict";

const mensagem = document.getElementById("mensagem");
const areaAcesso = document.getElementById("acesso");
const areaCliente = document.getElementById("area-cliente");
const areaConfirmacao = document.getElementById("confirmacao");
let perfilAtual = null;
let catalogo = [];
let enderecosSalvos = [];
let enderecoEditando = null;
let timerPedidos = null;
let geracaoPedidos = 0;
let ultimaListaPedidos = null;
let geracaoConta = 0;

function mostrarTelaAcesso(tela) {
    for (const nome of ["entrar", "cadastro", "recuperar"]) {
        document.getElementById(`tela-${nome}`).hidden = nome !== tela;
    }
}

const telaSolicitada = new URLSearchParams(location.search).get("tela");
mostrarTelaAcesso(["cadastro", "recuperar"].includes(telaSolicitada) ? telaSolicitada : "entrar");

document.querySelectorAll("[data-mostrar-senha]").forEach(botao => {
    botao.addEventListener("click", () => {
        const campo = document.getElementById(botao.dataset.mostrarSenha);
        const mostrar = campo.type === "password";
        campo.type = mostrar ? "text" : "password";
        botao.textContent = mostrar ? "Ocultar" : "Mostrar";
        botao.setAttribute("aria-label", mostrar ? "Ocultar senha" : "Mostrar senha");
        botao.setAttribute("aria-pressed", String(mostrar));
    });
});

const linksCliente = document.querySelectorAll("[data-secao-cliente]");
const paineisCliente = document.querySelectorAll("[data-painel-cliente]");

function mostrarSecaoCliente(id) {
    const selecionada = Array.from(paineisCliente).some(painel => painel.id === id) ? id : "painel-pedidos";
    paineisCliente.forEach(painel => { painel.hidden = painel.id !== selecionada; });
    linksCliente.forEach(link => {
        const ativa = link.dataset.secaoCliente === selecionada;
        link.classList.toggle("ativo", ativa);
        if (ativa) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
    });
}

linksCliente.forEach(link => {
    link.addEventListener("click", () => mostrarSecaoCliente(link.dataset.secaoCliente));
});
window.addEventListener("hashchange", () => mostrarSecaoCliente(location.hash.slice(1)));
mostrarSecaoCliente(location.hash.slice(1));

function validarSenhas(dados) {
    const senha = dados.get("senha");
    if (senha !== dados.get("repeticao")) throw new Error("As senhas não coincidem.");
    if (typeof senha !== "string" || senha.length < 8 || new TextEncoder().encode(senha).length > 72) {
        throw new Error("A senha deve ter pelo menos 8 caracteres e no máximo 72 bytes.");
    }
}

function avisar(texto) {
    mensagem.textContent = texto;
    mensagem.hidden = false;
}

function atualizarResumoPerfil() {
    const nome = (perfilAtual.nome || "").trim().split(/\s+/)[0];
    document.getElementById("saudacao-cliente").textContent = nome ? `Olá, ${nome}!` : "Olá! Que bom ter você aqui.";
    document.getElementById("perfil-inicial").textContent = nome ? Array.from(nome)[0].toLocaleUpperCase("pt-BR") : "☺";
    document.getElementById("resumo-perfil").textContent = perfilAtual.nome && perfilAtual.telefone && enderecosSalvos.length
        ? "Dados de contato e entrega"
        : "Complete seus dados para agilizar os pedidos";
    const totalFavoritos = perfilAtual.favoritos.length;
    document.getElementById("total-favoritos").textContent = `${totalFavoritos} ${totalFavoritos === 1 ? "prato salvo" : "pratos salvos"}`;
}

async function api(url, opcoes = {}) {
    const resposta = await fetch(url, {
        ...opcoes,
        headers: { "Accept": "application/json", ...(opcoes.body ? { "Content-Type": "application/json" } : {}),
            ...(opcoes.method && opcoes.method !== "GET" ? { "X-Conta-Cliente": "1" } : {}), ...opcoes.headers }
    });
    if (!resposta.ok) {
        const erro = new Error(resposta.status === 401 ? (url === "/api/conta/auth/login"
            ? "E-mail ou senha incorretos." : "Entre novamente na sua conta.")
            : resposta.status === 409 ? "Este e-mail já está cadastrado. Entre na sua conta."
            : resposta.status === 503 ? "Serviço temporariamente indisponível. Tente novamente mais tarde."
            : "Não foi possível concluir a operação. Confira os dados e tente novamente.");
        erro.status = resposta.status;
        throw erro;
    }
    return resposta.status === 204 || resposta.status === 202 ? null : resposta.json();
}

function registrarFormulario(id, funcao) {
    const formulario = document.getElementById(id);
    formulario.addEventListener("submit", async evento => {
        evento.preventDefault();
        const botao = formulario.querySelector('button[type="submit"]');
        if (botao.disabled) return;
        const textoOriginal = botao.textContent;
        botao.disabled = true;
        botao.textContent = "Aguarde...";
        try {
            await funcao(new FormData(formulario));
        } catch (erro) {
            console.error("Operação da conta não concluída:", erro);
            avisar(erro.message);
        } finally {
            botao.disabled = false;
            botao.textContent = textoOriginal;
        }
    });
}

registrarFormulario("form-login", async dados => {
    await api("/api/conta/auth/login", { method: "POST",
        body: JSON.stringify({ email: dados.get("email"), senha: dados.get("senha") }) });
    document.getElementById("form-login").reset();
    await carregarConta();
    avisar("Você entrou na sua conta.");
});

registrarFormulario("form-cadastro", async dados => {
    validarSenhas(dados);
    await api("/api/conta/auth/cadastro", { method: "POST",
        body: JSON.stringify({ email: dados.get("email"), senha: dados.get("senha") }) });
    document.getElementById("form-cadastro").reset();
    document.getElementById("login-email").value = dados.get("email");
    mostrarTelaAcesso("entrar");
    history.replaceState(null, "", location.pathname);
    avisar("Conta criada. Entre com seu e-mail e sua senha.");
});

registrarFormulario("form-recuperar", async dados => {
    await api("/api/conta/auth/recuperar", { method: "POST", body: JSON.stringify({ email: dados.get("email") }) });
    avisar("Se o e-mail puder ser usado nesta solicitação, enviaremos um link. Confira também o spam.");
});

const fragmento = new URLSearchParams(location.hash.slice(1));
const acaoToken = fragmento.has("confirmar") ? "confirmar" : fragmento.has("redefinir") ? "redefinir" : null;
const tokenLink = acaoToken ? fragmento.get(acaoToken) : null;
if (acaoToken) {
    history.replaceState(null, "", location.pathname);
    areaConfirmacao.hidden = false;
    document.getElementById("titulo-confirmacao").textContent =
        acaoToken === "confirmar" ? "Confirme seu e-mail e crie sua senha" : "Redefina sua senha";
}

registrarFormulario("form-senha", async dados => {
    validarSenhas(dados);
    await api(`/api/conta/auth/${acaoToken}`, { method: "POST",
        body: JSON.stringify({ token: tokenLink, senha: dados.get("senha") }) });
    areaConfirmacao.hidden = true;
    areaAcesso.hidden = false;
    mostrarTelaAcesso("entrar");
    document.getElementById("form-senha").reset();
    avisar("Senha salva. Entre com seu e-mail e sua nova senha.");
});

registrarFormulario("form-perfil", async dados => {
    const perfil = { nome: dados.get("nome"), telefone: dados.get("telefone"),
        endereco: perfilAtual.endereco, bairro: perfilAtual.bairro, referencia: perfilAtual.referencia };
    perfilAtual = await api("/api/conta/perfil", { method: "PUT", body: JSON.stringify(perfil) });
    atualizarResumoPerfil();
    avisar("Seus dados foram salvos.");
});

function editarEndereco(endereco = null) {
    enderecoEditando = endereco ? endereco.id : null;
    const form = document.getElementById("form-endereco");
    form.reset();
    form.elements.principal.disabled = Boolean(endereco && endereco.principal);
    if (endereco) {
        for (const campo of ["apelido", "endereco", "referencia"]) form.elements[campo].value = endereco[campo] || "";
        const bairro = form.elements.bairro;
        if (!Array.from(bairro.options).some(opcao => opcao.value === endereco.bairro)) {
            bairro.add(new Option(`${endereco.bairro} (indisponível)`, endereco.bairro));
        }
        bairro.value = endereco.bairro;
        form.elements.principal.checked = endereco.principal;
    }
    form.hidden = false;
    form.elements.apelido.focus();
}

document.getElementById("novo-endereco").addEventListener("click", () => editarEndereco());
document.getElementById("cancelar-endereco").addEventListener("click", () => {
    document.getElementById("form-endereco").hidden = true;
    enderecoEditando = null;
});

registrarFormulario("form-endereco", async dados => {
    const endereco = Object.fromEntries(["apelido", "endereco", "bairro", "referencia"].map(campo => [campo, dados.get(campo)]));
    endereco.principal = dados.get("principal") === "on" ||
        enderecosSalvos.some(item => item.id === enderecoEditando && item.principal);
    await api(enderecoEditando === null ? "/api/conta/enderecos" : `/api/conta/enderecos/${enderecoEditando}`, {
        method: enderecoEditando === null ? "POST" : "PUT", body: JSON.stringify(endereco)
    });
    document.getElementById("form-endereco").hidden = true;
    enderecoEditando = null;
    await carregarEnderecos();
    avisar("Endereço salvo.");
});

async function carregarEnderecos() {
    const geracao = geracaoConta;
    const enderecos = await api("/api/conta/enderecos", { cache: "no-store" });
    if (geracao !== geracaoConta) return;
    enderecosSalvos = enderecos;
    const lista = document.getElementById("lista-enderecos");
    lista.replaceChildren();
    if (!enderecosSalvos.length) criarTexto(lista, "p", "Você ainda não salvou endereços.");
    enderecosSalvos.forEach(endereco => {
        const item = document.createElement("div");
        item.className = "item";
        criarTexto(item, "strong", `${endereco.apelido}${endereco.principal ? " · Principal" : ""}`);
        criarTexto(item, "p", `${endereco.endereco} — ${endereco.bairro}${endereco.referencia ? ` · ${endereco.referencia}` : ""}`);
        const editar = criarTexto(item, "button", "Editar");
        editar.type = "button";
        editar.addEventListener("click", () => editarEndereco(endereco));
        if (!endereco.principal) {
            const principal = criarTexto(item, "button", "Usar como principal");
            principal.type = "button";
            principal.addEventListener("click", async () => {
                principal.disabled = true;
                try {
                    await api(`/api/conta/enderecos/${endereco.id}`, { method: "PUT", body: JSON.stringify({ ...endereco, principal: true }) });
                    await carregarEnderecos();
                    avisar("Endereço principal atualizado.");
                } catch (erro) { console.error("Não foi possível definir o endereço principal:", erro); avisar(erro.message); }
                finally { principal.disabled = false; }
            });
        }
        const excluir = criarTexto(item, "button", "Excluir");
        excluir.type = "button";
        excluir.addEventListener("click", async () => {
            if (!confirm(`Excluir o endereço "${endereco.apelido}"?`)) return;
            excluir.disabled = true;
            try {
                await api(`/api/conta/enderecos/${endereco.id}`, { method: "DELETE" });
                if (enderecoEditando === endereco.id) document.getElementById("form-endereco").hidden = true;
                await carregarEnderecos();
                avisar("Endereço excluído.");
            } catch (erro) { console.error("Não foi possível excluir o endereço:", erro); avisar(erro.message); }
            finally { excluir.disabled = false; }
        });
        lista.appendChild(item);
    });
    atualizarResumoPerfil();
}

async function sair(voltarAoCardapio = false) {
    try {
        await api("/api/conta/sair", { method: "POST" });
        geracaoConta++;
        pararAtualizacaoPedidos();
        perfilAtual = null;
        areaCliente.hidden = true;
        document.body.classList.remove("cliente-autenticado");
        areaAcesso.hidden = false;
        if (voltarAoCardapio) {
            location.href = "index.html";
            return;
        }
        mostrarTelaAcesso("entrar");
        history.replaceState(null, "", location.pathname);
        avisar("Você saiu da conta.");
    } catch (erro) {
        console.error("Não foi possível sair:", erro);
        avisar(erro.message);
    }
}
document.getElementById("sair").addEventListener("click", () => sair());
document.getElementById("limpar-sessao").addEventListener("click", () => sair(true));

function criarTexto(elemento, tag, texto) {
    const filho = document.createElement(tag);
    filho.textContent = texto;
    elemento.appendChild(filho);
    return filho;
}

function mostrarProdutos(id, produtos, permitirFavoritar) {
    const lista = document.getElementById(id);
    lista.replaceChildren();
    if (!produtos.length) {
        criarTexto(lista, "p", "Nenhum prato para mostrar.");
        return;
    }
    produtos.forEach(produto => {
        const item = document.createElement("div");
        item.className = "item";
        criarTexto(item, "strong", produto.nome);
        criarTexto(item, "span", ` — R$ ${Number(produto.preco).toFixed(2).replace(".", ",")}`);
        const link = criarTexto(item, "a", "Ver no cardápio");
        link.className = "link-produto";
        link.href = `index.html?produto=${encodeURIComponent(produto.id)}`;
        if (permitirFavoritar) {
            const favorito = perfilAtual.favoritos.includes(produto.id);
            const botao = criarTexto(item, "button", favorito ? "Remover favorito" : "Favoritar");
            botao.type = "button";
            botao.addEventListener("click", async () => {
                botao.disabled = true;
                try {
                    perfilAtual = await api(`/api/conta/favoritos/${produto.id}`, { method: favorito ? "DELETE" : "PUT" });
                    atualizarResumoPerfil();
                    await carregarProdutos();
                } catch (erro) {
                    console.error("Não foi possível atualizar o favorito:", erro);
                    avisar(erro.message);
                } finally {
                    botao.disabled = false;
                }
            });
        }
        lista.appendChild(item);
    });
}

async function carregarProdutos() {
    const [produtos, sugestoes] = await Promise.all([api("/api/cardapio"), api("/api/conta/sugestoes")]);
    catalogo = produtos;
    mostrarProdutos("favoritos", produtos.filter(p => perfilAtual.favoritos.includes(p.id)), true);
    mostrarProdutos("sugestoes", sugestoes, true);
    mostrarProdutos("catalogo", produtos.filter(p => p.disponivel), true);
}

async function repetirPedido(pedido) {
    const [produtos, acompanhamentos] = await Promise.all([api("/api/cardapio"), api("/api/acompanhamentos")]);
    let itens;
    try { itens = JSON.parse(pedido.itens); } catch (erro) { throw new Error("Não foi possível ler os itens deste pedido.", { cause: erro }); }
    if (!Array.isArray(itens) || !itens.length) throw new Error("Este pedido não possui itens para repetir.");
    const novos = {};
    for (const item of itens) {
        const produto = produtos.find(p => String(p.id) === String(item.id).split("-")[0]);
        const selecionados = item.acompanhamentos || [];
        const separados = item.itensSeparados || [];
        if (!produto || !produto.disponivel || !Array.isArray(selecionados) || selecionados.length > 2 || !Array.isArray(separados)
                || separados.length > 20 || separados.some(nome => typeof nome !== "string" || !nome.trim() || /[<>;,\/\r\n]/.test(nome))
                || selecionados.some(nome => !acompanhamentos.some(a => a.nome === nome && a.disponivel))
                || !Number.isInteger(item.quantidade) || item.quantidade < 1 || item.quantidade > 100) {
            throw new Error("Algum item ou acompanhamento não está disponível. Monte a sacola novamente pelo cardápio.");
        }
        const dias = ["DOMINGO", "SEGUNDA", "TERCA", "QUARTA", "QUINTA", "SEXTA", "SABADO"];
        if (produto.categoria === "PRATOS_DO_DIA" && produto.diaSemana !== dias[new Date().getDay()]) {
            throw new Error("Um prato deste pedido não está disponível hoje. Monte a sacola pelo cardápio.");
        }
        const chave = selecionados.length || separados.length
            ? `${produto.id}-p-${encodeURIComponent(JSON.stringify([selecionados, separados]))}` : String(produto.id);
        const nome = produto.nome + (selecionados.length ? ` (${selecionados.join(", ")})` : "")
            + (separados.length ? ` — SEPARADO: ${separados.join(", ")}` : "");
        if (novos[chave]) throw new Error("O pedido contém itens duplicados. Monte a sacola pelo cardápio.");
        novos[chave] = { id: chave, nome, nomeBase: produto.nome, categoria: produto.categoria,
            quantidade: item.quantidade, precoBase: Number(produto.preco),
            preco: (Math.round(Number(produto.preco) * 100) + separados.length * 200) / 100,
            acompanhamentos: selecionados, itensSeparados: separados };
    }
    if (!confirm("Os itens serão colocados na sacola com os preços atuais, substituindo a sacola existente. Continuar?")) return;
    localStorage.setItem("carrinhoSaborCearense", JSON.stringify(novos));
    location.href = "index.html";
}

function pararAtualizacaoPedidos() {
    geracaoPedidos++;
    if (timerPedidos !== null) clearTimeout(timerPedidos);
    timerPedidos = null;
    ultimaListaPedidos = null;
}

function statusPedido(pedido) {
    const descricoes = {
        RECEBIDO: "Pedido recebido",
        PREPARO: "Em preparo",
        ENTREGA: pedido.retirada ? "Pronto para retirada" : "Saiu para entrega"
    };
    return descricoes[pedido.status] || `Status: ${pedido.status}`;
}

async function carregarPedidos(geracao) {
    const pedidos = await api("/api/conta/pedidos", { cache: "no-store" });
    if (geracao !== geracaoPedidos) return;
    if (!Array.isArray(pedidos)) throw new Error("Não foi possível ler seus pedidos.");
    const ativos = pedidos.filter(pedido => pedido.status !== "ENTREGUE" && pedido.status !== "CANCELADO");
    const aviso = document.getElementById("aviso-pedidos-ativos");
    const textoAviso = ativos.length ? "Atualização automática enquanto esta página estiver aberta." : "Nenhum pedido em andamento.";
    if (aviso.textContent !== textoAviso) aviso.textContent = textoAviso;
    const assinatura = JSON.stringify(pedidos);
    if (assinatura === ultimaListaPedidos) return;
    ultimaListaPedidos = assinatura;
    const listaAtivos = document.getElementById("pedidos-ativos");
    listaAtivos.replaceChildren();
    ativos.forEach(pedido => {
        const item = document.createElement("div");
        item.className = "pedido-ativo";
        const descricao = document.createElement("div");
        criarTexto(descricao, "strong", `Pedido #${pedido.numeroPedido}`);
        criarTexto(descricao, "span", statusPedido(pedido));
        item.appendChild(descricao);
        const link = criarTexto(item, "a", "Ver detalhes");
        link.href = `acompanhar.html?numero=${encodeURIComponent(pedido.numeroPedido)}`;
        listaAtivos.appendChild(item);
    });
    document.getElementById("total-pedidos").textContent = `${pedidos.length} ${pedidos.length === 1 ? "pedido" : "pedidos"}`;
    const lista = document.getElementById("pedidos");
    lista.replaceChildren();
    if (!pedidos.length) criarTexto(lista, "p", "Você ainda não fez pedidos com esta conta.");
    pedidos.forEach(pedido => {
        const item = document.createElement("div");
        item.className = "item";
        criarTexto(item, "strong", `Pedido #${pedido.numeroPedido} — ${pedido.status}`);
        criarTexto(item, "p", `${new Date(pedido.dataCriacao).toLocaleString("pt-BR")} — R$ ${Number(pedido.valorTotal).toFixed(2).replace(".", ",")}`);
        const acompanhar = criarTexto(item, "a", "Acompanhar pedido");
        acompanhar.className = "link-produto";
        acompanhar.href = `acompanhar.html?numero=${encodeURIComponent(pedido.numeroPedido)}`;
        try {
            const itens = JSON.parse(pedido.itens);
            if (!Array.isArray(itens)) throw new Error("Itens inválidos");
            const listaItens = document.createElement("ul");
            itens.forEach(produto => criarTexto(listaItens, "li", `${produto.quantidade}x ${produto.nome}`));
            item.appendChild(listaItens);
        } catch (erro) {
            console.error("Não foi possível mostrar os itens do pedido:", erro);
            criarTexto(item, "p", "Não foi possível mostrar os itens deste pedido.");
        }
        const botao = criarTexto(item, "button", "Repetir pedido");
        botao.type = "button";
        botao.addEventListener("click", async () => {
            botao.disabled = true;
            try { await repetirPedido(pedido); }
            catch (erro) { console.error("Não foi possível repetir o pedido:", erro); avisar(erro.message); }
            finally { botao.disabled = false; }
        });
        lista.appendChild(item);
    });
}

function iniciarAtualizacaoPedidos() {
    pararAtualizacaoPedidos();
    const geracao = geracaoPedidos;
    async function atualizar() {
        try {
            await carregarPedidos(geracao);
        } catch (erro) {
            if (geracao !== geracaoPedidos) return;
            console.error("Não foi possível atualizar os pedidos:", erro);
            if (erro.status === 401) {
                geracaoConta++;
                pararAtualizacaoPedidos();
                perfilAtual = null;
                areaCliente.hidden = true;
                document.body.classList.remove("cliente-autenticado");
                areaAcesso.hidden = false;
                mostrarTelaAcesso("entrar");
                avisar("Sua sessão terminou. Entre novamente na sua conta.");
                return;
            }
            document.getElementById("aviso-pedidos-ativos").textContent =
                "Não foi possível atualizar os pedidos. Tentaremos novamente.";
        }
        if (geracao === geracaoPedidos) timerPedidos = setTimeout(atualizar, 7000);
    }
    return atualizar();
}

async function carregarConta() {
    const geracao = ++geracaoConta;
    const perfil = await api("/api/conta/perfil");
    if (geracao !== geracaoConta) return;
    perfilAtual = perfil;
    mostrarSecaoCliente(location.hash.slice(1));
    areaAcesso.hidden = true;
    areaCliente.hidden = false;
    document.body.classList.add("cliente-autenticado");
    atualizarResumoPerfil();
    document.getElementById("email-cliente").textContent = perfilAtual.email;
    const form = document.getElementById("form-perfil");
    for (const campo of ["nome", "telefone"]) form.elements[campo].value = perfilAtual[campo] || "";
    const atualizacao = iniciarAtualizacaoPedidos();
    const bairros = await api("/api/bairros");
    if (geracao !== geracaoConta) return;
    const select = document.getElementById("form-endereco").elements.bairro;
    select.replaceChildren(new Option("Selecione", ""));
    bairros.forEach(bairro => select.add(new Option(bairro.nome, bairro.nome)));
    await Promise.all([atualizacao, carregarProdutos(), carregarEnderecos()]);
}

if (!acaoToken) {
    carregarConta().catch(erro => {
        if (erro.status === 401) {
            perfilAtual = null;
            areaCliente.hidden = true;
            areaAcesso.hidden = false;
        } else {
            console.error("Não foi possível carregar a conta:", erro);
            avisar(erro.message);
            if (!perfilAtual) areaAcesso.hidden = false;
        }
    });
}
