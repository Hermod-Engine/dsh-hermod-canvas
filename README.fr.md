<p align="center"><img src="https://raw.githubusercontent.com/Hermod-Engine/.github/main/docs/portal/assets/hermod.jpeg" alt="Hermod logo" width="96" height="96"></p>

# dsh-hermod-canvas — espace de conception Hermod

[English](README.md) · [中文](README.zh.md) · [Français](README.fr.md) · [Portail documentaire](https://hermod-engine.github.io/.github/)

> Préversion : `dsh-hermod@0.1.0` est publié sur npm au sein du bundle Hermod.

Le canevas Hermod est l'espace unique où vit votre conception mécatronique. Il présente produit, domaines, cartes fonctionnelles et livrables sur un même graphe de dessin technique, et attache chaque décision, risque, résultat de contrôle et action suivante au nœud concerné.

## Ce que vous pouvez faire

- **Travailler sur un seul graphe de dessin technique.** Quatre couches — produit → domaines → cartes fonctionnelles → livrables — avec arêtes typées (dépendance, fourniture, interface, mécanique, production), filtres d'étape, regroupement par domaine, panoramique/zoom/ajustement, mini-carte, navigation clavier et glisser pour changer de parent ou connecter.
- **Aller de l'exigence aux artefacts réels.** L'inspecteur produit contient formulaire d'exigence, éditeur de contrat, spécification de conception et génération d'artefacts (schéma, PCB, STEP, boîtier, micrologiciel), avec résultats réels, métriques de placement, ouvertures de connecteurs, fentes de ventilation, couvercle optionnel (avec nombre de fentes), modèle micrologiciel, détails du descripteur USB, table de périphériques I²C et correspondance de broches.
- **Examiner contrôles et preuves en cartes.** Six points de contrôle (proposition, sélection, électronique, mécanique, inter-domaines, débogage) produisent des cartes de preuve avec PASS/FAIL, `library_version`, codes d'erreur et détails. « Localiser » saute aux broches du schéma, à l'annotation géométrique ou au point PCB fautif.
- **Consulter les plans sur place.** Tiroir schéma avec surlignage des nets/fils et marqueurs de violation ; vues 3D et dessus PCB rendues depuis le vrai maillage STEP (WebGL avec repli raster logiciel), boîtes d'interférence, points DRC, annotations cliquables et sélection bidirectionnelle preuve↔géométrie.
- **Décider de façon structurée.** Les cartes de décision montrent options, recommandation avec niveau/confiance/base/aperçu aval et saisie libre. Les points de risque sont triés par gravité. Réponses, améliorations (`apply`/`defer`) et revues de sélection (`keep`/`switch`/`defer`) s'écrivent dans le contrat et remettent le canevas en `Draft`.
- **Gérer sélection, nomenclature et achats.** 20 types de sélection, tiroir de candidats avec raisons d'inéligibilité, éditeur de contraintes dures, verrouillage/déverrouillage, alternatives promouvables, agrégation de nomenclature avec export CSV, contrôles de complétude et devis fournisseurs simulés.
- **Aller vers la fabrication.** Inspecteur du paquet de fabrication avec génération Gerber/perçage/position, revérification, résultats DFM, manifeste de remise local SHA-256, devis d'usine simulée et reçu de commande simulée.
- **Déboguer et améliorer.** Panneau de débogage avec localisation de symptôme, suggestions par carte exigeant des mesures, confirmation et reflux silencieux ; fenêtre de propositions d'amélioration ; file de revues de sélection avec lot conserver/différer, annulation et comparaison/rejeu entre canevas.
- **Rester orienté.** Barre supérieure avec sélecteur de canevas, nouveau canevas, téléchargement de diagnostic, panneau volant de connaissances et comparaison de revues ; recherche `⌘K` / `Ctrl+K` / `/` sur titres, MPN, étapes, ports, contrôles, arêtes et actions ; historique ; synchronisation en direct des autres sessions via SSE avec repli long-poll et rechargement sur conflit.

## Architecture en un coup d'œil

[![Flux de données du canevas Hermod](https://raw.githubusercontent.com/Hermod-Engine/dsh-hermod-canvas/main/docs/diagrams/workspace-flow.fr.svg)](https://raw.githubusercontent.com/Hermod-Engine/dsh-hermod-canvas/main/docs/diagrams/workspace-flow.fr.svg)

*Comment le canevas lit instantanés et projection du workspace, envoie des mutations sûres vis-à-vis des révisions et rend nœuds, onglets, plans et preuves.*

## L'ouvrir

Le canevas enregistre un panneau `main` et une entrée `sidebar.panellist` via le chargeur de modules client DSH. Installez le bundle, lancez `dsh --profile hermod` et ouvrez **Hermod** dans la barre latérale. Aucun serveur séparé ni build n'est nécessaire à l'exécution.

## Données et synchronisation

Le canevas ne stocke jamais la vérité de conception dans le navigateur : chaque mutation passe par le pont authentifié `/hermod/*` de Heimdall avec CAS de révision (`expectedRevision`). En cas de conflit, le canevas recharge l'instantané faisant autorité et demande de réessayer. Les mises à jour en direct arrivent via `GET /hermod/events` (SSE), avec repli automatique sur le long-poll `canvas.watch` ; une déconnexion réessaie après 2 secondes. Seules les commodités d'interface (canevas sélectionné, domaines repliés) vivent dans le stockage local (protégé par try/catch).

Le paquet de diagnostic est généré par le navigateur depuis un point d'accès local et téléchargé par vous ; rien n'est envoyé à un service distant.

## Limites

- Le canevas exige une session web DSH active avec les plugins Hermod montés ; ce n'est pas une application web autonome.
- Les aperçus réels schéma, PCB, 3D et fabrication dépendent des fichiers générés et des chaînes KiCad/CadQuery installées.
- Le partage utilise l'identité DSH unique ; les permissions par utilisateur ne sont pas encore disponibles.
- Aucune planification/automatisation intégrée : les « actions suivantes » sont des recommandations à cliquer, pas des tâches d'arrière-plan.

## Développement

```sh
cd dsh-hermod-canvas
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

Le bundle client est construit par esbuild au format chargeur de modules DSH (`window.__ModuleLoader__.load`), React étant fourni en module externe. Les tests client s'exécutent sur le runtime de test client officiel DSH avec jsdom. Voir [État et limites](https://github.com/Hermod-Engine/.github/blob/main/docs/status.fr.md) et le [portail documentaire](https://hermod-engine.github.io/.github/).
