/**
 * services/api.ts — DED-Monitor · Couche HTTP
 *
 * Centralise TOUTES les requêtes HTTP vers le backend FastAPI.
 * Aucun autre fichier ne doit appeler fetch() directement.
 *
 * Règle d'or : si l'URL change côté backend, on ne modifie QUE ce fichier.
 */
import type { StatusSnapshot, HistoryRecord, ClinicalMessage, ResolvedUrls } from "../types/index.js";
export declare class ApiService {
    private readonly baseUrl;
    constructor(urls: ResolvedUrls);
    private fetchWithTimeout;
    /**
     * Récupère l'état complet du système (capteurs + vision + prédiction).
     * Appelé en polling toutes les 1500ms par main.ts.
     *
     * Remplace définitivement l'ancienne route /api/state (supprimée).
     */
    getStatus(): Promise<StatusSnapshot>;
    /**
     * Récupère les N derniers enregistrements du buffer d'historique.
     * @param limit Nombre maximum d'enregistrements (défaut: 7)
     */
    getHistory(limit?: number): Promise<HistoryRecord[]>;
    /**
     * Récupère tous les messages envoyés à un patient par son médecin.
     * @param patientId Code patient (ex: "P001")
     */
    getMessages(patientId: string): Promise<ClinicalMessage[]>;
    /**
     * Envoie un message clinique d'un médecin vers un patient.
     * @param payload Message à envoyer
     */
    sendMessage(payload: ClinicalMessage): Promise<{
        status: string;
    }>;
    /**
     * Récupère le statut des modèles CNN et XGBoost chargés côté backend.
     * Utilisé par les panneaux "Statut IA" dans les deux dashboards.
     */
    getAiStatus(): Promise<{
        cnn: {
            loaded: boolean;
            model_path: string;
            input_shape: string | null;
        };
        xgboost: {
            loaded: boolean;
            model_path: string;
        };
        camera_online: boolean;
        mqtt_connected: boolean;
        last_prediction: string;
        last_confidence: number;
    }>;
    /**
     * Vérifie que le backend est en ligne (MQTT + caméra).
     * Utile pour le diagnostic de connexion dans les paramètres.
     */
    getHealth(): Promise<{
        status: string;
        mqtt: boolean;
        camera: boolean;
        esp32_stream: string;
        mqtt_broker: string;
    }>;
    /**
     * Récupère l'historique complet et déclenche le téléchargement CSV.
     * @param limit Nombre maximum d'enregistrements à exporter (défaut: 50)
     */
    exportCsv(limit?: number): Promise<void>;
}
/**
 * Erreur HTTP typée — permet de distinguer les erreurs réseau
 * des erreurs applicatives dans les blocs catch.
 */
export declare class ApiError extends Error {
    readonly statusCode: number;
    constructor(statusCode: number, message: string);
    /** Vrai si l'erreur est due à un timeout (AbortError). */
    static isTimeout(err: unknown): boolean;
    /** Vrai si l'erreur est une erreur réseau (pas de réponse). */
    static isNetworkError(err: unknown): boolean;
}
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
export declare function resolveUrls(): ResolvedUrls;
/**
 * Crée et retourne une instance d'ApiService prête à l'emploi.
 * À appeler une seule fois dans main.ts.
 */
export declare function createApiService(): ApiService;
//# sourceMappingURL=api.d.ts.map