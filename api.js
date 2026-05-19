/**
 * services/api.ts — DED-Monitor · Couche HTTP
 *
 * Centralise TOUTES les requêtes HTTP vers le backend FastAPI.
 * Aucun autre fichier ne doit appeler fetch() directement.
 *
 * Règle d'or : si l'URL change côté backend, on ne modifie QUE ce fichier.
 */
// ═══════════════════════════════════════════════════════════
//  CONFIGURATION
// ═══════════════════════════════════════════════════════════
/** Timeout par défaut pour toutes les requêtes (ms). */
const DEFAULT_TIMEOUT_MS = 3000;
/** Nombre de points d'historique récupérés par défaut. */
const DEFAULT_HISTORY_LIMIT = 7;
// ═══════════════════════════════════════════════════════════
//  CLASSE PRINCIPALE
// ═══════════════════════════════════════════════════════════
export class ApiService {
    constructor(urls) {
        this.baseUrl = urls.apiBase;
    }
    // ─────────────────────────────────────────────────────────
    //  HELPER INTERNE — fetch avec timeout automatique
    // ─────────────────────────────────────────────────────────
    async fetchWithTimeout(path, options = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
        const controller = new AbortController();
        const timerId = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const response = await fetch(`${this.baseUrl}${path}`, {
                ...options,
                signal: controller.signal,
            });
            if (!response.ok) {
                throw new ApiError(response.status, `HTTP ${response.status} — ${path}`);
            }
            return (await response.json());
        }
        finally {
            clearTimeout(timerId);
        }
    }
    // ─────────────────────────────────────────────────────────
    //  GET /api/status  — snapshot complet du système
    // ─────────────────────────────────────────────────────────
    /**
     * Récupère l'état complet du système (capteurs + vision + prédiction).
     * Appelé en polling toutes les 1500ms par main.ts.
     *
     * Remplace définitivement l'ancienne route /api/state (supprimée).
     */
    async getStatus() {
        return this.fetchWithTimeout("/api/status");
    }
    // ─────────────────────────────────────────────────────────
    //  GET /api/history  — buffer d'historique en mémoire
    // ─────────────────────────────────────────────────────────
    /**
     * Récupère les N derniers enregistrements du buffer d'historique.
     * @param limit Nombre maximum d'enregistrements (défaut: 7)
     */
    async getHistory(limit = DEFAULT_HISTORY_LIMIT) {
        return this.fetchWithTimeout(`/api/history?limit=${limit}`);
    }
    // ─────────────────────────────────────────────────────────
    //  GET /api/messages  — messages cliniques pour un patient
    // ─────────────────────────────────────────────────────────
    /**
     * Récupère tous les messages envoyés à un patient par son médecin.
     * @param patientId Code patient (ex: "P001")
     */
    async getMessages(patientId) {
        const encoded = encodeURIComponent(patientId);
        return this.fetchWithTimeout(`/api/messages?patient_id=${encoded}`);
    }
    // ─────────────────────────────────────────────────────────
    //  POST /api/messages  — envoi d'un message clinique
    // ─────────────────────────────────────────────────────────
    /**
     * Envoie un message clinique d'un médecin vers un patient.
     * @param payload Message à envoyer
     */
    async sendMessage(payload) {
        return this.fetchWithTimeout("/api/messages", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });
    }
    // ─────────────────────────────────────────────────────────
    //  GET /api/ai_status  — statut des modèles IA
    // ─────────────────────────────────────────────────────────
    /**
     * Récupère le statut des modèles CNN et XGBoost chargés côté backend.
     * Utilisé par les panneaux "Statut IA" dans les deux dashboards.
     */
    async getAiStatus() {
        return this.fetchWithTimeout("/api/ai_status");
    }
    // ─────────────────────────────────────────────────────────
    //  GET /api/health  — santé du backend
    // ─────────────────────────────────────────────────────────
    /**
     * Vérifie que le backend est en ligne (MQTT + caméra).
     * Utile pour le diagnostic de connexion dans les paramètres.
     */
    async getHealth() {
        return this.fetchWithTimeout("/api/health");
    }
    // ─────────────────────────────────────────────────────────
    //  EXPORT CSV  — construit le fichier côté client
    // ─────────────────────────────────────────────────────────
    /**
     * Récupère l'historique complet et déclenche le téléchargement CSV.
     * @param limit Nombre maximum d'enregistrements à exporter (défaut: 50)
     */
    async exportCsv(limit = 50) {
        const rows = await this.getHistory(limit);
        const header = "timestamp,temperature,humidity,lux,eye_temp,blink_rate,blink_count,prediction,confidence\n";
        const body = rows
            .map((r) => [
            r.timestamp,
            r.temperature,
            r.humidity,
            r.lux,
            r.eye_temp,
            r.blink_rate,
            r.blink_count,
            `"${r.prediction}"`,
            r.confidence,
        ].join(","))
            .join("\n");
        const blob = new Blob([header + body], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `ded_history_${new Date().toISOString().slice(0, 10)}.csv`;
        anchor.click();
        URL.revokeObjectURL(url);
    }
}
// ═══════════════════════════════════════════════════════════
//  ERREUR PERSONNALISÉE
// ═══════════════════════════════════════════════════════════
/**
 * Erreur HTTP typée — permet de distinguer les erreurs réseau
 * des erreurs applicatives dans les blocs catch.
 */
export class ApiError extends Error {
    constructor(statusCode, message) {
        super(message);
        this.statusCode = statusCode;
        this.name = "ApiError";
    }
    /** Vrai si l'erreur est due à un timeout (AbortError). */
    static isTimeout(err) {
        return err instanceof DOMException && err.name === "AbortError";
    }
    /** Vrai si l'erreur est une erreur réseau (pas de réponse). */
    static isNetworkError(err) {
        return err instanceof TypeError && err.message.includes("fetch");
    }
}
// ═══════════════════════════════════════════════════════════
//  FACTORY  — résolution des URLs depuis window.CONFIG
// ═══════════════════════════════════════════════════════════
/**
 * Résout les URLs du backend à partir de window.CONFIG (injecté par Config.js).
 *
 * ARCHITECTURE DES PORTS :
 *   - Page HTML servie par http.server sur port 8081
 *   - API FastAPI sur port 8080
 *   - Config.js (statique dans frontend/) contient BACKEND_HOST + BACKEND_PORT
 *
 * window.CONFIG est la source de vérité absolue.
 * window.location.port vaut "8081" (le serveur de fichiers) — on ne l'utilise
 * JAMAIS pour construire l'URL de l'API.
 */
export function resolveUrls() {
    const cfg = window.CONFIG ?? {};
    // Config.js est chargé depuis le serveur statique 8081 — il contient
    // l'IP et le port du backend FastAPI (8000), pas du serveur de fichiers.
    const host = cfg.BACKEND_HOST ?? window.location.hostname ?? "172.20.10.4";
    const port = cfg.BACKEND_PORT ?? "8080";
    const protocol = window.location.protocol; // "http:" ou "https:"
    const apiBase = `${protocol}//${host}:${port}`;
    const wsUrl = protocol === "https:"
        ? `wss://${host}:${port}/ws`
        : `ws://${host}:${port}/ws`;
    const streamUrl = `${apiBase}/api/video_feed`;
    console.log("[API] BACKEND_HOST →", host);
    console.log("[API] BACKEND_PORT →", port);
    console.log("[API] apiBase      →", apiBase);
    console.log("[API] wsUrl        →", wsUrl);
    console.log("[API] streamUrl    →", streamUrl);
    return { apiBase, wsUrl, streamUrl };
}
/**
 * Crée et retourne une instance d'ApiService prête à l'emploi.
 * À appeler une seule fois dans main.ts.
 */
export function createApiService() {
    return new ApiService(resolveUrls());
}
//# sourceMappingURL=api.js.map