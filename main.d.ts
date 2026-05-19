/**
 * main.ts — DED-Monitor · Point d'entrée & Orchestrateur
 *
 * C'est le chef d'orchestre de l'application.
 * Il s'exécute en premier au chargement de la page et :
 *
 *  1. Résout les URLs du backend (depuis window.CONFIG)
 *  2. Instancie tous les services et composants
 *  3. Câble les flux de données (polling + WebSocket → composants)
 *  4. Gère le cycle de vie : login → démarrage → logout → nettoyage
 *  5. Expose toggleTheme sur window pour les onclick HTML
 *
 * Aucune logique métier ici — main.ts délègue tout aux modules spécialisés.
 */
export {};
//# sourceMappingURL=main.d.ts.map