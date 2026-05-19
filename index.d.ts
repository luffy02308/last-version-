/**
 * types/index.ts — DED-Monitor · Contrat de données TypeScript
 *
 * Ce fichier est la source de vérité pour TOUTES les structures de données
 * échangées entre le frontend et le backend FastAPI.
 *
 * Si un champ change côté backend, le compilateur TS signalera immédiatement
 * tous les endroits du code qui doivent être mis à jour.
 */
/**
 * Objet window.CONFIG injecté dynamiquement par /Config.js
 */
export interface RuntimeConfig {
    BACKEND_HOST: string;
    BACKEND_PORT: string;
}
/**
 * URLs résolues au démarrage de l'application.
 */
export interface ResolvedUrls {
    apiBase: string;
    wsUrl: string;
    streamUrl: string;
}
/** Rôle de l'utilisateur connecté. */
export type UserRole = "patient" | "doctor";
/**
 * Session utilisateur stockée dans localStorage.
 * Pas d'authentification JWT côté web backend — juste un profil local.
 */
export interface UserSession {
    name: string;
    id: string;
    role: UserRole;
}
/**
 * Profil étendu du patient (stocké localement).
 */
export interface PatientProfile extends UserSession {
    age?: number;
    gender?: string;
    phone?: string;
    treatingDoctor?: string;
}
/**
 * Profil étendu du médecin (stocké localement).
 */
export interface DoctorProfile extends UserSession {
    email?: string;
    age?: number;
    gender?: string;
    specialty?: string;
    hospital?: string;
}
/**
 * Lectures brutes des capteurs hardware.
 *
 * Sources :
 *  - DHT22  → temperature, humidity
 *  - BH1750 → lux
 *  - MLX90614 → eye_temp
 */
export interface SensorData {
    temperature: number;
    humidity: number;
    lux: number;
    eye_temp: number;
}
/** État de l'œil détecté par le modèle CNN. */
export type EyeState = "open" | "closed" | "unknown" | "--";
/**
 * Résultats de l'analyse visuelle en temps réel.
 * Produit par vision_processor.py (MediaPipe + CNN + compteur de clignements).
 *
 * Champs exacts retournés par state.py → _build_snapshot_dict() :
 *   eye_state, eye_confidence, blink_count, blink_rate_per_minute, ear
 */
export interface VisionData {
    eye_state: EyeState;
    blink_count: number;
    blink_rate_per_minute: number;
    eye_confidence: number | null;
    ear: number;
}
/** Étiquette de condition DED retournée par le modèle XGBoost. */
export type DedConditionLabel = "Normal Eye" | "Moderately Dry Eye" | "Severely Dry Eye" | "En attente" | string;
/**
 * Résultat de la prédiction XGBoost.
 * Produit par vision_processor.py après chaque analyse.
 */
export interface PredictionData {
    label: DedConditionLabel;
    confidence: number;
    recommendation: string;
}
/**
 * État de santé du système embarqué.
 */
export interface SystemStatus {
    camera_online: boolean;
    mqtt_connected: boolean;
    last_update: string;
}
/**
 * Réponse complète de GET /api/status et des messages WebSocket.
 *
 * C'est la structure centrale de l'application :
 * tous les composants UI sont mis à jour à partir de ce snapshot.
 */
export interface StatusSnapshot {
    sensors: SensorData;
    vision: VisionData;
    prediction: PredictionData;
    status: SystemStatus;
}
/**
 * Un enregistrement dans le buffer d'historique en mémoire.
 * Produit par /api/status à chaque nouvelle mesure.
 */
export interface HistoryRecord {
    timestamp: string;
    temperature: number;
    humidity: number;
    lux: number;
    eye_temp: number;
    blink_rate: number;
    blink_count: number;
    prediction: DedConditionLabel;
    confidence: number;
}
/**
 * Message clinique envoyé par un médecin à un patient.
 */
export interface ClinicalMessage {
    patient_id: string;
    message: string;
    from: string;
    ts: string;
}
/** Niveau de sévérité DED diagnostiqué. */
export type PatientSeverity = "Légère" | "Modérée" | "Sévère";
/**
 * Fiche patient gérée localement par le médecin.
 * Stockée dans localStorage (pas de persistance backend pour l'instant).
 */
export interface PatientRecord {
    name: string;
    code: string;
    age: string;
    gender: string;
    email: string;
    severity: PatientSeverity;
    notes: string;
    createdAt: string;
}
/**
 * Message de heartbeat envoyé par le backend toutes les 25s
 * si aucune donnée n'est disponible.
 */
export interface WsPingMessage {
    type: "ping";
}
/**
 * Union discriminée de tous les messages WebSocket possibles.
 */
export type WsMessage = StatusSnapshot | WsPingMessage;
/** Vérifie si un message WS est un ping (heartbeat). */
export declare function isWsPing(msg: WsMessage): msg is WsPingMessage;
/** Vérifie si un message WS est un snapshot de données. */
export declare function isStatusSnapshot(msg: WsMessage): msg is StatusSnapshot;
/** Classe CSS du banner IA selon le label de prédiction. */
export type AiBannerClass = "normal" | "dry" | "severe";
export declare function predictionToBannerClass(label: DedConditionLabel): AiBannerClass;
/** Couleur CSS hex selon le label de prédiction. */
export declare function predictionToColor(label: DedConditionLabel): string;
//# sourceMappingURL=index.d.ts.map