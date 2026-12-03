# Vidéos absurdes en 3D

Ce générateur transforme une petite histoire écrite dans un fichier texte en vidéo verticale (1080×1920), prête pour Reels et TikTok. Il fabrique :
- des personnages 3D arrondis en style cartoon, avec des yeux qui clignent, une bouche qui parle et des bras articulés ;
- un éclairage studio, de l'occlusion ambiante, du flou d'arrière-plan sur les gros plans, du halo lumineux, du vignettage et du grain ;
- une voix off neuronale (voix Piper, qui tourne sans connexion) ;
- de gros sous-titres blancs qui apparaissent 1 à 3 mots à la fois.

## Lancer

```bash
cd video-absurde
npm install
./installer-voix.sh   # une seule fois : télécharge les voix (environ 200 Mo)
node generer.mjs histoires/yaourt.json
# → sorties/yaourt.mp4

# aperçu 2 fois plus rapide (sans occlusion ambiante)
QUALITE=rapide node generer.mjs histoires/yaourt.json
```

Le rendu prend environ 1 seconde par image (24 images par seconde de vidéo) sur une machine sans carte graphique.

Il faut `ffmpeg`, `espeak-ng` et la police Montserrat (`apt-get install espeak-ng fonts-montserrat`), Node 18 ou plus récent, et Playwright avec Chromium.

## Écrire une histoire

Copie `histoires/yaourt.json` et modifie-le. Chaque plan correspond à une phrase :

```json
{ "texte": "Il saisit l'ONU.", "voix_texte": "Il saisit l'O. N. U.", "decor": "gros_plan", "options": { "telephone": true } }
```

- `texte` : la phrase affichée en sous-titres.
- `voix_texte` (facultatif) : la même phrase écrite pour que la voix la prononce bien.
- `pause` (facultatif) : les secondes de silence après la phrase (0,45 par défaut).
- `voix` (en haut du fichier) :

| voix | `modele` | `locuteur` | licence |
|---|---|---|---|
| Pierre (homme) | `fr_FR-upmc-medium` | `1` | CC BY-SA 4.0 |
| Jessica (femme) | `fr_FR-upmc-medium` | `0` | CC BY-SA 4.0 |
| **Tom (homme, par défaut)** | `fr_FR-tom-medium` | `0` | AGPLv3 |
| Siwis (femme) | `fr_FR-siwis-medium` | `0` | CC BY 4.0 |

  `vitesse` règle le débit : 1.0 est la vitesse normale, 1.15 est plus rapide. `"moteur": "espeak"` remet l'ancienne voix robotique.

## Décors disponibles

| décor | options |
|---|---|
| `cuisine` | `action` : `mange`, `panique`, `rend` ou `attend` · `soldats` : true · `flashs` : true |
| `gros_plan` | `telephone` : true · `regard` : true (regarde la caméra) |
| `sommet` | aucune (salle de sommet international) |
| `rue_nuit` | aucune (le héros titube dans la rue la nuit) |

Pour créer un personnage dans `scene.js`, appelle `personnage({ ... })`. Les options possibles : `peau`, `haut`, `veste`, `bas`, `cravate`, `cheveux` (null = pas de cheveux), `coiffure` (`court`, `banane` ou `chauve`), `casque`, `iris`, `corpulence`.

Pour ajouter un décor, écris une nouvelle fonction `decors.mon_decor = (o) => { …; return (t) => { … } }` dans `scene.js`.

## Améliorer le rendu

- **Une voix encore plus naturelle** : ElevenLabs (payant), ou ta propre voix.
- **Musique et bruitages** : ajoute-les ensuite dans CapCut.
