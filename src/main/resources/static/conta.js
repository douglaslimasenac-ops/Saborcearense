"use strict";

const mensagem = document.getElementById("mensagem");
const areaAcesso = document.getElementById("acesso");
const areaCliente = document.getElementById("area-cliente");
const areaConfirmacao = document.getElementById("confirmacao");
let perfilAtual = null;
let catalogoProdutosConta = null;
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

function iniciarMenuCliente() {
    const menu = document.getElementById("menu-cliente");
    const botao = document.getElementById("botao-menu-cliente");
    function definirAberto(aberto) {
        menu.classList.toggle("menu-aberto", aberto);
        botao.setAttribute("aria-expanded", String(aberto));
        botao.setAttribute("aria-label", aberto ? "Fechar menu" : "Abrir menu");
    }
    botao.addEventListener("click", () => definirAberto(botao.getAttribute("aria-expanded") !== "true"));
    linksCliente.forEach(link => link.addEventListener("click", () => definirAberto(false)));
    document.getElementById("sair").addEventListener("click", () => definirAberto(false));
    window.addEventListener("hashchange", () => definirAberto(false));
    menu.addEventListener("keydown", evento => {
        if (evento.key === "Escape" && botao.getAttribute("aria-expanded") === "true") {
            definirAberto(false);
            botao.focus();
        }
    });
}
iniciarMenuCliente();

function avisar(texto) {
    mensagem.textContent = texto;
    mensagem.hidden = false;
}

function atualizarResumoPerfil() {
    const nome = (perfilAtual.nome || "").trim();
    const partes = nome ? nome.split(/\s+/) : [];
    const iniciais = partes.length > 1 ? [partes[0], partes[partes.length - 1]] : partes;
    document.getElementById("saudacao-cliente").textContent = nome || "Olá! Que bom ter você aqui.";
    document.getElementById("perfil-inicial").textContent = iniciais.map(parte => Array.from(parte)[0]).join("").toLocaleUpperCase("pt-BR") || "☺";
    const telefone = document.getElementById("telefone-cliente");
    telefone.textContent = perfilAtual.telefone || "";
    telefone.hidden = !perfilAtual.telefone;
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
        item.className = "endereco-salvo endereco-linha";
        const detalhes = document.createElement("div");
        detalhes.className = "endereco-detalhes";
        criarTexto(detalhes, "strong", `${endereco.apelido}${endereco.principal ? " (Principal)" : ""}`);
        criarTexto(detalhes, "p", `${endereco.endereco} — ${endereco.bairro}${endereco.referencia ? ` · ${endereco.referencia}` : ""}`);
        item.appendChild(detalhes);
        const acoes = document.createElement("div");
        acoes.className = "endereco-acoes";
        item.appendChild(acoes);
        const editar = criarTexto(acoes, "button", "Editar");
        editar.type = "button";
        editar.addEventListener("click", () => editarEndereco(endereco));
        if (!endereco.principal) {
            const principal = criarTexto(acoes, "button", "Usar como principal");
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
        const excluir = criarTexto(acoes, "button", "Excluir");
        excluir.className = "excluir-endereco";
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
        catalogoProdutosConta = null;
        document.getElementById("busca-favoritos").value = "";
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
document.getElementById("busca-favoritos").addEventListener("input", filtrarCatalogoFavoritos);

function criarTexto(elemento, tag, texto) {
    const filho = document.createElement(tag);
    filho.textContent = texto;
    elemento.appendChild(filho);
    return filho;
}

function mostrarProdutos(id, produtos) {
    const lista = document.getElementById(id);
    lista.replaceChildren();
    if (!produtos.length) {
        criarTexto(lista, "p", id === "favoritos" ? "Você ainda não salvou favoritos." : "Nenhum prato encontrado.");
        return;
    }
    produtos.forEach(produto => {
        const item = document.createElement("div");
        item.className = "produto-favorito";
        const info = document.createElement("div");
        info.className = "produto-favorito-info";
        criarTexto(info, "strong", produto.nome);
        criarTexto(info, "span", `R$ ${Number(produto.preco).toFixed(2).replace(".", ",")}${produto.disponivel ? "" : " · Indisponível no momento"}`);
        item.appendChild(info);
        const acoes = document.createElement("div");
        acoes.className = "produto-favorito-acoes";
        item.appendChild(acoes);
        const link = criarTexto(acoes, "a", "Ver no cardápio");
        link.className = "link-produto";
        link.href = `index.html?produto=${encodeURIComponent(produto.id)}`;
        const favorito = perfilAtual.favoritos.includes(produto.id);
        const botao = criarTexto(acoes, "button", favorito ? "Remover favorito" : "Favoritar");
        botao.type = "button";
        botao.setAttribute("aria-label", `${favorito ? "Remover dos favoritos" : "Favoritar"} ${produto.nome}`);
        botao.addEventListener("click", async () => {
            const geracao = geracaoConta;
            botao.disabled = true;
            try {
                const perfil = await api(`/api/conta/favoritos/${produto.id}`, { method: favorito ? "DELETE" : "PUT" });
                if (geracao !== geracaoConta) return;
                perfilAtual = perfil;
                atualizarResumoPerfil();
                await carregarProdutos();
            } catch (erro) {
                if (geracao !== geracaoConta) return;
                console.error("Não foi possível atualizar o favorito:", erro);
                avisar(erro.message);
            } finally {
                botao.disabled = false;
            }
        });
        lista.appendChild(item);
    });
}

function filtrarCatalogoFavoritos() {
    const lista = document.getElementById("catalogo");
    const termo = document.getElementById("busca-favoritos").value.trim()
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    if (!termo || catalogoProdutosConta === null) {
        lista.replaceChildren();
        criarTexto(lista, "p", termo ? "Carregando pratos..." : "Digite o nome de um prato para buscar.");
        return;
    }
    const encontrados = catalogoProdutosConta.filter(produto =>
        produto.nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(termo));
    mostrarProdutos("catalogo", encontrados);
}

async function carregarProdutos() {
    const geracao = geracaoConta;
    const produtos = await api("/api/cardapio");
    if (geracao !== geracaoConta) return;
    if (!Array.isArray(produtos)) throw new Error("Não foi possível ler os pratos do cardápio.");
    catalogoProdutosConta = produtos;
    mostrarProdutos("favoritos", produtos.filter(p => perfilAtual.favoritos.includes(p.id)));
    filtrarCatalogoFavoritos();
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
        const querTalher = item.querTalher === true;
        const talheresExtras = item.talheresExtras == null ? 0 : item.talheresExtras;
        if (!produto || !produto.disponivel || !Array.isArray(selecionados) || selecionados.length > 2 || !Array.isArray(separados)
                || separados.length > 20 || separados.some(nome => typeof nome !== "string" || !nome.trim() || /[<>;,\/\r\n]/.test(nome))
                || selecionados.some(nome => !acompanhamentos.some(a => a.nome === nome && a.disponivel))
                || (item.querTalher != null && typeof item.querTalher !== "boolean")
                || !Number.isInteger(talheresExtras) || talheresExtras < 0 || talheresExtras > 20
                || (talheresExtras > 0 && !querTalher)
                || !Number.isInteger(item.quantidade) || item.quantidade < 1 || item.quantidade > 100) {
            throw new Error("Algum item ou acompanhamento não está disponível. Monte a sacola novamente pelo cardápio.");
        }
        const dias = ["DOMINGO", "SEGUNDA", "TERCA", "QUARTA", "QUINTA", "SEXTA", "SABADO"];
        if (produto.categoria === "PRATOS_DO_DIA" && produto.diaSemana !== dias[new Date().getDay()]) {
            throw new Error("Um prato deste pedido não está disponível hoje. Monte a sacola pelo cardápio.");
        }
        const chave = selecionados.length || separados.length || querTalher
            ? `${produto.id}-p-${encodeURIComponent(JSON.stringify([selecionados, separados, querTalher, talheresExtras]))}` : String(produto.id);
        const nome = produto.nome + (selecionados.length ? ` (${selecionados.join(", ")})` : "")
            + (separados.length ? ` — SEPARADO: ${separados.join(", ")}` : "")
            + (querTalher ? ` — TALHERES: ${talheresExtras + 1}` : "");
        if (novos[chave]) throw new Error("O pedido contém itens duplicados. Monte a sacola pelo cardápio.");
        novos[chave] = { id: chave, nome, nomeBase: produto.nome, categoria: produto.categoria,
            quantidade: item.quantidade, precoBase: Number(produto.preco),
            preco: (Math.round(Number(produto.preco) * 100) + separados.length * 200 + talheresExtras * 200) / 100,
            acompanhamentos: selecionados, itensSeparados: separados, querTalher, talheresExtras };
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

function dataPedido(valor) {
    const data = new Date(valor);
    if (Number.isNaN(data.getTime())) {
        console.error("Data inválida no pedido:", valor);
        return "Data indisponível";
    }
    const hoje = new Date();
    const dia = data.toDateString() === hoje.toDateString()
        ? "Hoje"
        : data.toLocaleDateString("pt-BR");
    return `${dia}, ${data.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
}

function criarLinhaTempoPedido(pedido) {
    const etapas = [
        ["RECEBIDO", "Recebido"],
        ["PREPARO", "Preparo"],
        ["ENTREGA", pedido.retirada ? "Pronto para retirada" : "A caminho"],
        ["ENTREGUE", pedido.retirada ? "Retirado" : "Entregue"]
    ];
    const indiceAtual = etapas.findIndex(([status]) => status === pedido.status);
    const linha = document.createElement("ol");
    linha.className = "linha-tempo-cliente";
    linha.setAttribute("aria-label", `Etapas do pedido ${pedido.numeroPedido}`);
    etapas.forEach(([, legenda], indice) => {
        const etapa = document.createElement("li");
        etapa.className = `etapa-cliente${indiceAtual >= 0 && indice < indiceAtual ? " concluida" : indice === indiceAtual ? " atual" : ""}`;
        if (indice === indiceAtual) etapa.setAttribute("aria-current", "step");
        const numero = criarTexto(etapa, "span", String(indice + 1));
        numero.className = "etapa-cliente-numero";
        criarTexto(etapa, "span", legenda);
        linha.appendChild(etapa);
    });
    const progresso = document.createElement("div");
    progresso.className = "progresso-cliente";
    progresso.setAttribute("aria-hidden", "true");
    const barra = document.createElement("span");
    barra.style.width = `${Math.max(0, indiceAtual + 1) * 25}%`;
    progresso.appendChild(barra);
    return [linha, progresso];
}

function criarCartaoPedido(pedido, mostrarLinhaTempo = false) {
    const item = document.createElement("div");
    item.className = "pedido-historico";
    const cabecalho = document.createElement("div");
    cabecalho.className = "pedido-cabecalho";
    criarTexto(cabecalho, "strong", `#${pedido.numeroPedido} · ${dataPedido(pedido.dataCriacao)}`);
    const estado = pedido.status === "ENTREGUE" ? "Entregue" : pedido.status === "CANCELADO" ? "Cancelado" : statusPedido(pedido);
    const etiqueta = criarTexto(cabecalho, "span", estado);
    etiqueta.className = `pedido-status${pedido.status === "ENTREGUE" ? " finalizado" : pedido.status === "CANCELADO" ? " cancelado" : ""}`;
    item.appendChild(cabecalho);
    try {
        const itens = JSON.parse(pedido.itens);
        if (!Array.isArray(itens)) throw new Error("Itens inválidos");
        const listaItens = criarTexto(item, "p", itens.length
            ? itens.map(produto => `${produto.quantidade}x ${produto.nome}`).join(", ")
            : "Este pedido não possui itens.");
        listaItens.className = "pedido-itens";
    } catch (erro) {
        console.error("Não foi possível mostrar os itens do pedido:", erro);
        const erroItens = criarTexto(item, "p", "Não foi possível mostrar os itens deste pedido.");
        erroItens.className = "pedido-itens";
    }
    if (mostrarLinhaTempo) {
        criarLinhaTempoPedido(pedido).forEach(elemento => item.appendChild(elemento));
    }
    const rodape = document.createElement("div");
    rodape.className = "pedido-rodape";
    criarTexto(rodape, "strong", `Total: R$ ${Number(pedido.valorTotal).toFixed(2).replace(".", ",")}`);
    const acoes = document.createElement("div");
    acoes.className = "pedido-acoes";
    if (!mostrarLinhaTempo) {
        const acompanhar = criarTexto(acoes, "a", "Acompanhar pedido");
        acompanhar.className = "link-produto";
        acompanhar.href = `acompanhar.html?numero=${encodeURIComponent(pedido.numeroPedido)}`;
    }
    const botao = criarTexto(acoes, "button", "Pedir novamente");
    botao.type = "button";
    botao.addEventListener("click", async () => {
        botao.disabled = true;
        try { await repetirPedido(pedido); }
        catch (erro) { console.error("Não foi possível repetir o pedido:", erro); avisar(erro.message); }
        finally { botao.disabled = false; }
    });
    rodape.appendChild(acoes);
    item.appendChild(rodape);
    return item;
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
    ativos.forEach(pedido => listaAtivos.appendChild(criarCartaoPedido(pedido, true)));
    document.getElementById("total-pedidos").textContent = `${pedidos.length} ${pedidos.length === 1 ? "pedido" : "pedidos"}`;
    const lista = document.getElementById("pedidos");
    lista.replaceChildren();
    if (!pedidos.length) criarTexto(lista, "p", "Você ainda não fez pedidos com esta conta.");
    pedidos.forEach(pedido => lista.appendChild(criarCartaoPedido(pedido)));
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
                catalogoProdutosConta = null;
                document.getElementById("busca-favoritos").value = "";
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
