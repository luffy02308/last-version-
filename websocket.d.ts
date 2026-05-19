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
import type { StatusSnapshot, ResolvedUrls } from "../types/index.js";
/** Callback appelé à chaque nouveau snapshot de données. */
export type SnapshotHandler = (snapshot: StatusSnapshot) => void;
/** Callback appelé quand la connexion change d'état. */
export type ConnectionHandler = (connected: boolean) => void;
export declare class WebSocketService {
    private readonly wsUrl;
    private socket;
    private reconnectTimer;
    private reconnectDelay;
    /** Indique si la déconnexion est volontaire (logout). */
    private intentionalClose;
    /** Abonnés aux snapshots de données. */
    private snapshotHandlers;
    /** Abonnés aux changements d'état de connexion. */
    private connectionHandlers;
    constructor(urls: ResolvedUrls);
    /**
     * Démarre la connexion WebSocket.
     * Appelé par main.ts après le login.
     */
    connect(): void;
    /**
     * Ferme la connexion proprement (logout).
     * Annule toute tentative de reconnexion automatique.
     */
    disconnect(): void;
    /**
     * Abonne un callback aux nouveaux snapshots de données.
     * @returns Fonction de désabonnement
     */
    onSnapshot(handler: SnapshotHandler): () => void;
    /**
     * Abonne un callback aux changements d'état de connexion.
     * @returns Fonction de désabonnement
     */
    onConnectionChange(handler: ConnectionHandler): () => void;
    /** Vrai si le WebSocket est actuellement connecté. */
    get isConnected(): boolean;
    private _openSocket;
    private _handleOpen;
    private _handleMessage;
    private _handleError;
    private _handleClose;
    private _scheduleReconnect;
    private _clearReconnectTimer;
    private _notifySnapshotHandlers;
    private _notifyConnectionHandlers;
}
/**
 * Crée et retourne une instance de WebSocketService.
 * À appeler une seule fois dans main.ts.
 */
export declare function createWebSocketService(urls: ResolvedUrls): WebSocketService;
//# sourceMappingURL=websocket.d.ts.map