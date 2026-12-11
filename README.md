# Devine-Tête — « Qui suis-je ? » Multijoueur

Application web multijoueur en temps réel inspirée du jeu du **Post-it sur le front**, avec des **images personnalisées**.
100 % statique, sans compte, sans base de données ni serveur backend payant — déployable gratuitement sur **GitHub Pages**.

---

## Fonctionnalités principales

- **Multijoueur distant sans inscription :** Connexion peer-to-peer WebRTC via **PeerJS** en architecture **Host-Authoritative (topologie en étoile)** avec serveurs STUN publics Google (`stun.l.google.com`).
- **2 à 8 joueurs (optimisé pour 2 à 5) :**
  - Création de salle avec code lisible (`LION-482`) ou code personnalisé, et lien d'invitation direct (`?room=CODE`).
  - Gestion automatique des pseudos en double (`Alex`, `Alex #2`...).
- **Attribution secrète tour par tour :**
  - Le joueur ciblé ne voit aucune image ni aucune proposition.
  - Les autres joueurs proposent chacun une image **en toute confidentialité** (personne ne voit les propositions des autres).
  - **3 modes d'import rapides :** Glisser-déposer / sélecteur fichier (galerie ou appareil photo mobile), **collage direct via `Ctrl+V` / `Cmd+V`**, ou chargement depuis une URL directe.
  - **Compression automatique côté client (`<canvas>`) :** Redimensionnement max `600×600 px` en WebP/JPEG sous **80 Ko** pour des échanges instantanés via WebRTC.
  - Tirage au sort cryptographique (`crypto.getRandomValues`) d'une seule carte ; les autres propositions sont immédiatement supprimées.
- **Plateau de devinette en temps réel :**
  - Les cartes des autres joueurs sont visibles en permanence (avec zoom plein écran au clic).
  - **Zéro fuite côté client :** Votre propre carte reste `null` sur le réseau et **absente du DOM** jusqu'à ce que tous les autres joueurs (`N - 1`) cliquent sur **« Trouvé ! »**.
  - **Animation 3D** de retournement de carte, confettis, badge de classement (`🥇 1er`, `🥈 2ème`...) et effets sonores Web Audio API (désactivables).
  - Tiroir personnel **« Mes notes »** sauvegardé uniquement en local.
  - **Anti-Softlock :** Recalcul automatique du seuil d'unanimité si un joueur quitte la partie en cours de manche.

---

## Architecture technique

- **Frontend :** React 18, TypeScript (`strict`), Vite, Tailwind CSS, `lucide-react`, `canvas-confetti`
- **Réseau modulaire :** Toute la couche PeerJS est isolée derrière l'interface `INetworkTransport` dans `src/services/networkTypes.ts` et `src/services/networkService.ts`. Vous pouvez remplacer PeerJS par un autre transport (Firebase, Supabase, WebSocket) sans modifier le moteur de jeu (`src/services/hostGameEngine.ts`) ni l'interface.

```text
src/
├── types/game.ts                 # Contrats d'état nettoyés et messages réseau
├── services/
│   ├── networkTypes.ts           # Interface abstraite INetworkTransport
│   ├── networkService.ts         # Implémentation PeerJS (WebRTC + STUN)
│   └── hostGameEngine.ts         # Machine à états Host-Authoritative & sécurité
├── hooks/useGameManager.ts       # Synchronisation Hôte <-> Clients et effets UI
├── utils/
│   ├── imageUtils.ts             # Compression HTML5 Canvas (< 80 Ko)
│   ├── roomCode.ts               # Génération & URL ?room=CODE
│   ├── sessionUtils.ts           # Isolation d'onglets & notes locales
│   └── soundEffects.ts           # Synthèse sonore Web Audio API
└── components/                   # Écrans & carte 3D
```

---

## Développement en local

Prérequis : **Node.js 20+** (ou 22 LTS).

```bash
# 1. Installer les dépendances
npm install

# 2. Lancer le serveur de développement Vite
npm run dev

# 3. Vérifier les types TypeScript et compiler pour la production
npm run build
```

> Sous Windows PowerShell si l'exécution de scripts `.ps1` est restreinte, utilisez `npm.cmd install`, `npm.cmd run dev` et `npm.cmd run build`.

---

## Déployer gratuitement sur GitHub Pages

Le projet inclut déjà `base: './'` dans `vite.config.ts` ainsi que le workflow prêt à l'emploi [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).

### Étapes d'activation :

1. **Initialisez un dépôt Git et poussez le projet sur GitHub** (branche `main`) :
   ```bash
   git init
   git add .
   git commit -m "Initialisation de Devine-Tête"
   git branch -M main
   git remote add origin https://github.com/<VOTRE-UTILISATEUR>/<VOTRE-DEPOT>.git
   git push -u origin main
   ```
2. Sur votre dépôt GitHub, ouvrez l'onglet **Settings** (Paramètres) → **Pages** (menu de gauche).
3. Dans **Build and deployment** → **Source**, sélectionnez **GitHub Actions**.
4. Le workflow **Déploiement sur GitHub Pages** se lancera automatiquement à chaque `push` sur `main` (vous pouvez aussi le déclencher manuellement depuis l'onglet **Actions**).
5. Une fois le job `deploy` terminé (environ 1 minute), votre jeu est accessible publiquement et gratuitement à l'adresse :
   `https://<VOTRE-UTILISATEUR>.github.io/<VOTRE-DEPOT>/`
