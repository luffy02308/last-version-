/**
 * types/index.ts — DED-Monitor · Contrat de données TypeScript
 *
 * Ce fichier est la source de vérité pour TOUTES les structures de données
 * échangées entre le frontend et le backend FastAPI.
 *
 * Si un champ change côté backend, le compilateur TS signalera immédiatement
 * tous les endroits du code qui doivent être mis à jour.
 */
// ═══════════════════════════════════════════════════════════
//  HELPERS DE TYPE
// ═══════════════════════════════════════════════════════════
/** Vérifie si un message WS est un ping (heartbeat). */
export function isWsPing(msg) {
    return msg.type === "ping";
}
/** Vérifie si un message WS est un snapshot de données. */
export function isStatusSnapshot(msg) {
    // Le backend (state.py) envoie type="state_update"
    // On accepte aussi "status_update" pour compatibilité future
    const t = msg.type;
    return "sensors" in msg || t === "state_update" || t === "status_update";
}
export function predictionToBannerClass(label) {
    const l = label.toLowerCase();
    if (l.includes("severe") || l.includes("sévère"))
        return "severe";
    if (l.includes("moderate") || l.includes("dry") || l.includes("légère") || l.includes("sec"))
        return "dry";
    return "normal";
}
/** Couleur CSS hex selon le label de prédiction. */
export function predictionToColor(label) {
    const l = label.toLowerCase();
    if (l.includes("severe") || l.includes("sévère"))
        return "var(--danger)";
    if (l.includes("moderate") || l.includes("dry") || l.includes("légère"))
        return "var(--warn)";
    return "var(--ok)";
}
//# sourceMappingURL=index.js.map