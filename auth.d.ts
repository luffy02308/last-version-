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
import type { UserRole, UserSession } from "../types/index.js";
/**
 * Callbacks injectés par main.ts pour que auth.ts puisse
 * déclencher l'initialisation des dashboards sans créer
 * de dépendance circulaire.
 */
export interface AuthCallbacks {
    onPatientLogin: (session: UserSession) => void;
    onDoctorLogin: (session: UserSession) => void;
    onLogout: () => void;
}
export declare class AuthComponent {
    private currentRole;
    private callbacks;
    constructor(callbacks: AuthCallbacks);
    /**
     * Affiche un écran et masque tous les autres.
     * Gère la transition d'opacité CSS.
     */
    showScreen(id: string): void;
    /** Retourne à l'écran de sélection de rôle. */
    goToSplash(): void;
    /**
     * Mémorise le rôle choisi et adapte le formulaire de login.
     * Appelé par les onclick des cartes rôle dans le HTML.
     */
    selectRole(role: UserRole): void;
    /**
     * Valide le formulaire et initialise la session.
     * Vérifie les credentials avant d'autoriser l'accès.
     * Appelé par le bouton "Se connecter" dans le HTML.
     */
    doLogin(): void;
    /**
     * Déconnecte l'utilisateur et retourne au splash.
     * Appelé par les boutons de déconnexion dans les sidebars.
     */
    doLogout(): void;
    /**
     * Sauvegarde la session dans localStorage.
     */
    private _saveSession;
    /**
     * Charge la session depuis localStorage (si elle existe).
     * Utilisé au démarrage pour pré-remplir le formulaire.
     */
    loadSavedSession(): UserSession | null;
    /**
     * Pré-remplit le formulaire de login avec la dernière session connue.
     * Améliore l'UX si l'utilisateur rafraîchit la page.
     */
    prefillLoginForm(session: UserSession): void;
    private _showLoginError;
    /**
     * Expose les méthodes nécessaires sur window pour que les
     * attributs onclick du HTML puissent les appeler directement.
     *
     * Appelé une seule fois dans main.ts après instanciation.
     */
    exposeGlobals(): void;
}
/**
 * Crée et retourne une instance d'AuthComponent.
 * À appeler une seule fois dans main.ts.
 */
export declare function createAuthComponent(callbacks: AuthCallbacks): AuthComponent;
//# sourceMappingURL=auth.d.ts.map