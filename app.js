// APP.JS – VERSÃO INTEGRAL CORRIGIDA (ORGANIZADA POR FLUXO)

// ============================================================
// 1. CONSTANTES E ESTADO GLOBAL (ATUALIZADO)
// ============================================================
const LOCAIS_VISITA = [
    "Rio D'Ouro", "São Pedro", "Tinguá - Barrelão", "Tinguá - Serra Velha",
    "Tinguá - Brava/Macuco", "Tinguá - Colomi", "Tinguá - Boa Esperança",
    "Mantiquira - T1", "Mantiquira - T2", "Xerém I - João Pinto",
    "Xerém II - Entrada", "Xerém III - Plano", "Xerém III - Registro"
]; 

let APP_STATE = {
    // Dados de Autenticação
    usuario: null,               // Username único (ID de login)
    nomeCompleto: "",            // Nome e Sobrenome (para o relatório)
    email: "",                   // Email do técnico
    logado: false,

    // Dados da Vistoria Atual
    id_vistoria: null,           // ID único unificado
    local: "",                   // Local escolhido da lista acima
    atividade: "Supervisão Ambiental", 
    tipoRoteiro: null,           // 'geral', 'pge' ou 'aa'
    sublocal: "",                // Sublocal específico (PGE)
    colaboradores_acari: [],     // Array de ajudantes/acompanhantes
    
    // Armazenamento de Dados
    respostas: { 
        geral: {}, 
        pge: {}, 
        aa: {},
        fotos: {}                // Cache rápido para miniaturas
    },
    roteiro: [],                 // Perguntas carregadas do roteiros.js
    data: "",                    // Data da vistoria
    sincronizado: false          // Status de envio para o servidor
};

// ============================================================
// 2. CONTROLE DE TELAS E NAVEGAÇÃO
// ============================================================
/**
 * Gerencia a navegação entre as telas principais do sistema (SPA).
 * Garante que apenas uma seção esteja ativa e visível.
 * @param {string} screenId - O ID da section que deve ser exibida.
 */
function showScreen(screenId) {
    // 1. Lista de todas as telas possíveis (centralizado para facilitar manutenção)
    const todasAsTelas = [
        "screen-login", 
        "screen-signup", 
        "screen-inicio-vistoria", 
        "screen-select-roteiro", 
        "screen-formulario", 
        "screen-final"
    ];

    // 2. Itera sobre todas as telas para garantir o estado correto
    todasAsTelas.forEach(id => {
        const el = document.getElementById(id);
        
        if (el) {
            if (id === screenId) {
                // EXIBE a tela alvo
                el.classList.remove("hidden");
                el.classList.add("active");
                
                // Força o scroll para o topo daquela seção específica
                el.scrollTop = 0; 
            } else {
                // ESCONDE as outras telas
                el.classList.add("hidden");
                el.classList.remove("active");
            }
        }
    });

    // 3. Reset do scroll global do navegador (garante foco total na nova tela)
    window.scrollTo({
        top: 0,
        left: 0,
        behavior: 'instant' // Mudança imediata sem animação de "subida"
    });

    // 4. Log para depuração em tempo real (essencial no desenvolvimento)
    console.log(`📌 Navegação: [${screenId}]`);
}

// ============================================================
// 3. CONTROLE DE HARDWARE E INTERFACE
// ==========================================e==================
let stream = null;              // Armazena o fluxo da câmera ativa
let currentPhotoInputId = null; // Rastreia qual pergunta está recebendo a foto

///////////////////////////////////////////////////////////////////////////
// ============================================================
// SISTEMA DE USUÁRIOS (SIGN UP & LOGIN)
// ============================================================

/**
 * Realiza o cadastro de um novo técnico
 */
async function realizarSignUp() {
    const usuario = document.getElementById('signup-user').value.trim().toLowerCase();
    const nomeCompleto = document.getElementById('signup-nome').value.trim();
    const email = document.getElementById('signup-email').value.trim();
    const senha = document.getElementById('signup-senha').value.trim();

    if (!usuario || !nomeCompleto || !email || !senha) {
        alert("Preencha todos os campos para o cadastro.");
        return;
    }

    try {
        const db = await DB_API.openDB();
        const tx = db.transaction("usuarios", "readwrite");
        const store = tx.objectStore("usuarios");

        // Verifica se o usuário já existe
        const existe = await new Promise(res => {
            store.get(usuario).onsuccess = (e) => res(e.target.result);
        });

        if (existe) {
            alert("Este nome de usuário já está em uso.");
            return;
        }

        // Salva o novo usuário
        await store.add({
            usuario,
            nomeCompleto,
            email,
            senha, // Em um app real/online, senhas nunca são salvas em texto puro
            dataCadastro: new Date().toISOString()
        });

        alert("Cadastro realizado com sucesso! Agora faça login.");
        showScreen('screen-login'); // Volta para a tela de login
    } catch (err) {
        console.error("Erro no Sign Up:", err);
        alert("Erro ao cadastrar usuário.");
    }
}

/**
 * Realiza o login comparando o usuário e senha no banco local
 */
async function realizarLogin() {
    const usuarioInput = document.getElementById('login-user').value.trim().toLowerCase();
    const senhaInput = document.getElementById('login-senha').value.trim();

    if (!usuarioInput || !senhaInput) {
        alert("Informe usuário e senha.");
        return;
    }

    try {
        const db = await DB_API.openDB();
        const tx = db.transaction("usuarios", "readonly");
        const store = tx.objectStore("usuarios");

        const userRecord = await new Promise(res => {
            store.get(usuarioInput).onsuccess = (e) => res(e.target.result);
        });

        if (userRecord && userRecord.senha === senhaInput) {
            // LOGIN SUCESSO
            APP_STATE.usuario = userRecord.usuario;
            APP_STATE.nomeCompleto = userRecord.nomeCompleto;
            APP_STATE.logado = true;

            localStorage.setItem("avaliador", userRecord.nomeCompleto);
            
            showScreen('screen-select-roteiro');
            atualizarStatusTexto(`Logado como: ${userRecord.nomeCompleto}`);
        } else {
            alert("Usuário ou senha incorretos.");
        }
    } catch (err) {
        console.error("Erro no Login:", err);
    }
}
// 3. BOOTSTRAP E SEGURANÇA (CIRURGIA REALIZADA)

// Função para recuperar login e dados iniciais
async function initApp() {
    console.log("🚀 Iniciando App com Segurança...");
    
    // 1. Tenta recuperar a sessão salva no IndexedDB
    let sessao = null;
    try {
        sessao = await DB_API.getSessao();
    } catch (e) {
        console.error("Erro ao acessar banco de dados na inicialização", e);
    }
    
    // 2. Preenchimento Preventivo de Locais (Importante fazer antes de mostrar a tela)
    popularLocais();

    // 3. Fluxo de Direcionamento
    if (sessao && sessao.nome) {
        // Alimenta o estado global com os dados da sessão
        APP_STATE.usuario = sessao.nome;
        
        // Atualiza elementos visuais se existirem
        const elLabel = document.getElementById('label-tecnico-logado');
        if (elLabel) elLabel.innerText = `Técnico: ${sessao.nome}`;

        const elAvaliador = document.getElementById('avaliador');
        if (elAvaliador) elAvaliador.value = sessao.nome;

        // IMPORTANTE: Nome da tela atualizado para o novo padrão do seu HTML
        showScreen('screen-inicio-vistoria');
        
        // Recupera progresso anterior se houver
        if (typeof carregarMetaDoLocalStorage === "function") {
            carregarMetaDoLocalStorage();
        }
    } else {
        showScreen('screen-login');
    }
}

/**
 * Popula o select de locais usando a constante global ou APP_STATE
 */
function popularLocais() {
    const selectLocal = document.getElementById("local");
    
    // Garante que LOCAIS_VISITA existe (deve estar no roteiros.js ou app.js)
    if (selectLocal && typeof LOCAIS_VISITA !== 'undefined') {
        selectLocal.innerHTML = '<option value="">Selecione o Local...</option>' +
            LOCAIS_VISITA.map(l => `<option value="${l}">${l}</option>`).join("");
    } else {
        console.warn("⚠️ Lista de locais (LOCAIS_VISITA) não encontrada ou select inativo.");
    }
}
// Suporte para recuperar dados do formulário de cadastro
function carregarMetaDoLocalStorage() {
    const metaStr = localStorage.getItem("APP_META");
    if (metaStr) {
        try {
            const meta = JSON.parse(metaStr);
            APP_STATE.local = meta.local || "";
            APP_STATE.data = meta.data || "";
            // Recupera os colaboradores do Sistema Acari
            APP_STATE.colaboradores_acari = meta.colaboradores_acari || [];
            
            const elLocal = document.getElementById("local");
            const elData = document.getElementById("data_visita");
            
            if (elLocal) elLocal.value = APP_STATE.local;
            if (elData) elData.value = APP_STATE.data;
            
            renderizarColaboradores(); // Desenha as pílulas na tela
        } catch (e) { console.error("Erro no parse do LocalStorage"); }
    }
}

// --- NOVAS FUNÇÕES DE INTERFACE (SISTEMA ACARI E LOGIN) ---
// LOGIN SIMPLIFICADO (SOMENTE PARA TÉCNICOS, SEM SENHAS REAIS)
async function realizarLogin() {
    // 1. Captura os elementos primeiro para evitar o erro de 'null'
    const elUser = document.getElementById('login-user');
    const elPass = document.getElementById('login-senha'); // Mudei de 'login-pass' para 'login-senha'

    if (!elUser || !elPass) {
        console.error("Erro: Verifique se os IDs 'login-user' e 'login-senha' existem no seu HTML.");
        return;
    }

    const userInput = elUser.value.trim().toLowerCase();
    const passInput = elPass.value.trim();

    if (!userInput || !passInput) {
        alert("Informe usuário e senha.");
        return;
    }

    try {
        const db = await DB_API.openDB();
        const tx = db.transaction("usuarios", "readonly");
        const store = tx.objectStore("usuarios");
        
        const request = store.get(userInput);

        request.onsuccess = async () => {
            const userDb = request.result;

            // Validação: Verifica se usuário existe e se a senha bate
            if (userDb && userDb.senha === passInput) {
                const dadosSessao = { 
                    nome: userDb.nomeCompleto, 
                    usuario: userDb.usuario,
                    login_at: new Date().toISOString() 
                };

                // Salva na tabela de sessão do IndexedDB
                await DB_API.salvarSessao(dadosSessao);
                
                // Atualiza o estado global
                APP_STATE.usuario = userDb.nomeCompleto;
                
                // Atualiza o rótulo na interface se ele existir
                const label = document.getElementById('label-tecnico-logado');
                if (label) label.innerText = `Técnico: ${userDb.nomeCompleto}`;

                // Preenche o campo 'avaliador' da próxima tela automaticamente
                const inputAvaliador = document.getElementById('avaliador');
                if (inputAvaliador) inputAvaliador.value = userDb.nomeCompleto;

                showScreen('screen-cadastro'); // Vai para o início da vistoria
            } else {
                alert("Usuário ou senha incorretos.");
            }
        };
    } catch (err) {
        console.error("Erro ao realizar login:", err);
        alert("Erro ao acessar base de usuários.");
    }
}
/**
 * Cadastra um novo técnico no banco local
 */
async function realizarSignUp() {
    const user = document.getElementById('signup-user').value.trim();
    const nome = document.getElementById('signup-nome').value.trim();
    const email = document.getElementById('signup-email').value.trim();
    const pass = document.getElementById('signup-senha').value.trim();

    if (!user || !nome || !pass) {
        alert("Por favor, preencha o usuário, nome e senha.");
        return;
    }

    try {
        const db = await DB_API.openDB();
        const tx = db.transaction("usuarios", "readwrite");
        const store = tx.objectStore("usuarios");

        // Objeto do novo usuário
        const novoUsuario = {
            usuario: user.toLowerCase(),
            nomeCompleto: nome,
            email: email,
            senha: pass,
            criado_em: new Date().toISOString()
        };

        const request = store.add(novoUsuario);

        request.onsuccess = () => {
            alert("Cadastro realizado com sucesso! Use seus dados para entrar.");
            showScreen('screen-login'); // Volta para o login após cadastrar
        };

        request.onerror = (e) => {
            if (e.target.error.name === "ConstraintError") {
                alert("Este nome de usuário já existe.");
            } else {
                alert("Erro ao salvar cadastro.");
            }
        };
    } catch (err) {
        console.error("Erro no Sign Up:", err);
        alert("Erro crítico no banco de dados.");
    }
}

// SISTEMA DE COLABORADORES ACARI (PILULAS + LOCALSTORAGE)
function adicionarColaborador() {
    const input = document.getElementById('input-colaborador');
    const nome = input.value.trim();
    
    if (nome && !APP_STATE.colaboradores_acari.includes(nome)) {
        APP_STATE.colaboradores_acari.push(nome);
        renderizarColaboradores();
        input.value = "";
        // Salva temporariamente para não perder ao recarregar
        salvarMetaNoLocalStorage();
    }
}
// Renderiza os colaboradores como pílulas com botão de remoção
function renderizarColaboradores() {
    const container = document.getElementById('lista-colaboradores');
    if (!container) return;
    container.innerHTML = APP_STATE.colaboradores_acari.map(nome => `
        <span class="badge-colaborador bg-blue-50 text-[#0067ac] px-3 py-1 rounded-full text-[10px] font-bold flex items-center gap-2 border border-blue-100">
            ${nome}
            <button onclick="removerColaborador('${nome}')" class="text-red-400 text-lg">&times;</button>
        </span>
    `).join('');
}
// Remove colaborador do estado e atualiza a interface
function removerColaborador(nome) {
    APP_STATE.colaboradores_acari = APP_STATE.colaboradores_acari.filter(n => n !== nome);
    renderizarColaboradores();
    salvarMetaNoLocalStorage();
}
// Função para salvar metadados no LocalStorage (incluindo colaboradores)
function salvarMetaNoLocalStorage() {
    const meta = {
        local: document.getElementById("local")?.value || APP_STATE.local,
        data: document.getElementById("data_visita")?.value || APP_STATE.data,
        colaboradores_acari: APP_STATE.colaboradores_acari
    };
    localStorage.setItem("APP_META", JSON.stringify(meta));
}

// 4. VALIDAÇÃO E INÍCIO DA VISTORIA (ATUALIZADO PARA GERAR ID APENAS AQUI)
/**
 * Valida os dados iniciais, gera um ID único e prepara o banco local 
 * para uma nova vistoria offline.
 */
async function validarEComecar() {
    // 1. CAPTURA DE DADOS: Obtém os valores dos campos de entrada
    const localSel = document.getElementById("local").value;
    const dataVisita = document.getElementById("data_visita").value;

    // 2. VALIDAÇÃO: Impede o avanço se campos obrigatórios estiverem vazios
    if (!localSel || !dataVisita) {
        alert("Por favor, selecione o Local e a Data da visita.");
        return;
    }

    // 3. ESTADO GLOBAL: Alimenta o APP_STATE com as informações do cabeçalho
    APP_STATE.local = localSel;
    APP_STATE.data = dataVisita;
    
    // 4. IDENTIFICAÇÃO ÚNICA: Cria um ID baseado no Timestamp + Nome do Técnico
    // O replace remove espaços para evitar problemas em URLs ou nomes de arquivos
    const nomeTecnicoLimpo = (APP_STATE.usuario || "tecnico").replace(/\s/g, '');
    APP_STATE.id_vistoria = `VIST_${Date.now()}_${nomeTecnicoLimpo}`;
    
    // 5. RESET DE DADOS: Garante que um formulário novo não herde respostas de vistorias anteriores
    APP_STATE.respostas = { geral: {}, pge: {}, aa: {} };
    
    try {
        // 6. PERSISTÊNCIA INDEXEDDB: Salva o "rascunho" inicial no banco de dados do navegador.
        // Isso garante que se o app fechar agora, a visita já existe no histórico.
        await DB_API.saveVisitaCompleta(APP_STATE);

        // 7. BACKUP DE SEGURANÇA: Salva metadados no LocalStorage para recuperação rápida em caso de crash
        salvarMetaNoLocalStorage();
        localStorage.setItem("id_vistoria", APP_STATE.id_vistoria);

        // 8. ATUALIZAÇÃO DA UI: Tenta escrever o nome do local no rótulo da tela de formulário
        const labelLocal = document.getElementById('label-local-atual');
        if (labelLocal) {
            labelLocal.innerText = localSel;
        } else {
            // Log de aviso caso o elemento não exista, evitando que o erro trave a execução
            console.warn("Elemento 'label-local-atual' não encontrado no HTML.");
        }

        // 9. NAVEGAÇÃO: Avança para a tela de escolha de tipo de roteiro (Geral, PGE ou AA)
        showScreen("screen-select-roteiro");
        
        console.log("✅ Nova visita registrada com ID:", APP_STATE.id_vistoria);

    } catch (error) {
        // TRATAMENTO DE ERRO: Caso o IndexedDB falhe (ex: falta de espaço ou erro de versão)
        console.error("Erro crítico ao iniciar visita:", error);
        alert("Erro ao gravar dados no aparelho. Verifique o espaço disponível.");
    }
}
// Inicialização Automática ao carregar o arquivo
document.addEventListener("DOMContentLoaded", () => {
    initApp();
    
    // Configura o evento do seletor de local (opcional, já que validamos no botão)
    const selLocal = document.getElementById("local");
    if (selLocal) {
        selLocal.onchange = () => {
            APP_STATE.local = selLocal.value;
        };
    }
});
///////////////////////////////////////////////////////////////////////////////
/// 5. REGISTRO DE RESPOSTAS (ATUALIZADO E OTIMIZADO)
async function registrarResposta(idPergunta, valor, tipoRoteiro) {
    // 1. Identifica o roteiro ativo (prioriza o passado por parâmetro ou o global)
    const roteiroAlvo = tipoRoteiro || APP_STATE.tipoRoteiro;
    if (!roteiroAlvo) return; 

    // Garante que o objeto de respostas para aquele roteiro exista
    if (!APP_STATE.respostas[roteiroAlvo]) {
        APP_STATE.respostas[roteiroAlvo] = {};
    }

    // 2. Registra o valor no Estado Global
    if (idPergunta !== null) {
        if (roteiroAlvo === "pge") {
            // Lógica de Chave Composta: Pergunta_Sublocal (Ex: P1_Elevatoria)
            const chaveComposta = `${idPergunta}_${APP_STATE.sublocal || 'Geral'}`;
            APP_STATE.respostas.pge[chaveComposta] = valor;
        } else {
            APP_STATE.respostas[roteiroAlvo][idPergunta] = valor;
        }
    }

    // 3. Unificação e Validação da Chave Primária
    const idFinal = APP_STATE.id_vistoria || localStorage.getItem("id_vistoria");
    
    // 4. Persistência de Metadados (LocalStorage - Backup Rápido)
    const metaData = {
        tecnico: APP_STATE.usuario,       
        local: APP_STATE.local,
        id_vistoria: idFinal,
        data: APP_STATE.data,
        sublocal: APP_STATE.sublocal,
        tipoRoteiro: APP_STATE.tipoRoteiro,
        colaboradores_acari: APP_STATE.colaboradores_acari 
    };
    
    try {
        localStorage.setItem("APP_META", JSON.stringify(metaData));
        if (idFinal) localStorage.setItem("id_vistoria", idFinal); 
    } catch (e) {
        console.warn("LocalStorage indisponível ou cheio.");
    }

    // 5. PERSISTÊNCIA ROBUSTA (IndexedDB - Coração do Histórico)
    if (window.DB_API && window.DB_API.saveVisitaCompleta && idFinal) {
        // Criamos o pacote completo para o banco de dados
        const pacoteVistoria = {
            ...APP_STATE,
            id_vistoria: idFinal,
            sincronizado: false,
            ultima_atualizacao: new Date().toISOString()
        };

        try {
            await DB_API.saveVisitaCompleta(pacoteVistoria);
            console.log(`💾 Auto-save [${idFinal}]: ${idPergunta || 'Meta'} registrado.`);
        } catch (err) {
            console.error("Erro crítico ao salvar no IndexedDB:", err);
        }
    }
}

// ============================================================
// 6. SELEÇÃO DO ROTEIRO E RENDERIZAÇÃO INICIAL
async function selectRoteiro(tipo) {

    const mapeamento = {
        geral: window.ROTEIRO_GERAL,
        pge: window.ROTEIRO_PGE,
        aa: window.ROTEIRO_AA
    };

    const selSecao = document.getElementById("secao_select");
    if (selSecao) selSecao.innerHTML = `<option value="">Todas as seções</option>`;

    const dados = mapeamento[tipo];
    if (!dados) return alert("Erro: Roteiro não encontrado.");


    // DEVERIA REMOVER A IMAGEM DE APOIO 
    const img = document.getElementById("container_imagem_apoio_sublocal");
    if (img) img.remove();

    APP_STATE.tipoRoteiro = tipo;
    APP_STATE.roteiro = dados;
    if (!APP_STATE.respostas[tipo]) APP_STATE.respostas[tipo] = {};

    document.getElementById("roteiro-atual-label").textContent = tipo.toUpperCase();

    const boxSub = document.getElementById("sublocal_box");
    if (boxSub) boxSub.classList.toggle("hidden", tipo !== "pge");

    document.getElementById("conteudo_formulario").innerHTML = "";

    if (tipo === "pge") {
        montarSublocaisFiltrados(APP_STATE.local);

        if (APP_STATE.sublocal) {
            document.getElementById("sublocal_select").value = APP_STATE.sublocal;
            exibirImagemApoioSublocal(APP_STATE.sublocal);
            montarSecoes();
            renderFormulario();
        }
    } else {
        APP_STATE.sublocal = "";
        montarSecoes();
        renderFormulario();
    }

    showScreen("screen-formulario");
}
// ============================================================
// 7. FILTRAGEM DINÂMICA DE SEÇÕES (PGE) E RENDERIZAÇÃO CONDICIONAL
// ============================================================
function montarSecoes() {
    const sel = document.getElementById("secao_select");
    if (!sel) return;

    let dados = APP_STATE.roteiro;

    if (APP_STATE.tipoRoteiro === "pge") {
        const sub = document.getElementById("sublocal_select").value;
        if (!sub) return;
        dados = dados.filter(p => p.Local === APP_STATE.local && p.Sublocal === sub);
    }

    const secoes = [...new Set(dados.map(p => p.Secao || p["Seção"]))].filter(Boolean).sort();

    sel.innerHTML =
        `<option value="">Todas as seções (${secoes.length})</option>` +
        secoes.map(s => `<option value="${s}">${s}</option>`).join("");

    sel.onchange = () => renderFormulario(sel.value);
}

function montarSublocaisFiltrados(localEscolhido) {
    const selSub = document.getElementById("sublocal_select");

    const subs = [...new Set(
        ROTEIRO_PGE
            .filter(p => p.Local === localEscolhido)
            .map(p => p.Sublocal)
    )].filter(Boolean).sort();

    selSub.innerHTML = subs.length === 0
        ? `<option value="">Nenhum sublocal</option>`
        : `<option value="">Selecione o Sublocal...</option>` +
          subs.map(s => `<option value="${s}">${s}</option>`).join("");

    document.getElementById("conteudo_formulario").innerHTML = "";

    const img = document.getElementById("container_imagem_apoio_sublocal");
    if (img) img.remove();

    selSub.onchange = () => {
    if (selSub.value) {
        APP_STATE.sublocal = selSub.value;
        
        // 1. Limpa o que tiver de pergunta velha primeiro
        document.getElementById("conteudo_formulario").innerHTML = ""; 
        
        // 2. Coloca a imagem (ela dará o prepend no container vazio)
        exibirImagemApoioSublocal(selSub.value);
        
        // 3. Monta as seções e renderiza (o novo renderFormulario não vai apagar a imagem)
        montarSecoes();
        renderFormulario();
    }
};
}

// ============================================================
// 8. RENDERIZAÇÃO DE IMAGEM DE APOIO PARA SUBLOCAIS (PGE)
function exibirImagemApoioSublocal(sublocal) {
    const containerForm = document.getElementById("conteudo_formulario");
    if (!containerForm) return;

    // Limpa a imagem anterior para não duplicar
    const existente = document.getElementById("container_imagem_apoio_sublocal");
    if (existente) existente.remove();

    // Só executa se for roteiro PGE e houver um sublocal selecionado
    if (APP_STATE.tipoRoteiro !== "pge" || !sublocal) return;

    // Normalização rigorosa para evitar erros de digitação/acentos no JSON
    const limpar = (str) => {
        if (!str) return "";
        return str.toString().toLowerCase()
            .normalize("NFD").replace(/[\u0300-\u036f]/g, "") // Remove acentos (São -> Sao)
            .replace(/[^a-z0-9]/g, ""); // Remove tudo que não é letra ou número
    };

    const localAlvo = limpar(APP_STATE.local);
    const sublocalAlvo = limpar(sublocal);

    // Busca em TODAS as linhas do sublocal até achar a que contém a imagem
    const itemComImagem = window.ROTEIRO_PGE.find(p => {
        const localJSON = limpar(p.Local);
        const sublocalJSON = limpar(p.Sublocal);
        
        // Verifica se Local e Sublocal batem
        const ehMesmoLugar = (localJSON === localAlvo && sublocalJSON === sublocalAlvo);
        
        // Verifica se esta linha específica tem a imagem (em qualquer uma das duas chaves possíveis)
        const temImagem = (
            (p.ImagemApoio && p.ImagemApoio.length > 100) || 
            (p["Imagem Apoio"] && p["Imagem Apoio"].length > 100)
        );

        return ehMesmoLugar && temImagem;
    });

    //  Renderiza se encontrar
    if (itemComImagem) {
        let base64Data = itemComImagem.ImagemApoio || itemComImagem["Imagem Apoio"];
        
        // Garante que o Base64 tenha o prefixo correto para o navegador exibir
        if (!base64Data.startsWith("data:image")) {
            base64Data = "data:image/jpeg;base64," + base64Data;
        }

        const divImg = document.createElement("div");
        divImg.id = "container_imagem_apoio_sublocal";
        // Estilização com margem superior para não ficar colado no cabeçalho
        divImg.className = "bg-white p-2 rounded-2xl shadow-sm mb-6 border-2 border-blue-400 animate-in mt-2";
        
        divImg.innerHTML = `
            <p class="text-[10px] font-bold text-blue-600 mb-1 uppercase">ℹ️ Orientação: ${sublocal}</p>
            <img src="${base64Data}" 
                 class="w-full h-auto rounded-lg shadow-md block" 
                 style="max-height: 350px; object-fit: contain; background-color: #f8f8f8;"
                 onclick="window.open(this.src, '_blank')">
        `;
        
        // Usa prepend para garantir que fique no TOPO, acima das perguntas
        containerForm.prepend(divImg);
        console.log("✅ Imagem inserida no topo para:", sublocal);
    } else {
        console.warn("⚠️ Nenhuma imagem de apoio encontrada nas perguntas de:", sublocal);
    }
}
// ============================================================
// 9. RENDERIZAÇÃO DO FORMULÁRIO COM BASE NO ROTEIRO ATIVO (AGORA COM FILTRAGEM DE SEÇÃO)
function renderFormulario(secaoFiltrada = null) {
    const container = document.getElementById("conteudo_formulario");
    if (!container) return;

    const gruposAntigos = container.querySelectorAll('[id^="group_"]');
    gruposAntigos.forEach(el => el.remove());

    let perguntas = APP_STATE.roteiro || [];

    if (APP_STATE.tipoRoteiro === "pge") {
        const sub = document.getElementById("sublocal_select").value;
        if (!sub) {
            container.innerHTML = `<div class="text-center p-12 text-slate-400 italic bg-slate-50 rounded-[2rem] border-2 border-dashed border-slate-200">Selecione um sublocal para carregar as perguntas.</div>`;
            return;
        }
        perguntas = perguntas.filter(p => p.Sublocal === sub);
    }

    if (secaoFiltrada) {
        perguntas = perguntas.filter(p => (p.Secao || p["Seção"]) === secaoFiltrada);
    }

    perguntas.forEach(p => {
        const div = document.createElement("div");
        div.id = `group_${p.id}`;
        div.className = "bg-white p-7 rounded-[2rem] shadow-sm border border-slate-100 mb-6 animate-in transition-all";
        
        const valorSalvo = APP_STATE.respostas[APP_STATE.tipoRoteiro]?.[p.id] ?? "";

        div.innerHTML = `
            <label class="block font-black text-slate-700 text-[13px] uppercase tracking-tight mb-5 leading-tight">
                <span class="text-[#0067ac] mr-1">●</span> ${p.Pergunta}
            </label>
            <div id="input-root-${p.id}" class="space-y-3"></div>
        `;
        container.appendChild(div);
        if (typeof renderInput === "function") {
            renderInput(p, document.getElementById(`input-root-${p.id}`), valorSalvo); 
        }
    });
}

// ============================================================
// 10. RENDERIZAÇÃO DE INPUTS DINÂMICOS COM ESTILIZAÇÃO INDUSTRIAL E INTERATIVIDADE
function renderInput(p, container, valorSalvo) {
    const tipoInput = p.TipoInput; 
    container.innerHTML = "";

    if (tipoInput === "text" || tipoInput === "textarea") {
        const input = document.createElement(tipoInput === "text" ? "input" : "textarea");
        // Input estilo 'Industrial': fundo cinza claro, borda foca em azul
        input.className = "w-full bg-slate-50 border-2 border-slate-100 rounded-2xl p-4 text-sm font-medium focus:bg-white focus:border-[#0067ac]/30 focus:ring-4 focus:ring-blue-500/5 outline-none transition-all";
        input.value = valorSalvo || "";
        input.placeholder = "Digite aqui...";
        input.oninput = (e) => registrarResposta(p.id, e.target.value);
        container.appendChild(input);

    } else if (tipoInput === "radio" || tipoInput === "checkboxGroup") {
        const opcoes = (p.Opcoes || "").split(";").filter(Boolean);
        const marcados = tipoInput === "checkboxGroup" ? (valorSalvo || "").split(";").map(v => v.trim()) : [valorSalvo];
        
        // Grid de 2 colunas se houver poucas opções (ex: Sim/Não)
        const gridClass = opcoes.length <= 3 ? "grid grid-cols-1 gap-3" : "space-y-3";
        container.className = gridClass;

      opcoes.forEach(opt => {
            const optTrim = opt.trim();
            const isChecked = marcados.includes(optTrim);
            const inputType = tipoInput === "radio" ? "radio" : "checkbox";
            
            const label = document.createElement("label");
            // Função interna para atualizar as cores dos cards sem dar scroll
            const atualizarEstiloCard = (el, active) => {
                if (active) {
                    el.classList.add("border-[#0067ac]", "bg-blue-50/50", "shadow-inner");
                    el.classList.remove("border-slate-50", "bg-slate-50/50");
                } else {
                    el.classList.remove("border-[#0067ac]", "bg-blue-50/50", "shadow-inner");
                    el.classList.add("border-slate-50", "bg-slate-50/50");
                }
            };

            label.className = `flex items-center gap-4 p-4 border-2 rounded-2xl cursor-pointer transition-all active:scale-95 ${
                isChecked ? "border-[#0067ac] bg-blue-50/50 shadow-inner" : "border-slate-50 bg-slate-50/50 hover:bg-slate-100"
            }`;
            
            label.innerHTML = `
                <div class="relative flex items-center justify-center pointer-events-none">
                    <input type="${inputType}" name="${p.id}" value="${optTrim}" ${isChecked ? "checked" : ""} 
                        class="w-6 h-6 border-2 border-slate-300 ${tipoInput === 'radio' ? 'rounded-full' : 'rounded'} text-[#0067ac] focus:ring-0 checked:border-[#0067ac] transition-all">
                </div>
                <span class="text-sm font-bold ${isChecked ? 'text-[#0067ac]' : 'text-slate-600'} pointer-events-none">${optTrim}</span>
            `;

            label.onclick = (e) => {
                const input = label.querySelector('input');
                
                if (tipoInput === "radio") {
                    // Limpa estilo de todos os outros labels do mesmo grupo
                    container.querySelectorAll('label').forEach(l => atualizarEstiloCard(l, false));
                    atualizarEstiloCard(label, true);
                    input.checked = true;
                    registrarResposta(p.id, optTrim);
                } else {
                    // Lógica para Checkbox
                    input.checked = !input.checked;
                    atualizarEstiloCard(label, input.checked);
                    gerenciarMudancaCheckbox(p.id);
                }
                
                // Dispara a lógica condicional (ex: mostrar campo de foto) sem dar re-render
                if (typeof applyConditionalLogic === "function") applyConditionalLogic();
            };

            container.appendChild(label);
        });

    } else if (tipoInput === "file") {
        container.innerHTML = `
            <div class="space-y-4">
                <button type="button" onclick="abrirCamera('${p.id}')" 
                    class="w-full bg-slate-800 hover:bg-black text-white py-5 rounded-2xl font-black text-xs uppercase tracking-widest flex items-center justify-center gap-3 transition-all active:scale-95 shadow-lg shadow-slate-200">
                    <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"></path><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>
                    Anexar Evidência
                </button>
                <div id="fotos_${p.id}" class="grid grid-cols-3 gap-3 empty:hidden"></div>
            </div>
        `;
        if (typeof atualizarListaFotos === "function") {
            setTimeout(() => atualizarListaFotos(p.id), 50);
        }
    }
}
function gerenciarMudancaCheckbox(idPergunta) {
    const checkboxes = document.querySelectorAll(`input[name="${idPergunta}"]:checked`);
    const valores = Array.from(checkboxes).map(cb => cb.value.trim());
    registrarResposta(idPergunta, valores.join(";"));
}


// ============================================================
// 11. CONDICIONAIS
// ============================================================

function applyConditionalLogic() {
    const tipo = APP_STATE.tipoRoteiro;
    if (!APP_STATE.roteiro) return;
    
    APP_STATE.roteiro.forEach(p => {
        const cond = p.Condicao || p["Condição"];
        const pai = p.Pai;
        if (cond && pai) {
            const el = document.getElementById(`group_${p.id}`);
            if (el) {
                const valorPai = APP_STATE.respostas[tipo][pai];
                el.classList.toggle("hidden", valorPai !== cond);
            }
        }
    });
}

// ============================================================
// 12 SISTEMA DE CÂMERA E PROCESSAMENTO DE IMAGENS
// ============================================================

/**
 * 1. ACIONA A CÂMERA NATIVA
 */
async function abrirCamera(idPergunta) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.capture = 'environment'; // Abre a câmera traseira preferencialmente

    input.onchange = async (e) => {
        const file = e.target.files[0];
        if (file) {
            // Inicia o processamento da imagem capturada
            await processarFoto(idPergunta, file);
        }
    };
    input.click();
}

/**
 * 2. REDUZ E COMPRIME A IMAGEM (Otimização de Armazenamento)
 */
async function reduzirImagem(file) {
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const MAX_WIDTH = 800;
                let width = img.width;
                let height = img.height;

                if (width > MAX_WIDTH) {
                    height *= MAX_WIDTH / width;
                    width = MAX_WIDTH;
                }

                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, width, height);

                // Retorna Base64 em formato JPEG com 70% de qualidade
                resolve(canvas.toDataURL('image/jpeg', 0.7));
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    });
}

/**
 * 3. PROCESSA, CONVERTE E SALVA
 */
async function processarFoto(idPergunta, file) {
    try {
        // Redução para Base64 (usado para visualização rápida e Excel)
        const base64Reduzido = await reduzirImagem(file); 
        
        // Conversão para Blob (Armazenamento mais eficiente no IndexedDB)
        const res = await fetch(base64Reduzido);
        const blob = await res.blob();
        
        const fotoId = `${idPergunta}_${Date.now()}`;

        // Salva no Banco de Dados
        if (window.savePhotoToDB) {
            await window.savePhotoToDB(fotoId, blob, idPergunta, base64Reduzido);
        }

        // Atualiza a galeria na tela
        await atualizarListaFotos(idPergunta);
        
        console.log("📸 Foto processada e salva com sucesso.");
    } catch (err) {
        console.error("Erro no processamento da foto:", err);
    }
}

/**
 * 4. INTERFACE: ATUALIZA A LISTA DE FOTOS NA TELA
 */
async function atualizarListaFotos(idPergunta) {
    const container = document.getElementById(`fotos_${idPergunta}`);
    if (!container) return;

    // Busca fotos diretamente do IndexedDB
    const fotosNoBanco = await DB_API.getFotosPergunta(idPergunta);
    container.innerHTML = "";

    fotosNoBanco.forEach(foto => {
        const imgDiv = document.createElement("div");
        imgDiv.className = "relative w-20 h-20";
        
        // Prioriza o Base64 salvo para performance, senão cria URL temporária do Blob
        const src = foto.base64 || (foto.blob ? URL.createObjectURL(foto.blob) : "");
        
        imgDiv.innerHTML = `
            <img src="${src}" class="w-full h-full object-cover rounded-xl border shadow-sm">
            <button onclick="removerFoto('${foto.foto_id}', '${idPergunta}')" 
                    class="absolute -top-2 -right-2 bg-red-500 text-white rounded-full w-6 h-6 flex items-center justify-center border-2 border-white shadow-md active:scale-90 transition-transform">
                ✕
            </button>
        `;
        container.appendChild(imgDiv);
    });
}

/**
 * 5. REMOVE FOTO DO BANCO E DA TELA
 */
async function removerFoto(fotoId, idPergunta) {
    if (!confirm("Deseja excluir esta foto definitivamente?")) return;

    try {
        const db = await DB_API.openDB();
        const tx = db.transaction(['fotos'], 'readwrite');
        const store = tx.objectStore('fotos');

        store.delete(fotoId);

        await tx.complete;
        await atualizarListaFotos(idPergunta);
    } catch (err) {
        console.error("Erro ao remover foto:", err);
        alert("Erro ao excluir a foto.");
    }
}

// ============================================================
// 13. FINALIZAÇÃO E FECHAMENTO DA VISTORIA
// ============================================================

async function finalizarVisitaOffline() {
    // 1. Confirmação simples
    if (!confirm("Deseja encerrar o preenchimento deste local? Você poderá sincronizar os dados no Histórico.")) {
        return;
    }

    try {
        // 2. Atualiza o status no Estado Global
        APP_STATE.sincronizado = false; // Ainda não subiu para nuvem
        APP_STATE.status = "Concluído";
        APP_STATE.data_fim = new Date().toISOString();

        // 3. Salva a versão final no IndexedDB
        if (window.DB_API && APP_STATE.id_vistoria) {
            await DB_API.saveVisitaCompleta(APP_STATE);
            console.log("✅ Vistoria finalizada e salva localmente.");
        }

        // 4. Limpa o rascunho do LocalStorage (Missão Cumprida)
        localStorage.removeItem("APP_META");
        localStorage.removeItem("id_vistoria");

        // 5. Feedback visual e redirecionamento
        alert("Local salvo com sucesso no Histórico!");
        
        // 6. Atualiza a lista do histórico antes de mostrar a tela
        if (typeof renderizarHistorico === "function") {
            await renderizarHistorico();
        }
        
        showScreen("screen-historico");

    } catch (err) {
        console.error("Erro ao finalizar visita:", err);
        alert("Erro ao salvar finalização. Verifique o console.");
    }
}
// ============================================================
// 14. EXPORTAÇÃO EXCEL (REATIVO)
// ============================================================
async function handleExcelReativo() {
    UI_setLoading('excel', true, { loadingText: "GERANDO PLANILHA..." });
    try {
        await baixarExcelConsolidado();
    } catch (error) {
        console.error("Erro no Excel:", error);
        alert("Erro ao gerar o Excel.");
    } finally {
        UI_setLoading('excel', false, { defaultText: "BAIXAR NOVAMENTE 📊" });
    }
}

async function baixarExcelConsolidado() {
    try {
        const workbook = new ExcelJS.Workbook();
        const configuracao = [
            { nome: "Geral", id: "geral", fonte: window.ROTEIRO_GERAL },
            { nome: "PGE", id: "pge", fonte: window.ROTEIRO_PGE },
            { nome: "Acid. Ambientais", id: "aa", fonte: window.ROTEIRO_AA }
        ];

        for (const config of configuracao) {
            if (!config.fonte) continue;
            const sheet = workbook.addWorksheet(config.nome);
            
            // Definição de colunas
            sheet.columns = [
                { header: 'SEÇÃO', key: 'secao', width: 20 },
                { header: 'SUBLOCAL', key: 'sublocal', width: 25 },
                { header: 'PERGUNTA', key: 'pergunta', width: 50 },
                { header: 'RESPOSTA', key: 'resposta', width: 40 },
                { header: 'FOTOS (ANEXOS)', key: 'fotos', width: 30 }
            ];
           const respostasDoTipo = APP_STATE.respostas[config.id] || {};

            for (const p of config.fonte) {
                let respostaTexto = (config.id === "pge") 
                    ? respostasDoTipo[`${p.id}_${p.Sublocal}`] || "" 
                    : respostasDoTipo[p.id] || "";
                
                const fotosFiltradas = await DB_API.getFotosPergunta(p.id);

                if (!respostaTexto && fotosFiltradas.length === 0) continue;

                const novaLinha = sheet.addRow({
                    secao: p.Secao || p["Seção"] || "",
                    sublocal: p.Sublocal || "Geral",
                    pergunta: p.Pergunta,
                    resposta: String(respostaTexto)
                });

                if (fotosFiltradas.length > 0) {
                    novaLinha.height = 110; 
                    for (const [index, foto] of fotosFiltradas.entries()) {
                        try {
                            if (foto.base64) {
                                const base64Limpo = foto.base64.includes(',') ? foto.base64.split(',')[1] : foto.base64;
                                const imageId = workbook.addImage({
                                    base64: base64Limpo,
                                    extension: 'jpeg'
                                });

                                sheet.addImage(imageId, {
                                    // Pulo do gato: col: 4 é E. Se tiver mais fotos, vai para F, G...
                                    tl: { col: 4 + index, row: novaLinha.number - 1 },
                                    ext: { width: 140, height: 140 }
                                });
                            }
                        } catch (errFoto) {
                            console.warn("Erro ao inserir imagem no Excel:", errFoto);
                        }
                    }
                }
            }
        }

        const buffer = await workbook.xlsx.writeBuffer();
        const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Relatorio_${APP_STATE.local || 'Vistoria'}_${Date.now()}.xlsx`;
        a.click();
        
        marcarComoConcluidoUI('excel');
    } catch (err) {
        throw err;
    }
}
// ============================================================
// 15. SINCRONIZAÇÃO UNIFICADA (R/PLUMBER)
async function handleSincronizacao() {
    if (!navigator.onLine) {
        alert("Sem conexão! Dados salvos localmente.");
        return;
    }

    UI_setLoading('sync', true, { loadingText: "A ENVIAR DADOS..." });

    try {
        const fotosParaEnviar = await DB_API.getAllFotosVistoria(APP_STATE.id_vistoria);
        
        // MAPEAMENTO PARA O SQL DA CEDAE
        const dadosCompletos = {
            id_vistoria: String(APP_STATE.id_vistoria),
            tecnico: String(APP_STATE.avaliador || "Não Informado"), // Mapeado para 'tecnico'
            local: String(APP_STATE.local || "Não Informado"),       // Mapeado para 'local'
            atividade: String(APP_STATE.atividade || "Supervisão Ambiental"), // Sua nova coluna mestra
            roteiro_id: String(APP_STATE.tipoRoteiro),               // Mapeado para 'roteiro_id'
            data_hora: APP_STATE.data || new Date().toISOString(),
            respostas: APP_STATE.respostas,
            fotos: fotosParaEnviar.map(f => f.base64)
        };

        const response = await fetch('https://strapless-christi-unspread.ngrok-free.dev/vistorias/sincronizar', {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                'ngrok-skip-browser-warning': 'true' 
            },
            body: JSON.stringify(dadosCompletos)
        });

        const resultado = await response.json();

        if (response.ok && resultado.status === "sucesso") {
            marcarComoConcluidoUI('servidor');
            UI_setLoading('sync', false, { defaultText: "ENVIADO COM SUCESSO ✓" });
            
            // Marca sincronizado no IndexedDB
            const db = await DB_API.openDB();
            const tx = db.transaction("vistorias", "readwrite");
            APP_STATE.sincronizado = true;
            await tx.objectStore("vistorias").put(JSON.parse(JSON.stringify(APP_STATE)));
        } else {
            throw new Error(resultado.message || "Erro no servidor");
        }

    } catch (error) {
        console.error("Erro:", error);
        alert("Falha: " + error.message);
        UI_setLoading('sync', false, { defaultText: "TENTAR NOVAMENTE" });
    }
}

// ============================================================
// 15. INTERFACE E FEEDBACK VISUAL (UI)
// ============================================================

/** * Gerencia estados de carregamento nos botões de ação (Excel e Sincronização)
 * @param {string} action - 'excel' ou 'sync'
 * @param {boolean} isLoading - define se está carregando ou não
 * @param {object} config - textos customizados para o botão
 */
function UI_setLoading(action, isLoading, config = {}) {
    const btn = document.getElementById(`btn-${action}`);
    const textSpan = document.getElementById(`${action}-text`);
    const spinner = document.getElementById(`${action}-spinner`);
    
    if (!btn) return;

    // Desativa o botão para evitar cliques duplos durante o processamento
    btn.disabled = isLoading;
    btn.style.opacity = isLoading ? "0.6" : "1";
    btn.style.pointerEvents = isLoading ? "none" : "auto";

    if (isLoading) {
        if (textSpan) textSpan.innerText = config.loadingText || "PROCESSANDO...";
        if (spinner) spinner.classList.remove('hidden');
    } else {
        // Retorna ao estado original após o fim da tarefa
        if (textSpan) textSpan.innerText = config.defaultText || (action === 'excel' ? 'BAIXAR EXCEL 📊' : 'ENVIAR PARA O SERVIDOR');
        if (spinner) spinner.classList.add('hidden');
    }
}

/** * Atualiza visualmente o card de status para indicar sucesso na operação
 * @param {string} metodo - 'excel' ou 'sync'
 */
function marcarComoConcluidoUI(metodo) {
    // Referências aos elementos da tela de status/sucesso
    const circle = document.getElementById('status-icon-circle');
    const symbol = document.getElementById('status-icon-symbol');
    const title = document.getElementById('status-final-title');
    const text = document.getElementById('status-final-text');

    if (!circle || !symbol) {
        console.warn("Elementos de feedback visual não encontrados no DOM.");
        return;
    }

    // Efeito de pulo (feedback tátil visual)
    circle.classList.add('scale-110');
    setTimeout(() => circle.classList.remove('scale-110'), 250);

    // Muda a cor de Alerta (Amarelo) para Sucesso (Verde CEDAE)
    // Usando classes do Tailwind conforme o seu index.html
    circle.classList.remove('bg-amber-100', 'text-amber-600');
    circle.classList.add('bg-green-600', 'text-white');
    
    // Altera o ícone para o Check de sucesso
    symbol.innerText = "✓";
    
    if (title) title.innerText = "CONCLUÍDO!";
    
    if (text) {
        if (metodo === 'excel') {
            text.innerText = "A planilha foi gerada com sucesso e salva no seu dispositivo.";
        } else if (metodo === 'sync') {
            const local = APP_STATE.local || "o local";
            text.innerText = `Dados de ${local} sincronizados com o servidor da CEDAE.`;
        }
    }
}
// ============================================================
// 14. SINCRONIZAÇÃO (MANUAL E AUTOMÁTICA)
// ============================================================

/**
 * SINCRONIZAÇÃO MANUAL (Botão "Enviar" no Histórico ou Tela Final)
 */
async function sincronizarComBanco() {
    if (!navigator.onLine) {
        return alert("Sem conexão à internet no momento.");
    }

    UI_setLoading('sync', true, { loadingText: "ENVIANDO AO SERVIDOR..." });

    try {
        const db = await DB_API.openDB();
        
        // Buscamos a vistoria que está atualmente "aberta" no estado do app
        const tx = db.transaction("vistorias", "readonly");
        const visita = await new Promise((res) => {
            tx.objectStore("vistorias").get(APP_STATE.id_vistoria).onsuccess = (e) => res(e.target.result);
        });

        if (!visita) {
            alert("Vistoria não encontrada para sincronizar.");
            UI_setLoading('sync', false, { defaultText: "TENTAR NOVAMENTE" });
            return;
        }

        // Usamos a função mestre de envio
        const sucesso = await enviarPacoteParaServidor(visita);

        if (sucesso) {
            marcarComoConcluidoUI('sync');
            UI_setLoading('sync', false, { defaultText: "ENVIADO COM SUCESSO ✓" });
        } else {
            throw new Error("O servidor não confirmou o recebimento.");
        }

    } catch (err) {
        console.error("Erro na sincronização:", err);
        alert("Falha no envio: " + err.message);
        UI_setLoading('sync', false, { defaultText: "TENTAR ENVIAR NOVAMENTE" });
    }
}

/**
 * SINCRONIZAÇÃO AUTOMÁTICA (Segundo plano quando a internet volta)
 */
async function sincronizarVisitasPendentes() {
    if (!navigator.onLine) return;
    
    console.log("🌐 Conexão detectada. Verificando vistorias pendentes...");

    const db = await DB_API.openDB();
    const tx = db.transaction("vistorias", "readonly");
    const visitas = await new Promise(res => {
        tx.objectStore("vistorias").getAll().onsuccess = (e) => res(e.target.result);
    });

    for (let visita of visitas) {
        // Só tenta enviar se estiver concluída e ainda não sincronizada
        if (!visita.sincronizado && visita.id_vistoria) {
            await enviarPacoteParaServidor(visita);
        }
    }
}

/**
 * FUNÇÃO MESTRE DE ENVIO (Evita repetição de código)
 * Padroniza os dados para o SQL da CEDAE
 */
async function enviarPacoteParaServidor(visita) {
    try {
        const fotos = await DB_API.getAllFotosVistoria(visita.id_vistoria);
        
        const payload = {
            id_vistoria: String(visita.id_vistoria),
            tecnico: String(visita.usuario || visita.avaliador || "Técnico CEDAE"),
            local: String(visita.local),
            equipe_acari: visita.colaboradores_acari || [],
            atividade: String(visita.atividade || "Supervisão Ambiental"),
            roteiro_id: String(visita.tipoRoteiro),
            data_hora: visita.data || new Date().toISOString(),
            respostas: visita.respostas,
            fotos_base64: fotos.map(f => f.base64)
        };

        const response = await fetch('https://strapless-christi-unspread.ngrok-free.dev/vistorias/sincronizar', {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                'ngrok-skip-browser-warning': 'true' 
            },
            body: JSON.stringify(payload)
        });

        const resultado = await response.json();

        if (response.ok && resultado.status === "sucesso") {
            // Atualiza o status no Banco Local para não enviar de novo
            const db = await DB_API.openDB();
            const txUpdate = db.transaction("vistorias", "readwrite");
            visita.sincronizado = true;
            await txUpdate.objectStore("vistorias").put(visita);
            console.log(`✅ Sincronizado: ${visita.id_vistoria}`);
            return true;
        }
        return false;
    } catch (e) {
        console.error("❌ Erro no envio do pacote:", e);
        return false;
    }
}

/// ============================================================
// 16. PERSISTÊNCIA DE FOTOS E FINALIZAÇÃO
// ============================================================

/**
 * Finaliza a vistoria atual, arquiva no histórico local e limpa o app
 */
async function confirmarNovaVistoria() {
    if (!confirm("Deseja arquivar esta vistoria e iniciar uma nova?")) return;

    const circle = document.getElementById('status-icon-circle');
    const symbol = document.getElementById('status-icon-symbol');
    
    if(circle) circle.className = "w-20 h-20 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center mx-auto mb-4 animate-pulse";
    if(symbol) symbol.innerText = "⏳";

    try {
        const db = await DB_API.openDB();
        const idAtual = APP_STATE.id_vistoria || `VIST_${Date.now()}`;

        // Montagem do pacote para o Histórico Local
        const pacoteParaArquivar = {
            id_vistoria: String(idAtual),
            tecnico: String(APP_STATE.usuario || APP_STATE.avaliador || "Não Informado"),
            local: String(APP_STATE.local || "Não Informado"),
            atividade: String(APP_STATE.atividade || "Supervisão Ambiental"),
            colaboradores_acari: APP_STATE.colaboradores_acari || [], // Adicionado!
            data: APP_STATE.data || new Date().toISOString().split('T')[0],
            respostas: JSON.parse(JSON.stringify(APP_STATE.respostas || {})), 
            tipoRoteiro: APP_STATE.tipoRoteiro,
            sincronizado: APP_STATE.sincronizado ? 1 : 0,
            timestamp: Date.now()
        };

        const tx = db.transaction(["vistorias"], "readwrite");
        await tx.objectStore("vistorias").put(pacoteParaArquivar);

        tx.oncomplete = () => {
            // Limpeza de cache de sessão
            localStorage.removeItem("id_vistoria");
            localStorage.removeItem("APP_META");
            
            // Preserva o login do técnico para facilitar
            const tecnicoAtual = APP_STATE.usuario || APP_STATE.avaliador;
            if (tecnicoAtual) localStorage.setItem("avaliador", tecnicoAtual);

            alert("Vistoria arquivada com sucesso!");
            location.reload(); // Reset completo do sistema
        };
    } catch (err) {
        console.error("Erro ao arquivar:", err);
        alert("ERRO CRÍTICO ao salvar localmente.");
    }
}

/**
 * Salva a foto no IndexedDB vinculada à vistoria e pergunta
 */
window.savePhotoToDB = async (fotoId, _blob, idPergunta, base64) => {
    const db = await DB_API.openDB();
    const idFinal = APP_STATE.id_vistoria || localStorage.getItem("id_vistoria");

    if (!idFinal) return console.error("Sem ID de vistoria para salvar foto!");

    return new Promise((resolve, reject) => {
        const tx = db.transaction(['fotos'], 'readwrite');
        tx.objectStore('fotos').put({
            foto_id: fotoId,
            id_vistoria: idFinal, 
            pergunta_id: idPergunta,
            base64: base64, 
            timestamp: Date.now()
        });

        tx.oncomplete = () => {
            // Atualiza o estado em memória para miniatura e Excel imediato
            if (!APP_STATE.respostas.fotos) APP_STATE.respostas.fotos = {};
            APP_STATE.respostas.fotos[idPergunta] = base64; 

            if (typeof renderizarMiniatura === "function") {
                renderizarMiniatura(idPergunta, base64);
            }
            resolve();
        };
        tx.onerror = (e) => reject(e);
    });
};

/**
 * Busca fotos de uma pergunta específica para o Excel
 */
DB_API.getFotosPergunta = async (idPergunta) => {
    const db = await DB_API.openDB();
    const idAtual = APP_STATE.id_vistoria || localStorage.getItem("id_vistoria");

    return new Promise((resolve, reject) => {
        const tx = db.transaction(['fotos'], 'readonly');
        const store = tx.objectStore('fotos');
        const index = store.index("id_vistoria"); // Busca otimizada por índice
        const req = index.getAll(idAtual);

        req.onsuccess = () => {
            const fotos = req.result || [];
            // Filtra as fotos que pertencem àquela pergunta específica
            resolve(fotos.filter(f => f.pergunta_id === idPergunta));
        };
        req.onerror = (e) => reject(e);
    });
};

function voltarParaFormulario() {
    showScreen(APP_STATE.tipoRoteiro ? 'screen-formulario' : 'screen-select-roteiro');
}
// ============================================================
// 17. MONITORAMENTO, ERROS E INICIALIZAÇÃO
// ============================================================

// Dispara sincronização automática ao recuperar internet
window.addEventListener('online', () => {
    console.log("🌐 Internet restaurada! Sincronizando pendências...");
    sincronizarVisitasPendentes(); 
});

// Atualiza o texto de status na interface
function atualizarStatusTexto(msg) {
    const el = document.getElementById('status-sinc');
    if (el) el.innerText = msg;
    console.log("Status:", msg);
}

// Captura erros críticos para facilitar o suporte técnico no campo
window.onerror = function (msg, url, line) {
    if (msg.includes("Script error")) return; 
    alert("🚨 ERRO NO APP: " + msg + "\nLinha: " + line);
    return false;
};

// Registro do Service Worker (Offline PWA)
if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js')
        .then(reg => {
            console.log('🚀 Service Worker Ativo!');
            reg.update(); 
        })
        .catch(err => console.error('Falha ao registrar SW:', err));
}

// ------------------------------------------------------------
// VINCULAÇÕES GLOBAIS (Ponte entre HTML e JS)
// ------------------------------------------------------------
// Garante que os botões com 'onclick' funcionem corretamente
window.showScreen = showScreen;
window.realizarSignUp = realizarSignUp;
window.realizarLogin = realizarLogin;
window.selectRoteiro = selectRoteiro;
window.abrirCamera = abrirCamera;
window.removerFoto = removerFoto; 
window.registrarResposta = registrarResposta;
window.gerenciarMudancaCheckbox = gerenciarMudancaCheckbox;
window.baixarExcelConsolidado = baixarExcelConsolidado; 
window.sincronizarComBanco = sincronizarComBanco;
window.confirmarNovaVistoria = confirmarNovaVistoria;
window.voltarParaFormulario = voltarParaFormulario;
window.validarEComecar = validarEComecar;
window.atualizarStatusTexto = atualizarStatusTexto;
window.handleExcelReativo = handleExcelReativo; // Adicionado

// Inicializa o app quando o documento estiver pronto
document.addEventListener("DOMContentLoaded", () => {
    initApp();
    atualizarStatusTexto("Sistema Pronto");
});