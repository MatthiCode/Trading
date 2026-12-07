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

## Lancer

Node.js 18 ou plus, aucune dépendance à installer.

```bash
npm start          # cours réels → http://localhost:3000
npm run demo       # cours simulés (hors ligne, pour développer)
```

Sur mobile : ouvrez l’adresse dans le navigateur puis « Ajouter à l’écran d’accueil ».

## Fonctionnement

| Élément | Détail |
| --- | --- |
| `server.js` | Sert l’application et relaie Yahoo Finance (`/api/quotes`, `/api/chart`, `/api/search`) avec cache et conversion en euros. |
| `public/js/store.js` | Règles du jeu : ordres, valeur du portefeuille, remise à zéro, récap de midi. Sauvegarde dans le navigateur (localStorage). |
| `public/js/app.js` | Écrans : Portefeuille, Marchés, Fiche actif, Ordre, Activité, Récap. |
| `public/js/chart.js` | Courbes SVG interactives et mini-courbes. |

Notes :
- Les ordres sont exécutés au dernier cours connu, sans frais, avec fractions de parts. Marché fermé : exécution au dernier cours.
- Le récap s’affiche à midi si l’app est ouverte (avec notification si activée), sinon à la prochaine ouverture après midi.
- Selon la place de cotation, Yahoo Finance peut avoir jusqu’à 15 min de différé.
- Application pédagogique : ceci n’est pas un conseil en investissement.
