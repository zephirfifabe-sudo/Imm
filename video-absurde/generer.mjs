// Usage : node generer.mjs histoires/yaourt.json
// Sortie : sorties/<nom>.mp4 (vertical 1080x1920, voix off + sous-titres)
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('playwright')); }

const FPS = 24;
const ICI = path.dirname(new URL(import.meta.url).pathname);
const fichier = process.argv[2];
if (!fichier) { console.error('Usage : node generer.mjs histoires/mon-histoire.json'); process.exit(1); }

const histoire = JSON.parse(fs.readFileSync(fichier, 'utf8'));
const nom = path.basename(fichier, '.json');
const voix = { moteur: 'piper', modele: 'fr_FR-tom-medium', locuteur: 0, vitesse: 1.0, langue: 'fr', hauteur: 40, ...(histoire.voix || {}) };
const tmp = path.join(ICI, 'sorties', `tmp_${nom}`);
const dossierImages = path.join(tmp, 'images');
fs.rmSync(tmp, { recursive: true, force: true });
fs.mkdirSync(dossierImages, { recursive: true });

const run = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
// découpe en phrases (après . ! ? … en fin de phrase)
const decouper = (txt) => txt.split(/(?<=[.!?…»])\s+(?=[A-ZÀ-Ý«])/).map((x) => x.trim()).filter(Boolean);
const duree = (f) => parseFloat(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]));

// 1. Voix off, plan par plan
console.log('🎙️  Voix off…');
const plans = histoire.plans.map((p, i) => ({ ...p, wav: path.join(tmp, `voix_${i}.wav`) }));
if (voix.moteur === 'espeak') {
  // ancienne voix robotique (vitesse en mots/minute, ex. 150)
  for (const p of plans) run('espeak-ng', ['-v', voix.langue, '-s', String(voix.vitesse), '-p', String(voix.hauteur), '-w', p.wav, p.voix_texte || p.texte]);
} else {
  // voix neuronale Piper (vitesse : 1.0 = normale, 1.2 = plus rapide)
  const travail = path.join(tmp, 'voix.json');
  // chaque phrase du plan est dite séparément, avec un petit silence entre deux (pause_phrases)
  fs.writeFileSync(travail, JSON.stringify({ modele: voix.modele, locuteur: voix.locuteur, vitesse: voix.vitesse, expressivite: voix.expressivite,
    pause_phrases: histoire.pause_phrases ?? 0,
    phrases: plans.map((p) => ({ texte: p.voix_texte || p.texte, segments: decouper(p.voix_texte || p.texte), sortie: p.wav })) }));
  execFileSync('python3', [path.join(ICI, 'voix.py'), travail], { stdio: ['ignore', 'ignore', 'inherit'] });
}
for (const p of plans) {
  p.parole = duree(p.wav);
  try { p.reperes = JSON.parse(fs.readFileSync(p.wav + '.json', 'utf8')); } catch { p.reperes = null; }
  p.duree = Math.max(1.3, p.parole + (p.pause ?? histoire.pause ?? 0.45));
}

// 2. Images 3D, rendues dans un navigateur sans écran
console.log('🎬 Rendu 3D…');
const serveur = http.createServer((req, res) => {
  const f = path.join(ICI, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(ICI) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  const types = { '.js': 'text/javascript', '.html': 'text/html', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json' };
  const type = types[path.extname(f).toLowerCase()] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type }); fs.createReadStream(f).pipe(res);
}).listen(0);
const port = serveur.address().port;
// GPU=1 : utilise la vraie carte graphique (beaucoup plus rapide). Sinon : rendu logiciel (serveur sans GPU).
const argsGL = process.env.GPU ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=default'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const navigateur = await chromium.launch({ args: argsGL, headless: true });
const page = await navigateur.newPage({ viewport: { width: 720, height: 1280 } });
page.on('pageerror', (e) => console.error('Erreur page :', e.message));
const qualite = process.env.QUALITE || 'haute'; // QUALITE=rapide pour un aperçu 2x plus rapide
await page.goto(`http://localhost:${port}/scene.html?qualite=${qualite}`);
await page.waitForFunction(() => window.pret === true, null, { timeout: 180000 });

let n = 0;
for (const [i, p] of plans.entries()) {
  await page.evaluate(([d, o]) => window.preparer(d, o), [p.decor, { ...(p.options || {}), duree: p.duree }]);
  const total = Math.ceil(p.duree * FPS);
  p.images = total;
  for (let f = 0; f < total; f++) {
    const url = await page.evaluate((t) => window.image(t), f / FPS);
    fs.writeFileSync(path.join(dossierImages, `${String(n++).padStart(5, '0')}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
  }
  console.log(`   plan ${i + 1}/${plans.length} (${p.decor}, ${total} images) ✓`);
}
await navigateur.close();
serveur.close();

// 3. Piste audio : chaque voix complétée par du silence jusqu'à la fin du plan
const liste = plans.map((p, i) => {
  const out = path.join(tmp, `plan_${i}.wav`);
  run('ffmpeg', ['-y', '-i', p.wav, '-af', 'apad', '-t', (p.images / FPS).toFixed(3), '-ar', '44100', '-ac', '1', out]);
  return `file '${out}'`;
});
fs.writeFileSync(path.join(tmp, 'liste.txt'), liste.join('\n'));
const audio = path.join(tmp, 'voix.wav');
run('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'liste.txt'), '-c', 'copy', audio]);

// 4. Sous-titres : gros mots blancs, 1 à 3 mots à la fois, avec un petit "pop"
const ts = (s) => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, sec = (s % 60).toFixed(2).padStart(5, '0'); return `${h}:${String(m).padStart(2, '0')}:${sec}`; };
function morceaux(texte) {
  // colle les guillemets et la ponctuation isolée aux mots voisins
  const brut = texte.toUpperCase().replace(/«\s+/g, '«').replace(/\s+»/g, '»').replace(/\s+([:;!?…])/g, '§$1').split(/\s+/).filter(Boolean);
  const mots = brut.map((m) => m.replace(/[«»]/g, '')).filter((m) => m.replace(/[^\p{L}\p{N}]/gu, '').length), out = [];
  let cur = [];
  for (const m of mots) {
    if (cur.length && (cur.join(' ').length + m.length > 13 || cur.length >= 3)) { out.push(cur.join(' ')); cur = []; }
    cur.push(m);
  }
  if (cur.length) out.push(cur.join(' '));
  return out.map((m) => m.replace(/§/g, '\u00A0'));
}
let ass = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Gros,Montserrat Black,100,&H00FFFFFF,&H00FFFFFF,&H00000000,&H96000000,0,0,0,0,100,100,0,0,1,7,3,2,60,60,620,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
let debut = 0;
for (const p of plans) {
  const fin = debut + p.images / FPS;
  // une phrase de sous-titre par segment de voix quand c'est possible
  const phrasesTxt = decouper(p.texte);
  const blocs = p.reperes && p.reperes.length === phrasesTxt.length ? phrasesTxt.map((x, i) => [x, p.reperes[i]]) : [[p.texte, [0, p.parole]]];
  blocs.forEach(([txt, [a0, a1]], bi) => {
    const ms = morceaux(txt), poids = ms.map((m) => m.length + 3), somme = poids.reduce((x, y) => x + y, 0);
    let t = debut + a0 + 0.05;
    ms.forEach((m, k) => {
      const d = ((a1 - a0) * poids[k]) / somme;
      const dernier = k === ms.length - 1;
      const t2 = dernier ? (bi === blocs.length - 1 ? fin - 0.02 : debut + blocs[bi + 1][1][0]) : t + d;
      ass += `Dialogue: 0,${ts(t)},${ts(t2)},Gros,,0,0,0,,{\\fscx70\\fscy70\\t(0,90,\\fscx100\\fscy100)}${m}\n`;
      t = t2;
    });
  });
  debut = fin;
}
const fichierAss = path.join(tmp, 'sous-titres.ass');
fs.writeFileSync(fichierAss, ass);

// 5. Montage final
console.log('🎞️  Montage…');
const sortie = path.join(ICI, 'sorties', `${nom}.mp4`);
run('ffmpeg', ['-y', '-framerate', String(FPS), '-i', path.join(dossierImages, '%05d.jpg'), '-i', audio,
  '-vf', `scale=1080:1920:flags=lanczos,ass=${fichierAss}`, '-c:v', 'libx264', '-preset', 'medium', '-crf', '20',
  '-pix_fmt', 'yuv420p', '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-ar', '44100', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', sortie]);
if (!process.env.GARDER_TMP) fs.rmSync(tmp, { recursive: true, force: true });
console.log(`✅ Vidéo prête : ${sortie} (${debut.toFixed(1)} s)`);
