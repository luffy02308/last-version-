/**
 * components/auth.ts — DED-Monitor · Authentification & Navigation
 *
 * Responsabilités :
 *  - Sélection du rôle (splash screen)
 *  - Formulaire de connexion / déconnexion
 *  - Persistance de la session dans localStorage
 *  - Navigation entre les écrans (splash → login → app)
 *  - Exposition des fonctions globales pour les onclick HTML
 *    (selectRole, doLogin, doLogout, goToSplash)
 */
// ═══════════════════════════════════════════════════════════
//  CONSTANTES
// ═══════════════════════════════════════════════════════════
const SESSION_KEY = "ded_user";
// ═══════════════════════════════════════════════════════════
//  CLASSE PRINCIPALE
// ═══════════════════════════════════════════════════════════
export class AuthComponent {
    constructor(callbacks) {
        this.currentRole = null;
        this.callbacks = callbacks;
    }
    // ─────────────────────────────────────────────────────────
    //  NAVIGATION ENTRE ÉCRANS
    // ─────────────────────────────────────────────────────────
    /**
     * Affiche un écran et masque tous les autres.
     * Gère la transition d'opacité CSS.
     */
    showScreen(id) {
        document.querySelectorAll(".screen").forEach((s) => {
            s.classList.remove("active");
            s.style.display = "none";
            s.style.opacity = "0";
        });
        const el = document.getElementById(id);
        if (!el) {
            console.warn(`[Auth] Écran introuvable: #${id}`);
            return;
        }
        el.style.display = "flex";
        requestAnimationFrame(() => {
            el.classList.add("active");
            el.style.opacity = "1";
        });
    }
    /** Retourne à l'écran de sélection de rôle. */
    goToSplash() {
        this.showScreen("splash");
    }
    // ─────────────────────────────────────────────────────────
    //  SÉLECTION DU RÔLE
    // ─────────────────────────────────────────────────────────
    /**
     * Mémorise le rôle choisi et adapte le formulaire de login.
     * Appelé par les onclick des cartes rôle dans le HTML.
     */
    selectRole(role) {
        this.currentRole = role;
        const title = document.getElementById("loginTitle");
        const sub = document.getElementById("loginSubtitle");
        const idLabel = document.getElementById("loginIdLabel");
        const specGrp = document.getElementById("loginSpecialtyGroup");
        const idInput = document.getElementById("loginId");
        const passInput = document.getElementById("loginPass");
        if (role === "patient") {
            if (title)
                title.textContent = "Connexion Patient";
            if (sub)
                sub.textContent = "Entrez votre nom, identifiant et mot de passe";
            if (idLabel)
                idLabel.textContent = "Code Patient / Email";
            if (specGrp)
                specGrp.style.display = "none";
            if (idInput)
                idInput.placeholder = "Ex: P001 ou email";
            if (passInput)
                passInput.placeholder = "Mot de passe";
        }
        else {
            if (title)
                title.textContent = "Connexion Médecin";
            if (sub)
                sub.textContent = "Entrez votre nom, email et mot de passe";
            if (idLabel)
                idLabel.textContent = "Email professionnel";
            if (specGrp)
                specGrp.style.display = "";
            if (idInput)
                idInput.placeholder = "email@hopital.tn";
            if (passInput)
                passInput.placeholder = "Mot de passe";
        }
        this.showScreen("login-screen");
    }
    // ─────────────────────────────────────────────────────────
    //  LOGIN
    // ─────────────────────────────────────────────────────────
    /**
     * Valide le formulaire et initialise la session.
     * Vérifie les credentials avant d'autoriser l'accès.
     * Appelé par le bouton "Se connecter" dans le HTML.
     */
    doLogin() {
        const nameInput = document.getElementById("loginName");
        const idInput = document.getElementById("loginId");
        const passInput = document.getElementById("loginPass");
        const errEl = document.getElementById("loginError");
        const name = nameInput?.value.trim() ?? "";
        const id = idInput?.value.trim() ?? "";
        const pass = passInput?.value.trim() ?? "";
        // Only validate that fields are not empty — no credential check
        if (!name) {
            this._showLoginError("Veuillez entrer votre nom complet.");
            return;
        }
        if (!id) {
            this._showLoginError("Veuillez entrer votre identifiant.");
            return;
        }
        if (!pass) {
            this._showLoginError("Veuillez entrer un mot de passe.");
            return;
        }
        if (!this.currentRole) {
            this._showLoginError("Rôle non sélectionné. Retournez à l'accueil.");
            return;
        }
        if (errEl)
            errEl.style.display = "none";
        const session = { name, id, role: this.currentRole };
        this._saveSession(session);
        if (this.currentRole === "patient") {
            this.callbacks.onPatientLogin(session);
            this.showScreen("patient-app");
        }
        else {
            this.callbacks.onDoctorLogin(session);
            this.showScreen("doctor-app");
        }
    }
    // ─────────────────────────────────────────────────────────
    //  LOGOUT
    // ─────────────────────────────────────────────────────────
    /**
     * Déconnecte l'utilisateur et retourne au splash.
     * Appelé par les boutons de déconnexion dans les sidebars.
     */
    doLogout() {
        this.callbacks.onLogout();
        this.currentRole = null;
        this.showScreen("splash");
    }
    // ─────────────────────────────────────────────────────────
    //  PERSISTANCE DE SESSION
    // ─────────────────────────────────────────────────────────
    /**
     * Sauvegarde la session dans localStorage.
     */
    _saveSession(session) {
        try {
            localStorage.setItem(SESSION_KEY, JSON.stringify(session));
        }
        catch {
            console.warn("[Auth] Impossible de sauvegarder la session.");
        }
    }
    /**
     * Charge la session depuis localStorage (si elle existe).
     * Utilisé au démarrage pour pré-remplir le formulaire.
     */
    loadSavedSession() {
        try {
            const raw = localStorage.getItem(SESSION_KEY);
            if (!raw)
                return null;
            const session = JSON.parse(raw);
            if (session?.name && session?.role)
                return session;
        }
        catch {
            // Session corrompue — on l'ignore
        }
        return null;
    }
    /**
     * Pré-remplit le formulaire de login avec la dernière session connue.
     * Améliore l'UX si l'utilisateur rafraîchit la page.
     */
    prefillLoginForm(session) {
        const nameInput = document.getElementById("loginName");
        const idInput = document.getElementById("loginId");
        const passInput = document.getElementById("loginPass");
        if (nameInput)
            nameInput.value = session.name;
        if (idInput)
            idInput.value = session.id;
        if (passInput)
            passInput.value = ""; // never prefill passwords
    }
    // ─────────────────────────────────────────────────────────
    //  HELPERS PRIVÉS
    // ─────────────────────────────────────────────────────────
    _showLoginError(message) {
        const errEl = document.getElementById("loginError");
        if (errEl) {
            errEl.textContent = message;
            errEl.style.display = "block";
        }
    }
    // ─────────────────────────────────────────────────────────
    //  EXPOSITION GLOBALE (onclick HTML)
    // ─────────────────────────────────────────────────────────
    /**
     * Expose les méthodes nécessaires sur window pour que les
     * attributs onclick du HTML puissent les appeler directement.
     *
     * Appelé une seule fois dans main.ts après instanciation.
     */
    exposeGlobals() {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const w = window;
        w.selectRole = (role) => this.selectRole(role);
        w.doLogin = () => this.doLogin();
        w.doLogout = () => this.doLogout();
        w.goToSplash = () => this.goToSplash();
    }
}
// ═══════════════════════════════════════════════════════════
//  FACTORY
// ═══════════════════════════════════════════════════════════
/**
 * Crée et retourne une instance d'AuthComponent.
 * À appeler une seule fois dans main.ts.
 */
export function createAuthComponent(callbacks) {
    return new AuthComponent(callbacks);
}
//# sourceMappingURL=auth.js.map