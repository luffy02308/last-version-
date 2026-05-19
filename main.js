/**
 * main.ts — DED-Monitor · Point d'entrée & Orchestrateur
 *
 * C'est le chef d'orchestre de l'application.
 * Il s'exécute en premier au chargement de la page et :
 *
 *  1. Résout les URLs du backend (depuis window.CONFIG)
 *  2. Instancie tous les services et composants
 *  3. Câble les flux de données (polling + WebSocket → composants)
 *  4. Gère le cycle de vie : login → démarrage → logout → nettoyage
 *  5. Expose toggleTheme sur window pour les onclick HTML
 *
 * Aucune logique métier ici — main.ts délègue tout aux modules spécialisés.
 */
import { resolveUrls, createApiService, ApiError } from "./services/api.js";
import { createWebSocketService } from "./services/websocket.js";
import { createAuthComponent } from "./components/auth.js";
import { createChartsComponent } from "./components/charts.js";
import { createPatientDashComponent } from "./components/patientDash.js";
import { createDoctorDashComponent } from "./components/doctorDash.js";
// ═══════════════════════════════════════════════════════════
//  CONSTANTES
// ═══════════════════════════════════════════════════════════
/** Intervalle de polling HTTP (ms). */
const POLL_INTERVAL_MS = 1500;
/** Nombre d'enregistrements d'historique à récupérer. */
const HISTORY_LIMIT = 7;
/** Intervalle de polling du statut IA (ms) — moins fréquent. */
const AI_STATUS_POLL_MS = 8000;
// ═══════════════════════════════════════════════════════════
//  ÉTAT GLOBAL DE L'APPLICATION
// ═══════════════════════════════════════════════════════════
/** Timer du polling HTTP. */
let pollTimer = null;
/** Timer du polling statut IA. */
let aiPollTimer = null;
/** Rôle actif ("patient" | "doctor" | null). */
let activeRole = null;
/** WebSocket unsubscribe functions — called on logout to prevent handler accumulation. */
let wsUnsubSnapshot = null;
let wsUnsubConnection = null;
// ═══════════════════════════════════════════════════════════
//  INSTANCIATION DES SERVICES & COMPOSANTS
// ═══════════════════════════════════════════════════════════
// 1. Résolution des URLs (une seule fois au démarrage)
const urls = resolveUrls();
// 2. Services réseau
const api = createApiService();
const ws = createWebSocketService(urls);
// 3. Composants UI
const charts = createChartsComponent();
const patientDash = createPatientDashComponent();
const doctorDash = createDoctorDashComponent({
    sendMessage: (payload) => api.sendMessage(payload).then(() => void 0),
    exportCsv: () => api.exportCsv(),
});
// 4. Auth (doit être instancié en dernier car il référence les autres)
const auth = createAuthComponent({
    onPatientLogin: (session) => _startPatientSession(session),
    onDoctorLogin: (session) => _startDoctorSession(session),
    onLogout: () => _stopSession(),
});
// ═══════════════════════════════════════════════════════════
//  CYCLE DE VIE — SESSION PATIENT
// ═══════════════════════════════════════════════════════════
function _startPatientSession(session) {
    activeRole = "patient";
    // Initialise le dashboard patient
    patientDash.init(session, urls.streamUrl);
    // Initialise le graphique historique
    charts.initHistChart();
    // Démarre le polling HTTP
    _startPolling();
    _startAiStatusPolling();
    // Démarre le WebSocket
    ws.connect();
    // Câble le WebSocket → patientDash
    wsUnsubSnapshot = ws.onSnapshot((snap) => {
        patientDash.updateFromSnapshot(snap);
    });
    wsUnsubConnection = ws.onConnectionChange((connected) => {
        patientDash.setConnectionStatus(connected);
    });
    console.log("[Main] Session patient démarrée:", session.name);
}
// ═══════════════════════════════════════════════════════════
//  CYCLE DE VIE — SESSION MÉDECIN
// ═══════════════════════════════════════════════════════════
function _startDoctorSession(session) {
    activeRole = "doctor";
    // Initialise le dashboard médecin
    doctorDash.init(session);
    // Initialise le graphique temps réel
    charts.initDocChart();
    // Démarre le polling HTTP
    _startPolling();
    _startAiStatusPolling();
    // Démarre le WebSocket
    ws.connect();
    // Câble le WebSocket → doctorDash + charts
    wsUnsubSnapshot = ws.onSnapshot((snap) => {
        doctorDash.updateFromSnapshot(snap);
        charts.pushDocChartPoint(snap);
    });
    console.log("[Main] Session médecin démarrée:", session.name);
}
// ═══════════════════════════════════════════════════════════
//  CYCLE DE VIE — ARRÊT DE SESSION (LOGOUT)
// ═══════════════════════════════════════════════════════════
function _stopSession() {
    // Unsubscribe WebSocket handlers to prevent accumulation on re-login
    if (wsUnsubSnapshot) {
        wsUnsubSnapshot();
        wsUnsubSnapshot = null;
    }
    if (wsUnsubConnection) {
        wsUnsubConnection();
        wsUnsubConnection = null;
    }
    // Arrête le polling
    _stopPolling();
    _stopAiStatusPolling();
    // Ferme le WebSocket proprement
    ws.disconnect();
    // Nettoie les composants
    patientDash.destroy();
    doctorDash.destroy();
    charts.destroyAll();
    activeRole = null;
    console.log("[Main] Session terminée.");
}
// ═══════════════════════════════════════════════════════════
//  POLLING HTTP  (/api/status)
// ═══════════════════════════════════════════════════════════
function _startPolling() {
    _stopPolling();
    _fetchAndDistribute(); // Premier appel immédiat
    pollTimer = setInterval(_fetchAndDistribute, POLL_INTERVAL_MS);
}
function _stopPolling() {
    if (pollTimer !== null) {
        clearInterval(pollTimer);
        pollTimer = null;
    }
}
// ═══════════════════════════════════════════════════════════
//  POLLING STATUT IA  (/api/ai_status)
// ═══════════════════════════════════════════════════════════
function _startAiStatusPolling() {
    _stopAiStatusPolling();
    _fetchAndUpdateAiStatus(); // Premier appel immédiat
    aiPollTimer = setInterval(_fetchAndUpdateAiStatus, AI_STATUS_POLL_MS);
}
function _stopAiStatusPolling() {
    if (aiPollTimer !== null) {
        clearInterval(aiPollTimer);
        aiPollTimer = null;
    }
}
/**
 * Récupère le statut des modèles IA et met à jour les panneaux
 * "Statut IA" dans les deux dashboards.
 */
async function _fetchAndUpdateAiStatus() {
    try {
        const status = await api.getAiStatus();
        const cnnText = status.cnn.loaded
            ? `✅ Chargé (${status.cnn.input_shape ?? "?"})`
            : "❌ Non chargé";
        const xgbText = status.xgboost.loaded ? "✅ Chargé" : "❌ Non chargé";
        const camText = status.camera_online ? "✅ En ligne" : "⚠️ Hors ligne";
        const predText = status.last_prediction !== "En attente"
            ? `${status.last_prediction} (${(status.last_confidence * 100).toFixed(0)}%)`
            : "En attente";
        // Patient profile panel
        _setEl("cnnModelStatus", cnnText, status.cnn.loaded ? "var(--ok)" : "var(--danger)");
        _setEl("xgbModelStatus", xgbText, status.xgboost.loaded ? "var(--ok)" : "var(--danger)");
        _setEl("camModelStatus", camText, status.camera_online ? "var(--ok)" : "var(--warn)");
        // Doctor dashboard panel
        _setEl("docCnnStatus", cnnText, status.cnn.loaded ? "var(--ok)" : "var(--danger)");
        _setEl("docXgbStatus", xgbText, status.xgboost.loaded ? "var(--ok)" : "var(--danger)");
        _setEl("docLastPred", predText, "var(--text2)");
    }
    catch {
        // Backend hors ligne — affiche un état dégradé silencieusement
        ["cnnModelStatus", "xgbModelStatus", "camModelStatus", "docCnnStatus", "docXgbStatus"].forEach((id) => _setEl(id, "—", "var(--text3)"));
    }
}
function _setEl(id, text, color) {
    const el = document.getElementById(id);
    if (el) {
        el.textContent = text;
        el.style.color = color;
    }
}
/**
 * Récupère le snapshot via HTTP et le distribue aux composants actifs.
 * Le WebSocket est prioritaire pour les mises à jour ultra-rapides,
 * mais le polling garantit la fraîcheur des données si le WS est coupé.
 */
async function _fetchAndDistribute() {
    try {
        const snap = await api.getStatus();
        if (activeRole === "patient") {
            patientDash.updateFromSnapshot(snap);
            patientDash.setConnectionStatus(true, snap);
        }
        else if (activeRole === "doctor") {
            doctorDash.updateFromSnapshot(snap);
            charts.pushDocChartPoint(snap);
        }
    }
    catch (err) {
        if (ApiError.isTimeout(err)) {
            console.warn("[Main] Polling timeout — backend lent ou hors ligne.");
        }
        else if (ApiError.isNetworkError(err)) {
            console.warn("[Main] Erreur réseau — backend inaccessible.");
        }
        else {
            console.error("[Main] Erreur polling:", err);
        }
        // Signale la déconnexion au dashboard actif
        if (activeRole === "patient") {
            patientDash.setConnectionStatus(false);
        }
    }
}
// ═══════════════════════════════════════════════════════════
//  HISTORIQUE  — chargé à la demande (clic sur l'onglet)
// ═══════════════════════════════════════════════════════════
async function _fetchAndRenderHistory() {
    try {
        const records = await api.getHistory(HISTORY_LIMIT);
        if (activeRole === "patient") {
            patientDash.renderHistoryTable(records);
            charts.updateHistChart(records);
        }
        else if (activeRole === "doctor") {
            doctorDash.renderHistoryTable(records);
        }
    }
    catch (err) {
        console.warn("[Main] Impossible de charger l'historique:", err);
    }
}
// ═══════════════════════════════════════════════════════════
//  MESSAGES PATIENT  — chargés à la demande (clic sur Alertes)
// ═══════════════════════════════════════════════════════════
async function _fetchAndRenderMessages() {
    if (activeRole !== "patient")
        return;
    const session = auth.loadSavedSession();
    if (!session)
        return;
    try {
        const messages = await api.getMessages(session.id);
        patientDash.renderDoctorMessages(messages);
    }
    catch (err) {
        console.warn("[Main] Impossible de charger les messages:", err);
    }
}
// ═══════════════════════════════════════════════════════════
//  THÈME  (jour / nuit)
// ═══════════════════════════════════════════════════════════
function toggleTheme() {
    document.documentElement.classList.toggle("dark");
}
// ═══════════════════════════════════════════════════════════
//  BOOTSTRAP  — exécuté au chargement du DOM
// ═══════════════════════════════════════════════════════════
document.addEventListener("DOMContentLoaded", () => {
    // Expose les fonctions globales nécessaires aux onclick HTML
    auth.exposeGlobals();
    window.toggleTheme = toggleTheme;
    // Câble les onglets Historique pour charger les données à la demande
    document.getElementById("pnav-history")?.addEventListener("click", _fetchAndRenderHistory);
    document.getElementById("dnav-history")?.addEventListener("click", _fetchAndRenderHistory);
    // Câble l'onglet Alertes patient pour charger les messages du médecin
    document.getElementById("pnav-alerts")?.addEventListener("click", _fetchAndRenderMessages);
    // Restaure la session précédente pour pré-remplir le formulaire
    const savedSession = auth.loadSavedSession();
    if (savedSession) {
        auth.prefillLoginForm(savedSession);
        console.log("[Main] Session précédente trouvée:", savedSession.name, `(${savedSession.role})`);
    }
    console.log("[Main] DED-Monitor initialisé ✓");
    console.log("[Main] Backend URL:", urls.apiBase);
    console.log("[Main] WebSocket URL:", urls.wsUrl);
    console.log("[Main] Stream URL:", urls.streamUrl);
});
//# sourceMappingURL=main.js.map