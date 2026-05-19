/**
 * components/patientDash.ts — DED-Monitor · Dashboard Patient
 *
 * Responsabilités :
 *  - Initialisation de l'interface patient (noms, avatars, horloge)
 *  - Mise à jour des tuiles capteurs en temps réel
 *  - Animation de la barre de clignement
 *  - Affichage du banner IA (normal / dry / severe)
 *  - Onglet Scan (état CNN, prédiction, JSON debug)
 *  - Onglet Historique (table des mesures)
 *  - Thérapie : timer de session micro-vibrateur
 *  - Messages du médecin
 *  - Navigation entre onglets
 *  - Sauvegarde du profil patient
 */
import type { UserSession, StatusSnapshot, HistoryRecord, ClinicalMessage } from "../types/index.js";
export declare class PatientDashComponent {
    private session;
    private clockTimer;
    private sessionTimer;
    private camRetryTimer;
    private streamUrl;
    /**
     * Initialise l'interface patient avec les données de session.
     * Appelé par main.ts après le login.
     * @param session  Session utilisateur
     * @param streamUrl URL du flux vidéo MJPEG (ex: http://HOST:8000/api/video_feed)
     */
    init(session: UserSession, streamUrl: string): void;
    /**
     * Nettoie les timers lors du logout.
     */
    destroy(): void;
    /**
     * Met à jour toutes les tuiles du dashboard patient.
     * Appelé par main.ts à chaque snapshot (polling ou WebSocket).
     */
    updateFromSnapshot(snap: StatusSnapshot): void;
    /**
     * Met à jour le statut de connexion (badge LIVE / Hors ligne).
     * connected = FastAPI WebSocket is reachable.
     * snap = optional latest snapshot for hardware detail.
     */
    setConnectionStatus(connected: boolean, snap?: StatusSnapshot): void;
    /**
     * Remplit la table de l'onglet Historique.
     * Appelé par main.ts après un appel à ApiService.getHistory().
     */
    renderHistoryTable(records: HistoryRecord[]): void;
    /**
     * Affiche les messages reçus du médecin dans l'onglet Alertes.
     */
    renderDoctorMessages(messages: ClinicalMessage[]): void;
    showTab(tab: string, btn: HTMLElement | null): void;
    private _startClock;
    private _bindTherapyControls;
    private _startSession;
    private _stopSession;
    private _bindProfileSave;
    private _bindNavigation;
    private _setSensorTile;
    private _setTileValue;
    private _tempStatus;
    private _humStatus;
    private _luxStatus;
    private _eyeTempStatus;
    private _blinkStatus;
    /**
     * Gère l'affichage du flux MJPEG de la caméra ESP32.
     *
     * Stratégie :
     *  - Tente de charger le flux via img.src = streamUrl
     *  - Si onerror → affiche l'état hors-ligne + retry toutes les 8s
     *  - Si onload  → affiche le flux en direct
     *  - Le snapshot WebSocket met aussi à jour l'état via updateCameraState()
     *  - Expose window.dedCamRetry pour le bouton "Retenter" dans le HTML
     */
    private _connectCamera;
    /**
     * Met à jour l'état de la caméra depuis le snapshot WebSocket/polling.
     * Appelé par updateFromSnapshot() — si le backend signale camera_online=true
     * mais que l'image n'est pas encore chargée, force une reconnexion.
     */
    updateCameraState(cameraOnline: boolean): void;
    private _showToast;
}
export declare function createPatientDashComponent(): PatientDashComponent;
//# sourceMappingURL=patientDash.d.ts.map