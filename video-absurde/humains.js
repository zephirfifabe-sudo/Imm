// Personnages "réalistes" (Kenney Animated Characters, CC0) + modèles 3D Kenney (meubles, voitures, ville).
// - peau dessinée sur mesure (couleurs de cheveux, teint, vêtements) à partir d'un modèle de texture ;
// - expressions du visage redessinées dans la texture (horreur, cri, blasé…) ;
// - animations Kenney (idle, walk, run…) + poses faites main (assis, bras…).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const L = new GLTFLoader();
const R = 'modeles3d/';
const corps = {}, clips = {}, objets = {};
let gabarit = null;

const ANIMS = ['idle', 'walk', 'run', 'jump', 'crouch', 'death', 'punch', 'kick', 'attack', 'shoot'];
const CORPS = { homme: 'character-medium', femme: 'character-feminine', costaud: 'character-large', petit: 'character-small' };

export async function charger(listeObjets = []) {
  const img = new Image(); img.src = R + 'persos-anim/skins/skater-masculine.png';
  await img.decode(); gabarit = img;
  await Promise.all([
    ...Object.entries(CORPS).map(async ([k, f]) => { corps[k] = await L.loadAsync(`${R}persos-anim/${f}.glb`); }),
    ...ANIMS.map(async (a) => { const g = await L.loadAsync(`${R}persos-anim/animations/${a}.glb`); clips[a] = g.animations.find((c) => !c.name.startsWith('0.')); }),
    ...listeObjets.map(async (f) => { objets[f] = await L.loadAsync(R + f + '.glb'); }),
  ]);
}

// ---------- modèles 3D (meubles, voitures…) ----------
// objet('meubles/bathtub', { echelle: 2, couleurs: { nomMatériau: 0xff0000 } })
export function objet(nom, o = {}) {
  if (!objets[nom]) throw new Error('Modèle non chargé : ' + nom);
  const s = objets[nom].scene.clone(true);
  s.traverse((m) => {
    if (!m.isMesh) return;
    m.castShadow = m.receiveShadow = true;
    m.material = m.material.clone();
    const c = o.couleurs?.[m.material.name];
    if (c != null) m.material.color = new THREE.Color(c);
    if (o.teinte) m.material.color.multiply(new THREE.Color(o.teinte));
  });
  s.scale.setScalar(o.echelle ?? 2);
  const g = new THREE.Group(); g.add(s);
  return g;
}

// ---------- peau ----------
const hex = (c) => '#' + new THREE.Color(c).getHexString();
const rgb = (c) => { const k = new THREE.Color(c), o = {}; k.getRGB(o, THREE.SRGBColorSpace); return [o.r * 255, o.g * 255, o.b * 255]; };
const dist = (d, i, c) => Math.abs(d[i] - c[0]) + Math.abs(d[i + 1] - c[1]) + Math.abs(d[i + 2] - c[2]);
function teinter(d, i, src, dst) { // garde l'ombrage relatif
  const ls = (src[0] + src[1] + src[2]) / 3 || 1, lp = (d[i] + d[i + 1] + d[i + 2]) / 3, k = lp / ls;
  d[i] = Math.min(255, dst[0] * k); d[i + 1] = Math.min(255, dst[1] * k); d[i + 2] = Math.min(255, dst[2] * k);
}
const T = { cheveux: rgb(0x4d160e), peau: rgb(0xf59473), peau2: rgb(0xf58c6a), basket: rgb(0x38bb96), gant: rgb(0x222222), orange: rgb(0xe4783e) };

function fabriquerPeau(p) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1024;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(gabarit, 0, 0, 1024, 1024);
  const im = g.getImageData(0, 0, 1024, 1024), d = im.data;
  const cH = rgb(p.cheveux), cP = rgb(p.teint), cB = rgb(p.chaussures);
  for (let y = 0; y < 1024; y++) for (let x = 0; x < 1024; x++) {
    const i = (y * 1024 + x) * 4;
    const zoneTete = x < 640 && y < 490, zoneHautDroite = x >= 640 && y < 134;
    if ((zoneTete || zoneHautDroite) && (dist(d, i, T.cheveux) < 70 || (zoneHautDroite && dist(d, i, T.orange) < 90))) { teinter(d, i, T.cheveux, cH); continue; }
    if (x >= 640 && x < 824 && y >= 134 && y < 524) { if (dist(d, i, T.basket) < 120) teinter(d, i, T.basket, cB); continue; }
    if (x >= 824 && y < 764 && dist(d, i, T.gant) < 120) { d[i] = cP[0] * 0.97; d[i + 1] = cP[1] * 0.97; d[i + 2] = cP[2] * 0.97; continue; }
    if (dist(d, i, T.peau) < 60 || dist(d, i, T.peau2) < 60) teinter(d, i, T.peau, cP);
  }
  g.putImageData(im, 0, 0);
  // haut : uni avec léger dégradé (+ motif éventuel)
  const dg = g.createLinearGradient(0, 490, 0, 1024); dg.addColorStop(0, hex(p.haut)); dg.addColorStop(1, hex(new THREE.Color(p.haut).multiplyScalar(0.8)));
  g.fillStyle = dg; g.fillRect(0, 490, 611, 534);
  if (p.motif) p.motif(g);
  // bas
  const db = g.createLinearGradient(0, 764, 0, 1024); db.addColorStop(0, hex(p.bas)); db.addColorStop(1, hex(new THREE.Color(p.bas).multiplyScalar(0.75)));
  g.fillStyle = db; g.fillRect(611, 764, 413, 260);
  const base = g.getImageData(0, 0, 1024, 1024);
  const tex = new THREE.CanvasTexture(cv); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return { cv, g, base, tex };
}

// ---------- visage ----------
// zone du visage dans la texture (repères du gabarit)
const OG = [286, 219], OD = [356, 219], BOUCHE = [322, 276];
function dessinerVisage(pe, p, expr, t, parle, graine) {
  const g = pe.g;
  g.putImageData(pe.base, 0, 0, 236, 176, 172, 140);
  // efface les traits d'origine
  g.fillStyle = hex(p.teint);
  g.beginPath(); g.ellipse(321, 248, 64, 54, 0, 0, Math.PI * 2); g.fill();
  g.fillRect(262, 186, 120, 40);
  const encre = '#1c0d0b', cil = hex(new THREE.Color(p.cheveux).multiplyScalar(0.9));
  const ombre = hex(new THREE.Color(p.teint).multiplyScalar(0.85));
  // nez
  g.fillStyle = ombre; g.beginPath(); g.ellipse(321, 243, 10, 6, 0, 0, Math.PI * 2); g.fill();
  if (p.joues) { g.fillStyle = 'rgba(255,90,110,0.35)'; for (const x of [272, 370]) { g.beginPath(); g.ellipse(x, 252, 14, 8, 0, 0, Math.PI * 2); g.fill(); } }
  const cligne = ((t + (graine % 7) * 0.37) % 3.1) < 0.12 && !['horreur', 'cri', 'choc'].includes(expr);
  const yeux = (style) => {
    for (const [s, [x, y]] of [[-1, OG], [1, OD]]) {
      if (cligne || style === 'ferme') { g.strokeStyle = encre; g.lineWidth = 5; g.beginPath(); g.moveTo(x - 11, y); g.quadraticCurveTo(x, y + 6, x + 11, y); g.stroke(); continue; }
      if (style === 'content') { g.strokeStyle = encre; g.lineWidth = 5; g.beginPath(); g.moveTo(x - 11, y + 3); g.quadraticCurveTo(x, y - 9, x + 11, y + 3); g.stroke(); continue; }
      if (style === 'coeur') { g.fillStyle = '#ff2a55'; g.beginPath(); g.moveTo(x, y + 10); g.bezierCurveTo(x - 18, y - 2, x - 9, y - 16, x, y - 6); g.bezierCurveTo(x + 9, y - 16, x + 18, y - 2, x, y + 10); g.fill(); continue; }
      if (style === 'grand') { g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x, y, 17, 19, 0, 0, Math.PI * 2); g.fill(); g.strokeStyle = encre; g.lineWidth = 2.5; g.stroke();
        g.fillStyle = encre; g.beginPath(); g.arc(x + s * -2, y + 1, 5.5, 0, Math.PI * 2); g.fill(); continue; }
      if (style === 'mi') { g.fillStyle = encre; g.beginPath(); g.ellipse(x, y + 3, 10, 6, 0, 0, Math.PI); g.fill(); g.strokeStyle = encre; g.lineWidth = 4; g.beginPath(); g.moveTo(x - 13, y + 1); g.lineTo(x + 13, y + 1); g.stroke(); continue; }
      g.fillStyle = encre; g.beginPath(); g.ellipse(x, y, 10, 11, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.8)'; g.beginPath(); g.arc(x + 3, y - 4, 3, 0, Math.PI * 2); g.fill();
    }
  };
  const sourcils = (hautInt, hautExt, epais = 7) => { // hauteurs (px vers le haut) côté nez / côté tempe
    g.strokeStyle = cil; g.lineWidth = epais; g.lineCap = 'round';
    for (const [s, [x, y]] of [[-1, OG], [1, OD]]) { g.beginPath(); g.moveTo(x - s * 13, y - 22 - hautInt); g.lineTo(x + s * 14, y - 22 - hautExt); g.stroke(); }
  };
  const bouche = (forme) => {
    const [x, y] = BOUCHE; g.fillStyle = '#5a1a16'; g.strokeStyle = '#5a1a16'; g.lineWidth = 5; g.lineCap = 'round';
    if (forme === 'sourire') { g.beginPath(); g.moveTo(x - 20, y - 4); g.quadraticCurveTo(x, y + 14, x + 20, y - 4); g.stroke(); }
    else if (forme === 'grandsourire') { g.beginPath(); g.moveTo(x - 22, y - 6); g.quadraticCurveTo(x, y + 22, x + 22, y - 6); g.closePath(); g.fill(); g.fillStyle = '#fff'; g.fillRect(x - 16, y - 5, 32, 5); }
    else if (forme === 'triste') { g.beginPath(); g.moveTo(x - 16, y + 6); g.quadraticCurveTo(x, y - 8, x + 16, y + 6); g.stroke(); }
    else if (forme === 'plat') { g.beginPath(); g.moveTo(x - 14, y); g.lineTo(x + 14, y); g.stroke(); }
    else if (forme === 'o') { g.beginPath(); g.ellipse(x, y + 2, 9, 12, 0, 0, Math.PI * 2); g.fill(); }
    else if (forme === 'cri') { g.beginPath(); g.ellipse(x, y + 6, 20, 26, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = '#fff'; g.fillRect(x - 13, y - 18, 26, 6); g.fillStyle = '#d2555a'; g.beginPath(); g.ellipse(x, y + 22, 11, 7, 0, 0, Math.PI * 2); g.fill(); }
    else if (forme === 'parle') { const k = Math.abs(Math.sin(t * 13 + graine)); g.beginPath(); g.ellipse(x, y + 2, 13 - 2 * k, 3 + 10 * k, 0, 0, Math.PI * 2); g.fill(); }
    else { g.beginPath(); g.moveTo(x - 10, y + 1); g.lineTo(x + 10, y + 1); g.stroke(); }
  };
  const E = {
    neutre: ['normal', [0, 0], 'neutre'], content: ['content', [3, 0], 'grandsourire'], sourire: ['normal', [2, 0], 'sourire'],
    horreur: ['grand', [16, 10], 'cri'], cri: ['grand', [14, 4], 'cri'], choc: ['grand', [12, 8], 'o'], triste: ['normal', [10, -4], 'triste'],
    pleure: ['ferme', [10, -4], 'triste'], blase: ['mi', [-2, -2], 'plat'], colere: ['normal', [-10, 4], 'triste'], ferme: ['ferme', [0, 0], 'neutre'],
    amoureux: ['coeur', [6, 2], 'sourire'], fier: ['content', [6, 6], 'sourire'], louche: ['mi', [-6, 6], 'plat'],
  }[expr] ?? ['normal', [0, 0], 'neutre'];
  yeux(E[0]);
  sourcils(E[1][0], E[1][1]);
  if (p.moustache) { g.fillStyle = cil; g.beginPath(); g.ellipse(310, 262, 16, 6, -0.25, 0, Math.PI * 2); g.ellipse(334, 262, 16, 6, 0.25, 0, Math.PI * 2); g.fill(); }
  bouche(parle ? 'parle' : E[2]);
  if (p.levres && !parle) { /* rien : la bouche suffit */ }
  if (expr === 'pleure') { g.fillStyle = 'rgba(80,170,255,0.9)'; for (const [x, y] of [OG, OD]) { g.fillRect(x - 4, y + 4, 8, 34 + 10 * Math.sin(t * 6)); } }
  pe.tex.needsUpdate = true;
}

// ---------- personnage ----------
// humain({ corps: 'homme'|'femme'|'costaud'|'petit', teint, cheveux, haut, bas, chaussures, moustache, coiffure: 'chignon'|'queue'|'chauve', taille })
export function humain(o = {}) {
  const p = { corps: 'homme', teint: 0xf2b08c, cheveux: 0x3b2416, haut: 0x4a6fa5, bas: 0x2f3a4a, chaussures: 0xf0f0f0, taille: 1.78, ...o };
  const src = corps[p.corps];
  const modele = SkeletonUtils.clone(src.scene);
  const pe = fabriquerPeau(p);
  const matiere = new THREE.MeshStandardMaterial({ map: pe.tex, roughness: 0.75 });
  modele.traverse((m) => { if (m.isMesh) { m.material = matiere; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; } });
  const os = {}; modele.traverse((b) => { if (b.isBone) os[b.name] = b; });
  const boite = new THREE.Box3().setFromObject(src.scene);
  const k = p.taille / (boite.max.y - boite.min.y) * (p.corps === 'homme' || p.corps === 'costaud' ? 1.0 : 1.0);
  modele.scale.setScalar(k);
  const g = new THREE.Group(); g.add(modele);
  const mixer = new THREE.AnimationMixer(modele);
  const actions = {}; for (const a of ANIMS) actions[a] = mixer.clipAction(clips[a]);
  const graine = Math.floor(Math.random() * 1000);

  // coiffure 3D éventuelle (attachée à la tête)
  const tete = os.Head;
  const ajouterTete = (obj) => { attacher(h, 'Head', obj); return obj; };
  const h = { g, os, mixer, p, peau: pe, modele, k };
  const mh = new THREE.MeshStandardMaterial({ color: p.cheveux, roughness: 0.8 });
  if (p.coiffure === 'chignon') ajouterTete(new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 14), mh)).position.set(0, 0.2, -0.08);
  if (p.coiffure === 'queue') { const q = ajouterTete(new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.16, 6, 12), mh)); q.position.set(0, 0.06, -0.14); q.rotation.x = 0.5; }
  if (p.coiffure === 'longs') { const q = ajouterTete(new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.16, 6, 16), mh)); q.position.set(0, 0.0, -0.08); q.scale.set(1.15, 1, 0.6); }

  // joue une animation à l'instant t (déterministe)
  h.pose = (nom = 'idle', t = 0, vitesse = 1, boucle = true) => {
    for (const a of Object.values(actions)) a.stop();
    const a = actions[nom]; a.reset(); a.play();
    const d = a.getClip().duration, tt = t * vitesse;
    a.time = boucle ? tt % d : Math.min(tt, d - 0.001);
    mixer.update(0);
  };
  // mélange deux animations (poids de b entre 0 et 1)
  h.melange = (a, b, w, t, va = 1, vb = 1) => {
    for (const x of Object.values(actions)) x.stop();
    const A = actions[a], B = actions[b];
    A.reset().play(); B.reset().play();
    A.time = (t * va) % A.getClip().duration; B.time = (t * vb) % B.getClip().duration;
    A.setEffectiveWeight(1 - w); B.setEffectiveWeight(w);
    mixer.update(0);
    A.setEffectiveWeight(1); B.setEffectiveWeight(1);
  };
  h.visage = (expr = 'neutre', t = 0, parle = false) => {
    const cle = expr + (parle ? Math.floor(t * 24) : '') + (Math.floor(t * 24));
    if (h._cle === cle) return; h._cle = cle;
    dessinerVisage(pe, p, expr, t, parle, graine);
  };
  // rotations faites main après l'animation (en radians, sur les axes locaux)
  h.tourner = (nomOs, x = 0, y = 0, z = 0) => { const b = os[nomOs]; if (b) { const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z)); b.quaternion.multiply(q); } };
  h.monde = (nomOs) => os[nomOs].getWorldPosition(new THREE.Vector3());
  // oriente un os (bras, avant-bras, cuisse…) dans une direction donnée, exprimée dans le repère du personnage
  // (x = sa gauche, y = haut, z = devant lui)
  h.viser = (nomOs, x, y, z) => {
    const b = os[nomOs]; if (!b) return;
    const enfant = b.children.find((c) => c.isBone); if (!enfant) return;
    g.updateMatrixWorld(true);
    const p0 = b.getWorldPosition(new THREE.Vector3()), p1 = enfant.getWorldPosition(new THREE.Vector3());
    const cur = p1.sub(p0).normalize();
    const qg = g.getWorldQuaternion(new THREE.Quaternion());
    const voulu = new THREE.Vector3(x, y, z).normalize().applyQuaternion(qg);
    const delta = new THREE.Quaternion().setFromUnitVectors(cur, voulu);
    const qw = b.getWorldQuaternion(new THREE.Quaternion());
    const qp = b.parent.getWorldQuaternion(new THREE.Quaternion());
    b.quaternion.copy(qp.invert().multiply(delta.multiply(qw)));
    b.updateMatrixWorld(true);
  };
  return h;
}

// attache un objet à un os en compensant l'échelle du squelette
export function attacher(h, nomOs, obj) {
  const b = h.os[nomOs];
  h.g.updateMatrixWorld(true);
  const s = new THREE.Vector3(); b.getWorldScale(s);
  const gs = new THREE.Vector3(); h.g.getWorldScale(gs);
  const pivot = new THREE.Group(); pivot.scale.set(gs.x / s.x, gs.y / s.y, gs.z / s.z);
  pivot.add(obj); b.add(pivot);
  return obj;
}
