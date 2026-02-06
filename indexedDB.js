/**
 * indexedDB.js - Arquitetura Offline-First CEDAE (v12)
 * Focado em integridade de dados e performance de fotos Base64.
 */

const DB_NAME = "CEDAE_VistoriasDB";
const DB_VERSION = 15; // <--- Aumentar para 15 é o que resolve o erro de transação
const STORE_VISTORIAS = "vistorias";
const STORE_FOTOS = "fotos";
const STORE_USUARIOS = "usuarios"; 
const STORE_SESSAO = "usuario_sessao";

const DB_API = {
    async openDB() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(DB_NAME, DB_VERSION);
            
            request.onupgradeneeded = (event) => {
                const db = event.target.result;
                
                // 1. Tabela de Vistorias
                if (!db.objectStoreNames.contains(STORE_VISTORIAS)) {
                    const vStore = db.createObjectStore(STORE_VISTORIAS, { keyPath: "id_vistoria" });
                    vStore.createIndex("sincronizado", "sincronizado", { unique: false });
                }
                
                // 2. Tabela de Fotos
                if (!db.objectStoreNames.contains(STORE_FOTOS)) {
                    const fStore = db.createObjectStore(STORE_FOTOS, { keyPath: "foto_id" });
                    fStore.createIndex("id_vistoria", "id_vistoria", { unique: false });
                }

                // 3. Cadastro Permanente (O que estava dando erro no Sign Up)
                if (!db.objectStoreNames.contains(STORE_USUARIOS)) {
                    db.createObjectStore(STORE_USUARIOS, { keyPath: "usuario" });
                    console.log("✅ Store de usuários criada.");
                }

                // 4. Sessão Temporária
                if (!db.objectStoreNames.contains(STORE_SESSAO)) {
                    db.createObjectStore(STORE_SESSAO, { keyPath: "id_sessao" });
                }
            };

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    },
       async getSessao() {
        const db = await this.openDB();
        const tx = db.transaction(STORE_SESSAO, "readonly");
        return new Promise(res => {
            const req = tx.objectStore(STORE_SESSAO).get("atual");
            req.onsuccess = () => res(req.result || null);
            req.onerror = () => res(null);
        });
    },

    // 3. PERSISTÊNCIA DA VISTORIA
    async saveVisitaCompleta(estado) {
        const db = await this.openDB();
        const tx = db.transaction(STORE_VISTORIAS, "readwrite");
        
        const payload = {
            id_vistoria: String(estado.id_vistoria),
            tecnico: estado.nomeCompleto || estado.usuario || "Não Informado",
            local: estado.local || "Não Informado",
            atividade: estado.atividade || "Supervisão Ambiental",
            tipoRoteiro: estado.tipoRoteiro,
            colaboradores_acari: estado.colaboradores_acari || [],
            respostas: JSON.parse(JSON.stringify(estado.respostas || {})), // Deep copy para evitar referências
            data_hora: estado.data || new Date().toISOString(),
            sincronizado: estado.sincronizado ? 1 : 0,
            timestamp: Date.now()
        };

        return new Promise((resolve, reject) => {
            const req = tx.objectStore(STORE_VISTORIAS).put(payload);
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => reject(tx.error);
        });
    },

    // 4. GESTÃO DE FOTOS COM INDEXAÇÃO
    async getAllFotosVistoria(idVistoria) {
        const db = await this.openDB();
        const tx = db.transaction(STORE_FOTOS, 'readonly');
        const store = tx.objectStore(STORE_FOTOS);
        const index = store.index("id_vistoria");

        return new Promise((resolve) => {
            const req = index.getAll(idVistoria);
            req.onsuccess = () => resolve(req.result || []);
            req.onerror = () => resolve([]);
        });
    },

    // 5. LIMPEZA SEGURA (DELEÇÃO EM CADEIA)
    async deletarVistoriaCompleta(idVistoria) {
        const db = await this.openDB();
        // Transação em múltiplos stores para garantir atomicidade
        const tx = db.transaction([STORE_VISTORIAS, STORE_FOTOS], 'readwrite');
        
        // Deleta o registro da vistoria
        tx.objectStore(STORE_VISTORIAS).delete(idVistoria);
        
        // Deleta todas as fotos vinculadas usando o índice
        const fotoStore = tx.objectStore(STORE_FOTOS);
        const index = fotoStore.index("id_vistoria");
        const requestCursor = index.openKeyCursor(IDBKeyRange.only(idVistoria));

        requestCursor.onsuccess = () => {
            const cursor = requestCursor.result;
            if (cursor) {
                fotoStore.delete(cursor.primaryKey);
                cursor.continue();
            }
        };

        return new Promise(res => {
            tx.oncomplete = () => {
                console.log(`🗑️ Vistoria ${idVistoria} e suas fotos foram removidas.`);
                res(true);
            };
            tx.onerror = () => res(false);
        });
    }, 
    
    // 2. SEGURANÇA E SESSÃO
    async salvarSessao(dadosUsuario) {
        const db = await this.openDB();
        const tx = db.transaction(STORE_SESSAO, "readwrite");
        const store = tx.objectStore(STORE_SESSAO);
        store.clear();
        return new Promise(res => {
            const req = store.put({ ...dadosUsuario, id_sessao: "atual", timestamp: Date.now() });
            req.onsuccess = () => res(true);
            req.onerror = () => res(false);
        });
    }
};

window.DB_API = DB_API;