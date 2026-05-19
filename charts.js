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
/** Accès à window.Chart (chargé via CDN). */
function getChartLib() {
    return window.Chart ?? null;
}
// ═══════════════════════════════════════════════════════════
//  CONSTANTES
// ═══════════════════════════════════════════════════════════
/** Nombre maximum de points sur le graphique médecin (FIFO). */
const DOC_CHART_MAX_POINTS = 20;
/** Nombre de jours affichés sur le graphique historique patient. */
const HIST_CHART_DAYS = 7;
// ═══════════════════════════════════════════════════════════
//  CLASSE PRINCIPALE
// ═══════════════════════════════════════════════════════════
export class ChartsComponent {
    constructor() {
        /** Graphique historique patient (histCanvas). */
        this.histChart = null;
        /** Graphique temps réel médecin (docMainChart). */
        this.docChart = null;
    }
    // ─────────────────────────────────────────────────────────
    //  GRAPHIQUE PATIENT — Historique santé oculaire
    // ─────────────────────────────────────────────────────────
    /**
     * Initialise le graphique linéaire de l'onglet Historique patient.
     * Affiche le score de santé oculaire sur 7 jours.
     *
     * Appelé par main.ts lors de l'initialisation du dashboard patient.
     */
    initHistChart() {
        const canvas = document.getElementById("histCanvas");
        const Chart = getChartLib();
        if (!canvas || !Chart) {
            console.warn("[Charts] histCanvas ou Chart.js introuvable.");
            return;
        }
        // Détruit l'instance précédente si elle existe (re-login)
        if (this.histChart) {
            this.histChart.destroy();
            this.histChart = null;
        }
        const ctx = canvas.getContext("2d");
        if (!ctx)
            return;
        this.histChart = new Chart(ctx, {
            type: "line",
            data: {
                labels: [],
                datasets: [
                    {
                        label: "Score santé (%)",
                        data: [],
                        borderColor: "#4d8fff",
                        backgroundColor: "rgba(77,143,255,0.08)",
                        fill: true,
                        tension: 0.4,
                        pointRadius: 3,
                    },
                ],
            },
            options: {
                responsive: true,
                animation: false,
                plugins: {
                    legend: { display: false },
                },
                scales: {
                    y: {
                        min: 0,
                        max: 100,
                        grid: { color: "rgba(0,0,0,0.05)" },
                    },
                },
            },
        });
    }
    /**
     * Alimente le graphique historique patient depuis les données /api/history.
     * Convertit la confiance de prédiction en score de santé (0–100).
     *
     * @param records Enregistrements retournés par ApiService.getHistory()
     */
    updateHistChart(records) {
        if (!this.histChart || !records.length)
            return;
        const ds = this.histChart.data;
        // Prend les N derniers jours, du plus ancien au plus récent
        const slice = records.slice(-HIST_CHART_DAYS);
        ds.labels = slice.map((r) => {
            const d = new Date(r.timestamp);
            return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
        });
        ds.datasets[0].data = slice.map((r) => {
            // Score = confiance × 100 si prédiction normale, sinon inversé
            const isNormal = r.prediction.toLowerCase().includes("normal");
            return isNormal
                ? Math.round(r.confidence * 100)
                : Math.round((1 - r.confidence) * 100);
        });
        this.histChart.update();
    }
    // ─────────────────────────────────────────────────────────
    //  GRAPHIQUE MÉDECIN — Évolution temps réel
    // ─────────────────────────────────────────────────────────
    /**
     * Initialise le graphique dual-ligne du dashboard médecin.
     * Affiche température ambiante + humidité en temps réel.
     *
     * Appelé par main.ts lors de l'initialisation du dashboard médecin.
     */
    initDocChart() {
        const canvas = document.getElementById("docMainChart");
        const Chart = getChartLib();
        if (!canvas || !Chart) {
            console.warn("[Charts] docMainChart ou Chart.js introuvable.");
            return;
        }
        if (this.docChart) {
            this.docChart.destroy();
            this.docChart = null;
        }
        const ctx = canvas.getContext("2d");
        if (!ctx)
            return;
        this.docChart = new Chart(ctx, {
            type: "line",
            data: {
                labels: [],
                datasets: [
                    {
                        label: "Temp. ambiante (°C)",
                        data: [],
                        borderColor: "#ff9800",
                        tension: 0.4,
                        pointRadius: 2,
                        fill: false,
                    },
                    {
                        label: "Humidité (%)",
                        data: [],
                        borderColor: "#4d8fff",
                        tension: 0.4,
                        pointRadius: 2,
                        fill: false,
                    },
                ],
            },
            options: {
                responsive: true,
                animation: false,
                plugins: {
                    legend: {
                        labels: {
                            color: "rgba(100,140,200,0.8)",
                            font: { size: 11 },
                        },
                    },
                },
                scales: {
                    y: {
                        grid: { color: "rgba(0,0,0,0.05)" },
                    },
                },
            },
        });
    }
    /**
     * Pousse un nouveau point de données sur le graphique médecin.
     * Applique une fenêtre glissante FIFO (max DOC_CHART_MAX_POINTS points).
     *
     * Appelé par main.ts à chaque snapshot reçu (polling ou WebSocket).
     *
     * @param snapshot Snapshot complet reçu de /api/status ou du WebSocket
     */
    pushDocChartPoint(snapshot) {
        if (!this.docChart)
            return;
        const temp = snapshot.sensors.temperature;
        const humidity = snapshot.sensors.humidity;
        // N'ajoute un point que si les données sont valides
        if (temp == null || humidity == null)
            return;
        const label = new Date().toLocaleTimeString("fr-FR", {
            hour: "2-digit",
            minute: "2-digit",
        });
        const ds = this.docChart.data;
        ds.labels.push(label);
        ds.datasets[0].data.push(temp);
        ds.datasets[1].data.push(humidity);
        // Fenêtre glissante FIFO
        if (ds.labels.length > DOC_CHART_MAX_POINTS) {
            ds.labels.shift();
            ds.datasets.forEach((d) => d.data.shift());
        }
        // "none" désactive l'animation pour les mises à jour temps réel
        this.docChart.update("none");
    }
    // ─────────────────────────────────────────────────────────
    //  NETTOYAGE
    // ─────────────────────────────────────────────────────────
    /**
     * Détruit toutes les instances Chart.js.
     * Appelé par main.ts lors du logout pour libérer la mémoire.
     */
    destroyAll() {
        if (this.histChart) {
            this.histChart.destroy();
            this.histChart = null;
        }
        if (this.docChart) {
            this.docChart.destroy();
            this.docChart = null;
        }
    }
}
// ═══════════════════════════════════════════════════════════
//  FACTORY
// ═══════════════════════════════════════════════════════════
/**
 * Crée et retourne une instance de ChartsComponent.
 * À appeler une seule fois dans main.ts.
 */
export function createChartsComponent() {
    return new ChartsComponent();
}
//# sourceMappingURL=charts.js.map