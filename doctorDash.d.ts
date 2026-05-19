/**
 * components/doctorDash.ts — DED-Monitor · Dashboard Médecin
 *
 * Responsabilités :
 *  - Initialisation de l'interface médecin (noms, avatars, horloge)
 *  - Mise à jour des tuiles capteurs (vue d'ensemble)
 *  - Gestion de la liste des patients (localStorage)
 *  - Modal d'ajout de patient
 *  - Modal de détail patient (avec données temps réel)
 *  - Envoi de messages cliniques via ApiService
 *  - Onglet Historique (table + filtre par patient)
 *  - Export CSV
 *  - Navigation entre onglets
 *  - Sauvegarde du profil médecin
 */
import type { UserSession, StatusSnapshot, HistoryRecord, ClinicalMessage } from "../types/index.js";
export interface DoctorDashCallbacks {
    /** Envoie un message clinique via ApiService. */
    sendMessage: (payload: ClinicalMessage) => Promise<void>;
    /** Exporte l'historique en CSV via ApiService. */
    exportCsv: () => Promise<void>;
}
export declare class DoctorDashComponent {
    private session;
    private callbacks;
    private clockTimer;
    /** Liste des patients gérée localement. */
    private patients;
    /** Dernier snapshot reçu (pour le modal de détail patient). */
    private lastSnapshot;
    /** Patient actuellement affiché dans le modal de détail. */
    private _currentDetailPatient;
    constructor(callbacks: DoctorDashCallbacks);
    /**
     * Initialise l'interface médecin.
     * Appelé par main.ts après le login.
     */
    init(session: UserSession): void;
    /**
     * Nettoie les timers lors du logout.
     */
    destroy(): void;
    /**
     * Met à jour les tuiles capteurs du dashboard médecin.
     * Appelé par main.ts à chaque snapshot.
     */
    updateFromSnapshot(snap: StatusSnapshot): void;
    /**
     * Ajoute un patient depuis le formulaire du modal.
     * Exposé sur window pour les onclick HTML.
     */
    addPatient(): void;
    /**
     * Affiche le modal de détail d'un patient avec ses données temps réel.
     */
    showPatientDetail(idx: number): void;
    /**
     * Rend la liste des patients dans le dashboard médecin.
     * Met aussi à jour les KPIs et les selects de messagerie/rapports.
     */
    renderPatientList(): void;
    /**
     * Remplit la table d'historique du dashboard médecin.
     */
    renderHistoryTable(records: HistoryRecord[]): void;
    showTab(tab: string, btn: HTMLElement | null): void;
    private _startClock;
    private _bindNavigation;
    private _bindModals;
    private _bindMessaging;
    private _bindExport;
    private _bindProfileSave;
    private _bindJsonClear;
    private _loadPatients;
    private _savePatients;
    private _populatePatientSelects;
    private _setDocSensorTile;
    private _setTileValue;
    private _tempStatus;
    private _humStatus;
    private _luxStatus;
    private _eyeTempStatus;
    private _openModal;
    private _closeModal;
    private _showToast;
}
export declare function createDoctorDashComponent(callbacks: DoctorDashCallbacks): DoctorDashComponent;
//# sourceMappingURL=doctorDash.d.ts.map