// Épisode 2 : « On repeint juste le salon » (rénovation en couple)
// Personnages réalistes Kenney + meubles Kenney + éclairage HDR d'intérieur.
import * as E from './scene.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { charger, humain, objet } from './humains.js';

const { THREE, decors, base, mat, box, rbox, sphere, cyl, capsule, at, sc, rot, texture, texCarrelage, texParquet, rnd, V, coeur3D, ecranCanvas, POLICE, rondRect } = E;

const MEUBLES = ['loungeSofa', 'loungeDesignSofa', 'kitchenCabinet', 'kitchenSink', 'kitchenStove', 'kitchenFridgeLarge', 'kitchenCabinetUpper', 'kitchenCabinetUpperDouble',
  'bathtub', 'televisionModern', 'cabinetTelevision', 'rugRectangle', 'pottedPlant', 'lampRoundFloor', 'bedDouble', 'sideTable', 'lampRoundTable', 'pillow', 'tableCoffee',
  'kitchenBar', 'bookcaseOpen', 'books', 'plantSmall1', 'toaster', 'kitchenBlender', 'radio', 'cardboardBoxClosed', 'cardboardBoxOpen', 'trashcan', 'coatRackStanding'];
const AUTRES = ['voitures/sedan', 'voitures/van', 'ville/building-type-b', 'ville/fence-1x3', 'ville/tree-large', 'ville/tree-small', 'ville/planter', 'ville/path-long'];
const ENVS = {};
async function chargerHDR() {
  const L = new RGBELoader();
  for (const n of ['jour1', 'nuit']) {
    const t = await L.loadAsync(`modeles3d/hdr/${n}.hdr`);
    t.mapping = THREE.EquirectangularReflectionMapping;
    ENVS[n] = E.pmrem.fromEquirectangular(t).texture; t.dispose();
  }
}
export const pret = Promise.all([charger([...MEUBLES.map((m) => 'meubles/' + m), ...AUTRES]), chargerHDR()]);

// ---------- outils ----------
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const k01 = (t, a, b) => clamp((t - a) / (b - a));
const doux = (x) => x * x * (3 - 2 * x);
const S = () => E.scene;
function plateau(fond, o = {}) {
  base(fond, { env: 0.8, cle: 1.6, contre: 0.6, hemi: 0.15, ...o });
  if (o.hdr !== false) { S().environment = ENVS[o.nuit ? 'nuit' : 'jour1']; S().environmentIntensity = o.env ?? 0.8; }
}
function cam(px, py, pz, lx, ly, lz, fov = 40) {
  const c = E.camera; c.position.set(px, py, pz); c.lookAt(lx, ly, lz);
  if (c.fov !== fov) { c.fov = fov; c.updateProjectionMatrix(); }
}
const ajout = (o) => { S().add(o); return o; };
function meuble(nom, x, y, z, ry = 0, o = {}) { const m = objet('meubles/' + nom, o); m.position.set(x, y, z); m.rotation.y = ry; return ajout(m); }
function canvasTex(w, h, dessin) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; dessin(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function pancarte(texte, w, h, fond = '#ffffff', encre = '#111111', taille = 0.42, sousTexte = null) {
  const t = canvasTex(1024, Math.round(1024 * h / w), (g, W, H) => {
    g.fillStyle = fond; g.fillRect(0, 0, W, H);
    g.fillStyle = encre; g.textAlign = 'center'; g.textBaseline = 'middle';
    const lignes = texte.split('\n'); const fs = Math.round(H * taille / Math.max(1, lignes.length * 0.85));
    const ajuste = (txt, poids, taille) => { g.font = POLICE(poids, taille); const w = g.measureText(txt).width; if (w > W * 0.9) g.font = POLICE(poids, Math.floor(taille * W * 0.9 / w)); };
    lignes.forEach((l, i) => { ajuste(l, 900, fs); g.fillText(l, W / 2, H / 2 + (i - (lignes.length - 1) / 2) * fs * 1.05 - (sousTexte ? H * 0.1 : 0)); });
    if (sousTexte) { ajuste(sousTexte, 700, Math.round(H * 0.16)); g.fillText(sousTexte, W / 2, H * 0.8); }
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 }));
}

// ---------- casting ----------
const CAST = {
  toi: { corps: 'homme', teint: 0xf0b896, cheveux: 0x3a2416, haut: 0x5b8fd6, bas: 0x2b3445, chaussures: 0xf2f2f2 },
  meuf: { corps: 'femme', teint: 0xf3c3a3, cheveux: 0x7a4322, haut: 0xe8869a, bas: 0x30364a, chaussures: 0xffffff, coiffure: 'queue', joues: true, taille: 1.68 },
  voisin: { corps: 'costaud', teint: 0xe6a882, cheveux: 0x2a2a2a, haut: 0xf4f1ea, bas: 0xf4f1ea, chaussures: 0xb08a6a, moustache: true, taille: 1.82 },
  beaupere: { corps: 'costaud', teint: 0xe9a37e, cheveux: 0xb4b4b4, haut: 0x6b7d4f, bas: 0x5a4632, chaussures: 0x4a3a2a, moustache: true, taille: 1.74 },
  historien: { corps: 'homme', teint: 0xf2c6a8, cheveux: 0xe6e6e6, haut: 0x7a5b3e, bas: 0x4a4038, chaussures: 0x3a2a1a, taille: 1.72 },
};
const TOURISTES = [
  { corps: 'homme', teint: 0xf6d2b8, cheveux: 0xe2c27a, haut: 0xf2d33a, bas: 0x2d6aa8 },
  { corps: 'femme', teint: 0xe6b48e, cheveux: 0x161616, haut: 0x3fb37f, bas: 0xf0f0f0, coiffure: 'chignon' },
  { corps: 'costaud', teint: 0xc78a62, cheveux: 0x222222, haut: 0xff7a3a, bas: 0x7a6a50 },
  { corps: 'femme', teint: 0xf4ccb0, cheveux: 0xc85a2a, haut: 0x8a5cd6, bas: 0x2a2a3a, coiffure: 'longs' },
  { corps: 'petit', teint: 0xf2c6a8, cheveux: 0x5a3a20, haut: 0xff4a6a, bas: 0x3a4a8a },
  { corps: 'homme', teint: 0x8a5a3c, cheveux: 0x111111, haut: 0xffffff, bas: 0x8a8a8a },
];
function acteur(nom, x = 0, z = 0, ry = 0) { const h = humain(typeof nom === 'string' ? CAST[nom] : nom); h.g.position.set(x, 0, z); h.g.rotation.y = ry; ajout(h.g); return h; }
const regarder = (h, x, z) => { h.g.rotation.y = Math.atan2(x - h.g.position.x, z - h.g.position.z); };

// ---------- poses ----------
function assis(h, siege = 0.45, ecart = 0.12) {
  h.viser('LeftUpLeg', ecart, -0.08, 1); h.viser('RightUpLeg', -ecart, -0.08, 1);
  h.viser('LeftLeg', 0.03, -1, 0.08); h.viser('RightLeg', -0.03, -1, 0.08);
  h.g.updateMatrixWorld(true);
  const hy = h.monde('Hips').y - h.g.position.y;
  h.g.position.y = siege + 0.06 - hy;
}
function brasCroises(h) {
  h.viser('RightArm', 0.2, -0.85, 0.45); h.viser('RightForeArm', 0.95, 0.15, 0.3);
  h.viser('LeftArm', -0.2, -0.85, 0.45); h.viser('LeftForeArm', -0.95, 0.2, 0.32);
}
function pointer(h, x, y, z, cote = 'Right') { h.viser(cote + 'Arm', x, y, z); h.viser(cote + 'ForeArm', x, y, z); }
function brasEnAvant(h, haut = -0.3, ecart = 0.25, plie = 0.4) {
  h.viser('RightArm', -ecart, haut - 0.4, 0.7); h.viser('RightForeArm', ecart * 0.5, haut + plie, 1);
  h.viser('LeftArm', ecart, haut - 0.4, 0.7); h.viser('LeftForeArm', -ecart * 0.5, haut + plie, 1);
}
function brasEnLAir(h, t, agite = true) {
  const a = agite ? Math.sin(t * 16) * 0.25 : 0;
  h.viser('RightArm', -0.5, 1, 0.1 + a); h.viser('RightForeArm', -0.2, 1, 0.2 - a);
  h.viser('LeftArm', 0.5, 1, 0.1 - a); h.viser('LeftForeArm', 0.2, 1, 0.2 + a);
}
function tete(h, lacet = 0, tangage = 0) { h.tourner('Head', tangage, lacet, 0); }
// place un accessoire dans la main (son axe +y suit l'avant-bras, prolongé)
function tenir(prop, h, cote = 'Right', decal = 0, axe = null) {
  const main = h.monde(cote + 'Hand'), coude = h.monde(cote + 'ForeArm');
  const d = main.clone().sub(coude).normalize();
  prop.position.copy(main).addScaledVector(d, 0.08 + decal);
  prop.quaternion.setFromUnitVectors(V(0, 1, 0), axe ? axe : d);
}

// ---------- accessoires ----------
const BOIS = 0x9a6a3a;
function masse() { const g = new THREE.Group(); g.add(at(cyl(0.02, 0.022, 0.85, BOIS), 0, 0.3, 0)); g.add(at(rbox(0.12, 0.22, 0.12, 0.02, 0x3a3a40, { metalness: 0.6, roughness: 0.4 }), 0, 0.74, 0)); return g; }
function perceuse() { const g = new THREE.Group(); g.add(at(rbox(0.07, 0.16, 0.06, 0.02, 0xf2c200), 0, 0.04, 0)); g.add(at(rot(rbox(0.07, 0.07, 0.22, 0.02, 0xf2c200), 0, 0, 0), 0, 0.13, 0.08)); g.add(at(rot(cyl(0.008, 0.008, 0.14, 0x999999, { metalness: 1 }), Math.PI / 2, 0, 0), 0, 0.13, 0.26)); g.add(at(box(0.06, 0.05, 0.06, 0x222222), 0, -0.06, 0)); return g; }
function pelle() { const g = new THREE.Group(); g.add(at(cyl(0.016, 0.016, 1.0, BOIS), 0, 0.35, 0)); g.add(at(rbox(0.2, 0.26, 0.03, 0.01, 0x7a7a80, { metalness: 0.7, roughness: 0.4 }), 0, 0.92, 0)); return g; }
function serpillere() { const g = new THREE.Group(); g.add(at(cyl(0.014, 0.014, 1.2, 0x3a6ad6), 0, 0.45, 0)); g.add(at(cyl(0.11, 0.14, 0.12, 0xe8e2d0, { roughness: 1 }), 0, 1.08, 0)); return g; }
function telephone(ecran = 0xbfe0ff) { const g = new THREE.Group(); g.add(rbox(0.075, 0.15, 0.01, 0.006, 0x151515)); g.add(at(box(0.066, 0.135, 0.002, 0xffffff, { emissive: ecran, emissiveIntensity: 1.4 }), 0, 0, 0.006)); return g; }
function drapeau() { const g = new THREE.Group(); g.add(at(cyl(0.008, 0.008, 0.8, 0x333333), 0, 0.3, 0)); g.add(at(box(0.22, 0.14, 0.005, 0xff3a6a), 0.11, 0.62, 0)); return g; }
function canard() { const g = new THREE.Group(); g.add(sc(sphere(0.07, 0xffd21a, { roughness: 0.3 }), 1.2, 0.8, 1)); g.add(at(sphere(0.045, 0xffd21a, { roughness: 0.3 }), 0.05, 0.07, 0)); g.add(at(sc(sphere(0.02, 0xff7a1a), 1.5, 0.6, 1), 0.1, 0.07, 0)); return g; }
const ETIQ_POT = {};
function potPeinture(texte, teinte = '#f4efe2') {
  const g = new THREE.Group();
  const cle = texte + teinte;
  if (!ETIQ_POT[cle]) ETIQ_POT[cle] = canvasTex(1024, 256, (c, W, H) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H); c.fillStyle = teinte; c.fillRect(0, H * 0.55, W, H * 0.45);
    c.strokeStyle = '#ccc'; c.lineWidth = 4; c.strokeRect(0, H * 0.55, W, H * 0.45);
    c.textAlign = 'center';
    for (const x of [W / 4, 3 * W / 4]) {
      c.fillStyle = '#1a3a7a'; c.font = POLICE(900, 34); c.fillText('PEINTURE', x, 52);
      c.fillStyle = '#111'; c.font = POLICE(900, 40); const w = c.measureText(texte.toUpperCase()).width; if (w > W * 0.22) c.font = POLICE(900, Math.floor(40 * W * 0.22 / w));
      c.fillText(texte.toUpperCase(), x, 112);
    }
  });
  const corps = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.2, 32, 1, true), new THREE.MeshStandardMaterial({ map: ETIQ_POT[cle], roughness: 0.4, side: THREE.DoubleSide }));
  corps.rotation.y = -Math.PI / 2; corps.castShadow = true; g.add(corps);
  g.add(at(cyl(0.122, 0.122, 0.015, 0xc8c8c8, { metalness: 0.8, roughness: 0.3 }), 0, 0.105, 0));
  g.add(at(cyl(0.12, 0.12, 0.01, 0xaaaaaa, { metalness: 0.8 }), 0, -0.1, 0));
  return g;
}
function pluie(parent, n, couleur, taille, o = {}) {
  const geo = new THREE.SphereGeometry(taille, 8, 6), m = mat(couleur, { roughness: 0.15, transparent: !!o.opacite, opacity: o.opacite ?? 1, emissive: o.emissif ?? 0, emissiveIntensity: o.emissif ? 1 : 0 });
  const im = new THREE.InstancedMesh(geo, m, n); im.castShadow = false; parent.add(im); return im;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
function placer(im, i, x, y, z, s = 1) { _p.set(x, y, z); _s.setScalar(s); _m.compose(_p, _q, _s); im.setMatrixAt(i, _m); }

// ---------- l'appartement ----------
// etat : { mur: 'intact'|'casse', plafond, voisinCanape, baignoire, fouille, musee, nuit, eau }
const MUR_SALON = 0xd9cdb2, MUR_CUISINE = 0xcfe0d6;
function appart(e = {}) {
  const R = {};
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(8, 4.7), new THREE.MeshStandardMaterial({ map: texture(texParquet, 512, [3, 2]), roughness: 0.55 }));
  sol.rotation.x = -Math.PI / 2; sol.position.set(0, 0, 1.15); sol.receiveShadow = true; ajout(sol);
  const solC = new THREE.Mesh(new THREE.PlaneGeometry(8, 2.8), new THREE.MeshStandardMaterial({ map: texture(texCarrelage('#eeeae2', '#c9c2b4', 8), 512, [5, 2]), roughness: 0.3 }));
  solC.rotation.x = -Math.PI / 2; solC.position.set(0, 0.002, -2.6); solC.receiveShadow = true; ajout(solC);
  const mS = mat(MUR_SALON, { roughness: 0.9 }), mC = mat(MUR_CUISINE, { roughness: 0.9 });
  ajout(at(box(8, 2.8, 0.15, mC), 0, 1.4, -4.07));
  ajout(at(box(0.15, 2.8, 8, mS), -4.07, 1.4, -0.5));
  ajout(at(box(0.15, 2.8, 8, mS), 4.07, 1.4, -0.5));
  // plinthes
  ajout(at(box(0.02, 0.1, 4.7, 0xf4f0e8), -3.99, 0.05, 1.15));
  // fenêtre à gauche (lumière du jour)
  ajout(at(box(0.04, 1.3, 1.5, 0xffffff, e.nuit ? { emissive: 0x0a1630, emissiveIntensity: 1 } : { emissive: 0xdfefff, emissiveIntensity: 1.5 }), -3.98, 1.6, 1.6));
  // la cloison salon / cuisine (z = -1.2)
  R.cloison = new THREE.Group(); ajout(R.cloison);
  if (e.mur !== 'casse') {
    R.cloison.add(at(box(5.3, 2.8, 0.14, mS), -1.35, 1.4, -1.2));
    R.cloison.add(at(box(1.9, 2.8, 0.14, mS), 3.05, 1.4, -1.2));
    R.cloison.add(at(box(0.8, 0.7, 0.14, mS), 1.7, 2.45, -1.2));
    // tableau + interrupteur
    R.cloison.add(at(box(0.9, 0.65, 0.04, 0x6a4a2a), -1.6, 1.65, -1.11));
    R.cloison.add(at(box(0.8, 0.55, 0.02, 0x8fb6d8, { roughness: 0.4 }), -1.6, 1.65, -1.09));
  } else {
    // restes : moignons de mur, briques, gravats
    const brique = mat(0xb5603e, { roughness: 0.95 });
    R.cloison.add(at(box(0.9, 2.8, 0.14, mS), -3.55, 1.4, -1.2));
    R.cloison.add(at(box(1.3, 2.8, 0.14, mS), 3.35, 1.4, -1.2));
    R.cloison.add(at(box(6.2, 0.35, 0.14, mS), 0, 2.62, -1.2));
    for (let i = 0; i < 14; i++) {
      const cote = i % 2 ? -3.05 : 2.65, y = rnd(i) * 2.4;
      R.cloison.add(at(rot(box(0.25, 0.1, 0.14, brique), 0, 0, (rnd(i * 3) - 0.5) * 0.4), cote + (rnd(i * 7) - 0.5) * 0.2, y + 0.1, -1.2));
    }
    R.gravats = new THREE.Group(); ajout(R.gravats);
    for (let i = 0; i < 40; i++) {
      const s = 0.08 + rnd(i * 5) * 0.22;
      R.gravats.add(at(rot(box(s, s * 0.6, s * 0.8, i % 3 ? mS : brique), rnd(i) * 3, rnd(i * 2) * 3, rnd(i * 4) * 3), (rnd(i * 11) - 0.5) * 5.4, s * 0.25, -1.2 + (rnd(i * 13) - 0.5) * 1.4));
    }
  }
  // plafond (avec trou au-dessus de la cuisine)
  const mP = mat(0xf2f0ea, { roughness: 1 });
  if (e.plafond) {
    ajout(at(box(8, 0.2, 2.7, mP), 0, 2.9, 1.95));
    ajout(at(box(8, 0.2, 1.2, mP), 0, 2.9, -3.5));
    ajout(at(box(3, 0.2, 2.1, mP), -2.5, 2.9, -1.95));
    ajout(at(box(2.5, 0.2, 2.1, mP), 2.75, 2.9, -1.95));
    for (let i = 0; i < 12; i++) ajout(at(rot(box(0.3, 0.15, 0.25, mP), rnd(i), rnd(i * 2), 0), -1 + rnd(i * 3) * 2.5, 2.82, -2.9 + rnd(i * 5) * 1.9));
    const haut = new THREE.PointLight(0xffd7a0, 2.5, 4); haut.position.set(0.2, 3.6, -1.9); ajout(haut);
    ajout(at(box(3, 0.05, 2.1, 0x7a5a3a), 0.25, 3.8, -1.95));
  } else ajout(at(box(8, 0.2, 8, mP), 0, 2.9, -0.5));
  // cuisine (fond)
  for (let i = 0; i < 5; i++) meuble(i === 2 ? 'kitchenSink' : i === 3 ? 'kitchenStove' : 'kitchenCabinet', -2.6 + i * 0.86, 0, -3.1);
  for (let i = 0; i < 4; i++) meuble('kitchenCabinetUpper', -2.6 + i * 0.86, 1.55, -3.55);
  meuble('kitchenFridgeLarge', 2.0, 0, -3.25);
  meuble('toaster', -1.6, 0.92, -3.4); meuble('kitchenBlender', -2.3, 0.92, -3.4);
  // salon
  if (!e.musee) {
    meuble('rugRectangle', -2.0, 0.005, 2.3, 0, { echelle: 2.4 });
    meuble('loungeSofa', -3.2, 0, 1.0, 0, { couleurs: { carpet: 0x6f8fb0 } });
    meuble('tableCoffee', -2.6, 0, 2.2);
    meuble('lampRoundFloor', -3.7, 0, -0.5);
    meuble('pottedPlant', 3.5, 0, 0.0);
    meuble('bookcaseOpen', 2.6, 0, -0.95, 0, { echelle: 2 });
    meuble('books', 2.7, 0.62, -1.05);
  }
  // le canapé du voisin (tombé)
  if (e.voisinCanape) {
    R.canapeVoisin = new THREE.Group(); ajout(R.canapeVoisin);
    const c = objet('meubles/loungeDesignSofa', { couleurs: { carpet: 0xb04a3a } }); c.position.set(-1.0, 0, 0.42); R.canapeVoisin.add(c);
    R.canapeVoisin.position.set(-0.6, 0, -2.3);
    R.tv = objet('meubles/televisionModern'); R.tv.position.set(-0.5, 0, 0.0); R.tv.rotation.y = Math.PI;
    const ecranTV = at(box(0.9, 0.5, 0.01, 0x000000, { emissive: 0x6ab0ff, emissiveIntensity: 2 }), 0, 0.52, -0.06); R.tv.add(ecranTV); R.ecranTV = ecranTV;
    R.lumTV = new THREE.PointLight(0x6ab0ff, 0, 3); R.lumTV.position.set(-0.5, 0.8, -0.6); ajout(R.lumTV);
    ajout(R.tv);
  }
  // la baignoire au milieu de la cuisine
  if (e.baignoire) {
    R.bain = new THREE.Group(); ajout(R.bain);
    const b = objet('meubles/bathtub', { echelle: 1.7 }); b.position.set(-1.01, 0, 0.48); R.bain.add(b);
    R.eau = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 0.75), new THREE.MeshStandardMaterial({ color: 0x9fd8ff, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.85 }));
    R.eau.rotation.x = -Math.PI / 2; R.eau.position.set(0, 0.6, 0); R.bain.add(R.eau);
    R.mousse = pluie(R.bain, 70, 0xffffff, 0.045, {});
    for (let i = 0; i < 70; i++) placer(R.mousse, i, (rnd(i) - 0.5) * 1.6, 0.62, (rnd(i * 3) - 0.5) * 0.6, 0.6 + rnd(i * 7));
    R.bain.position.set(0.6, 0, -2.2);
    R.canard = canard(); R.canard.position.set(0.3, 0.66, 0.1); R.bain.add(R.canard);
  }
  // les fouilles
  if (e.fouille) {
    R.fouille = new THREE.Group(); ajout(R.fouille);
    const mosa = canvasTex(1024, 1024, (g, W) => {
      g.fillStyle = '#d8c39a'; g.fillRect(0, 0, W, W);
      const cols = ['#a8452a', '#2a3a5a', '#e8dcc0', '#c89a3a', '#5a7a4a'];
      for (let i = 0; i < 64; i++) for (let j = 0; j < 64; j++) { g.fillStyle = cols[(i * 7 + j * 13 + ((i - 32) ** 2 + (j - 32) ** 2 < 300 ? 3 : 0)) % 5]; if ((i + j) % 3 === 0 || (i - 32) ** 2 + (j - 32) ** 2 < 300) g.fillRect(i * 16 + 1, j * 16 + 1, 14, 14); }
      g.strokeStyle = '#2a3a5a'; g.lineWidth = 40; g.strokeRect(60, 60, W - 120, W - 120);
      g.fillStyle = '#a8452a'; g.beginPath(); g.arc(W / 2, W / 2, 180, 0, 7); g.fill(); g.fillStyle = '#e8dcc0'; g.font = POLICE(900, 120); g.textAlign = 'center'; g.fillText('SPQR', W / 2, W / 2 + 40);
    });
    const fond = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.4), new THREE.MeshStandardMaterial({ map: mosa, roughness: 0.6 }));
    fond.rotation.x = -Math.PI / 2; fond.position.set(0, 0.012, 0); R.fouille.add(fond);
    const terre = mat(0x6a4a2e, { roughness: 1 });
    for (const [x, z, w, d] of [[0, -0.75, 2, 0.1], [0, 0.75, 2, 0.1], [-0.95, 0, 0.1, 1.5], [0.95, 0, 0.1, 1.5]]) R.fouille.add(at(box(w, 0.08, d, terre), x, 0.04, z));
    for (let i = 0; i < 18; i++) R.fouille.add(at(sc(sphere(0.12 + rnd(i) * 0.1, terre), 1, 0.5, 1), (rnd(i * 3) - 0.5) * 2.6, 0.02, (rnd(i * 5) > 0.5 ? 1 : -1) * (0.85 + rnd(i * 7) * 0.3)));
    const marbre = mat(0xf2ede0, { roughness: 0.5 });
    R.colonne = new THREE.Group(); R.fouille.add(R.colonne);
    R.colonne.add(at(cyl(0.16, 0.18, 0.8, marbre, {}, 16), 0, 0.05, 0)); R.colonne.add(at(box(0.45, 0.12, 0.45, marbre), 0, 0.5, 0));
    R.colonne.position.set(0.55, 0, -0.35); R.colonne.rotation.z = 0.15;
    R.fouille.add(at(rot(cyl(0.15, 0.16, 0.7, marbre, {}, 16), 0, 0.3, Math.PI / 2), -0.4, 0.16, 0.3));
    R.fouille.position.set(-1.6, 0.003, -2.3);
    // le sol de cuisine a un trou : on le recouvre autour (bord)
  }
  // le musée
  if (e.musee) {
    R.musee = new THREE.Group(); ajout(R.musee);
    const ban = pancarte('★ MUSÉE ★ MUSÉE ★ MUSÉE ★ MUSÉE ★', 5.6, 0.45, '#7a1f2a', '#f6e7c0', 0.6); ban.position.set(0, 2.35, -1.1); R.musee.add(ban);
    // cordons autour de la baignoire
    const laiton = mat(0xd4a83a, { metalness: 0.9, roughness: 0.3 }), velours = mat(0xb01a2a, { roughness: 0.8 });
    const poteaux = [[-0.7, -1.3], [1.9, -1.3], [1.9, -3.0], [-0.7, -3.0]];
    poteaux.forEach(([x, z]) => { R.musee.add(at(cyl(0.025, 0.025, 0.9, laiton), x, 0.45, z)); R.musee.add(at(sphere(0.05, laiton), x, 0.92, z)); R.musee.add(at(cyl(0.12, 0.12, 0.03, laiton), x, 0.015, z)); });
    for (let i = 0; i < 4; i++) { const [a, b] = [poteaux[i], poteaux[(i + 1) % 4]]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const c = cyl(0.02, 0.02, l, velours); c.position.set((a[0] + b[0]) / 2, 0.82, (a[1] + b[1]) / 2); c.rotation.set(Math.PI / 2, 0, 0); c.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]); c.rotateX(0); R.musee.add(c); c.lookAt(b[0], 0.82, b[1]); c.rotateX(Math.PI / 2); }
    // vitrines (reliques du chantier)
    R.vitrines = [];
    const vitrine = (x, z, relique, texte) => {
      const v = new THREE.Group(); v.position.set(x, 0, z); R.musee.add(v);
      v.add(at(box(0.6, 0.9, 0.6, 0xf4f1ea), 0, 0.45, 0));
      v.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.6, 0.58), new THREE.MeshStandardMaterial({ color: 0xdff2ff, transparent: true, opacity: 0.18, roughness: 0.05 })), 0, 1.2, 0));
      relique.position.set(0, 0.95, 0); v.add(relique);
      const p = pancarte(texte, 0.5, 0.16, '#ffffff', '#222', 0.42); p.position.set(0, 0.7, 0.305); v.add(p);
      const spot = new THREE.PointLight(0xfff0d0, e.nuit ? 1.5 : 0.6, 1.6); spot.position.set(0, 1.6, 0.2); v.add(spot);
      R.vitrines.push(v); return v;
    };
    const m = masse(); m.scale.setScalar(0.5); m.rotation.z = 0.6;
    vitrine(-3.2, 0.2, m, 'LA MASSE (2025)');
    const p = perceuse(); p.scale.setScalar(1.6); vitrine(-3.2, 1.6, p, 'PERCEUSE DU BEAU-PÈRE');
    vitrine(-2.0, -0.4, potPeinture('Lin naturel', '#efe6d2'), 'LE POT DU DRAME');
    // guichet
    R.guichet = new THREE.Group(); R.guichet.position.set(-2.4, 0, 2.6); R.musee.add(R.guichet);
    R.guichet.add(at(rbox(1.4, 1.05, 0.5, 0.03, 0x7a1f2a), 0, 0.525, 0));
    const tarif = pancarte('ENTRÉE 14 €', 1.1, 0.4, '#f6e7c0', '#7a1f2a', 0.55, 'tarif réduit : non'); tarif.position.set(0, 1.95, 0); R.guichet.add(tarif);
    R.guichet.add(at(cyl(0.015, 0.015, 0.9, 0x222), -0.45, 1.5, 0)); R.guichet.add(at(cyl(0.015, 0.015, 0.9, 0x222), 0.45, 1.5, 0));
    // boutique de souvenirs
    R.boutique = new THREE.Group(); R.boutique.position.set(2.7, 0, 1.4); R.musee.add(R.boutique);
    R.boutique.add(at(rbox(1.5, 0.95, 0.6, 0.03, 0xf4f1ea), 0, 0.475, 0));
    R.boutique.add(at(box(1.5, 0.05, 0.62, 0x2a6a8a), 0, 0.96, 0));
    for (let i = 0; i < 5; i++) { const mug = new THREE.Group(); mug.add(cyl(0.05, 0.045, 0.1, 0xffffff, { roughness: 0.3 })); mug.add(at(rot(new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.01, 8, 16), mat(0xffffff)), 0, 0, 0), 0.055, 0, 0)); mug.position.set(-0.55 + i * 0.27, 1.04, 0.1); R.boutique.add(mug); }
    const enseigne = pancarte('SOUVENIRS', 1.4, 0.32, '#2a6a8a', '#ffffff', 0.6); enseigne.position.set(0, 2.0, -0.3); R.boutique.add(enseigne);
    const affiche = pancarte('J’♥\nMA CUISINE\nOUVERTE', 0.6, 0.8, '#ffffff', '#b01a2a', 0.5); affiche.position.set(0.0, 1.45, -0.32); R.boutique.add(affiche);
    R.boutique.add(at(box(0.05, 1.4, 0.05, 0x333333), -0.7, 1.65, -0.3)); R.boutique.add(at(box(0.05, 1.4, 0.05, 0x333333), 0.7, 1.65, -0.3));
    // la vitre de la boutique (pour le regard final)
    R.vitreBoutique = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.3), new THREE.MeshStandardMaterial({ color: 0xcfe8ff, transparent: true, opacity: 0.15, roughness: 0.05, metalness: 0.2 }));
    R.vitreBoutique.position.set(0, 1.55, 0.45); R.boutique.add(R.vitreBoutique);
  }
  // éclairage intérieur
  const plafonnier = new THREE.PointLight(e.nuit ? 0xffc890 : 0xffe6c0, e.nuit ? 2.5 : 4, 9); plafonnier.position.set(-1, 2.5, 1.2); ajout(plafonnier);
  const cuisine = new THREE.PointLight(e.nuit ? 0x5a6a98 : 0xfff0d8, e.nuit ? 0.8 : 3, 6); cuisine.position.set(0.5, 2.4, -2.4); ajout(cuisine);
  R.plafonnier = plafonnier;
  return R;
}

// bandeau « journal de 20 heures » collé devant la caméra
function bandeauJT(titre, sous) {
  const ov = ecranCanvas(1, 16 / 9, 720);
  ov.mesh.material.transparent = true; ov.mesh.material.depthTest = false; ov.mesh.material.toneMapped = false; ov.mesh.renderOrder = 999;
  ajout(ov.mesh);
  return (t) => {
    const g = ov.g, W = ov.W, H = ov.H;
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#0a3a8a'; rondRect(g, 30, 60, 150, 90, 12); g.fill();
    g.fillStyle = '#fff'; g.font = POLICE(900, 56); g.textAlign = 'center'; g.fillText('20H', 105, 125);
    g.fillStyle = '#e02020'; g.fillRect(200, 80, 130, 46); g.fillStyle = '#fff'; g.font = POLICE(900, 30); g.fillText('DIRECT', 265, 113);
    const yb = H * 0.6;
    g.fillStyle = '#e02020'; g.fillRect(0, yb, W, 70); g.fillStyle = '#fff'; g.font = POLICE(900, 40); g.textAlign = 'left'; g.fillText('ÉDITION SPÉCIALE', 24, yb + 50);
    g.fillStyle = 'rgba(255,255,255,0.95)'; g.fillRect(0, yb + 70, W, 150);
    g.fillStyle = '#111'; g.font = POLICE(900, 40); { const w = g.measureText(titre).width; if (w > W - 48) g.font = POLICE(900, Math.floor(40 * (W - 48) / w)); } g.fillText(titre, 24, yb + 125);
    g.fillStyle = '#444'; g.font = POLICE(700, 30); g.fillText(sous, 24 + ((-t * 120) % 900) + 0, yb + 185);
    ov.tex.needsUpdate = true;
    const c = E.camera, d = 0.5, h = 2 * Math.tan(THREE.MathUtils.degToRad(c.fov / 2)) * d;
    ov.mesh.scale.set(h * c.aspect, h / (16 / 9), 1);
    ov.mesh.position.copy(c.position).add(V(0, 0, -d).applyQuaternion(c.quaternion));
    ov.mesh.quaternion.copy(c.quaternion);
  };
}

// =====================================================================
// Décor principal : l'appartement, plan par plan
// =====================================================================
decors.reno = (o = {}) => {
  const P = o.plan ?? 'debut', D = o.duree ?? 3;
  const ETATS = {
    debut: {}, masse: {}, effondrement: { plafond: true }, voisin_tele: { mur: 'casse', plafond: true, voisinCanape: true },
    tuyau: { mur: 'casse', plafond: true, voisinCanape: true }, bain: { mur: 'casse', plafond: true, baignoire: true }, voisin_bain: { mur: 'casse', plafond: true, baignoire: true, voisinCanape: true },
    fouille: { mur: 'casse', plafond: true, baignoire: true, fouille: true }, historien: { mur: 'casse', plafond: true, baignoire: true, fouille: true },
    chambre: {},
  };
  const e = ETATS[P] ?? { mur: 'casse', plafond: true, baignoire: true, fouille: true, musee: true, nuit: ['soir', 'manque', 'pots', 'regards', 'reponse', 'lin', 'fin'].includes(P) };
  plateau(e.nuit ? 0x0c1020 : 0xdfe6dc, { nuit: e.nuit, env: e.nuit ? 0.7 : 0.75, cle: e.nuit ? 0.6 : 1.4, posCle: [-5, 6, 4], contre: e.nuit ? 0.2 : 0.5, flou: o.flou });
  if (P === 'chambre') return planChambre(D);
  const R = appart(e);
  let maj = () => {};
  const T = (k) => k * D; // fraction du plan -> secondes

  if (P === 'debut') {
    const meuf = acteur('meuf', -0.6, 0.6, 0.5), toi = acteur('toi', 0.9, 1.4, -0.6);
    const tel = ajout(telephone());
    maj = (t) => {
      meuf.pose('idle', t); pointer(meuf, -0.85, 0.15, -0.5); tete(meuf, -0.4 + Math.sin(t * 2) * 0.05); meuf.visage('content', t, t < D * 0.8);
      toi.pose('idle', t + 1); toi.viser('RightArm', -0.15, -0.8, 0.5); toi.viser('RightForeArm', 0.1, 0.5, 1); tenir(tel, toi, 'Right', -0.03, V(0, 0.6, 0.8).normalize()); toi.visage('blase', t);
      cam(1.6 - t * 0.05, 1.55, 5.2, -0.7, 1.35, -0.6, 42);
    };
  } else if (P === 'masse') {
    const toi = acteur('toi', -0.6, -0.35, Math.PI), m = ajout(masse()), meuf = acteur('meuf', 1.6, 1.6, -2.4);
    const eclats = pluie(S(), 40, MUR_SALON, 0.04);
    const fissure = new THREE.Group(); ajout(fissure); fissure.position.set(-0.6, 1.3, -1.12);
    for (let i = 0; i < 9; i++) { const l = 0.3 + rnd(i) * 0.5; const f = box(l, 0.012, 0.004, 0x4a4038); f.rotation.z = rnd(i * 3) * Math.PI * 2; f.position.set(Math.cos(f.rotation.z) * l / 2, Math.sin(f.rotation.z) * l / 2, 0); fissure.add(f); }
    maj = (t) => {
      const cyc = 1.05, ph = (t % cyc) / cyc, coup = Math.floor(t / cyc);
      toi.pose('attack', ph * 1.0, 1);
      tenir(m, toi, 'Right', -0.1);
      toi.visage(ph > 0.4 && ph < 0.7 ? 'cri' : 'colere', t);
      { const f = Math.min(1.6, 0.2 + coup * 0.45 + (ph > 0.5 ? 0.3 : 0)); fissure.scale.set(f, f, 1); }
      for (let i = 0; i < 40; i++) { const d = ((t + rnd(i) * cyc) % cyc) * 1.4; placer(eclats, i, -0.6 + (rnd(i * 3) - 0.5) * d * 2, 1.3 + d * 1.2 - 4 * d * d, -1.0 + d * (0.6 + rnd(i) * 0.8), 1); }
      eclats.instanceMatrix.needsUpdate = true;
      meuf.pose('idle', t); meuf.visage(t > D * 0.4 ? 'amoureux' : 'sourire', t); brasEnAvant(meuf, -0.1, 0.15, 0.9);
      E.mise.secousse = ph > 0.48 && ph < 0.6 ? 0.06 : 0;
      cam(2.2, 1.5, 3.6, -0.4, 1.3, -1.0, 44);
    };
  } else if (P === 'effondrement') {
    const toi = acteur('toi', 0.4, 0.8, 0.0), meuf = acteur('meuf', -0.8, 1.1, 0.2), voisin = acteur('voisin', 0, 0, 0);
    const canape = objet('meubles/loungeDesignSofa', { couleurs: { carpet: 0xb04a3a } }); ajout(canape);
    const poussiere = pluie(S(), 70, 0xd8d0c0, 0.05, { opacite: 0.35 });
    const plaque = ajout(box(2.4, 0.2, 2.0, 0xf2f0ea));
    const morceaux = []; for (let i = 0; i < 16; i++) morceaux.push(ajout(box(0.2 + rnd(i) * 0.3, 0.12, 0.2 + rnd(i * 2) * 0.3, i % 2 ? 0xf2f0ea : 0xb5603e)));
    // le mur s'écroule aussi : on cache la cloison et on la remplace progressivement
    const cloisonBlocs = []; R.cloison.visible = true;
    maj = (t) => {
      const chute = k01(t, D * 0.18, D * 0.38), f = doux(chute);
      R.cloison.visible = t < D * 0.15;
      const yC = 2.9 - 2.9 * chute * chute;
      canape.position.set(-1.6, Math.max(0, yC), -2.2); canape.rotation.z = (1 - chute) * 0.2;
      plaque.position.set(0.2, Math.max(0.1, yC + 0.05), -1.9); plaque.rotation.x = (1 - chute) * 0.1 + chute * 0.05; plaque.visible = chute < 1;
      voisin.pose('idle', t); assis(voisin, Math.max(0, yC) + 0.42); voisin.g.position.x = -0.6; voisin.g.position.z = -2.5;
      voisin.visage(chute > 0 && chute < 1 ? 'choc' : 'blase', t);
      voisin.viser('RightArm', -0.1, -0.6, 0.6); voisin.viser('RightForeArm', 0, 0.3, 1);
      morceaux.forEach((m, i) => { const d = Math.max(0, t - D * 0.18 - rnd(i) * 0.3); const y = 2.85 - 4.9 * d * d; m.position.set(-1.2 + rnd(i * 5) * 3, Math.max(0.06, y), -2.9 + rnd(i * 7) * 2.4); m.rotation.set(d * 5 * rnd(i), d * 3, 0); });
      for (let i = 0; i < 70; i++) { const d = Math.max(0, t - D * 0.36); placer(poussiere, i, 0.2 + (rnd(i) - 0.5) * d * 4, 0.2 + rnd(i * 3) * d * 1.5, -1.9 + (rnd(i * 5) - 0.3) * d * 3, d > 0 ? 1 + d * 0.6 : 0.001); }
      poussiere.instanceMatrix.needsUpdate = true;
      for (const [h, s] of [[toi, 0], [meuf, 1]]) { h.pose('idle', t + s); if (t > D * 0.3) { brasEnLAir(h, t + s); h.visage('horreur', t); } else h.visage('neutre', t); h.g.rotation.y = Math.PI; }
      E.mise.secousse = t > D * 0.34 && t < D * 0.55 ? 0.09 : 0;
      cam(0.2, 1.6, 4.8, -0.4, 1.3, -1.6, 50);
    };
  } else if (P === 'voisin_tele') {
    const voisin = acteur('voisin', -0.6, -2.5, 0);
    maj = (t) => {
      voisin.pose('idle', t); assis(voisin, 0.42); voisin.visage(t % 2.5 < 0.15 ? 'ferme' : 'blase', t);
      voisin.viser('RightArm', -0.1, -0.6, 0.6); voisin.viser('RightForeArm', 0.05, 0.25, 1);
      voisin.viser('LeftArm', 0.25, -0.9, 0.1); tete(voisin, 0.1, 0.05);
      R.lumTV.intensity = 2.5 + Math.sin(t * 9) * 0.8; R.ecranTV.material.emissive.setHSL(0.55 + Math.sin(t * 3) * 0.08, 0.7, 0.5);
      cam(0.6, 1.25, -0.4 - t * 0.04, -0.7, 1.05, -2.6, 38);
    };
  } else if (P === 'tuyau') {
    const bp = acteur('beaupere', 1.1, -2.9, Math.PI), toi = acteur('toi', 2.6, -1.6, -2.4), voisin = acteur('voisin', -0.6, -2.5, 0);
    const p = ajout(perceuse()); const eau = pluie(S(), 120, 0x6ac0ff, 0.035, { opacite: 0.85 });
    const flaque = ajout(new THREE.Mesh(new THREE.CircleGeometry(1, 32), new THREE.MeshStandardMaterial({ color: 0x8fd0ff, roughness: 0.02, transparent: true, opacity: 0.7 })));
    flaque.rotation.x = -Math.PI / 2; flaque.position.set(1.1, 0.01, -2.4);
    const lumiereEau = new THREE.PointLight(0x9fd8ff, 0, 4); lumiereEau.position.set(1.1, 1.2, -3.3); ajout(lumiereEau);
    maj = (t) => {
      const perce = k01(t, D * 0.15, D * 0.3), jet = k01(t, D * 0.3, D * 0.4);
      bp.pose('idle', t); bp.viser('RightArm', 0, -0.3, 1); bp.viser('RightForeArm', 0, 0.05, 1); tenir(p, bp, 'Right', -0.05, V(0, 1, 0)); p.rotation.y = Math.PI;
      bp.g.position.x = 1.1 + (perce > 0 && jet === 0 ? Math.sin(t * 60) * 0.01 : 0);
      if (jet > 0) { bp.pose('idle', t); brasEnLAir(bp, t); bp.g.rotation.y = 0; bp.visage('cri', t); p.visible = false; } else bp.visage('fier', t);
      for (let i = 0; i < 120; i++) { const d = ((t * 1.3 + rnd(i)) % 1) * 1.1; const a = (rnd(i * 3) - 0.5) * 1.4; placer(eau, i, 1.1 + Math.sin(a) * d * 2.5, 1.0 + d * 1.2 * (0.5 + rnd(i * 5)) - 3 * d * d, -3.3 + Math.cos(a) * d * 2.8, jet > 0 ? 1 : 0.0001); }
      eau.instanceMatrix.needsUpdate = true; flaque.scale.setScalar(0.01 + jet * 2.2 * k01(t, D * 0.3, D)); lumiereEau.intensity = jet * 2;
      toi.pose('idle', t); if (jet > 0) { brasEnLAir(toi, t + 1); toi.visage('horreur', t); } else toi.visage('neutre', t);
      voisin.pose('idle', t); assis(voisin, 0.42); voisin.visage('blase', t); voisin.viser('RightArm', -0.1, -0.6, 0.6); voisin.viser('RightForeArm', 0.05, 0.25, 1);
      R.lumTV.intensity = 2.5;
      cam(0.4, 1.7, 1.6, 1.3, 1.0, -2.6, 46);
    };
  } else if (P === 'bain') {
    const toi = acteur('toi', 2.0, -1.1, -0.8);
    const flash = new THREE.PointLight(0xffffff, 0, 10); flash.position.set(0.6, 2, -1.5); ajout(flash);
    const etoiles = []; for (let i = 0; i < 10; i++) { const s = ajout(new THREE.Mesh(new THREE.OctahedronGeometry(0.06), mat(0xfff2a0, { emissive: 0xffe060, emissiveIntensity: 3 }))); etoiles.push(s); }
    maj = (t) => {
      const pop = k01(t, 0.1, 0.45), s = pop < 1 ? doux(pop) * (1 + Math.sin(pop * Math.PI) * 0.25) : 1;
      R.bain.scale.setScalar(Math.max(0.001, s)); R.bain.position.y = 0;
      flash.intensity = pop > 0 && pop < 1 ? 12 * Math.sin(pop * Math.PI) : 0;
      etoiles.forEach((st, i) => { const a = i / 10 * Math.PI * 2 + t; st.position.set(0.6 + Math.cos(a) * 1.3, 1.0 + Math.sin(t * 3 + i) * 0.4, -2.2 + Math.sin(a) * 0.6); st.rotation.y = t * 4; st.visible = t > 0.35; });
      toi.pose('idle', t); toi.visage('fier', t); pointer(toi, -0.9, -0.1, -0.2, 'Left'); toi.viser('RightArm', -0.4, -0.75, 0.1); toi.viser('RightForeArm', 0.5, 0.4, 0.4);
      cam(2.8, 1.7, 2.2, 0.8, 0.8, -2.0, 42);
    };
  } else if (P === 'voisin_bain') {
    const voisin = acteur('voisin', 0.6, -2.2, Math.PI / 2 * 0);
    R.tv.position.set(0.6, 0, -0.8); R.tv.rotation.y = Math.PI; R.canapeVoisin.visible = false; R.lumTV.position.set(0.6, 0.9, -1.2);
    maj = (t) => {
      voisin.pose('idle', t); assis(voisin, 0.22, 0.2); voisin.g.position.z = -2.2; voisin.g.position.x = 0.6; voisin.g.rotation.y = 0;
      voisin.visage(t % 2.6 < 0.14 ? 'ferme' : 'blase', t);
      voisin.viser('RightArm', -0.6, -0.4, 0.3); voisin.viser('RightForeArm', -0.3, 0.1, 1); voisin.viser('LeftArm', 0.7, -0.35, 0.2); voisin.viser('LeftForeArm', 0.4, 0.05, 1);
      R.canard.position.set(0.3 + Math.sin(t) * 0.1, 0.66 + Math.sin(t * 3) * 0.01, 0.15);
      R.lumTV.intensity = 2 + Math.sin(t * 8) * 0.6; R.ecranTV.material.emissive.setHSL(0.6 + Math.sin(t * 2) * 0.1, 0.7, 0.5);
      cam(1.8 - t * 0.05, 1.5, -0.6, 0.6, 0.9, -2.2, 42);
    };
  } else if (P === 'fouille') {
    const toi = acteur('toi', -2.9, -2.0, Math.PI / 2), pl = ajout(pelle());
    const rayons = new THREE.Group(); ajout(rayons); rayons.position.set(-1.6, 0, -2.3);
    for (let i = 0; i < 6; i++) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.35, 3, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false })); r.position.set((rnd(i) - 0.5) * 1.2, 1.5, (rnd(i * 2) - 0.5) * 0.8); r.rotation.z = (rnd(i * 3) - 0.5) * 0.4; rayons.add(r); }
    const lumOr = new THREE.PointLight(0xffd070, 0, 5); lumOr.position.set(-1.6, 0.6, -2.3); ajout(lumOr);
    maj = (t) => {
      const decouvre = k01(t, D * 0.45, D * 0.6);
      if (decouvre < 1) { toi.pose('attack', (t % 0.9) / 0.9 * 1.0); toi.visage('colere', t); }
      else { toi.pose('idle', t); toi.g.rotation.y = 0; brasEnLAir(toi, t, false); toi.visage('horreur', t); }
      tenir(pl, toi, 'Right', -0.25);
      R.fouille.scale.set(1, 1, 1); R.fouille.children[0].material.emissive = new THREE.Color(0x553a00); R.fouille.children[0].material.emissiveIntensity = decouvre * 0.4;
      rayons.visible = decouvre > 0; rayons.children.forEach((r, i) => (r.material.opacity = decouvre * (0.18 + 0.1 * Math.sin(t * 3 + i))));
      lumOr.intensity = decouvre * 2.5;
      cam(-0.7, 2.4, 0.5, -2.2, 0.6, -2.3, 46 - decouvre * 4);
    };
  } else if (P === 'historien') {
    const hist = acteur('historien', -1.2, -1.45, 0.5);
    const bandeau = bandeauJT('CARRELAGE ROMAIN DANS UN SALON', 'Les experts sont bouleversés • « Une découverte majeure » • Le mur porteur, lui, n’a pas survécu •');
    const micro = ajout(new THREE.Group()); micro.add(cyl(0.015, 0.015, 0.22, 0x222)); micro.add(at(sphere(0.035, 0x333), 0, 0.12, 0));
    maj = (t) => {
      hist.pose('crouch', 0.6, 1, false); hist.visage('pleure', t, t > D * 0.5 && Math.sin(t * 2) > 0);
      hist.viser('RightArm', 0, -0.3, 0.9); hist.viser('RightForeArm', 0, 0.4, 0.9); tenir(micro, hist, 'Right', 0, V(0, 1, 0.2).normalize());
      hist.viser('LeftArm', 0.3, -0.5, 0.8); hist.viser('LeftForeArm', 0.1, 0.7, 0.6);
      hist.g.position.y = Math.sin(t * 7) * 0.008;
      cam(-0.5, 1.25, 0.5 - t * 0.03, -1.3, 0.75, -1.6, 40);
      bandeau(t);
    };
  } else if (P === 'guichet') {
    const toi = acteur('toi', -2.85, 3.3, Math.PI + 0.3), caissier = acteur(TOURISTES[5], -2.4, 2.1, 0);
    const billet = ajout(box(0.15, 0.002, 0.07, 0x8ad08a));
    maj = (t) => {
      toi.pose('idle', t); toi.viser('RightArm', 0.05, -0.4, 0.9); toi.viser('RightForeArm', 0, 0.1, 1); tenir(billet, toi, 'Right', 0, V(0, 0, 1)); billet.rotation.x = 0;
      toi.visage(t > D * 0.6 ? 'triste' : 'blase', t);
      caissier.pose('idle', t + 2); caissier.visage('sourire', t, true); pointer(caissier, -0.3, 0.3, 0.9, 'Left');
      cam(-1.3, 1.75, 6.6, -2.4, 1.45, 2.5, 38);
    };
  } else if (P === 'selfies') {
    const T6 = [0, 1, 2, 3, 4].map((i) => acteur(TOURISTES[i], [-0.3, 0.5, 1.4, 2.2, -1.1][i], [-0.9, -0.5, -0.8, -1.2, -1.1][i], [0.2, -0.1, -0.3, -0.5, 0.35][i]));
    const tels = T6.map(() => ajout(telephone(0xffffff)));
    const flash = new THREE.PointLight(0xffffff, 0, 8); flash.position.set(0.6, 1.8, -0.8); ajout(flash);
    maj = (t) => {
      T6.forEach((h, i) => {
        h.pose('idle', t + i); h.visage(i % 2 ? 'content' : 'sourire', t);
        h.viser('RightArm', -0.2, 0.45, 0.85); h.viser('RightForeArm', 0.2, 0.55, 0.8); tenir(tels[i], h, 'Right', -0.02, V(0, 1, 0)); tels[i].lookAt(h.monde('Head'));
        if (i === 1) { h.viser('LeftArm', 0.6, 0.6, 0.3); h.viser('LeftForeArm', 0.3, 1, 0.1); }
      });
      const k = Math.floor(t * 5); flash.intensity = rnd(k) > 0.6 && (t * 5 - k) < 0.35 ? 18 : 0;
      cam(0.7, 1.6, 2.6, 0.6, 1.2, -1.2, 46);
    };
  } else if (P === 'guide') {
    const meuf = acteur('meuf', -1.0, 0.6, 0.6), voisin = acteur('voisin', 2.7, 0.8, 0), dr = ajout(drapeau());
    const grp = [0, 1, 2, 3].map((i) => { const h = acteur(TOURISTES[i], -0.1 + i * 0.42, 1.4 + (i % 2) * 0.5, 0); regarder(h, -1.0, 0.6); return h; });
    maj = (t) => {
      meuf.pose('idle', t); meuf.visage('content', t, true); meuf.viser('RightArm', -0.3, 0.8, 0.3); meuf.viser('RightForeArm', -0.1, 1, 0.1); tenir(dr, meuf, 'Right', -0.1, V(0, 1, 0));
      pointer(meuf, 0.8, 0.1, -0.6, 'Left');
      voisin.pose('idle', t); voisin.visage('sourire', t); voisin.viser('RightArm', -0.2, -0.3, 0.9); voisin.viser('RightForeArm', 0, 0.6, 0.8);
      grp.forEach((h, i) => { h.pose('idle', t + i * 0.7); h.visage('sourire', t); });
      cam(-0.2, 1.75, 4.8, -0.2, 1.2, 0.8, 48);
    };
  } else if (P === 'balai') {
    const toi = acteur('toi', -0.5, 1.6, 0.3), sp = ajout(serpillere());
    const tour = [0, 1, 2].map((i) => acteur(TOURISTES[i + 2], -2 + i * 1.4, -0.2, 0));
    maj = (t) => {
      toi.pose('idle', t); const a = Math.sin(t * 3) * 0.35;
      toi.viser('RightArm', -0.15 + a * 0.3, -0.6, 0.5); toi.viser('RightForeArm', 0.3 + a, -0.5, 0.8);
      toi.viser('LeftArm', 0.15 + a * 0.3, -0.5, 0.5); toi.viser('LeftForeArm', 0.2 + a, -0.3, 0.9);
      sp.position.set(-0.5 + a * 0.9, 0.0, 2.25); sp.rotation.set(0.5, 0, a * 0.3);
      toi.visage('blase', t);
      tour.forEach((h, i) => { h.pose('walk', t + i); h.g.position.x = -2.5 + ((t * 0.6 + i * 1.6) % 5); h.g.rotation.y = Math.PI / 2; h.visage('sourire', t); });
      cam(0.8, 1.6, 4.4, -0.5, 1.0, 1.4, 42);
    };
  } else if (P === 'bain_duo' || P === 'realise' || P === 'expulse') {
    const voisin = acteur('voisin', 0.2, -2.2, 0), meuf = acteur('meuf', 1.0, -2.2, 0), toi = acteur('toi', -1.4, -0.2, Math.PI - 2.4);
    const oreiller = ajout(objet('meubles/pillow'));
    maj = (t) => {
      const k = t / D;
      if (P !== 'expulse') {
        voisin.pose('idle', t); assis(voisin, 0.22, 0.2); voisin.g.position.set(0.15, voisin.g.position.y, -2.2);
        voisin.visage('amoureux', t); voisin.viser('RightArm', 0.7, -0.1, 0.2); voisin.viser('RightForeArm', 0.5, 0.6, 0.2);
        meuf.pose('idle', t); assis(meuf, 0.22, 0.2); meuf.g.position.set(1.05, meuf.g.position.y, -2.2);
        if (P === 'bain_duo') meuf.visage('content', t); else meuf.visage(k < 0.35 ? 'content' : k < 0.6 ? 'choc' : 'colere', t);
        if (P === 'realise' && k > 0.35) { tete(meuf, -0.6 * doux(k01(k, 0.35, 0.5)), 0); tete(voisin, 0.3, 0); }
        oreiller.visible = false;
      } else {
        // la meuf debout dans le bain pointe la sortie ; le voisin s'en va avec son oreiller
        meuf.pose('idle', t); assis(meuf, 0.22, 0.2); meuf.g.position.set(1.05, meuf.g.position.y, -2.2); meuf.visage('colere', t, k < 0.5);
        pointer(meuf, 0.9, 0.2, 0.4);
        const sort = k01(k, 0.1, 1);
        voisin.pose('walk', t); voisin.g.position.set(0.0 + sort * 2.8, 0, -1.6 + sort * 3.0); voisin.g.rotation.y = 0.75; voisin.visage('triste', t);
        voisin.viser('RightArm', 0.3, -0.4, 0.6); voisin.viser('RightForeArm', 0.6, 0.3, 0.5); voisin.viser('LeftArm', -0.3, -0.4, 0.6); voisin.viser('LeftForeArm', -0.6, 0.3, 0.5);
        oreiller.visible = true; oreiller.position.copy(voisin.monde('Spine')).add(V(0.1, 0.05, 0.25)); oreiller.rotation.set(Math.PI / 2, 0, 0.75);
      }
      toi.pose('idle', t); toi.visage(P === 'bain_duo' ? 'horreur' : P === 'realise' ? (k > 0.55 ? 'fier' : 'choc') : 'sourire', t);
      if (P === 'bain_duo') brasEnLAir(toi, t, false);
      if (P === 'realise') cam(1.6 - k * 0.4, 1.5, -0.5 - k * 0.4, 0.8, 1.0, -2.2, 38 - k * 8);
      else if (P === 'expulse') cam(-1.6, 1.8, 2.8, 1.2, 1.0, -0.6, 46);
      else cam(-2.0, 1.7, 1.4, 0.5, 0.9, -2.0, 44);
    };
  } else if (['soir', 'manque', 'pots', 'regards', 'reponse', 'lin', 'fin'].includes(P)) {
    const toi = acteur('toi', -0.2, 0.8, 0.4), meuf = acteur('meuf', 1.6, 0.8, -1.2), voisin = acteur('voisin', 2.7, 0.8, 0);
    const lune = new THREE.PointLight(0x8a9ae8, 5, 14); lune.position.set(-3.5, 2.2, 1.6); ajout(lune);
    const pot1 = ajout(potPeinture('Lin naturel', '#efe6d2')), pot2 = ajout(potPeinture("Coquille d'œuf", '#f3ecdc'));
    const coeurs = []; for (let i = 0; i < 10; i++) { const c = ajout(coeur3D(0.06)); coeurs.push(c); }
    maj = (t) => {
      const k = t / D;
      voisin.pose('idle', t); voisin.visage('blase', t); voisin.g.position.set(2.7, 0, 0.8);
      pot1.visible = pot2.visible = P === 'pots' || P === 'reponse' || P === 'lin';
      coeurs.forEach((c) => (c.visible = false));
      if (P === 'soir') {
        const v = k01(k, 0, 0.6);
        meuf.pose(v < 1 ? 'walk' : 'idle', t); meuf.g.position.set(1.6 - v * 1.0, 0, 0.8 - v * 0.1); regarder(meuf, toi.g.position.x, toi.g.position.z);
        regarder(toi, meuf.g.position.x, meuf.g.position.z); toi.pose('idle', t);
        if (v >= 1) { meuf.viser('LeftArm', -0.25, -0.75, 0.6); meuf.viser('LeftForeArm', -0.1, -0.2, 1); toi.viser('RightArm', 0.25, -0.75, 0.6); toi.viser('RightForeArm', 0.1, -0.2, 1); }
        meuf.visage('sourire', t); toi.visage(v >= 1 ? 'amoureux' : 'neutre', t);
        coeurs.forEach((c, i) => { const ph = (t * 0.4 + i / 10) % 1; c.visible = v >= 1; c.position.set(0.15 + Math.sin(i * 2.3 + t) * 0.5, 1.4 + ph * 1.3, 0.8 + Math.cos(i * 1.7) * 0.3); c.rotation.y = t * 2 + i; c.scale.setScalar(0.06 * Math.sin(ph * Math.PI)); });
        cam(0.4, 1.6, 4.0 - k * 0.6, 0.3, 1.3, 0.6, 40);
      } else {
        meuf.g.position.set(0.6, 0, 0.75); meuf.g.rotation.y = -Math.PI / 2 + 0.3; toi.g.position.set(-0.2, 0, 0.8); toi.g.rotation.y = Math.PI / 2 - 0.3;
        meuf.pose('idle', t); toi.pose('idle', t + 1);
        if (P === 'manque') { meuf.visage('sourire', t, true); meuf.viser('LeftArm', 0.35, -0.6, 0.5); meuf.viser('LeftForeArm', 0.1, 0.6, 0.8); toi.visage('sourire', t); toi.g.visible = false; cam(-0.75, 1.55, 1.16, 0.6, 1.5, 0.75, 34); }
        if (P === 'pots') meuf.g.rotation.y = -0.5;
        if (P === 'pots' || P === 'reponse' || P === 'lin') {
          meuf.viser('RightArm', -0.12, -0.55, 0.85); meuf.viser('RightForeArm', -0.12, 0.3, 1); meuf.viser('LeftArm', 0.12, -0.55, 0.85); meuf.viser('LeftForeArm', 0.12, 0.3, 1);
          tenir(pot1, meuf, 'Right', 0.02, V(0, 1, 0)); tenir(pot2, meuf, 'Left', 0.02, V(0, 1, 0));
          pot1.rotation.y = pot2.rotation.y = meuf.g.rotation.y + Math.PI;
        }
        if (P === 'pots') { meuf.visage('sourire', t, true); toi.visage('choc', t); toi.g.visible = false; cam(-0.6, 1.4, 3.1, 0.55, 1.2, 0.75, 44); }
        if (P === 'regards') {
          // tête qui tourne : elle, le musée, le voisin derrière la vitrine
          const a = k < 0.33 ? 0 : k < 0.66 ? -0.9 : 0.5;
          tete(toi, a, 0); toi.visage(k < 0.66 ? 'choc' : 'louche', t); meuf.visage('sourire', t);
          if (k < 0.66) cam(1.4, 1.62, 1.9, -0.2, 1.55, 0.8, 30);
          else { voisin.visage('blase', t); cam(1.6, 1.62, 3.2, 2.7, 1.55, 0.8, 26); }
        }
        if (P === 'reponse') { toi.visage('fier', t, k < 0.6); cam(1.3, 1.62, 1.9, -0.2, 1.55, 0.8, 30); }
        if (P === 'lin') {
          meuf.visage(k < 0.25 ? 'neutre' : 'colere', t); toi.visage(k < 0.4 ? 'fier' : 'horreur', t);
          R.plafonnier.intensity = k > 0.5 ? 0.6 : 2.5;
          cam(-0.7, 1.62, 2.4 - k * 0.8, 0.55, 1.55, 0.75, 36 - k * 12);
          E.mise.secousse = k > 0.3 && k < 0.45 ? 0.04 : 0;
        }
        if (P === 'fin') {
          // toi, seul, repeint le musée au rouleau ; le voisin regarde derrière la vitre
          toi.g.position.set(-1.2, 0, -0.3); toi.g.rotation.y = Math.PI; toi.visage('blase', t);
          const r = Math.sin(t * 3) * 0.3; toi.viser('RightArm', 0.1, 0.4 + r, 0.8); toi.viser('RightForeArm', 0, 0.9 + r, 0.4);
          meuf.g.position.set(0.6, 0, 1.2); meuf.g.rotation.y = Math.PI + 0.3; brasCroises(meuf); meuf.visage('colere', t);
          cam(1.0, 1.7, 4.6, -0.2, 1.3, -0.4, 44);
        }
      }
    };
  }
  return (t) => { E.mise.secousse = 0; maj(t); if (bokehFocus) bokehFocus(); };
  function bokehFocus() { if (E.bokeh) E.bokeh.uniforms.focus.value = 2.0; }
};

// ---------- la chambre (le voisin récupère ton lit) ----------
function planChambre(D) {
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshStandardMaterial({ map: texture(texParquet, 512, [3, 3]), roughness: 0.55 }));
  sol.rotation.x = -Math.PI / 2; ajout(sol);
  ajout(at(box(6, 2.8, 0.1, 0xc9d6e8), 0, 1.4, -1.5)); ajout(at(box(0.1, 2.8, 6, 0xc9d6e8), -2.5, 1.4, 0));
  const lit = meuble('bedDouble', -1.55, 0, 1.4, 0, { echelle: 1.25, couleurs: { carpet: 0xf0a8b8 } });
  meuble('sideTable', 0.5, 0, -0.6); meuble('lampRoundTable', 0.65, 0.55, -0.85);
  const lampe = new THREE.PointLight(0xffd8a0, 3, 4); lampe.position.set(0.8, 1.1, -0.7); ajout(lampe);
  const cadre = pancarte('TOI ♥ ELLE', 0.6, 0.4, '#fff5e8', '#b01a2a', 0.4); cadre.position.set(-1.7, 1.5, -1.44); ajout(cadre);
  const voisin = acteur('voisin', -0.6, 0, -1.0);
  const couette = ajout(rbox(1.5, 0.18, 1.3, 0.08, 0xf0a8b8, { roughness: 0.9 }));
  return (t) => {
    voisin.pose('idle', t); voisin.g.rotation.set(0, 0, 0); voisin.g.position.set(-0.62, 0, -0.55);
    assis(voisin, 0.5, 0.1); voisin.viser('LeftLeg', 0.02, -0.08, 1); voisin.viser('RightLeg', -0.02, -0.08, 1);
    voisin.g.rotation.x = -0.12;
    voisin.visage(t % 3 < 0.2 ? 'ferme' : 'content', t);
    voisin.viser('RightArm', -0.6, 0.75, -0.25); voisin.viser('RightForeArm', 0.7, 0.2, -0.6); voisin.viser('LeftArm', 0.6, 0.75, -0.25); voisin.viser('LeftForeArm', -0.7, 0.2, -0.6);
    couette.position.set(-0.62, 0.62, 0.55);
    cam(1.5, 1.6, 3.0 - t * 0.05, -0.6, 0.9, -0.3, 40);
  };
}

// =====================================================================
// Le téléphone (YouTube, commentaires)
// =====================================================================
decors.tel2 = (o = {}) => {
  const mode = o.mode ?? 'youtube', D = o.duree ?? 3;
  plateau(0x10141c, { env: 0.4, cle: 0.8, contre: 0.4, flou: { focus: 0.6, ouverture: 0.004 } });
  ajout(at(box(8, 6, 0.1, 0x2a2a34), 0, 1, -3));
  const lampe = new THREE.PointLight(0xffc890, 3, 6); lampe.position.set(-1.5, 1.5, -1.5); ajout(lampe);
  const tel = new THREE.Group(); ajout(tel);
  tel.add(rbox(0.46, 0.94, 0.04, 0.05, 0x111111, { roughness: 0.25, metalness: 0.6 }));
  const ec = ecranCanvas(0.42, 0.9, 540); ec.mesh.material.toneMapped = false; at(ec.mesh, 0, 0, 0.022); tel.add(ec.mesh);
  const peau = mat(0xf0b896, { roughness: 0.55 });
  for (let i = 0; i < 3; i++) tel.add(at(rot(capsule(0.028, 0.06, peau), 0, 0, Math.PI / 2), -0.25, -0.05 - i * 0.08, -0.01));
  const pouce = at(rot(capsule(0.035, 0.16, peau), 0, 0, -0.5), 0.2, -0.38, 0.04); tel.add(pouce);
  const g = ec.g, W = ec.W, H = ec.H;
  const vignette = (x, y, w, h, teinte, emoji) => { const gr = g.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, teinte); gr.addColorStop(1, '#222'); g.fillStyle = gr; rondRect(g, x, y, w, h, 14); g.fill(); g.font = POLICE(400, h * 0.5); g.textAlign = 'center'; g.fillText(emoji, x + w / 2, y + h * 0.68); g.textAlign = 'left'; };
  return (t) => {
    const k = t / D;
    g.fillStyle = '#0f0f0f'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#fff'; g.font = POLICE(700, 20); g.fillText('21:47', 30, 34); g.fillText('📶 🔋', 440, 34);
    if (mode === 'youtube') {
      g.fillStyle = '#ff0000'; rondRect(g, 24, 58, 50, 36, 9); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(42, 66); g.lineTo(42, 86); g.lineTo(58, 76); g.fill();
      g.font = POLICE(800, 28); g.fillText('YouTube', 84, 86);
      g.fillStyle = '#272727'; rondRect(g, 24, 112, 492, 52, 26); g.fill(); g.fillStyle = '#aaa'; g.font = POLICE(500, 22); g.fillText('🔍 rénover salon tout seul facile', 44, 146);
      const vids = [['#d65a2a', '🖌️', 'REPEINDRE SON SALON EN 5 MIN 😱', 'Bricolo Max • 2,1 M de vues'], ['#3a6ad6', '🔨', 'ABATTRE UN MUR SANS AIDE 💪 (facile)', 'Le Gars du Chantier • 890 k vues'], ['#2a9a5a', '🛁', 'Je rénove TOUT seul… (ça tourne mal)', 'DIY Kevin • 4,6 M de vues']];
      const dec = -k * 120;
      vids.forEach(([c, em, titre, info], i) => {
        const y = 190 + i * 330 + dec;
        vignette(24, y, 492, 230, c, em);
        g.fillStyle = 'rgba(0,0,0,0.8)'; rondRect(g, 440, y + 196, 64, 26, 6); g.fill(); g.fillStyle = '#fff'; g.font = POLICE(700, 18); g.fillText(['4:58', '12:07', '27:33'][i], 450, y + 215);
        if (k > 0.25 + i * 0.15) { g.fillStyle = '#ff0000'; g.fillRect(24, y + 226, 492, 5); }
        g.fillStyle = '#fff'; g.font = POLICE(800, 23); g.fillText(titre, 24, y + 264); g.fillStyle = '#aaa'; g.font = POLICE(500, 19); g.fillText(info, 24, y + 292);
      });
      if (k > 0.62) { const s = Math.min(1, (k - 0.62) * 6); g.save(); g.translate(W / 2, H * 0.5); g.scale(s, s); g.fillStyle = '#ffffff'; rondRect(g, -190, -60, 380, 120, 30); g.fill(); g.fillStyle = '#111'; g.font = POLICE(900, 44); g.textAlign = 'center'; g.fillText('« JE GÈRE » 😎', 0, 16); g.restore(); g.textAlign = 'left'; }
      pouce.position.y = -0.38 + Math.sin(t * 4) * 0.03;
    } else {
      // le reportage + les commentaires
      vignette(0, 60, W, 300, '#0a3a8a', '🏛️');
      g.fillStyle = '#e02020'; g.fillRect(16, 76, 90, 34); g.fillStyle = '#fff'; g.font = POLICE(900, 22); g.fillText('20H', 36, 101);
      g.fillStyle = '#fff'; g.font = POLICE(800, 22); g.fillText('Un carrelage gallo-romain découvert', 24, 395); g.fillText('dans un salon : « Bouleversant »', 24, 425);
      g.fillStyle = '#aaa'; g.font = POLICE(500, 18); g.fillText('JT 20H • 9,4 M de vues', 24, 455);
      g.fillStyle = '#fff'; g.font = POLICE(800, 22); g.fillText('Commentaires  2 847', 24, 510);
      const coms = [['Josiane_💐', 'Je l’avais dit.', '#d65aa0', Math.floor(12 + k * 4800)], ['kevin.diy', 'mdrrr il a cassé un mur porteur 💀', '#3a9ad6', 3200], ['lea_92', 'c quoi la diff entre lin naturel et coquille d’œuf', '#5ad67a', 1100], ['Jean-Mi', 'mon beau-frère pareil', '#d6a03a', 87]];
      coms.forEach(([n, txt, c, likes], i) => {
        const y = 545 + i * 120, focus = i === 0;
        if (focus) { g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(0, y - 14, W, 112); }
        g.fillStyle = c; g.beginPath(); g.arc(46, y + 22, 22, 0, 7); g.fill();
        g.fillStyle = '#aaa'; g.font = POLICE(700, 18); g.fillText('@' + n + ' • il y a 2 min', 82, y + 14);
        g.fillStyle = '#fff'; g.font = POLICE(focus ? 800 : 500, focus ? 26 : 20); g.fillText(txt, 82, y + 48);
        g.fillStyle = '#aaa'; g.font = POLICE(600, 18); g.fillText('👍 ' + likes.toLocaleString('fr-FR') + '   👎   Répondre', 82, y + 80);
      });
      pouce.position.y = -0.38;
    }
    ec.tex.needsUpdate = true;
    tel.rotation.set(-0.08 + Math.sin(t * 0.8) * 0.02, 0.12, 0.03);
    cam(0, 0, 0.98 - k * 0.04, 0, 0, 0, 52);
    if (E.bokeh) E.bokeh.uniforms.focus.value = 0.96;
  };
};

// =====================================================================
// Le magasin de bricolage : 47 nuances de blanc
// =====================================================================
decors.magasin = (o = {}) => {
  const D = o.duree ?? 3;
  plateau(0xe8ecef, { env: 0.9, cle: 1.2, posCle: [2, 8, 3], contre: 0.5 });
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(10, 20), mat(0xb8bcc0, { roughness: 0.35 })); sol.rotation.x = -Math.PI / 2; ajout(sol);
  for (const x of [-1.5, 1.5]) {
    const rayon = new THREE.Group(); rayon.position.x = x; ajout(rayon);
    rayon.add(at(box(0.6, 2.6, 12, 0xff6a00), x > 0 ? 0.1 : -0.1, 1.3, -3));
    for (let n = 0; n < 5; n++) {
      rayon.add(at(box(0.62, 0.04, 12, 0xd0d0d0, { metalness: 0.5 }), 0, 0.3 + n * 0.5, -3));
      for (let i = 0; i < 26; i++) {
        const p = potPeinture(['Blanc', 'Blanc cassé', 'Lin naturel', "Coquille d'œuf", 'Blanc pur', 'Ivoire', 'Albâtre', 'Craie'][(i + n * 3) % 8], `hsl(${40 + (i * 7) % 20}, ${20 + (i * 13 + n * 7) % 30}%, ${90 + (i % 5)}%)`);
        p.scale.setScalar(0.9); p.position.set(x > 0 ? -0.15 : 0.15, 0.42 + n * 0.5, 2.5 - i * 0.42); p.rotation.y = x > 0 ? -Math.PI / 2 : Math.PI / 2; rayon.add(p);
      }
    }
  }
  const panneau = pancarte('47 BLANCS', 1.3, 0.5, '#ff6a00', '#ffffff', 0.6); panneau.position.set(0, 2.55, -3.2); ajout(panneau);
  for (let i = 0; i < 4; i++) { const l = ajout(box(0.2, 0.04, 2.5, 0xffffff, { emissive: 0xffffff, emissiveIntensity: 2 })); l.position.set(0, 3.4, -i * 3); }
  const meuf = acteur('meuf', -0.35, 0.2, -0.9), toi = acteur('toi', 0.6, 1.4, -0.3);
  const a = ajout(potPeinture('Lin naturel', '#efe6d2')), b = ajout(potPeinture("Coquille d'œuf", '#f3ecdc'));
  // caddie
  const caddie = new THREE.Group(); caddie.position.set(0.7, 0, 0.6); caddie.rotation.y = -0.3; ajout(caddie);
  const metal = mat(0xc8c8d0, { metalness: 0.8, roughness: 0.3 });
  for (const [x, z] of [[-0.25, -0.35], [0.25, -0.35], [-0.25, 0.35], [0.25, 0.35]]) { caddie.add(at(cyl(0.01, 0.01, 0.75, metal), x, 0.45, z)); caddie.add(at(rot(cyl(0.05, 0.05, 0.03, 0x222), Math.PI / 2, 0, 0), x, 0.05, z)); }
  caddie.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.4, 0.8), new THREE.MeshStandardMaterial({ color: 0xc8c8d0, metalness: 0.8, roughness: 0.3, wireframe: true })), 0, 0.7, 0));
  return (t) => {
    const k = t / D;
    meuf.pose('idle', t); meuf.viser('RightArm', -0.35, -0.5, 0.75); meuf.viser('RightForeArm', -0.2, 0.3, 1); meuf.viser('LeftArm', 0.35, -0.5, 0.75); meuf.viser('LeftForeArm', 0.2, 0.3, 1);
    tenir(a, meuf, 'Right', 0.02, V(0, 1, 0)); tenir(b, meuf, 'Left', 0.02, V(0, 1, 0)); a.rotation.y = b.rotation.y = -0.9;
    const regard = Math.sin(t * 2.2) > 0 ? 0.45 : -0.45; tete(meuf, regard, 0.35);
    meuf.visage(k > 0.5 ? 'louche' : 'choc', t);
    toi.pose('idle', t + 1); brasCroises(toi); toi.visage('blase', t); tete(toi, 0, k > 0.6 ? -0.3 : 0);
    cam(0.1, 1.6, 3.6 - k * 0.3, -0.1, 1.3, -0.4, 40);
  };
};

// =====================================================================
// La voiture : silence de 3 heures / dormir dedans
// =====================================================================
decors.voiture = (o = {}) => {
  const mode = o.mode ?? 'silence', D = o.duree ?? 3;
  plateau(0x05070d, { nuit: true, env: 0.9, cle: 0.5, posCle: [0, 4, -4], contre: 0.3, hemi: 0.1 });
  const car = new THREE.Group(); ajout(car);
  const carro = mat(0x6a1a20, { roughness: 0.35, metalness: 0.5 }), int = mat(0x222428, { roughness: 0.8 }), siege = mat(0x3a3a40, { roughness: 0.9 });
  car.add(at(box(1.8, 0.5, 2.2, carro), 0, 0.45, 0.2));
  car.add(at(box(1.7, 0.08, 0.5, int), 0, 0.95, -0.55)); // tableau de bord
  car.add(at(box(0.08, 0.9, 0.08, carro), -0.86, 1.35, -0.75)); car.add(at(box(0.08, 0.9, 0.08, carro), 0.86, 1.35, -0.75));
  car.add(at(box(1.8, 0.08, 1.8, carro), 0, 1.8, 0.3)); // toit
  car.add(at(box(0.06, 1.0, 1.8, carro), -0.9, 1.3, 0.3)); car.add(at(box(0.06, 1.0, 1.8, carro), 0.9, 1.3, 0.3));
  // sièges
  const sieges = [];
  for (const x of [-0.4, 0.4]) { const s = new THREE.Group(); s.position.set(x, 0.55, 0.45); s.add(at(rbox(0.5, 0.12, 0.5, 0.04, siege), 0, 0, 0)); const dos = at(rbox(0.5, 0.75, 0.12, 0.04, siege), 0, 0.4, 0.28); s.add(dos); s.userData.dos = dos; car.add(s); sieges.push(s); }
  // volant + GPS
  const volant = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 10, 28), int); volant.position.set(-0.4, 1.05, -0.25); volant.rotation.x = -0.4; car.add(volant);
  const gps = ecranCanvas(0.24, 0.15, 320); gps.mesh.material.toneMapped = false; gps.mesh.position.set(0, 1.1, -0.62); gps.mesh.rotation.x = -0.25; car.add(gps.mesh);
  const tableau = new THREE.PointLight(0x7ab8ff, 1.4, 2.5); tableau.position.set(0, 1.15, -0.4); car.add(tableau);
  const lampadaires = []; for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffb060, 0, 5); ajout(l); lampadaires.push(l); }
  const route = new THREE.Group(); ajout(route);
  for (let i = 0; i < 20; i++) route.add(at(box(0.1, 0.01, 1.2, 0xf0f0f0, { emissive: 0x888888, emissiveIntensity: 0.4 }), 0, 0.01, -i * 3));
  const toi = acteur('toi', -0.4, 0.45, Math.PI), meuf = mode === 'silence' ? acteur('meuf', 0.4, 0.45, Math.PI) : null;
  if (mode === 'dort') { sieges[0].userData.dos.rotation.x = 1.0; sieges[0].userData.dos.position.set(0, 0.25, 0.5); }
  const couverture = mode === 'dort' ? ajout(rbox(0.6, 0.1, 0.55, 0.05, 0x8a6a4a, { roughness: 1 })) : null;
  const zzz = mode === 'dort' ? [0, 1, 2].map(() => { const z = pancarte('Z', 1, 1, 'rgba(0,0,0,0)', '#ffffff', 0.8); z.material.transparent = true; z.material.toneMapped = false; z.material.emissive = new THREE.Color(0x222222); return ajout(z); }) : [];
  return (t) => {
    const k = t / D;
    // GPS muet
    const gg = gps.g; gg.fillStyle = '#0a1a2a'; gg.fillRect(0, 0, gps.W, gps.H); gg.fillStyle = '#6ab0ff'; gg.font = POLICE(900, 70); gg.textAlign = 'center';
    gg.fillText(mode === 'silence' ? (Math.floor(t * 2) % 2 ? '…' : '. . .') : '💤', gps.W / 2, gps.H * 0.62); gps.tex.needsUpdate = true;
    if (mode === 'silence') {
      toi.pose('idle', t); assis(toi, 0.62); toi.g.position.z = 0.42; toi.viser('RightArm', 0.05, -0.4, 0.9); toi.viser('RightForeArm', 0.1, 0.35, 1); toi.viser('LeftArm', 0.05, -0.4, 0.9); toi.viser('LeftForeArm', -0.05, 0.35, 1);
      toi.visage('blase', t); tete(toi, k > 0.5 ? 0.35 : 0, 0);
      meuf.pose('idle', t + 1); assis(meuf, 0.62); meuf.g.position.z = 0.42; brasCroises(meuf); meuf.visage('colere', t); tete(meuf, -0.5, 0);
      lampadaires.forEach((l, i) => { const z = ((t * 9 + i * 4) % 16) - 10; l.position.set(i % 2 ? 2.2 : -2.2, 3, -z); l.intensity = 4; });
      route.position.z = (t * 9) % 3;
      car.position.y = Math.sin(t * 13) * 0.004;
      cam(0, 1.4, -2.0, 0, 1.3, 0.4, 40);
    } else {
      toi.pose('idle', t * 0.4); assis(toi, 0.62); toi.g.position.z = 0.42; toi.visage('ferme', t);
      toi.viser('RightArm', 0.15, -0.9, 0.35); toi.viser('RightForeArm', 0.6, 0.0, 0.8); toi.viser('LeftArm', -0.15, -0.9, 0.35); toi.viser('LeftForeArm', -0.6, 0.0, 0.8);
      tete(toi, 0.25, -0.35 + Math.sin(t * 1.5) * 0.04);
      couverture.position.set(-0.4, 0.9, 0.1); couverture.rotation.x = 0;
      zzz.forEach((z, i) => { const ph = (t * 0.5 + i / 3) % 1; z.position.set(-0.25 + ph * 0.3, 1.75 + ph * 0.5, 0.2); z.scale.setScalar(0.1 + ph * 0.12); z.material.opacity = Math.sin(ph * Math.PI); });
      lampadaires[0].position.set(-2.5, 3, 0.5); lampadaires[0].intensity = 3; route.position.z = 0;
      cam(0.0, 1.45, -1.9 + k * 0.2, -0.3, 1.25, 0.4, 40);
    }
  };
};

// =====================================================================
// La maison classée monument historique
// =====================================================================
decors.maison = (o = {}) => {
  const D = o.duree ?? 3;
  plateau(0xa8d4f0, { env: 0.6, cle: 2.4, posCle: [4, 8, 6], hdr: false });
  const herbe = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), mat(0x6aa84a, { roughness: 1 })); herbe.rotation.x = -Math.PI / 2; ajout(herbe);
  const m = objet('ville/building-type-b', { echelle: 3.2 }); m.position.set(0, 0, -3); ajout(m);
  for (let i = -2; i <= 2; i++) { if (i === 0) continue; const f = objet('ville/fence-1x3', { echelle: 2 }); f.position.set(i * 1.9 - 0.95, 0, 0.6); ajout(f); }
  ajout(objet('ville/tree-large', { echelle: 3 })).position.set(-4.2, 0, -2);
  ajout(objet('ville/tree-small', { echelle: 3 })).position.set(4, 0, -1.5);
  const ban = pancarte('MONUMENT\nHISTORIQUE', 1.9, 0.8, '#1a3a7a', '#ffffff', 0.7); ban.position.set(0.3, 3.3, -1.2); ajout(ban);
  // rubalise rouge et blanche
  const rub = canvasTex(512, 32, (g, W, H) => { for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#e02020' : '#ffffff'; g.fillRect(i * W / 16, 0, W / 16, H); } });
  for (const [x, z, l, r] of [[0, 1.2, 4, 0]]) { const r1 = new THREE.Mesh(new THREE.PlaneGeometry(l, 0.08), new THREE.MeshStandardMaterial({ map: rub, side: THREE.DoubleSide })); r1.position.set(x, 0.95, z); r1.rotation.y = r; ajout(r1); }
  ajout(at(cyl(0.03, 0.03, 1, 0xe02020), -2, 0.5, 1.2)); ajout(at(cyl(0.03, 0.03, 1, 0xe02020), 2, 0.5, 1.2));
  const interdit = pancarte('ACCÈS INTERDIT', 0.9, 0.4, '#ffffff', '#e02020', 0.45, 'même au propriétaire'); interdit.position.set(2.0, 1.25, 1.22); ajout(interdit);
  ajout(at(cyl(0.025, 0.025, 1.1, 0x555555), 2.0, 0.55, 1.2));
  const toi = acteur('toi', -0.6, 2.4, 0.2);
  const valise = ajout(rbox(0.4, 0.55, 0.18, 0.04, 0x2a5a9a)); valise.position.set(-1.05, 0.3, 2.5);
  const agent = acteur({ corps: 'costaud', teint: 0xd49a74, cheveux: 0x1a1a1a, haut: 0x1a2a4a, bas: 0x1a2a4a, chaussures: 0x111111 }, 0.8, 1.6, 0.3);
  return (t) => {
    const k = t / D;
    toi.pose('idle', t); toi.visage(k < 0.5 ? 'choc' : 'triste', t); tete(toi, 0, k > 0.5 ? 0.25 : 0);
    agent.pose('idle', t + 2); agent.visage('blase', t); pointer(agent, -0.9, 0.05, 0.3, 'Left'); agent.g.rotation.y = -0.4;
    cam(0.6, 1.9, 9.5 - k * 0.6, 0.5, 2.0, 0, 46);
  };
};
