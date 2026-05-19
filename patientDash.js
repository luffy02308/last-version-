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
import { predictionToBannerClass, predictionToColor } from "../types/index.js";
// ═══════════════════════════════════════════════════════════
//  HELPERS DOM
// ═══════════════════════════════════════════════════════════
function setText(id, value) {
    const el = document.getElementById(id);
    if (el)
        el.textContent = String(value ?? "");
}
function getEl(id) {
    return document.getElementById(id);
}
// ═══════════════════════════════════════════════════════════
//  CLASSE PRINCIPALE
// ═══════════════════════════════════════════════════════════
export class PatientDashComponent {
    constructor() {
        this.session = null;
        this.clockTimer = null;
        this.sessionTimer = null;
        this.camRetryTimer = null;
        this.streamUrl = "";
    }
    // ─────────────────────────────────────────────────────────
    //  INITIALISATION
    // ─────────────────────────────────────────────────────────
    /**
     * Initialise l'interface patient avec les données de session.
     * Appelé par main.ts après le login.
     * @param session  Session utilisateur
     * @param streamUrl URL du flux vidéo MJPEG (ex: http://HOST:8000/api/video_feed)
     */
    init(session, streamUrl) {
        this.session = session;
        this.streamUrl = streamUrl;
        const name = session.name || "—";
        const initials = name
            .split(" ")
            .map((w) => w[0])
            .join("")
            .toUpperCase()
            .slice(0, 2) || "AT";
        setText("patientGreetName", name);
        setText("patientName", name);
        setText("patientAvatar", initials);
        setText("pSideAvatar", initials);
        setText("pProfileName", name);
        setText("pProfileAvatar", initials);
        // Pré-remplit les champs du profil
        const nameInput = getEl("pEditName");
        const idInput = getEl("pEditId");
        if (nameInput)
            nameInput.value = name;
        if (idInput)
            idInput.value = session.id;
        this._startClock();
        this._bindNavigation();
        this._bindProfileSave();
        this._bindTherapyControls();
        this._connectCamera();
    }
    /**
     * Nettoie les timers lors du logout.
     */
    destroy() {
        if (this.clockTimer)
            clearInterval(this.clockTimer);
        if (this.sessionTimer)
            clearInterval(this.sessionTimer);
        if (this.camRetryTimer)
            clearTimeout(this.camRetryTimer);
        this.clockTimer = null;
        this.sessionTimer = null;
        this.camRetryTimer = null;
        this.session = null;
        this.streamUrl = "";
        // Reset banner to hidden state
        const banner = getEl("aiBanner");
        if (banner)
            banner.style.display = "none";
    }
    // ─────────────────────────────────────────────────────────
    //  MISE À JOUR TEMPS RÉEL
    // ─────────────────────────────────────────────────────────
    /**
     * Met à jour toutes les tuiles du dashboard patient.
     * Appelé par main.ts à chaque snapshot (polling ou WebSocket).
     */
    updateFromSnapshot(snap) {
        const { sensors, vision, prediction, status } = snap;
        // When hardware is offline, backend sends 0.0 for all sensor fields.
        // Treat 0.0 as "no data" in that case so the UI shows "--" instead of
        // misleading values like "0.0 °C / Froid".
        const mqttOk = status.mqtt_connected;
        const cameraOk = status.camera_online;
        const sTemp = mqttOk ? sensors.temperature : null;
        const sHum = mqttOk ? sensors.humidity : null;
        const sLux = mqttOk ? sensors.lux : null;
        const sEyeTemp = mqttOk ? sensors.eye_temp : null;
        const vBlink = cameraOk ? vision.blink_rate_per_minute : null;
        // ── Tuiles capteurs ──────────────────────────────────
        this._setSensorTile("sv-temp", "sc-temp", sTemp, "°C", this._tempStatus);
        this._setSensorTile("sv-hum", "sc-hum", sHum, "%", this._humStatus);
        this._setSensorTile("sv-lux", "sc-lux", sLux, " lux", this._luxStatus);
        this._setSensorTile("sv-eye", "sc-eye", sEyeTemp, "°C", this._eyeTempStatus);
        this._setSensorTile("sv-blink", "sc-blink", vBlink, "/min", this._blinkStatus);
        // Tuile état œil (texte, pas de valeur numérique)
        const eyeStateEl = getEl("sv-eye-state");
        const eyeChipEl = getEl("sc-eye-state");
        const eyeStateVal = cameraOk ? (vision.eye_state ?? "--") : "--";
        if (eyeStateEl)
            eyeStateEl.textContent = eyeStateVal;
        if (eyeChipEl)
            eyeChipEl.textContent = "";
        // ── Barre de clignement ──────────────────────────────
        const brpm = cameraOk ? (vision.blink_rate_per_minute ?? 0) : 0;
        const barEl = getEl("blinkBar");
        setText("blinkRate", cameraOk && vision.blink_rate_per_minute != null
            ? vision.blink_rate_per_minute.toFixed(1) : "--");
        if (barEl) {
            const pct = Math.min(100, (brpm / 30) * 100);
            barEl.style.width = cameraOk ? `${pct}%` : "0%";
            barEl.style.background =
                brpm < 7 ? "var(--danger)" :
                    brpm < 12 ? "var(--warn)" : "var(--ok)";
        }
        // ── Banner IA ────────────────────────────────────────
        const banner = getEl("aiBanner");
        if (banner) {
            if (prediction.label && prediction.label !== "En attente") {
                banner.style.display = "flex";
                banner.className = `ai-banner ${predictionToBannerClass(prediction.label)}`;
                setText("aiTitle", prediction.label);
                setText("aiSub", prediction.recommendation || "");
            }
            else {
                // No prediction yet — show a neutral waiting state
                banner.style.display = "flex";
                banner.className = "ai-banner normal";
                setText("aiTitle", "Analyse en attente…");
                setText("aiSub", cameraOk
                    ? "Traitement du flux caméra en cours…"
                    : "Connectez l'ESP32-CAM pour démarrer l'analyse");
            }
        }
        // ── Onglet Scan ──────────────────────────────────────
        setText("scanBlinks", cameraOk ? (vision.blink_count ?? "--") : "--");
        setText("scanBlinkRate", cameraOk && vision.blink_rate_per_minute != null
            ? `${vision.blink_rate_per_minute.toFixed(1)} /min` : "-- /min");
        setText("scanEyeState", cameraOk ? (vision.eye_state ?? "--") : "--");
        setText("camBlinkCount", cameraOk ? (vision.blink_count ?? "--") : "--");
        setText("camEyeState", cameraOk ? (vision.eye_state ?? "--") : "--");
        // CNN status
        const cnnDot = getEl("cnnDot");
        const cnnText = getEl("cnnStatusText");
        if (cnnDot && cnnText) {
            const active = cameraOk && vision.eye_state &&
                vision.eye_state !== "unknown" && vision.eye_state !== "--";
            cnnDot.style.background = active ? "#00ff88"
                : cameraOk ? "var(--warn)" : "var(--danger)";
            cnnText.textContent = active ? "CNN actif — détection en cours"
                : cameraOk ? "CNN en attente de flux…"
                    : "Caméra hors ligne — connectez l'ESP32-CAM";
        }
        // Prédiction dans l'onglet Scan
        const predResult = getEl("classificationResult");
        const predScore = getEl("classificationScore");
        if (predResult) {
            predResult.textContent = prediction.label || "--";
            predResult.style.color = predictionToColor(prediction.label || "");
        }
        if (predScore) {
            predScore.textContent = prediction.confidence != null && prediction.label !== "En attente"
                ? `${(prediction.confidence * 100).toFixed(1)}%` : "--";
        }
        // JSON debug boxes
        const jsonBox = getEl("patientJsonBox");
        const jsonBox2 = getEl("patientJsonBox2");
        if (jsonBox)
            jsonBox.textContent = JSON.stringify({ sensors, vision, prediction }, null, 2);
        if (jsonBox2)
            jsonBox2.textContent = JSON.stringify(vision, null, 2);
        // Dernière synchronisation
        if (status.last_update) {
            const d = new Date(status.last_update);
            setText("lastSync", d.toLocaleTimeString("fr-FR"));
        }
        else {
            setText("lastSync", "En attente…");
        }
        // Sync camera state with backend status
        this.updateCameraState(status.camera_online);
    }
    /**
     * Met à jour le statut de connexion (badge LIVE / Hors ligne).
     * connected = FastAPI WebSocket is reachable.
     * snap = optional latest snapshot for hardware detail.
     */
    setConnectionStatus(connected, snap) {
        const badge = getEl("pLiveBadge");
        const text = getEl("pLiveBadgeText");
        const bsEl = getEl("backendStatus");
        const dot = badge?.querySelector(".live-dot");
        if (text)
            text.textContent = connected ? "LIVE" : "Hors ligne";
        if (badge) {
            badge.style.borderColor = connected ? "rgba(16,185,129,0.4)" : "rgba(220,38,38,0.4)";
            badge.style.background = connected ? "rgba(16,185,129,0.1)" : "rgba(220,38,38,0.08)";
        }
        if (dot)
            dot.style.background = connected ? "var(--ok)" : "var(--danger)";
        if (bsEl) {
            if (!connected) {
                bsEl.textContent = "⚠️ Backend hors ligne";
            }
            else if (snap) {
                const parts = ["✅ FastAPI connecté"];
                if (snap.status.mqtt_connected)
                    parts.push("📡 MQTT OK");
                else
                    parts.push("⚠️ MQTT hors ligne");
                if (snap.status.camera_online)
                    parts.push("📷 Caméra OK");
                else
                    parts.push("⚠️ Caméra hors ligne");
                bsEl.textContent = parts.join("  |  ");
            }
            else {
                bsEl.textContent = "✅ FastAPI connecté";
            }
        }
    }
    // ─────────────────────────────────────────────────────────
    //  ONGLET HISTORIQUE
    // ─────────────────────────────────────────────────────────
    /**
     * Remplit la table de l'onglet Historique.
     * Appelé par main.ts après un appel à ApiService.getHistory().
     */
    renderHistoryTable(records) {
        const tbody = getEl("historyRows");
        const noEl = getEl("noHistory");
        if (!tbody)
            return;
        if (!records.length) {
            tbody.innerHTML = "";
            if (noEl) {
                noEl.textContent = "Aucune donnée disponible — les mesures s'accumulent dès que les capteurs sont connectés.";
                noEl.style.display = "";
            }
            // Reset stats
            setText("avgScore", "--");
            setText("dryDays", "--");
            setText("normalDays", "--");
            return;
        }
        if (noEl)
            noEl.style.display = "none";
        tbody.innerHTML = records
            .slice()
            .reverse()
            .map((r) => `
        <tr>
          <td>${r.timestamp ? new Date(r.timestamp).toLocaleString("fr-FR") : "--"}</td>
          <td>${r.temperature != null ? r.temperature.toFixed(1) + " °C" : "--"}</td>
          <td>${r.humidity != null ? r.humidity.toFixed(1) + " %" : "--"}</td>
          <td>${r.lux != null ? r.lux.toFixed(0) + " lux" : "--"}</td>
          <td>${r.eye_temp != null ? r.eye_temp.toFixed(1) + " °C" : "--"}</td>
          <td>${r.prediction || "--"}</td>
        </tr>`)
            .join("");
        // Stats — count dry vs normal
        const avgConf = records.reduce((s, r) => s + (r.confidence ?? 0), 0) / records.length;
        const dryDays = records.filter((r) => {
            const l = r.prediction.toLowerCase();
            return l.includes("dry") || l.includes("severe") || l.includes("moderate");
        }).length;
        const normalDays = records.length - dryDays;
        setText("avgScore", Math.round(avgConf * 100));
        setText("dryDays", dryDays);
        setText("normalDays", normalDays);
    }
    // ─────────────────────────────────────────────────────────
    //  MESSAGES DU MÉDECIN
    // ─────────────────────────────────────────────────────────
    /**
     * Affiche les messages reçus du médecin dans l'onglet Alertes.
     */
    renderDoctorMessages(messages) {
        const container = getEl("doctorMessages");
        if (!container)
            return;
        if (!messages.length) {
            container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">💬</div>
          <div class="empty-title">Aucun message</div>
          <div class="empty-sub">Votre médecin n'a pas encore envoyé de message</div>
        </div>`;
            return;
        }
        container.innerHTML = messages
            .map((m) => `
        <div class="msg-card">
          <div class="msg-from">Dr. ${m.from}</div>
          <div class="msg-body">${m.message}</div>
          <div class="msg-time">${m.ts ? new Date(m.ts).toLocaleString("fr-FR") : "--"}</div>
        </div>`)
            .join("");
    }
    // ─────────────────────────────────────────────────────────
    //  NAVIGATION ONGLETS
    // ─────────────────────────────────────────────────────────
    showTab(tab, btn) {
        document.querySelectorAll("#patient-app .tab-panel").forEach((p) => p.classList.remove("active"));
        document.querySelectorAll("#patient-app .nav-item").forEach((b) => b.classList.remove("active"));
        const panel = document.getElementById(`ptab-${tab}`);
        if (panel)
            panel.classList.add("active");
        if (btn)
            btn.classList.add("active");
    }
    // ─────────────────────────────────────────────────────────
    //  HORLOGE
    // ─────────────────────────────────────────────────────────
    _startClock() {
        if (this.clockTimer)
            clearInterval(this.clockTimer);
        const tick = () => {
            const now = new Date();
            const hh = String(now.getHours()).padStart(2, "0");
            const mm = String(now.getMinutes()).padStart(2, "0");
            setText("pTime", `${hh}:${mm}`);
        };
        tick();
        this.clockTimer = setInterval(tick, 10000);
    }
    // ─────────────────────────────────────────────────────────
    //  THÉRAPIE — Timer de session micro-vibrateur
    // ─────────────────────────────────────────────────────────
    _bindTherapyControls() {
        // Les boutons de session sont câblés via window.startSession / stopSession
        // pour rester compatibles avec les onclick HTML existants.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const w = window;
        w.startSession = (minutes) => this._startSession(minutes);
        w.stopSession = () => this._stopSession();
        w.toggleMotor = (on) => {
            this._showToast(on ? "Micro-vibrateur activé" : "Micro-vibrateur désactivé");
        };
    }
    _startSession(minutes) {
        if (this.sessionTimer)
            clearInterval(this.sessionTimer);
        const timerEl = getEl("sessionTimer");
        const stopBtn = getEl("stopSessionBtn");
        const displayEl = getEl("timerDisplay");
        if (timerEl)
            timerEl.style.display = "";
        if (stopBtn)
            stopBtn.style.display = "";
        ["sessBtn3", "sessBtn5", "sessBtn10"].forEach((id) => getEl(id)?.classList.remove("active-session"));
        getEl(`sessBtn${minutes}`)?.classList.add("active-session");
        let secs = minutes * 60;
        const update = () => {
            const m = String(Math.floor(secs / 60)).padStart(2, "0");
            const s = String(secs % 60).padStart(2, "0");
            if (displayEl)
                displayEl.textContent = `${m}:${s}`;
            if (secs-- <= 0) {
                if (this.sessionTimer)
                    clearInterval(this.sessionTimer);
                this._stopSession();
            }
        };
        update();
        this.sessionTimer = setInterval(update, 1000);
    }
    _stopSession() {
        if (this.sessionTimer) {
            clearInterval(this.sessionTimer);
            this.sessionTimer = null;
        }
        const timerEl = getEl("sessionTimer");
        const stopBtn = getEl("stopSessionBtn");
        if (timerEl)
            timerEl.style.display = "none";
        if (stopBtn)
            stopBtn.style.display = "none";
        ["sessBtn3", "sessBtn5", "sessBtn10"].forEach((id) => getEl(id)?.classList.remove("active-session"));
    }
    // ─────────────────────────────────────────────────────────
    //  PROFIL
    // ─────────────────────────────────────────────────────────
    _bindProfileSave() {
        getEl("pSaveProfileBtn")?.addEventListener("click", () => {
            const nameInput = getEl("pEditName");
            const newName = nameInput?.value.trim() || this.session?.name || "";
            if (this.session) {
                this.session.name = newName;
                try {
                    localStorage.setItem("ded_user", JSON.stringify(this.session));
                }
                catch { /* ignore */ }
            }
            setText("patientName", newName);
            setText("patientGreetName", newName);
            this._showToast("Profil enregistré ✓");
        });
    }
    // ─────────────────────────────────────────────────────────
    //  NAVIGATION — câblage des boutons sidebar
    // ─────────────────────────────────────────────────────────
    _bindNavigation() {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const w = window;
        w.pShowTab = (tab, btn) => this.showTab(tab, btn);
    }
    // ─────────────────────────────────────────────────────────
    //  TUILES CAPTEURS — helpers
    // ─────────────────────────────────────────────────────────
    _setSensorTile(valId, chipId, value, unit, statusFn) {
        const valEl = getEl(valId);
        const chipEl = getEl(chipId);
        if (!valEl)
            return;
        if (value == null || Number.isNaN(Number(value))) {
            this._setTileValue(valEl, "--", unit);
            if (chipEl) {
                chipEl.textContent = "—";
                chipEl.className = "s-chip chip-warn";
            }
            return;
        }
        const num = parseFloat(String(value)).toFixed(1);
        this._setTileValue(valEl, num, unit);
        if (chipEl) {
            const { label, cls } = statusFn(parseFloat(String(value)));
            chipEl.textContent = label;
            chipEl.className = `s-chip ${cls}`;
        }
    }
    _setTileValue(valEl, text, unit) {
        let unitEl = valEl.querySelector(".s-unit");
        let textNode = Array.from(valEl.childNodes).find((n) => n.nodeType === Node.TEXT_NODE);
        if (!textNode) {
            textNode = document.createTextNode("");
            valEl.insertBefore(textNode, valEl.firstChild);
        }
        textNode.textContent = text;
        if (!unitEl) {
            unitEl = document.createElement("span");
            unitEl.className = "s-unit";
            valEl.appendChild(unitEl);
        }
        unitEl.textContent = unit ? ` ${unit}` : "";
    }
    // ─────────────────────────────────────────────────────────
    //  FONCTIONS DE STATUT CAPTEURS
    // ─────────────────────────────────────────────────────────
    _tempStatus(v) {
        return v < 18 ? { label: "Froid", cls: "chip-warn" }
            : v > 26 ? { label: "Chaud", cls: "chip-warn" }
                : { label: "Normal", cls: "chip-ok" };
    }
    _humStatus(v) {
        return v < 30 ? { label: "Sec", cls: "chip-danger" }
            : v > 60 ? { label: "Humide", cls: "chip-warn" }
                : { label: "Normal", cls: "chip-ok" };
    }
    _luxStatus(v) {
        return v < 100 ? { label: "Sombre", cls: "chip-warn" }
            : v > 1000 ? { label: "Intense", cls: "chip-warn" }
                : { label: "Normal", cls: "chip-ok" };
    }
    _eyeTempStatus(v) {
        return v < 33 ? { label: "Froid", cls: "chip-warn" }
            : v > 36 ? { label: "Élevée", cls: "chip-warn" }
                : { label: "Normal", cls: "chip-ok" };
    }
    _blinkStatus(v) {
        return v < 7 ? { label: "Critique", cls: "chip-danger" }
            : v < 12 ? { label: "Bas", cls: "chip-warn" }
                : { label: "Normal", cls: "chip-ok" };
    }
    // ─────────────────────────────────────────────────────────
    //  CAMÉRA ESP32 — flux MJPEG via proxy backend
    // ─────────────────────────────────────────────────────────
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
    _connectCamera() {
        const img = getEl("camStream");
        const offline = getEl("camOffline");
        const overlay = getEl("camOverlay");
        const status = getEl("camStatus");
        const dot = getEl("camDot");
        if (!img || !this.streamUrl)
            return;
        const setOnline = () => {
            img.style.display = "block";
            if (offline)
                offline.style.display = "none";
            if (overlay)
                overlay.style.display = "flex";
            if (status)
                status.textContent = "LIVE";
            if (dot) {
                dot.style.background = "#00ff88";
                dot.style.animationPlayState = "running";
            }
            // Cancel any pending retry
            if (this.camRetryTimer) {
                clearTimeout(this.camRetryTimer);
                this.camRetryTimer = null;
            }
        };
        const setOffline = () => {
            img.style.display = "none";
            if (offline)
                offline.style.display = "flex";
            if (overlay)
                overlay.style.display = "none";
            if (status)
                status.textContent = "Hors ligne";
            if (dot)
                dot.style.background = "#ff3b30";
        };
        const connect = () => {
            // Clear any existing retry timer
            if (this.camRetryTimer) {
                clearTimeout(this.camRetryTimer);
                this.camRetryTimer = null;
            }
            // Show "connecting" state
            if (status)
                status.textContent = "Connexion…";
            if (dot)
                dot.style.background = "#ff9800";
            // Set the stream URL with cache-buster
            img.src = `${this.streamUrl}?t=${Date.now()}`;
            img.onload = () => setOnline();
            img.onerror = () => {
                setOffline();
                // Retry every 8 seconds
                this.camRetryTimer = setTimeout(connect, 8000);
            };
        };
        // Expose manual retry for the HTML button: onclick="window.dedCamRetry()"
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        window.dedCamRetry = () => {
            if (status)
                status.textContent = "Reconnexion…";
            if (dot)
                dot.style.background = "#ff9800";
            connect();
        };
        // Start connecting
        connect();
    }
    /**
     * Met à jour l'état de la caméra depuis le snapshot WebSocket/polling.
     * Appelé par updateFromSnapshot() — si le backend signale camera_online=true
     * mais que l'image n'est pas encore chargée, force une reconnexion.
     */
    updateCameraState(cameraOnline) {
        const img = getEl("camStream");
        if (!img)
            return;
        const isDisplayed = img.style.display === "block" && img.src.includes("video_feed");
        if (cameraOnline && !isDisplayed) {
            // Backend says camera is online but we're not showing it — reconnect
            const dot = getEl("camDot");
            const status = getEl("camStatus");
            if (dot)
                dot.style.background = "#ff9800";
            if (status)
                status.textContent = "Connexion…";
            if (this.camRetryTimer) {
                clearTimeout(this.camRetryTimer);
                this.camRetryTimer = null;
            }
            // Small delay to avoid hammering
            this.camRetryTimer = setTimeout(() => {
                img.src = `${this.streamUrl}?t=${Date.now()}`;
            }, 500);
        }
    }
    // ─────────────────────────────────────────────────────────
    //  TOAST
    // ─────────────────────────────────────────────────────────
    _showToast(msg, duration = 2500) {
        const t = getEl("toast");
        if (!t)
            return;
        t.textContent = msg;
        t.classList.add("show");
        setTimeout(() => t.classList.remove("show"), duration);
    }
}
// ═══════════════════════════════════════════════════════════
//  FACTORY
// ═══════════════════════════════════════════════════════════
export function createPatientDashComponent() {
    return new PatientDashComponent();
}
//# sourceMappingURL=patientDash.js.map