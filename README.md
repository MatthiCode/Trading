# Virtuel — trading virtuel

Apprenez à investir avec **1 000 € virtuels**, sur les **vrais cours du marché**.

- Capital de départ : 1 000 €. Impossible d’en ajouter : l’argent ne grandit que grâce aux placements.
- ETF, actions françaises et américaines, crypto, or et pétrole, plus tout titre trouvable via la recherche.
- Cours réels (Yahoo Finance), rafraîchis toutes les 10 s, convertis en euros.
- **Récap chaque jour à midi** : gain/perte depuis le dernier récap, meilleur et moins bon placement.
- **À zéro, on recommence** : si le portefeuille passe sous 1 €, 1 000 € sont recrédités (nouvelle partie).
- Design noir & blanc minimaliste. Seules les courbes sont en vert / rouge. Mode sombre automatique.
- Micro-interactions : bouton « maintenir pour confirmer », courbes animées et explorables au doigt,
  chiffres qui défilent, flash des prix en direct, retours haptiques, application installable (PWA).

## En ligne (GitHub Pages)

👉 **https://matthicode.github.io/Trading/** (redirige vers `/Trading/public/`)

Sans serveur, c’est le navigateur qui va chercher les cours :
- **Crypto** : API publique de Binance, appelée directement.
- **Actions, ETF, matières premières, recherche** : Yahoo Finance, via des relais CORS publics
  (corsproxy.io, allorigins, codetabs, corsfix) essayés dans l’ordre. Le dernier relais qui a
  fonctionné est mémorisé. Ces relais gratuits peuvent être lents ou indisponibles par moments :
  l’app l’indique et réessaie toute seule.

## Lancer en local

Node.js 18 ou plus, aucune dépendance à installer. Avec le serveur, les cours passent par lui
(plus rapide et plus fiable que les relais publics).

```bash
npm start          # cours réels → http://localhost:3000
npm run demo       # cours simulés (hors ligne, pour développer)
```

Sur mobile : ouvrez l’adresse dans le navigateur puis « Ajouter à l’écran d’accueil ».

## Fonctionnement

| Élément | Détail |
| --- | --- |
| `server.js` | Sert l’application et relaie les cours (`/api/quotes`, `/api/chart`, `/api/search`). Facultatif. |
| `public/js/market.js` | Cours, graphiques, recherche et conversion en euros — logique commune au serveur et au navigateur. |
| `public/js/sources.js` | Mode sans serveur : appels Binance directs et Yahoo via relais CORS. |
| `public/js/api.js` | Détecte le mode (serveur ou navigateur) et rafraîchit les cours en direct. |
| `public/js/store.js` | Règles du jeu : ordres, valeur du portefeuille, remise à zéro, récap de midi. Sauvegarde dans le navigateur (localStorage). |
| `public/js/app.js` | Écrans : Portefeuille, Marchés, Fiche actif, Ordre, Activité, Récap. |
| `public/js/chart.js` | Courbes SVG interactives et mini-courbes. |

Notes :
- Les ordres sont exécutés au dernier cours connu, sans frais, avec fractions de parts. Marché fermé : exécution au dernier cours.
- Le récap s’affiche à midi si l’app est ouverte (avec notification si activée), sinon à la prochaine ouverture après midi.
- Selon la place de cotation, Yahoo Finance peut avoir jusqu’à 15 min de différé.
- Application pédagogique : ceci n’est pas un conseil en investissement.
