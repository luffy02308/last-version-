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
function getInput(id) {
    return (getEl(id)?.value ?? "").trim();
}
// ═══════════════════════════════════════════════════════════
//  CONSTANTES
// ═══════════════════════════════════════════════════════════
const PATIENTS_KEY = "ded_patients";
// ═══════════════════════════════════════════════════════════
//  CLASSE PRINCIPALE
// ═══════════════════════════════════════════════════════════
export class DoctorDashComponent {
    constructor(callbacks) {
        this.session = null;
        this.clockTimer = null;
        /** Liste des patients gérée localement. */
        this.patients = [];
        /** Dernier snapshot reçu (pour le modal de détail patient). */
        this.lastSnapshot = null;
        /** Patient actuellement affiché dans le modal de détail. */
        this._currentDetailPatient = null;
        this.callbacks = callbacks;
        this._loadPatients();
    }
    // ─────────────────────────────────────────────────────────
    //  INITIALISATION
    // ─────────────────────────────────────────────────────────
    /**
     * Initialise l'interface médecin.
     * Appelé par main.ts après le login.
     */
    init(session) {
        this.session = session;
        const name = session.name || "Médecin";
        const initials = name
            .split(" ")
            .map((w) => w[0])
            .join("")
            .toUpperCase()
            .slice(0, 2) || "DR";
        setText("doctorName", name);
        setText("doctorGreeting", name.split(" ")[0]);
        setText("doctorAvatar", initials);
        setText("dSideAvatar", initials);
        setText("dProfileName", initials);
        setText("dProfileAvatar", initials);
        // Pré-remplit les champs du profil
        const nameInput = getEl("dEditName");
        if (nameInput)
            nameInput.value = name;
        this._startClock();
        this._bindNavigation();
        this._bindModals();
        this._bindMessaging();
        this._bindExport();
        this._bindProfileSave();
        this._bindJsonClear();
        this.renderPatientList();
    }
    /**
     * Nettoie les timers lors du logout.
     */
    destroy() {
        if (this.clockTimer)
            clearInterval(this.clockTimer);
        this.clockTimer = null;
        this.session = null;
    }
    // ─────────────────────────────────────────────────────────
    //  MISE À JOUR TEMPS RÉEL
    // ─────────────────────────────────────────────────────────
    /**
     * Met à jour les tuiles capteurs du dashboard médecin.
     * Appelé par main.ts à chaque snapshot.
     */
    updateFromSnapshot(snap) {
        this.lastSnapshot = snap;
        const { sensors, prediction, status } = snap;
        const mqttOk = status.mqtt_connected;
        const cameraOk = status.camera_online;
        // Tuiles capteurs — show "--" when hardware is offline
        this._setDocSensorTile("doc-sv-temp", "doc-sc-temp", mqttOk ? sensors.temperature : null, "°C", this._tempStatus);
        this._setDocSensorTile("doc-sv-hum", "doc-sc-hum", mqttOk ? sensors.humidity : null, "%", this._humStatus);
        this._setDocSensorTile("doc-sv-lux", "doc-sc-lux", mqttOk ? sensors.lux : null, " lux", this._luxStatus);
        this._setDocSensorTile("doc-sv-eye", "doc-sc-eye", mqttOk ? sensors.eye_temp : null, "°C", this._eyeTempStatus);
        // Badge LIVE — true only when FastAPI is reachable (we got a snapshot)
        // mqtt_connected reflects broker, camera_online reflects ESP32-CAM
        const dLiveBadge = getEl("dLiveBadge");
        const dLiveText = getEl("dLiveBadgeText");
        const dLiveDot = dLiveBadge?.querySelector(".live-dot");
        // Backend is reachable if we received this snapshot at all
        if (dLiveText)
            dLiveText.textContent = "LIVE";
        if (dLiveBadge) {
            dLiveBadge.style.borderColor = "rgba(16,185,129,0.4)";
            dLiveBadge.style.background = "rgba(16,185,129,0.1)";
        }
        if (dLiveDot)
            dLiveDot.style.background = "var(--ok)";
        // Statut backend + hardware
        const bsEl = getEl("docBackendStatus");
        if (bsEl) {
            const parts = ["✅ FastAPI connecté"];
            if (mqttOk)
                parts.push("📡 MQTT OK");
            else
                parts.push("⚠️ MQTT hors ligne");
            if (cameraOk)
                parts.push("📷 Caméra OK");
            else
                parts.push("⚠️ Caméra hors ligne");
            bsEl.textContent = parts.join("  |  ");
        }
        // AI status panels in doctor dashboard
        const docLastPred = getEl("docLastPred");
        if (docLastPred && prediction.label && prediction.label !== "En attente") {
            docLastPred.textContent = `${prediction.label} (${(prediction.confidence * 100).toFixed(0)}%)`;
        }
        // JSON debug box
        setText("doctorJsonBox", JSON.stringify(snap, null, 2));
    }
    // ─────────────────────────────────────────────────────────
    //  GESTION DES PATIENTS
    // ─────────────────────────────────────────────────────────
    /**
     * Ajoute un patient depuis le formulaire du modal.
     * Exposé sur window pour les onclick HTML.
     */
    addPatient() {
        const name = getInput("apName");
        const code = getInput("apCode");
        const age = getInput("apAge");
        const gender = getEl("apGender")?.value || "—";
        const email = getInput("apEmail");
        const severity = (getEl("apSeverity")?.value || "Légère");
        const notes = getInput("apNotes");
        if (!name || !code) {
            this._showToast("Nom et code patient requis.");
            return;
        }
        const record = {
            name, code, age, gender, email, severity, notes,
            createdAt: new Date().toISOString(),
        };
        this.patients.push(record);
        this._savePatients();
        this.renderPatientList();
        this._closeModal("addPatientModal");
        this._showToast("Patient ajouté ✓");
    }
    /**
     * Affiche le modal de détail d'un patient avec ses données temps réel.
     */
    showPatientDetail(idx) {
        const p = this.patients[idx];
        if (!p)
            return;
        this._currentDetailPatient = p;
        const snap = this.lastSnapshot;
        const s = snap?.sensors ?? {};
        const v = snap?.vision ?? {};
        const pr = snap?.prediction ?? {};
        setText("detailPatientName", p.name);
        const body = getEl("patientDetailBody");
        if (body) {
            body.innerHTML = `
        <div class="grid-2" style="margin-bottom:12px;">
          <div class="dkpi"><div class="dkpi-label">Code</div><div class="dkpi-val">${p.code}</div></div>
          <div class="dkpi"><div class="dkpi-label">Sévérité</div><div class="dkpi-val">${p.severity}</div></div>
          <div class="dkpi"><div class="dkpi-label">Temp. ambiante</div><div class="dkpi-val">${s.temperature != null ? s.temperature.toFixed(1) + "°C" : "--"}</div></div>
          <div class="dkpi"><div class="dkpi-label">Humidité</div><div class="dkpi-val">${s.humidity != null ? s.humidity.toFixed(1) + "%" : "--"}</div></div>
          <div class="dkpi"><div class="dkpi-label">Luminosité</div><div class="dkpi-val">${s.lux != null ? s.lux.toFixed(0) + " lux" : "--"}</div></div>
          <div class="dkpi"><div class="dkpi-label">Temp. oculaire</div><div class="dkpi-val">${s.eye_temp != null ? s.eye_temp.toFixed(1) + "°C" : "--"}</div></div>
          <div class="dkpi"><div class="dkpi-label">Clignements/min</div><div class="dkpi-val">${v.blink_rate_per_minute ?? "--"}</div></div>
          <div class="dkpi"><div class="dkpi-label">Prédiction DED</div><div class="dkpi-val" style="font-size:13px;">${pr.label || "--"}</div></div>
        </div>
        <div style="font-size:12px;color:var(--text2);margin-top:8px;">${p.notes || "Aucune note."}</div>`;
        }
        this._openModal("patientDetailModal");
    }
    /**
     * Rend la liste des patients dans le dashboard médecin.
     * Met aussi à jour les KPIs et les selects de messagerie/rapports.
     */
    renderPatientList() {
        const container = getEl("patientListCard");
        const countLabel = getEl("patientCountLabel");
        setText("totalPatients", this.patients.length);
        setText("criticalCount", this.patients.filter((p) => p.severity === "Sévère").length);
        setText("stableCount", this.patients.filter((p) => p.severity === "Légère").length);
        if (countLabel)
            countLabel.textContent = `${this.patients.length} patient(s) enregistré(s)`;
        if (!container)
            return;
        if (!this.patients.length) {
            container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">👁</div>
          <div class="empty-title">Aucun patient enregistré</div>
          <div class="empty-sub">Utilisez le bouton <b>+ Ajouter</b> pour commencer.</div>
        </div>`;
            this._populatePatientSelects();
            return;
        }
        const badgeCls = {
            "Légère": "badge-normal",
            "Modérée": "badge-dry",
            "Sévère": "badge-severe",
        };
        const avCls = {
            "Légère": "av-green",
            "Modérée": "av-yellow",
            "Sévère": "av-red",
        };
        container.innerHTML = this.patients
            .map((p, i) => `
        <div class="patient-item" onclick="window._dedShowPatient(${i})">
          <div class="patient-avatar ${avCls[p.severity] || "av-green"}">${(p.name[0] || "?").toUpperCase()}</div>
          <div style="flex:1;">
            <div class="p-name">${p.name}</div>
            <div class="p-meta">${p.code} · Âge: ${p.age || "—"} · ${p.gender}</div>
          </div>
          <div class="p-badge ${badgeCls[p.severity] || "badge-normal"}">${p.severity}</div>
        </div>`)
            .join("");
        this._populatePatientSelects();
    }
    // ─────────────────────────────────────────────────────────
    //  HISTORIQUE MÉDECIN
    // ─────────────────────────────────────────────────────────
    /**
     * Remplit la table d'historique du dashboard médecin.
     */
    renderHistoryTable(records) {
        const tbody = getEl("docHistoryBody");
        const noEl = getEl("noDocHistory");
        if (!tbody)
            return;
        if (!records.length) {
            tbody.innerHTML = "";
            if (noEl) {
                noEl.textContent = "Aucune donnée disponible — les mesures s'accumulent dès que les capteurs sont connectés.";
                noEl.style.display = "";
            }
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
          <td>—</td>
          <td>${r.temperature != null ? r.temperature.toFixed(1) + " °C" : "--"}</td>
          <td>${r.humidity != null ? r.humidity.toFixed(1) + " %" : "--"}</td>
          <td>${r.lux != null ? r.lux.toFixed(0) + " lux" : "--"}</td>
          <td>${r.eye_temp != null ? r.eye_temp.toFixed(1) + " °C" : "--"}</td>
          <td>${r.prediction || "--"}</td>
        </tr>`)
            .join("");
    }
    // ─────────────────────────────────────────────────────────
    //  NAVIGATION ONGLETS
    // ─────────────────────────────────────────────────────────
    showTab(tab, btn) {
        document.querySelectorAll("#doctor-app .tab-panel").forEach((p) => p.classList.remove("active"));
        document.querySelectorAll("#doctor-app .nav-item").forEach((b) => b.classList.remove("active"));
        const panel = document.getElementById(`dtab-${tab}`);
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
            setText("dTime", `${hh}:${mm}`);
        };
        tick();
        this.clockTimer = setInterval(tick, 10000);
    }
    // ─────────────────────────────────────────────────────────
    //  CÂBLAGE DES ÉVÉNEMENTS
    // ─────────────────────────────────────────────────────────
    _bindNavigation() {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const w = window;
        w.dShowTab = (tab, btn) => this.showTab(tab, btn);
        w._dedShowPatient = (idx) => this.showPatientDetail(idx);
        w.addPatient = () => this.addPatient();
    }
    _bindModals() {
        getEl("closePatientDetailModal")?.addEventListener("click", () => this._closeModal("patientDetailModal"));
        getEl("closeAddPatientModal")?.addEventListener("click", () => this._closeModal("addPatientModal"));
        getEl("docAddPatientBtn")?.addEventListener("click", () => this._openModal("addPatientModal"));
        getEl("addPatientSubmitBtn")?.addEventListener("click", () => this.addPatient());
        // Quick-send from patient detail modal
        getEl("quickSendMsgBtn")?.addEventListener("click", async () => {
            const txt = getEl("quickMsgText");
            const p = this._currentDetailPatient;
            if (!p || !txt?.value.trim()) {
                this._showToast("Écrivez un message avant d'envoyer.");
                return;
            }
            const payload = {
                patient_id: p.code,
                message: txt.value.trim(),
                from: this.session?.name || "Médecin",
                ts: new Date().toISOString(),
            };
            try {
                await this.callbacks.sendMessage(payload);
                txt.value = "";
                this._showToast("Message envoyé ✓");
            }
            catch {
                this._showToast("Erreur réseau — message non envoyé.");
            }
        });
    }
    _bindMessaging() {
        getEl("docSendMsgBtn")?.addEventListener("click", async () => {
            const sel = getEl("msgPatientSelect");
            const txt = getEl("docMessage");
            if (!sel?.value || !txt?.value.trim()) {
                this._showToast("Sélectionnez un patient et écrivez un message.");
                return;
            }
            const payload = {
                patient_id: sel.value,
                message: txt.value.trim(),
                from: this.session?.name || "Médecin",
                ts: new Date().toISOString(),
            };
            try {
                await this.callbacks.sendMessage(payload);
                txt.value = "";
                this._showToast("Message envoyé ✓");
            }
            catch {
                this._showToast("Erreur réseau — message non envoyé.");
            }
        });
    }
    _bindExport() {
        const exportHandler = async () => {
            try {
                await this.callbacks.exportCsv();
            }
            catch {
                this._showToast("Impossible d'exporter.");
            }
        };
        getEl("docExportCsvBtn")?.addEventListener("click", exportHandler);
        getEl("exportDataBtn")?.addEventListener("click", exportHandler);
        // Boutons de rapports (stubs — génération PDF non implémentée)
        ["weeklyReportBtn", "monthlyReportBtn", "clinicalReportBtn"].forEach((id) => {
            getEl(id)?.addEventListener("click", () => this._showToast("Génération PDF — fonctionnalité à venir."));
        });
    }
    _bindProfileSave() {
        getEl("docSaveProfileBtn")?.addEventListener("click", () => {
            const nameInput = getEl("dEditName");
            const newName = nameInput?.value.trim() || this.session?.name || "";
            if (this.session) {
                this.session.name = newName;
                try {
                    localStorage.setItem("ded_user", JSON.stringify(this.session));
                }
                catch { /* ignore */ }
            }
            setText("doctorName", newName);
            setText("doctorGreeting", newName.split(" ")[0]);
            this._showToast("Profil enregistré ✓");
        });
    }
    _bindJsonClear() {
        getEl("docClearJsonBtn")?.addEventListener("click", () => {
            setText("doctorJsonBox", "{}");
        });
    }
    // ─────────────────────────────────────────────────────────
    //  PERSISTANCE PATIENTS
    // ─────────────────────────────────────────────────────────
    _loadPatients() {
        try {
            const raw = localStorage.getItem(PATIENTS_KEY);
            this.patients = raw ? JSON.parse(raw) : [];
        }
        catch {
            this.patients = [];
        }
    }
    _savePatients() {
        try {
            localStorage.setItem(PATIENTS_KEY, JSON.stringify(this.patients));
        }
        catch { /* ignore */ }
    }
    _populatePatientSelects() {
        const selectIds = ["msgPatientSelect", "reportPatientSelect", "histPatientFilter"];
        selectIds.forEach((sid) => {
            const sel = getEl(sid);
            if (!sel)
                return;
            const defaultText = sel.options[0]?.text || "";
            sel.innerHTML =
                `<option value="">${defaultText}</option>` +
                    this.patients
                        .map((p) => `<option value="${p.code}">${p.name}</option>`)
                        .join("");
        });
    }
    // ─────────────────────────────────────────────────────────
    //  TUILES CAPTEURS MÉDECIN
    // ─────────────────────────────────────────────────────────
    _setDocSensorTile(valId, chipId, value, unit, statusFn) {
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
    _tempStatus(v) { return v < 18 ? { label: "Froid", cls: "chip-warn" } : v > 26 ? { label: "Chaud", cls: "chip-warn" } : { label: "Normal", cls: "chip-ok" }; }
    _humStatus(v) { return v < 30 ? { label: "Sec", cls: "chip-danger" } : v > 60 ? { label: "Humide", cls: "chip-warn" } : { label: "Normal", cls: "chip-ok" }; }
    _luxStatus(v) { return v < 100 ? { label: "Sombre", cls: "chip-warn" } : v > 1000 ? { label: "Intense", cls: "chip-warn" } : { label: "Normal", cls: "chip-ok" }; }
    _eyeTempStatus(v) { return v < 33 ? { label: "Froid", cls: "chip-warn" } : v > 36 ? { label: "Élevée", cls: "chip-warn" } : { label: "Normal", cls: "chip-ok" }; }
    // ─────────────────────────────────────────────────────────
    //  MODALS
    // ─────────────────────────────────────────────────────────
    _openModal(id) {
        getEl(id)?.classList.add("visible");
    }
    _closeModal(id) {
        getEl(id)?.classList.remove("visible");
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
export function createDoctorDashComponent(callbacks) {
    return new DoctorDashComponent(callbacks);
}
//# sourceMappingURL=doctorDash.js.map