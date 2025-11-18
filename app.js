// ===========================================
// APP.JS – PWA MODULAR COMPLETO
// ===========================================

// -------------------------------------------
// ESTADO GLOBAL
// -------------------------------------------
const LOCAIS_VISITA = [
  "Selecionar Local...",
  "Rio D'Ouro",
  "São Pedro",
  "Tinguá - Barrelão",
  "Tinguá - Serra Velha",
  "Tinguá - Brava/Macucuo",
  "Tinguá - Columi",
  "Tinguá - Boa Esperança",
  "Mantiquira - T1",
  "Mantiquira - T2",
  "Xerém I - João Pinto",
  "Xerém II - Entrada",
  "Xerém III - Plano",
  "Xerém III - Registro"
];
const APP_STATE = {
  avaliador: "",
  local: "",
  colaborador: "",
  data: "",

  tipoRoteiro: null, // 'geral' | 'pge' | 'aa'
  roteiro: null,

  respostas: {},      // { idPergunta: valor }
  fotos: {},          // { idPergunta: [fotoId,...] }
  fotoIndex: {}       // { idPergunta: proximoNumero }
};
let mapa = null;
let stream = null;
let currentPhotoInputId = null; 

// -------------------------------------------
// UI UTILITIES
// -------------------------------------------
function showScreen(id) {
  const telas = [
    "screen-cadastro",
    "screen-select-roteiro",
    "screen-formulario",
    "screen-final"
  ];

  telas.forEach((t) => {
    const el = document.getElementById(t);
    if (el) el.classList.toggle("hidden", t !== id);
  });
}
let currentScreenIndex = 0;
const SCREEN_FLOW = [
  "screen-cadastro",
  "screen-select-roteiro",
  "screen-formulario",
  "screen-final"
];

function nextScreen() {
  if (currentScreenIndex < SCREEN_FLOW.length - 1) {
    currentScreenIndex++;
    showScreen(SCREEN_FLOW[currentScreenIndex]);
  }
}

function prevScreen() {
  if (currentScreenIndex > 0) {
    currentScreenIndex--;
    showScreen(SCREEN_FLOW[currentScreenIndex]);
  }
}

// Make global
window.nextScreen = nextScreen;
window.prevScreen = prevScreen;

// Funções globais originais
window.selectRoteiro = selectRoteiro;
window.voltarParaCadastro = voltarParaCadastro;
window.recomeçar = recomeçar;



function showMessage(msg, ok = false) {
  const box = document.getElementById("message-box");
  if (!box) {
    alert(msg);
    return;
  }
  box.textContent = msg;
  box.classList.remove("hidden");
  box.classList.toggle("bg-red-500", !ok);
  box.classList.toggle("bg-green-600", ok);
  // Garante que a mensagem seja removida
  setTimeout(() => box.classList.add("hidden"), 3500); 
}

function showSpinner() {
  // Se você tiver um spinner (elemento id="loading-spinner"), ele será exibido
  document.getElementById("loading-spinner")?.classList.remove("hidden");
}

function hideSpinner() {
  document.getElementById("loading-spinner")?.classList.add("hidden");
}

// -------------------------------------------
// CADASTRO INICIAL
// -------------------------------------------
function carregarMetaDoLocalStorage() {
  APP_STATE.avaliador = localStorage.getItem("avaliador") || "";
  APP_STATE.local = localStorage.getItem("local") || "";
  APP_STATE.colaborador = localStorage.getItem("colaborador") || "";
  APP_STATE.data = localStorage.getItem("data") || "";

  document.getElementById("avaliador").value = APP_STATE.avaliador;
  document.getElementById("local").value = APP_STATE.local;
  document.getElementById("colaborador").value = APP_STATE.colaborador;
  document.getElementById("data_visita").value = APP_STATE.data;
}

function initLocaisSelect() {
  const sel = document.getElementById("local");
  if (!sel) return;
  sel.innerHTML = LOCAIS_VISITA.map((l) => `<option value="${l}">${l}</option>`).join("");
}

function initMapa() {
  const div = document.getElementById("mapa_local");
  if (!div) return;
  const defaultLat = -22.9035;
  const defaultLng = -43.2096;

  mapa = L.map("mapa_local").setView([defaultLat, defaultLng], 12);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "© OpenStreetMap"
  }).addTo(mapa);
  
  // Necessário para o mapa carregar o tile corretamente após a inicialização
  setTimeout(() => mapa.invalidateSize(), 250); 
}

function initCadastro() {
  const btn = document.getElementById("btn-cadastro-continuar");
  if (!btn) return;
  btn.onclick = () => {
    APP_STATE.avaliador = document.getElementById("avaliador").value.trim();
    APP_STATE.local = document.getElementById("local").value.trim();
    APP_STATE.colaborador = document.getElementById("colaborador").value.trim();
    APP_STATE.data = document.getElementById("data_visita").value.trim();
    if (
      !APP_STATE.avaliador ||
      !APP_STATE.local ||
      APP_STATE.local === "Selecionar Local..." ||
      !APP_STATE.colaborador ||
      !APP_STATE.data
    ) {
      showMessage("Preencha todos os campos.", false);
      return;
    }

    localStorage.setItem("avaliador", APP_STATE.avaliador);
    localStorage.setItem("local", APP_STATE.local);
    localStorage.setItem("colaborador", APP_STATE.colaborador);
    localStorage.setItem("data", APP_STATE.data);

    showMessage("Informações salvas! Próxima etapa.", true);
    showScreen("screen-select-roteiro");
    currentScreenIndex = 1;

  };
}

// -------------------------------------------
// SELEÇÃO DO ROTEIRO
// -------------------------------------------
function voltarParaCadastro() {
  showScreen("screen-cadastro");
}

async function selectRoteiro(tipo) {
  APP_STATE.tipoRoteiro = tipo;
  // ROTEIROS deve ser definido em roteiros.js
  APP_STATE.roteiro = ROTEIROS[tipo]; 
  APP_STATE.respostas = {};
  APP_STATE.fotos = {};
  APP_STATE.fotoIndex = {};

  showSpinner();
  // initIndexedDB deve ser definido em indexedDB.js
  await initIndexedDB(tipo); 
  hideSpinner();

  const label = document.getElementById("roteiro-atual-label");
  if (label) {
    label.textContent =
      tipo === "pge"
        ? "Programa de Gerenciamento de Efluentes (PGE)"
        : tipo === "geral"
        ? "Formulário Geral"
        : "Acidentes Ambientais";
  }

  montarSecoes();
  if (tipo === "pge") {
    montarLocaisPGE();
    document.getElementById("local_pge_box")?.classList.remove("hidden");
    document.getElementById("sublocal_box")?.classList.remove("hidden");
  } else {
    document.getElementById("local_pge_box")?.classList.add("hidden");
    document.getElementById("sublocal_box")?.classList.add("hidden");
  }

  renderFormulario();
  showScreen("screen-formulario");
  currentScreenIndex = 2;

}

// -------------------------------------------
// PGE: LOCAL + SUBLOCAL
// -------------------------------------------
function montarLocaisPGE() {
  const sel = document.getElementById("local_pge_select");
  const roteiro = APP_STATE.roteiro || [];
  if (!sel) return;

  const locais = [...new Set(roteiro.map((p) => p.Local))]
    .filter(Boolean)
    .sort();
  sel.innerHTML = `
    <option value="">Selecione o local</option>
    ${locais.map((l) => `<option value="${l}">${l}</option>`).join("")}
  `;
  sel.onchange = () => {
    montarSublocaisPGE();
    renderFormulario();
  };
  const subSel = document.getElementById("sublocal_select");
  if (subSel) {
    subSel.innerHTML = `<option value="">Selecione o local primeiro</option>`;
  }
}

function montarSublocaisPGE() {
  const selLocal = document.getElementById("local_pge_select");
  const selSub = document.getElementById("sublocal_select");
  const roteiro = APP_STATE.roteiro || [];
  if (!selLocal || !selSub) return;

  const local = selLocal.value;
  if (!local) {
    selSub.innerHTML = `<option value="">Selecione o local primeiro</option>`;
    return;
  }

  const subs = [
    ...new Set(
      roteiro.filter((p) => p.Local === local).map((p) => p.Sublocal)
    )
  ]
    .filter(Boolean)
    .sort();
  selSub.innerHTML = `
    <option value="">Selecione o sublocal</option>
    ${subs.map((s) => `<option value="${s}">${s}</option>`).join("")}
  `;
  selSub.onchange = () => renderFormulario();
}

// -------------------------------------------
// SEÇÕES
// -------------------------------------------
function montarSecoes() {
  const sel = document.getElementById("secao_select");
  const roteiro = APP_STATE.roteiro || [];
  if (!sel) return;

  const secoes = [
    ...new Set(roteiro.map((p) => p.Secao || p["Seção"] || p.secao))
  ].filter(Boolean);
  sel.innerHTML = `
    <option value="">Todas as seções</option>
    ${secoes.map((s) => `<option value="${s}">${s}</option>`).join("")}
  `;
  sel.onchange = () => renderFormulario(sel.value || null);
}

// -------------------------------------------
// RENDERIZAÇÃO DO FORMULÁRIO
// -------------------------------------------
function renderFormulario(secaoFiltrada = null) {
  const container = document.getElementById("conteudo_formulario");
  if (!container) return;
  container.innerHTML = "";

  const roteiro = APP_STATE.roteiro || [];
  let perguntas = roteiro;
  
  // 1. Filtro PGE
  if (APP_STATE.tipoRoteiro === "pge") {
    const selLocal = document.getElementById("local_pge_select");
    const selSub = document.getElementById("sublocal_select");
    const local = selLocal ? selLocal.value : "";
    const sublocal = selSub ? selSub.value : "";
    
    if (!local) {
      container.innerHTML = `<div class="bg-gray-100 text-gray-500 text-center py-10 rounded-xl shadow">Selecione o local do PGE.</div>`;
      return;
    }
    perguntas = perguntas.filter((p) => p.Local === local);
    
    if (!sublocal) {
      container.innerHTML = `<div class="bg-gray-100 text-gray-500 text-center py-10 rounded-xl shadow">Selecione o sublocal.</div>`;
      return;
    }
    perguntas = perguntas.filter((p) => p.Sublocal === sublocal);
  }

  // 2. Filtro por Seção
  if (secaoFiltrada) {
    perguntas = perguntas.filter(
      (p) => (p.Secao || p["Seção"] || p.secao) === secaoFiltrada
    );
  }

  if (!perguntas.length) {
    container.innerHTML = `<div class="bg-gray-100 text-gray-500 text-center py-10 rounded-xl shadow">Nenhuma pergunta encontrada.</div>`;
    return;
  }

  const card = document.createElement("div");
  card.className = "bg-white rounded-xl shadow p-4";
  
  perguntas.forEach((p) => {
    const id = p.id;
    const g = document.createElement("div");
    g.className = "form-group mb-6 pb-4 border-b";
    g.id = `group_${id}`;

    const imgSrc = p.ImagemApoio || p["Imagem Apoio"] || "";
    if (imgSrc) {
      const img = document.createElement("img");
      img.src = imgSrc;
      img.className = "mb-3 max-h-48 rounded border shadow object-cover support-img";
      g.appendChild(img);
    }

    const lb = document.createElement("label");
    lb.className = "block font-medium text-gray-800 mb-1";
    lb.textContent = p.Pergunta;
    g.appendChild(lb);

    const inputEl = criarInputParaPergunta(p);
    g.appendChild(inputEl);

    card.appendChild(g);
  });
  container.appendChild(card);
  applyConditionalLogic();
}

// -------------------------------------------
// INPUTS
// -------------------------------------------
function criarInputParaPergunta(p) {
  const tipoRaw = p.TipoInput || p.Tipoinput || p.tipoinput || "";
  const tipo = tipoRaw.toLowerCase();
  const idPerg = p.id;
  const valorSalvo = APP_STATE.respostas[idPerg] || "";
  const wrapper = document.createElement("div");
  wrapper.className = "mt-2";

  const opcoesStr = p.Opcoes || p["Opções"] || p.opcoes || p.opcao || p.opções || "";
  const opcoes = opcoesStr.split(";").map((o) => o.trim()).filter(Boolean);

  if (tipo === "radio") {
    opcoes.forEach((op) => {
      const lbl = document.createElement("label");
      lbl.className = "inline-flex items-center mr-4 mb-1";

      const inp = document.createElement("input");
      inp.type = "radio";
      inp.name = idPerg;
      inp.value = op;
      inp.className = "mr-1 form-radio text-blue-600";
      if (valorSalvo === op) inp.checked = true;

      inp.addEventListener("change", () => autosave(idPerg, op));

      lbl.appendChild(inp);
      lbl.appendChild(document.createTextNode(op));
      wrapper.appendChild(lbl);
    });
  } else if (tipo === "checkboxgroup") {
    const marcados = String(valorSalvo || "")
      .split(";")
      .map((v) => v.trim())
      .filter(Boolean);
    opcoes.forEach((op) => {
      const lbl = document.createElement("label");
      lbl.className = "block mb-1";

      const inp = document.createElement("input");
      inp.type = "checkbox";
      inp.name = idPerg;
      inp.value = op;
      inp.className = "mr-2 form-checkbox text-blue-600";
      if (marcados.includes(op)) inp.checked = true;

      inp.addEventListener("change", () => {
        const selecionados = [
          ...document.querySelectorAll(`input[name='${idPerg}']:checked`)
        ].map((i) => i.value);
        autosave(idPerg, selecionados.join(";"));
      });

      lbl.appendChild(inp);
      lbl.appendChild(document.createTextNode(op));
      wrapper.appendChild(lbl);
    });
  } else if (tipo === "textarea") {
    const ta = document.createElement("textarea");
    ta.rows = 3;
    ta.className = "w-full border rounded p-2 text-sm";
    ta.value = valorSalvo;
    ta.addEventListener("input", () => autosave(idPerg, ta.value));
    wrapper.appendChild(ta);
  } else if (tipo === "number") {
    const inp = document.createElement("input");
    inp.type = "number";
    inp.className = "w-32 border rounded p-2 text-sm";
    inp.value = valorSalvo;
    inp.addEventListener("input", () => autosave(idPerg, inp.value));
    wrapper.appendChild(inp);
  } else if (tipo === "file") {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "Abrir Câmera";
    btn.className = "bg-yellow-500 hover:bg-yellow-600 text-white px-4 py-2 rounded text-sm transition btn";
    btn.addEventListener("click", () => abrirCamera(idPerg));
    wrapper.appendChild(btn);

    const lista = document.createElement("div");
    lista.id = `fotos_${idPerg}`;
    lista.className = "mt-2 space-y-1 text-xs text-gray-600 foto-lista-item";
    wrapper.appendChild(lista);

    atualizarListaFotos(idPerg);
  } else {
    const inp = document.createElement("input");
    inp.type = "text";
    inp.className = "w-full border rounded p-2 text-sm";
    inp.value = valorSalvo;
    inp.addEventListener("input", () => autosave(idPerg, inp.value));
    wrapper.appendChild(inp);
  }

  return wrapper;
}

// -------------------------------------------
// AUTOSAVE – RESPOSTAS
// -------------------------------------------
function autosave(idPergunta, valor) {
  APP_STATE.respostas[idPergunta] = valor;
  // saveAnswerToDB deve ser definido em indexedDB.js
  saveAnswerToDB(idPergunta, valor); 
  applyConditionalLogic();
}

// -------------------------------------------
// LÓGICA CONDICIONAL
// -------------------------------------------
function applyConditionalLogic() {
  const roteiro = APP_STATE.roteiro || [];
  roteiro.forEach((p) => {
    const cond = p.Condicao || p["Condição"] || p.condicao || p.cond || "";
    const pai = p.Pai || p.pai || "";

    if (!cond || !pai) return;

    const groupEl = document.getElementById(`group_${p.id}`);
    if (!groupEl) return;

    const valorPai = APP_STATE.respostas[pai];
    
    // Mostra se a resposta do pai é igual à condição
    if (valorPai === cond) {
      groupEl.classList.remove("hidden");
    } else {
      groupEl.classList.add("hidden");
    }
  });
}

// -------------------------------------------
// CÂMERA E FOTOS
// -------------------------------------------
function abrirCamera(idPergunta) {
  currentPhotoInputId = idPergunta;
  const modal = document.getElementById("camera-modal");
  if (!modal) {
    showMessage("Modal de câmera não encontrado no HTML.", false);
    return;
  }
  modal.classList.remove("hidden");
  startCamera();
}

async function startCamera() {
  const video = document.getElementById("video");
  const placeholder = document.getElementById("camera-placeholder");
  const btnText = document.getElementById("camera-btn-text");
  const captureBtn = document.getElementById("capture-photo");
  if (!video || !placeholder || !btnText || !captureBtn) return;

  try {
    // Tenta usar a câmera traseira (environment)
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false
    });
  } catch (err) {
    showMessage("Não foi possível acessar a câmera.", false);
    console.error(err);
    return;
  }

  video.srcObject = stream;
  video.classList.remove("hidden");
  placeholder.classList.add("hidden");
  btnText.textContent = "Desligar Câmera";
  captureBtn.disabled = false;
}

function stopCamera() {
  if (stream) {
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
  }
  const video = document.getElementById("video");
  const placeholder = document.getElementById("camera-placeholder");
  const btnText = document.getElementById("camera-btn-text");
  const captureBtn = document.getElementById("capture-photo");
  if (video) video.classList.add("hidden");
  if (placeholder) placeholder.classList.remove("hidden");
  if (btnText) btnText.textContent = "Iniciar Câmera";
  if (captureBtn) captureBtn.disabled = true;
}

function closeCameraModal() {
  const modal = document.getElementById("camera-modal");
  if (modal) modal.classList.add("hidden");
  stopCamera();
}

document.getElementById("start-camera")?.addEventListener("click", () => {
  if (stream) {
    stopCamera();
  } else {
    startCamera();
  }
});
document.getElementById("close-modal")?.addEventListener("click", closeCameraModal);

document.getElementById("capture-photo")?.addEventListener("click", () => {
  const video = document.getElementById("video");
  const canvas = document.getElementById("canvas");
  if (!video || !canvas || !stream) {
    showMessage("Câmera não está ativa.", false);
    return;
  }

  const ctx = canvas.getContext("2d");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

  canvas.toBlob(
    (blob) => {
      if (!blob) {
        showMessage("Falha ao capturar imagem.", false);
        return;
      }
      salvarFotoBlob(currentPhotoInputId, blob);
    },
    "image/jpeg",
    0.7 // Qualidade da imagem
  );
});

function salvarFotoBlob(idPergunta, blob) {
  if (!idPergunta) return;

  if (!APP_STATE.fotoIndex[idPergunta]) APP_STATE.fotoIndex[idPergunta] = 1;
  const idx = APP_STATE.fotoIndex[idPergunta]++;
  const fotoId = `${idPergunta}_foto_${String(idx).padStart(3, "0")}`;

  // savePhotoToDB deve ser definido em indexedDB.js
  savePhotoToDB(fotoId, blob, idPergunta); 

  if (!APP_STATE.fotos[idPergunta]) APP_STATE.fotos[idPergunta] = [];
  APP_STATE.fotos[idPergunta].push(fotoId);

  atualizarListaFotos(idPergunta);
  showMessage(`Foto ${fotoId} salva!`, true);
}

function atualizarListaFotos(idPergunta) {
  const box = document.getElementById(`fotos_${idPergunta}`);
  if (!box) return;
  const arr = APP_STATE.fotos[idPergunta] || [];
  box.innerHTML = arr.map((id) => `<div class="foto-lista-item">📸 ${id}</div>`).join("");
}

// -------------------------------------------
// EXPORTAÇÃO – CSV
// -------------------------------------------
function baixarRelatorioCSV() {
  // ... (código de exportação CSV idêntico ao anterior)
  if (!APP_STATE.roteiro) {
    showMessage("Nenhum roteiro selecionado.", false);
    return;
  }

  const cabecalho = [
    "local_visita",
    "data_visita",
    "avaliador",
    "colaborador",
    "tipo_formulario",
    "local_roteiro",
    "sublocal",
    "secao",
    "id_pergunta",
    "pergunta",
    "resposta"
  ];
  const linhas = APP_STATE.roteiro.map(p => {

    const secao = p.Secao || p["Seção"] || p.secao || "";
    const localR = p.Local || "";
    const sublocalR = p.Sublocal || "";
    const id = p.id;
    // Escapa aspas
    const pergunta = (p.Pergunta || "").replace(/"/g, '""'); 
    const resposta = String(APP_STATE.respostas[p.id] || "").replace(/"/g, '""');

    return [
      `"${APP_STATE.local}"`,
      `"${APP_STATE.data}"`,
      `"${APP_STATE.avaliador}"`,
      `"${APP_STATE.colaborador}"`,
      `"${APP_STATE.tipoRoteiro}"`,
  
      `"${localR}"`,
      `"${sublocalR}"`,
      `"${secao}"`,
      `"${id}"`,
      `"${pergunta}"`,
      `"${resposta}"`
    ].join(",");
  });
  
  const csv = cabecalho.join(",") + "\n" + linhas.join("\n");
  const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  const localSafe = (APP_STATE.local || "local").replace(/\s+/g, "_");
  const dataSafe = APP_STATE.data || "data";
  a.href = url;
  a.download = `respostas_${localSafe}_${dataSafe}_${APP_STATE.tipoRoteiro}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  showMessage("Exportação pronta! CSV compatível com R.", true);
}


// -------------------------------------------
// EXPORTAÇÃO – ZIP DE FOTOS
// -------------------------------------------
async function baixarFotosZip() {
  try {
    showSpinner();
    // getAllPhotosFromDB deve ser definido em indexedDB.js
    const fotos = await getAllPhotosFromDB(); 
    if (!fotos || !fotos.length) {
      showMessage("Não há fotos salvas neste roteiro.", false);
      return;
    }

    // JSZip e FileSaver.js são carregados no HTML
    const zip = new JSZip();
    const pasta = zip.folder("fotos");
    fotos.forEach((f) => {
      const nome = `FOTO_${f.fotoId}.jpeg`;
      pasta.file(nome, f.blob);
    });
    const conteudo = await zip.generateAsync({ type: "blob" });
    const localSafe = (APP_STATE.local || "local").replace(/\s+/g, "_");
    const dataSafe = APP_STATE.data || "data";

    // saveAs é uma função global do FileSaver.js
    saveAs(conteudo, `fotos_${localSafe}_${dataSafe}_${APP_STATE.tipoRoteiro}.zip`);
    showMessage("ZIP de fotos gerado com sucesso!", true);
  } catch (e) {
    console.error(e);
    showMessage("Erro ao gerar ZIP de fotos.", false);
  } finally {
    hideSpinner();
  }
}

// -------------------------------------------
// RECOMEÇAR
// -------------------------------------------
async function recomeçar() {
  if (!confirm("Deseja finalizar este formulário e iniciar outro local?")) return;
  
  APP_STATE.tipoRoteiro = null;
  APP_STATE.roteiro = null;
  APP_STATE.respostas = {};
  APP_STATE.fotos = {};
  APP_STATE.fotoIndex = {};

  // clearCurrentDB deve ser definido em indexedDB.js
  await clearCurrentDB(); 

  const avaliador = APP_STATE.avaliador;
  const colaborador = APP_STATE.colaborador;
  const data = APP_STATE.data;

  APP_STATE.local = "";
  
  document.getElementById("avaliador").value = avaliador;
  document.getElementById("colaborador").value = colaborador;
  document.getElementById("data_visita").value = data;
  document.getElementById("local").value = "Selecionar Local..."; 
  
  localStorage.setItem("avaliador", avaliador);
  localStorage.setItem("colaborador", colaborador);
  localStorage.setItem("data", data);
  localStorage.removeItem("local");

  showScreen("screen-cadastro");
  showMessage("Formulário finalizado. Você pode iniciar um novo local.", true);
}

// -------------------------------------------
// BOTÕES DA TELA DE FORMULÁRIO
// -------------------------------------------
function initFormButtons() {
  const btnSalvar = document.getElementById("salvar_respostas");
  const btnCSV = document.getElementById("baixar_relatorio_csv");
  const btnZIP = document.getElementById("baixar_fotos_zip");
  const btnRecomecar = document.getElementById("btn-recomecar");
  const btnAvancarFinal = document.getElementById("btn-avancar-final");
  if (btnSalvar) {
    // Apenas informativo, pois o save é automático (autosave)
    btnSalvar.onclick = () => showMessage("As respostas são salvas automaticamente (autosave).", true);
  }
  if (btnCSV) btnCSV.onclick = baixarRelatorioCSV;
  if (btnZIP) btnZIP.onclick = baixarFotosZip;
  if (btnRecomecar) btnRecomecar.onclick = recomeçar;
  if (btnAvancarFinal) {
  btnAvancarFinal.onclick = () => {
    currentScreenIndex = 3;
    showScreen("screen-final");
  };
}
}

// -------------------------------------------
// INIT GERAL (GARANTIA DE VISIBILIDADE DE TELA)
// -------------------------------------------
function initApp() {
  initLocaisSelect();
  carregarMetaDoLocalStorage();
  initMapa();
  initCadastro();
  initFormButtons();
  
  // 🚨 LINHA CRÍTICA PARA INICIALIZAÇÃO DE TELA
  showScreen("screen-cadastro"); 
}

// Funções globais para uso em onclick="" no HTML
window.selectRoteiro = selectRoteiro;
window.voltarParaCadastro = voltarParaCadastro;
window.recomeçar = recomeçar; 

window.addEventListener("DOMContentLoaded", () => {
  const btnFinalSalvar = document.getElementById("final-salvar");
  const btnFinalGerarZip = document.getElementById("final-gerar-zip");
  const linkFinalZip = document.getElementById("final-download-zip");

  if (btnFinalSalvar) {
    btnFinalSalvar.onclick = () => showMessage("As respostas já estão salvas (autosave).", true);
  }

  if (btnFinalGerarZip) {
    btnFinalGerarZip.onclick = async () => {
      const blob = await getAllPhotosFromDB(); // sua função
      if (!blob || !blob.length) {
        showMessage("Nenhuma foto disponível.", false);
        return;
      }

      const zipBlob = await baixarFotosZip();
      linkFinalZip.href = URL.createObjectURL(zipBlob);
      linkFinalZip.download = "fotos.zip";
      linkFinalZip.classList.remove("hidden");
    };
  }
});


// Inicialização da aplicação após o carregamento total
window.addEventListener("load", initApp);