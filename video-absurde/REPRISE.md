# Reprise du projet « vidéos absurdes »

Ce fichier sert à reprendre le travail dans une nouvelle session, par exemple sur le PC de l'utilisateur, sans tout réexpliquer.

## Le but

Fabriquer des vidéos verticales (Reels et TikTok) d'humour absurde en 3D, avec voix off et gros sous-titres. Le code génère tout : il suffit d'écrire l'histoire dans un fichier JSON.

## Le style d'humour voulu (important)

L'utilisateur s'inspire de reels français en 3D low-cost (« Contenu IA »). Exemple : un mec bourré écrit « Reviens » à son ex, elle le bloque, et ça dégénère jusqu'à la grève générale et au GIGN. Ce qui marche :

- **Le narrateur parle au « tu »** : « T'arrives pas à dormir, alors tu… ».
- **L'effet domino** : chaque solution foire et provoque une catastrophe plus énorme. Ce n'est pas une liste d'étapes sans lien. L'utilisateur a rejeté la version « Étape 1, Étape 2… ».
- **L'humour jeune et actuel** : « il a pas le mental », toucher de l'herbe, la daronne, etc. On a retiré « l'aura », jugé de trop.
- **Les clichés bien français** : manif, grève, kebab, Minitel, journal de 20h…
- **Les phrases chocs**, une chute ironique et un rappel d'un gag du début.
- **Un appel au public à la fin** : « Et toi, t'as déjà… ? Raconte en commentaire et abonne-toi. »
- **La durée visée** : environ 1 min 30, avec un débit de voix rapide.
- On invente nos propres gags : on ne recopie pas ceux des vidéos de référence.

## Où on en est

- La voix choisie par l'utilisateur est **Tom** (`fr_FR-tom-medium`), à la vitesse 1.32.
- L'histoire actuelle est `histoires/like-2017.json`, « Le like de 2017 » en version domino : 33 plans, environ 1 min 33. Le texte est validé par l'utilisateur. Le rendu n'a encore jamais été vu par l'utilisateur : il faut le générer et le lui montrer.
- L'ancienne histoire de test est `histoires/yaourt.json`.
- Ce qui reste à faire, ou des idées :
  - faire valider le rendu et corriger les plans qui ne plaisent pas ;
  - accélérer le rendu (plusieurs plans en parallèle) ;
  - ajouter de la musique et des bruitages ;
  - trouver de nouvelles histoires.

## Fichiers

| fichier | rôle |
|---|---|
| `generer.mjs` | Pipeline complet : voix, images 3D (navigateur sans écran), sous-titres et montage ffmpeg |
| `scene.js` | Moteur 3D (three.js) : personnages cartoon, expressions, accessoires et tous les décors (`decors.xxx = (o) => update(t)`) |
| `voix.py` | Voix neuronale Piper via sherpa-onnx (hors ligne) |
| `installer-voix.sh` | Télécharge les voix dans `modeles/` (dossier ignoré par git) |
| `histoires/*.json` | Les scripts : un plan = `texte` (sous-titres), `voix_texte` (orthographe pour la voix), `decor`, `options`, `pause` |

Les décors disponibles :
- `chambre` : modes stalk, horreur, determine, raid, ordi, nuage, double, cri, sursaut ;
- `ecran` : modes scroll, photo, pouce, like, horsligne, galerie, stories, notif, message ;
- `boitier`, `kebab`, `france`, `parc`, `minitel`, `salon`, `labo`, `interro`, `jt`, `camille` ;
- `cuisine`, `gros_plan`, `sommet`, `rue_nuit`.

## Installation sur un PC

Prérequis : Node.js 18 ou plus récent, Python 3, ffmpeg et Git.

```bash
git clone https://github.com/zephirfifabe-sudo/Imm.git
cd Imm && git checkout claude/zealous-cray-14cihw
cd video-absurde
npm install
npm install playwright && npx playwright install chromium
pip install "sherpa-onnx==1.13.8" numpy   # surtout pas la 2.x : elle ne lit plus le texte directement
```

**Les voix** : lance `./installer-voix.sh` (sous Windows, depuis Git Bash). Sinon, télécharge à la main `vits-piper-fr_FR-tom-medium.tar.bz2` depuis
`https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/` et décompresse-le dans `modeles/`.

**Les polices** :
- **Montserrat** (Black) pour les sous-titres et les textes des décors ;
- **Noto Color Emoji** pour les émojis affichés sur l'écran du téléphone.

Sous Windows ou Mac, installe Montserrat depuis Google Fonts. Il faut peut-être aussi adapter le chemin de `ass=` dans `generer.mjs` sous Windows (échappement des `:` et des `\`).

## Lancer un rendu

```bash
GPU=1 node generer.mjs histoires/like-2017.json          # avec la carte graphique (rapide)
GPU=1 QUALITE=rapide node generer.mjs histoires/like-2017.json   # aperçu sans occlusion ambiante
# → sorties/like-2017.mp4
```

Sous Windows PowerShell : `$env:GPU=1; node generer.mjs histoires/like-2017.json`.

Sans GPU (serveur cloud), le rendu prend environ 1 seconde par image, soit environ 40 minutes pour 1 min 30 de vidéo.
