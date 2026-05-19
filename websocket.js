/**
 * services/websocket.ts — DED-Monitor · Tunnel WebSocket temps réel
 *
 * Gère la connexion persistante vers ws://HOST:8000/ws.
 * Responsabilités :
 *  - Connexion initiale et envoi du snapshot immédiat
 *  - Reconnexion automatique avec backoff exponentiel
 *  - Distribution des messages aux abonnés via callbacks
 *  - Filtrage des pings heartbeat (ne remontent pas aux composants)
 *  - Nettoyage propre à la déconnexion (logout)
 */
import { isWsPing, isStatusSnapshot } from "../types/index.js";
// ═══════════════════════════════════════════════════════════
//  CONSTANTES
// ═══════════════════════════════════════════════════════════
/** Délai initial de reconnexion (ms). */
const RECONNECT_BASE_MS = 2000;
/** Délai maximum de reconnexion (ms) — évite les boucles trop rapides. */
const RECONNECT_MAX_MS = 30000;
/** Multiplicateur du backoff exponentiel. */
const RECONNECT_BACKOFF = 1.5;
// ═══════════════════════════════════════════════════════════
//  CLASSE PRINCIPALE
// ═══════════════════════════════════════════════════════════
export class WebSocketService {
    constructor(urls) {
        this.socket = null;
        this.reconnectTimer = null;
        this.reconnectDelay = RECONNECT_BASE_MS;
        /** Indique si la déconnexion est volontaire (logout). */
        this.intentionalClose = false;
        /** Abonnés aux snapshots de données. */
        this.snapshotHandlers = new Set();
        /** Abonnés aux changements d'état de connexion. */
        this.connectionHandlers = new Set();
        this.wsUrl = urls.wsUrl;
    }
    // ─────────────────────────────────────────────────────────
    //  API PUBLIQUE
    // ─────────────────────────────────────────────────────────
    /**
     * Démarre la connexion WebSocket.
     * Appelé par main.ts après le login.
     */
    connect() {
        this.intentionalClose = false;
        this._openSocket();
    }
    /**
     * Ferme la connexion proprement (logout).
     * Annule toute tentative de reconnexion automatique.
     */
    disconnect() {
        this.intentionalClose = true;
        this._clearReconnectTimer();
        if (this.socket) {
            try {
                this.socket.close(1000, "User logout");
            }
            catch {
                // Ignore les erreurs de fermeture
            }
            this.socket = null;
        }
        this._notifyConnectionHandlers(false);
    }
    /**
     * Abonne un callback aux nouveaux snapshots de données.
     * @returns Fonction de désabonnement
     */
    onSnapshot(handler) {
        this.snapshotHandlers.add(handler);
        return () => this.snapshotHandlers.delete(handler);
    }
    /**
     * Abonne un callback aux changements d'état de connexion.
     * @returns Fonction de désabonnement
     */
    onConnectionChange(handler) {
        this.connectionHandlers.add(handler);
        return () => this.connectionHandlers.delete(handler);
    }
    /** Vrai si le WebSocket est actuellement connecté. */
    get isConnected() {
        return this.socket?.readyState === WebSocket.OPEN;
    }
    // ─────────────────────────────────────────────────────────
    //  GESTION INTERNE DE LA CONNEXION
    // ─────────────────────────────────────────────────────────
    _openSocket() {
        // Évite les connexions multiples
        if (this.socket && this.socket.readyState === WebSocket.CONNECTING) {
            return;
        }
        console.log("[WS] Connexion vers:", this.wsUrl);
        try {
            this.socket = new WebSocket(this.wsUrl);
        }
        catch (err) {
            console.error("[WS] Impossible de créer le WebSocket:", err);
            this._scheduleReconnect();
            return;
        }
        this.socket.onopen = this._handleOpen.bind(this);
        this.socket.onmessage = this._handleMessage.bind(this);
        this.socket.onerror = this._handleError.bind(this);
        this.socket.onclose = this._handleClose.bind(this);
    }
    _handleOpen() {
        console.log("[WS] Connecté ✓");
        this.reconnectDelay = RECONNECT_BASE_MS; // Reset du backoff
        this._notifyConnectionHandlers(true);
    }
    _handleMessage(event) {
        let msg;
        try {
            msg = JSON.parse(event.data);
        }
        catch (err) {
            console.warn("[WS] Message non-JSON ignoré:", event.data);
            return;
        }
        // Filtre les pings heartbeat — ils ne remontent pas aux composants
        if (isWsPing(msg)) {
            console.debug("[WS] Ping heartbeat reçu");
            return;
        }
        // Distribue le snapshot à tous les abonnés
        if (isStatusSnapshot(msg)) {
            this._notifySnapshotHandlers(msg);
        }
        else {
            console.warn("[WS] Message de type inconnu ignoré:", msg);
        }
    }
    _handleError(event) {
        console.error("[WS] Erreur WebSocket:", event);
        // onclose sera appelé automatiquement après onerror
    }
    _handleClose(event) {
        console.warn(`[WS] Connexion fermée (code: ${event.code}, raison: "${event.reason}")`);
        this.socket = null;
        this._notifyConnectionHandlers(false);
        // Reconnexion automatique sauf si c'est un logout volontaire
        if (!this.intentionalClose) {
            this._scheduleReconnect();
        }
    }
    // ─────────────────────────────────────────────────────────
    //  RECONNEXION AVEC BACKOFF EXPONENTIEL
    // ─────────────────────────────────────────────────────────
    _scheduleReconnect() {
        this._clearReconnectTimer();
        console.log(`[WS] Reconnexion dans ${this.reconnectDelay}ms…`);
        this.reconnectTimer = setTimeout(() => {
            if (!this.intentionalClose) {
                this._openSocket();
            }
        }, this.reconnectDelay);
        // Augmente le délai pour la prochaine tentative (backoff exponentiel)
        this.reconnectDelay = Math.min(this.reconnectDelay * RECONNECT_BACKOFF, RECONNECT_MAX_MS);
    }
    _clearReconnectTimer() {
        if (this.reconnectTimer !== null) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
    }
    // ─────────────────────────────────────────────────────────
    //  NOTIFICATION DES ABONNÉS
    // ─────────────────────────────────────────────────────────
    _notifySnapshotHandlers(snapshot) {
        this.snapshotHandlers.forEach((handler) => {
            try {
                handler(snapshot);
            }
            catch (err) {
                console.error("[WS] Erreur dans un handler snapshot:", err);
            }
        });
    }
    _notifyConnectionHandlers(connected) {
        this.connectionHandlers.forEach((handler) => {
            try {
                handler(connected);
            }
            catch (err) {
                console.error("[WS] Erreur dans un handler connexion:", err);
            }
        });
    }
}
// ═══════════════════════════════════════════════════════════
//  FACTORY
// ═══════════════════════════════════════════════════════════
/**
 * Crée et retourne une instance de WebSocketService.
 * À appeler une seule fois dans main.ts.
 */
export function createWebSocketService(urls) {
    return new WebSocketService(urls);
}
//# sourceMappingURL=websocket.js.map