/**
 * components/charts.ts — DED-Monitor · Graphiques Chart.js
 *
 * Encapsule toute la logique Chart.js.
 * Responsabilités :
 *  - Initialisation du graphique historique patient (histCanvas)
 *  - Initialisation du graphique temps réel médecin (docMainChart)
 *  - Mise à jour des données en temps réel (push + FIFO)
 *  - Alimentation depuis l'historique /api/history
 *  - Destruction propre lors du logout
 */
import type { StatusSnapshot, HistoryRecord } from "../types/index.js";
export declare class ChartsComponent {
    /** Graphique historique patient (histCanvas). */
    private histChart;
    /** Graphique temps réel médecin (docMainChart). */
    private docChart;
    /**
     * Initialise le graphique linéaire de l'onglet Historique patient.
     * Affiche le score de santé oculaire sur 7 jours.
     *
     * Appelé par main.ts lors de l'initialisation du dashboard patient.
     */
    initHistChart(): void;
    /**
     * Alimente le graphique historique patient depuis les données /api/history.
     * Convertit la confiance de prédiction en score de santé (0–100).
     *
     * @param records Enregistrements retournés par ApiService.getHistory()
     */
    updateHistChart(records: HistoryRecord[]): void;
    /**
     * Initialise le graphique dual-ligne du dashboard médecin.
     * Affiche température ambiante + humidité en temps réel.
     *
     * Appelé par main.ts lors de l'initialisation du dashboard médecin.
     */
    initDocChart(): void;
    /**
     * Pousse un nouveau point de données sur le graphique médecin.
     * Applique une fenêtre glissante FIFO (max DOC_CHART_MAX_POINTS points).
     *
     * Appelé par main.ts à chaque snapshot reçu (polling ou WebSocket).
     *
     * @param snapshot Snapshot complet reçu de /api/status ou du WebSocket
     */
    pushDocChartPoint(snapshot: StatusSnapshot): void;
    /**
     * Détruit toutes les instances Chart.js.
     * Appelé par main.ts lors du logout pour libérer la mémoire.
     */
    destroyAll(): void;
}
/**
 * Crée et retourne une instance de ChartsComponent.
 * À appeler une seule fois dans main.ts.
 */
export declare function createChartsComponent(): ChartsComponent;
//# sourceMappingURL=charts.d.ts.map