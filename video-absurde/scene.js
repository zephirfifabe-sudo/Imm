// Moteur de décors 3D : personnages arrondis "cartoon", éclairage studio et post-traitement.
// Chaque décor construit la scène et renvoie update(t), appelé à chaque image.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const W = 720, H = 1280;
const QUALITE = new URLSearchParams(location.search).get('qualite') || 'haute';
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H);
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
document.body.appendChild(renderer.domElement);

const pmrem = new THREE.PMREMGenerator(renderer);
const ENV = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

let scene, camera, composer, update = () => {}, bokeh = null, mise = {};

// ---------- outils ----------
const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const cacheMat = new Map();
function mat(color, o = {}) {
  const cle = color + JSON.stringify(o);
  if (!cacheMat.has(cle)) cacheMat.set(cle, new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o }));
  return cacheMat.get(cle);
}
function ombre(m) { m.castShadow = true; m.receiveShadow = true; return m; }
const mesh = (geo, color, o) => ombre(new THREE.Mesh(geo, color instanceof THREE.Material ? color : mat(color, o)));
const box = (w, h, d, c, o) => mesh(new THREE.BoxGeometry(w, h, d), c, o);
const rbox = (w, h, d, r, c, o) => mesh(new RoundedBoxGeometry(w, h, d, 3, r), c, o);
const sphere = (r, c, o) => mesh(new THREE.SphereGeometry(r, 32, 20), c, o);
const capsule = (r, l, c, o) => mesh(new THREE.CapsuleGeometry(r, l, 8, 20), c, o);
const cyl = (rt, rb, h, c, o, seg = 24) => mesh(new THREE.CylinderGeometry(rt, rb, h, seg), c, o);
function at(obj, x, y, z) { obj.position.set(x, y, z); return obj; }
function sc(obj, x, y, z) { obj.scale.set(x, y, z); return obj; }
function rot(obj, x, y, z) { obj.rotation.set(x, y, z); return obj; }

function texture(dessin, taille = 512, repeat = [1, 1]) {
  const cv = document.createElement('canvas'); cv.width = cv.height = taille;
  dessin(cv.getContext('2d'), taille);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const texCarrelage = (c1, c2, n, joint = '#d8d2c8') => (g, s) => {
  g.fillStyle = joint; g.fillRect(0, 0, s, s);
  const p = s / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    g.fillStyle = (i + j) % 2 && c2 ? c2 : c1; g.fillRect(i * p + 2, j * p + 2, p - 4, p - 4);
  }
};
const texParquet = (g, s) => {
  for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) {
    const l = 0.42 + rnd(i * 9 + j) * 0.12;
    g.fillStyle = `hsl(28, 38%, ${l * 100 * 0.75}%)`;
    const dec = (i % 2) * s / 6;
    g.fillRect(j * s / 3 + dec - s / 3, i * s / 8, s / 3 - 2, s / 8 - 2);
    g.fillRect(j * s / 3 + dec + s * 2 / 3, i * s / 8, s / 3 - 2, s / 8 - 2);
  }
};
const texRayures = (c1, c2) => (g, s) => { for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? c1 : c2; g.fillRect(i * s / 16, 0, s / 16, s); } };
function panneauTexte(texte, w, h, fond = '#ffffff', encre = '#111111') {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = Math.round(1024 * h / w);
  const g = cv.getContext('2d');
  g.fillStyle = fond; g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = encre; g.font = `900 ${Math.round(cv.height * 0.5)}px Montserrat, DejaVu Sans, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(texte, cv.width / 2, cv.height / 2);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }));
}

// Mise en place commune : scène, caméra, lumières studio
function base(fond, o = {}) {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(fond);
  scene.environment = ENV;
  scene.environmentIntensity = o.env ?? 0.55;
  if (o.brouillard) scene.fog = new THREE.Fog(fond, o.brouillard[0], o.brouillard[1]);
  camera = new THREE.PerspectiveCamera(o.focale ?? 35, W / H, 0.05, 200);
  const cle = new THREE.DirectionalLight(o.couleurCle ?? 0xfff1e0, o.cle ?? 2.2);
  cle.position.set(...(o.posCle ?? [3, 6, 5])); cle.castShadow = true;
  cle.shadow.mapSize.set(2048, 2048); cle.shadow.radius = 4; cle.shadow.bias = -0.0005; cle.shadow.normalBias = 0.02;
  Object.assign(cle.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 0.5, far: 30 });
  scene.add(cle);
  const contre = new THREE.DirectionalLight(o.couleurContre ?? 0xbfd8ff, o.contre ?? 1.2);
  contre.position.set(-4, 4, -5); scene.add(contre);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x443322, o.hemi ?? 0.25));
  mise = { flou: o.flou ?? null };
  return cle;
}

const VignetteGrain = {
  uniforms: { tDiffuse: { value: null }, temps: { value: 0 }, force: { value: 0.45 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float temps; uniform float force; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv);
      vec2 d = (vUv - 0.5) * vec2(1.0, 0.75);
      c.rgb *= mix(1.0 - force, 1.0, smoothstep(0.62, 0.18, length(d)));
      float n = fract(sin(dot(vUv * 913.0 + temps, vec2(12.9898, 78.233))) * 43758.5453);
      c.rgb += (n - 0.5) * 0.03;
      gl_FragColor = c; }`,
};
function monterComposer() {
  const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  if (QUALITE === 'haute') {
    const ao = new GTAOPass(scene, camera, W, H);
    ao.updateGtaoMaterial({ radius: 0.25, distanceExponent: 2, thickness: 0.5, scale: 1.0, samples: 16 });
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 8, rings: 2, samples: 16 });
    ao.blendIntensity = 0.6;
    composer.addPass(ao);
  }
  bokeh = null;
  if (mise.flou) {
    bokeh = new BokehPass(scene, camera, { focus: mise.flou.focus, aperture: mise.flou.ouverture, maxblur: 0.01, width: W, height: H });
    composer.addPass(bokeh);
  }
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), 0.25, 0.4, 1.6));
  composer.addPass(new OutputPass());
  composer.addPass(new ShaderPass(VignetteGrain));
}

// ---------- personnage cartoon ----------
const PEAUX = [0xf1c4a0, 0xd9a07a, 0xb57a52, 0x8a5636, 0x5e3a24];
function personnage(o = {}) {
  const p = { peau: PEAUX[1], haut: 0xf2f2f2, veste: null, bas: 0x35507a, cheveux: 0x3a2618, coiffure: 'court',
    chaussures: 0x2a2a2a, casque: null, cravate: null, iris: 0x4a2e1a, corpulence: 1, ...o };
  const g = new THREE.Group();
  const peau = mat(p.peau, { roughness: 0.55 });
  const tissuHaut = mat(p.veste ?? p.haut, { roughness: 0.85 });
  const tissuBas = mat(p.bas, { roughness: 0.9 });
  const k = p.corpulence;

  // bassin + jambes (avec genoux)
  const torse = at(new THREE.Group(), 0, 0.95, 0); g.add(torse);
  g.add(at(rot(sc(capsule(0.15, 0.16, tissuBas), 1, 1, 0.8 * k), 0, 0, Math.PI / 2), 0, 0.97, 0));
  const jambe = (x) => {
    const piv = at(new THREE.Group(), x, 0.95, 0);
    piv.add(at(capsule(0.085 * Math.sqrt(k), 0.3, tissuBas), 0, -0.2, 0));
    const genou = at(new THREE.Group(), 0, -0.44, 0); piv.add(genou);
    genou.add(at(capsule(0.072, 0.3, tissuBas), 0, -0.2, 0));
    genou.add(at(rbox(0.15, 0.1, 0.29, 0.045, p.chaussures, { roughness: 0.45 }), 0, -0.46, 0.05));
    piv.userData.genou = genou;
    g.add(piv); return piv;
  };
  const legL = jambe(-0.1), legR = jambe(0.1);

  // buste
  torse.add(at(sc(capsule(0.2, 0.3, tissuHaut), 1.32 * k, 1, 0.78 * k), 0, 0.36, 0));
  if (p.veste) {
    const chemise = mat(p.haut, { roughness: 0.8 });
    torse.add(at(box(0.09, 0.26, 0.02, chemise), 0, 0.52, 0.148 * k));
    for (const s of [-1, 1]) torse.add(at(rot(box(0.06, 0.26, 0.025, tissuHaut), 0.15, 0, s * 0.35), s * 0.07, 0.5, 0.165 * k));
  }
  if (p.cravate) {
    torse.add(at(box(0.055, 0.04, 0.03, p.cravate, { roughness: 0.4 }), 0, 0.62, 0.17 * k));
    torse.add(at(rot(sc(cyl(0.035, 0.05, 0.28, p.cravate, { roughness: 0.4 }, 4), 1, 1, 0.3), 0, Math.PI / 4, 0), 0, 0.46, 0.165 * k));
  }

  // bras (épaule, coude, main)
  const bras = (x) => {
    const piv = at(new THREE.Group(), x * (0.29 + 0.03 * (k - 1)), 0.6, 0);
    piv.add(sphere(0.085, tissuHaut));
    piv.add(at(capsule(0.07, 0.22, tissuHaut), 0, -0.15, 0));
    const coude = at(new THREE.Group(), 0, -0.31, 0); piv.add(coude);
    coude.add(at(capsule(0.062, 0.2, tissuHaut), 0, -0.13, 0));
    coude.add(at(cyl(0.05, 0.05, 0.04, peau), 0, -0.26, 0));
    const main = at(new THREE.Group(), 0, -0.33, 0); coude.add(main);
    main.add(sc(sphere(0.065, peau), 0.8, 1.15, 0.6));
    main.add(at(rot(capsule(0.02, 0.05, peau), 0, 0, -x * 0.5), -x * 0.045, 0.0, 0.03));
    piv.userData.main = main; piv.userData.coude = coude;
    piv.rotation.z = x * 0.1;
    torse.add(piv); return piv;
  };
  const armL = bras(-1), armR = bras(1);

  // cou + tête
  torse.add(at(cyl(0.06, 0.07, 0.14, peau), 0, 0.72, 0));
  const tete = at(new THREE.Group(), 0, 1.0, 0); torse.add(tete);
  // crâne + mâchoire d'un seul bloc (pas de jointure visible)
  const geoTete = new THREE.SphereGeometry(0.2, 48, 32), pos = geoTete.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i), bas = Math.max(0, -y / 0.2);
    pos.setZ(i, pos.getZ(i) * (1 + 0.18 * bas) + 0.02 * bas);
    pos.setX(i, pos.getX(i) * (1 - 0.08 * bas * bas));
    pos.setY(i, y * (y < 0 ? 1.18 : 1.08));
  }
  geoTete.computeVertexNormals();
  tete.add(mesh(geoTete, peau));
  for (const s of [-1, 1]) tete.add(at(sc(sphere(0.045, peau), 0.45, 1, 0.8), s * 0.197, 0, -0.01));
  tete.add(at(sc(sphere(0.034, peau), 0.9, 1.1, 1.25), 0, -0.025, 0.205));
  const yeux = [];
  const blanc = mat(0xfafafa, { roughness: 0.15 }), iris = mat(p.iris, { roughness: 0.2 }), pupille = mat(0x080808, { roughness: 0.1 });
  for (const s of [-1, 1]) {
    const oeil = at(new THREE.Group(), s * 0.074, 0.035, 0.158); tete.add(oeil);
    oeil.add(sc(sphere(0.042, blanc), 1, 1, 0.8));
    oeil.add(at(sc(sphere(0.022, iris), 1, 1, 0.5), 0, 0, 0.03));
    oeil.add(at(sc(sphere(0.011, pupille), 1, 1, 0.5), 0, 0, 0.038));
    // paupière supérieure
    oeil.add(rot(new THREE.Mesh(new THREE.SphereGeometry(0.045, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), peau), -0.25, 0, 0));
    yeux.push(oeil);
    if (p.cheveux != null) tete.add(at(rot(capsule(0.011, 0.05, p.cheveux), 0, 0, Math.PI / 2 - s * 0.12), s * 0.075, 0.098, 0.178));
  }
  const bouche = at(rot(capsule(0.012, 0.045, 0x3a0e0e, { roughness: 0.4 }), 0, 0, Math.PI / 2), 0, -0.1, 0.2);
  tete.add(bouche);

  if (p.casque) {
    const mc = mat(p.casque, { roughness: 0.3, metalness: 0.1 });
    tete.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.235, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), mc), 0, 0.04, -0.01));
    tete.add(at(cyl(0.245, 0.245, 0.03, mc), 0, 0.04, -0.01));
  } else if (p.cheveux != null && p.coiffure !== 'chauve') {
    const mh = mat(p.cheveux, { roughness: 0.8 });
    const dessus = new THREE.Mesh(new THREE.SphereGeometry(0.212, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.4), mh);
    tete.add(rot(sc(at(dessus, 0, 0.012, -0.012), 1, 1.12, 1.04), -0.22, 0, 0));
    const arriere = new THREE.Mesh(new THREE.SphereGeometry(0.208, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), mh);
    tete.add(rot(sc(at(arriere, 0, 0.0, -0.02), 1, 1.1, 1.03), -1.2, 0, 0));
    if (p.coiffure === 'banane') tete.add(at(rot(sc(capsule(0.07, 0.16, mh), 1, 1, 0.9), 0, 0, Math.PI / 2), 0, 0.2, 0.1));
  }
  g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return { g, legL, legR, armL, armR, torse, tete, yeux, bouche };
}

// clignements, respiration, bouche qui parle
function vivant(perso, t, graine = 0, parle = false) {
  const cl = ((t + rnd(graine) * 3) % 2.9) < 0.11;
  perso.yeux.forEach((o) => (o.scale.y = cl ? 0.12 : (o.userData.ouverture ?? 1)));
  perso.bouche.scale.set(1, parle ? 1 + 1.8 * Math.abs(Math.sin(t * 13 + graine)) : 1, 1);
  perso.torse.rotation.z = Math.sin(t * 1.3 + graine) * 0.015;
  perso.torse.scale.y = 1 + Math.sin(t * 2.2 + graine) * 0.006;
}
function marche(perso, t, vitesse = 7, amp = 0.5) {
  const s = Math.sin(t * vitesse) * amp;
  perso.legL.rotation.x = s; perso.legR.rotation.x = -s;
  perso.legL.userData.genou.rotation.x = Math.max(0, -Math.cos(t * vitesse)) * amp * 1.2;
  perso.legR.userData.genou.rotation.x = Math.max(0, Math.cos(t * vitesse)) * amp * 1.2;
  perso.armL.rotation.x = -s * 0.8; perso.armR.rotation.x = s * 0.8;
  perso.g.position.y = Math.abs(Math.cos(t * vitesse)) * 0.03;
}
const BAS = new THREE.Vector3(0, -1, 0);
function orienter(groupe, direction, parent = null) {
  const d = direction.clone().normalize();
  if (parent) d.applyQuaternion(parent.quaternion.clone().invert());
  groupe.quaternion.setFromUnitVectors(BAS, d);
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function pot(couleur = 0xff8fb8) {
  const g = new THREE.Group();
  g.add(cyl(0.065, 0.05, 0.12, 0xffffff, { roughness: 0.3 }));
  g.add(at(cyl(0.067, 0.067, 0.008, couleur, { metalness: 0.6, roughness: 0.3 }), 0, 0.064, 0));
  g.add(at(cyl(0.0655, 0.06, 0.05, couleur, { roughness: 0.5 }), 0, 0.0, 0));
  return g;
}
function plante(x, y, z, echelle = 1) {
  const g = at(new THREE.Group(), x, y, z);
  g.add(at(cyl(0.12, 0.09, 0.2, 0xb5653d), 0, 0.1, 0));
  for (let i = 0; i < 9; i++) {
    const f = sc(sphere(0.08, 0x3f8a3a, { roughness: 0.8 }), 0.6, 1.4, 0.3);
    const a = (i / 9) * Math.PI * 2;
    f.position.set(Math.cos(a) * 0.07, 0.3 + rnd(i) * 0.12, Math.sin(a) * 0.07);
    f.rotation.set(Math.sin(a) * 0.5, -a, Math.cos(a) * 0.5);
    g.add(f);
  }
  g.scale.setScalar(echelle);
  return g;
}

// ---------- décors ----------
const decors = {};

// Cuisine d'appart. options: action (mange | panique | rend | attend), soldats, flashs
decors.cuisine = (o = {}) => {
  base(0xdfe6dc, { env: 0.35, cle: 1.5, posCle: [5, 6, 4], contre: 0.7, hemi: 0.15 });
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshStandardMaterial({ map: texture(texCarrelage('#ece6da', '#bfb6a6', 8), 512, [5, 5]), roughness: 0.35 }));
  sol.rotation.x = -Math.PI / 2; sol.receiveShadow = true; scene.add(sol);
  const mur = new THREE.MeshStandardMaterial({ color: 0xcfe0cf, roughness: 0.9 });
  scene.add(at(mesh(new THREE.BoxGeometry(14, 5, 0.2), mur), 0, 2.5, -2.5));
  scene.add(at(mesh(new THREE.BoxGeometry(0.2, 5, 14), mur), -4, 2.5, 0));
  const credence = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 0.75), new THREE.MeshStandardMaterial({ map: texture(texCarrelage('#f4f4f0', null, 6, '#c8c8c0'), 256, [3, 0.7]), roughness: 0.2 }));
  scene.add(at(credence, 0.4, 1.33, -2.39));
  const bois = mat(0x6e8fa8, { roughness: 0.6 });
  const metal = mat(0xcccccc, { metalness: 0.9, roughness: 0.25 });
  for (let i = 0; i < 4; i++) {
    scene.add(at(rbox(0.78, 0.86, 0.62, 0.02, bois), -0.8 + i * 0.8, 0.45, -2.06));
    scene.add(at(rbox(0.3, 0.025, 0.02, 0.008, metal), -0.8 + i * 0.8, 0.78, -1.74));
    scene.add(at(rbox(0.78, 0.7, 0.36, 0.02, bois), -0.8 + i * 0.8, 2.25, -2.2));
    scene.add(at(rbox(0.025, 0.2, 0.02, 0.008, metal), -0.8 + i * 0.8 + 0.3, 2.05, -2.01));
  }
  scene.add(at(rbox(3.3, 0.06, 0.7, 0.02, 0xf2efe8, { roughness: 0.25 }), 0.4, 0.92, -2.05));
  // frigo
  scene.add(at(rbox(0.9, 2.0, 0.8, 0.06, 0xf4f4f4, { roughness: 0.2, metalness: 0.1 }), -2.6, 1.0, -1.9));
  scene.add(at(box(0.88, 0.01, 0.01, 0xbbbbbb), -2.6, 1.35, -1.49));
  scene.add(at(rbox(0.04, 0.45, 0.05, 0.015, metal), -2.25, 1.65, -1.46));
  scene.add(at(rbox(0.04, 0.35, 0.05, 0.015, metal), -2.25, 1.05, -1.46));
  // fenêtre lumineuse
  scene.add(at(box(1.5, 1.1, 0.06, 0xffffff), 2.6, 2.2, -2.38));
  scene.add(at(box(1.36, 0.96, 0.02, 0xcfe8ff, { emissive: 0xbfe0ff, emissiveIntensity: 1.6 }), 2.6, 2.2, -2.34));
  scene.add(at(box(0.04, 0.96, 0.03, 0xffffff), 2.6, 2.2, -2.32));
  const jour = new THREE.PointLight(0xdfefff, 3, 6); jour.position.set(2.6, 2.2, -1.6); scene.add(jour);
  // déco
  scene.add(plante(1.6, 0.95, -2.1, 0.9));
  scene.add(at(cyl(0.18, 0.12, 0.1, 0xf0e6d0), 0.2, 1.0, -2.0));
  for (let i = 0; i < 3; i++) scene.add(at(sphere(0.06, [0xe23a2a, 0xf2a020, 0x8ac030][i]), 0.13 + i * 0.07, 1.08, -2.0 + (i % 2) * 0.05));
  // suspension
  scene.add(at(cyl(0.005, 0.005, 1.6, 0x222222), 1.6, 4.2, 0.2));
  scene.add(at(cyl(0.08, 0.28, 0.25, 0x222222, { roughness: 0.4, side: THREE.DoubleSide }), 1.6, 3.35, 0.2));
  scene.add(at(sphere(0.07, 0xffffff, { emissive: 0xfff0c0, emissiveIntensity: 4 }), 1.6, 3.25, 0.2));
  const lustre = new THREE.PointLight(0xffe2b0, 5, 7); lustre.position.set(1.6, 3.1, 0.2); scene.add(lustre);
  // table + chaise
  scene.add(at(rbox(1.4, 0.06, 0.9, 0.02, 0xb08560, { roughness: 0.5 }), 1.6, 0.78, 0.2));
  for (const [x, z] of [[1.0, -0.15], [2.2, -0.15], [1.0, 0.55], [2.2, 0.55]]) scene.add(at(cyl(0.025, 0.025, 0.78, 0x333333, { metalness: 0.6, roughness: 0.3 }), x, 0.39, z));
  scene.add(at(rbox(0.45, 0.05, 0.45, 0.02, 0xd95f3a), 2.6, 0.48, 0.2));
  scene.add(at(rbox(0.05, 0.5, 0.45, 0.02, 0xd95f3a), 2.82, 0.75, 0.2));

  const coloc = personnage({ haut: 0xd94b4b, bas: 0x2e2e3e, cheveux: 0x161616, peau: PEAUX[3], coiffure: 'banane', corpulence: 1.08 });
  at(coloc.g, -0.6, 0, 0.3); coloc.g.rotation.y = 0.25; scene.add(coloc.g);
  coloc.armL.userData.main.add(at(pot(), 0, -0.05, 0.05));
  const cuillere = new THREE.Group();
  const inox = mat(0xd0d0d0, { metalness: 1, roughness: 0.2 });
  cuillere.add(at(cyl(0.006, 0.006, 0.18, inox), 0, -0.05, 0));
  cuillere.add(at(sc(sphere(0.022, inox), 1, 1.4, 0.4), 0, -0.15, 0));
  coloc.armR.userData.main.add(at(rot(cuillere, Math.PI, 0, 0), 0, 0.02, 0.03));

  const soldats = [];
  if (o.soldats) {
    for (let i = 0; i < 4; i++) {
      const s = personnage({ haut: 0x5c6a40, bas: 0x4a5536, casque: 0x3a8ee6, peau: PEAUX[[0, 3, 1, 4][i]], chaussures: 0x161616, cheveux: null });
      scene.add(s.g); soldats.push(s);
    }
  }
  let flash;
  if (o.flashs) { flash = new THREE.PointLight(0xffffff, 0, 30); flash.position.set(0.5, 2.5, 4); scene.add(flash); }

  const action = o.action ?? 'mange';
  return (t) => {
    vivant(coloc, t, 1, action === 'mange' || action === 'panique');
    if (action === 'mange') {
      orienter(coloc.armL, V(0.15, -0.6, 0.8));
      orienter(coloc.armL.userData.coude, V(0.35, 0.1, 1), coloc.armL);
      const c = (t * 1.4) % 1, m = Math.max(0, Math.sin(Math.min(c, 0.55) / 0.55 * Math.PI));
      orienter(coloc.armR, V(-0.15, -0.8, 0.6 - m * 0.2));
      orienter(coloc.armR.userData.coude, V(-0.3, -0.2 + m * 1.4, 1 - m * 0.5), coloc.armR);
      coloc.tete.rotation.x = 0.12 - m * 0.08;
      camera.position.set(0.5 - t * 0.08, 1.65, 4.2 - t * 0.2); camera.lookAt(-0.55, 1.4, 0.2);
    } else if (action === 'panique') {
      for (const [b, s] of [[coloc.armL, -1], [coloc.armR, 1]]) {
        orienter(b, V(s * 0.9, 0.5 + Math.sin(t * 18 + s) * 0.2, 0.2));
        orienter(b.userData.coude, V(s * 0.2, 1, 0.1), b);
      }
      coloc.g.position.x = -0.6 + Math.sin(t * 25) * 0.025;
      coloc.yeux.forEach((y) => y.scale.set(1.25, 1.25, 1));
      coloc.bouche.scale.set(0.8, 3.5, 1);
      camera.position.set(0.9, 1.8, 6.0); camera.lookAt(0, 1.2, 0);
    } else if (action === 'rend') {
      orienter(coloc.armL, V(0.2, -0.3, 1)); orienter(coloc.armR, V(-0.2, -0.3, 1));
      coloc.armL.userData.coude.quaternion.identity(); coloc.armR.userData.coude.quaternion.identity();
      coloc.tete.rotation.x = 0.3; coloc.g.rotation.y = 0.05;
      coloc.yeux.forEach((y) => (y.userData.ouverture = 0.55));
      coloc.g.position.set(-0.3, 0, 0.6);
      camera.position.set(0.6, 1.75, 5.0 - t * 0.2); camera.lookAt(-0.2, 1.3, 0);
    } else {
      camera.position.set(0.5, 1.7, 5); camera.lookAt(-0.5, 1.3, 0);
    }
    soldats.forEach((s, i) => {
      const e = Math.max(0, Math.min(1, (t - i * 0.25) / 1.2));
      const cx = [-1.9, 0.8, 1.7, -2.8][i], cz = [1.0, 1.4, -0.6, -0.4][i];
      s.g.position.set(4.5 + (cx - 4.5) * e, 0, cz);
      if (e < 1) { s.g.rotation.y = -Math.PI / 2; marche(s, t + i, 9, 0.6); }
      else {
        s.g.rotation.y = Math.atan2(coloc.g.position.x - cx, coloc.g.position.z - cz);
        s.g.position.y = 0;
        s.legL.rotation.x = s.legR.rotation.x = 0;
        s.legL.userData.genou.rotation.x = s.legR.userData.genou.rotation.x = 0;
        orienter(s.armL, V(-0.2, -0.6, 0.7)); orienter(s.armR, V(0.2, -0.6, 0.7));
        orienter(s.armL.userData.coude, V(0.6, 0, 0.6), s.armL); orienter(s.armR.userData.coude, V(-0.6, 0, 0.6), s.armR);
      }
      vivant(s, t, 10 + i);
    });
    if (flash) {
      const k = Math.floor(t * 8);
      flash.intensity = rnd(k) > 0.55 && (t * 8 - k) < 0.3 ? 40 : 0;
    }
  };
};

// Gros plan sur le héros, dans son salon. options: telephone, regard
decors.gros_plan = (o = {}) => {
  base(0x2a2420, { env: 0.45, cle: 1.8, posCle: [2.5, 3.5, 4], couleurCle: 0xffe6cc, contre: 1.6, couleurContre: 0x9fc4ff, flou: { focus: 2.0, ouverture: 0.004 } });
  const papier = new THREE.MeshStandardMaterial({ map: texture(texRayures('#c9b48f', '#bfa983'), 256, [6, 1]), roughness: 0.9 });
  scene.add(at(mesh(new THREE.BoxGeometry(12, 6, 0.2), papier), 0, 3, -1.6));
  // bibliothèque
  scene.add(at(box(1.6, 2.6, 0.35, 0x5a3a26, { roughness: 0.6 }), -1.4, 1.3, -1.35));
  for (let r = 0; r < 4; r++) {
    scene.add(at(box(1.5, 0.03, 0.32, 0x4a2e1e), -1.4, 0.5 + r * 0.55, -1.3));
    let x = -2.1;
    for (let b = 0; x < -0.75; b++) {
      const w = 0.05 + rnd(r * 31 + b) * 0.05, h = 0.3 + rnd(r * 17 + b) * 0.15;
      scene.add(at(box(w, h, 0.22, [0xb03a2e, 0x2e5e8a, 0xd9a441, 0x3f7a4a, 0xe8e0d0, 0x6a3f7a][Math.floor(rnd(r * 7 + b) * 6)], { roughness: 0.7 }), x + w / 2, 0.52 + r * 0.55 + h / 2, -1.28));
      x += w + 0.008;
    }
  }
  // lampe sur pied
  scene.add(at(cyl(0.02, 0.02, 1.6, 0x222222, { metalness: 0.7, roughness: 0.3 }), 1.3, 0.8, -1.0));
  scene.add(at(cyl(0.18, 0.28, 0.32, 0xfff1d0, { emissive: 0xffd9a0, emissiveIntensity: 1.4, side: THREE.DoubleSide }), 1.3, 1.75, -1.0));
  const lampe = new THREE.PointLight(0xffc98a, 10, 6); lampe.position.set(1.3, 1.7, -0.8); scene.add(lampe);
  // cadre
  scene.add(at(box(0.7, 0.5, 0.04, 0x2a1a10), 0.3, 2.5, -1.48));
  scene.add(at(box(0.6, 0.4, 0.01, 0x6fa0c8, { emissive: 0x203040, emissiveIntensity: 0.3 }), 0.3, 2.5, -1.455));

  const heros = personnage({ haut: 0xf4efe6, veste: 0x2f7d5a, bas: 0x2b3550, cheveux: 0xb7792e, peau: PEAUX[0], iris: 0x3d6fa0 });
  scene.add(heros.g);
  if (o.telephone) {
    const tel = new THREE.Group();
    tel.add(rbox(0.085, 0.17, 0.012, 0.005, 0x151515, { roughness: 0.2, metalness: 0.5 }));
    tel.add(at(box(0.075, 0.155, 0.002, 0x3060ff, { emissive: 0x3a6aff, emissiveIntensity: 1.2 }), 0, 0, -0.007));
    heros.armR.userData.main.add(at(rot(tel, 0, 0.3, 0), -0.03, 0.03, 0.04));
  }
  return (t) => {
    vivant(heros, t, 3, o.telephone && t > 0.6);
    if (o.telephone) {
      const l = Math.min(1, t / 0.5);
      const P = window.posePhone || [0.6, 0.3, 0.5, -0.8, 0.7, -0.1];
      orienter(heros.armR, V(0, -1, 0).lerp(V(P[0], P[1], P[2]), l));
      orienter(heros.armR.userData.coude, V(0, -1, 0).lerp(V(P[3], P[4], P[5]), l), heros.armR);
      heros.tete.rotation.z = -0.12 * l;
    }
    if (o.regard) {
      heros.tete.rotation.z = 0.1 * Math.min(1, t / 0.8);
      heros.yeux.forEach((y) => (y.userData.ouverture = 0.8));
      camera.position.set(0, 1.97, 1.5 - t * 0.08); camera.lookAt(0, 1.93, 0);
    } else {
      if (o.telephone) { camera.position.set(0.3, 1.9, 2.5 - t * 0.12); camera.lookAt(0.1, 1.86, 0); }
      else { camera.position.set(0.12, 1.9, 2.1 - t * 0.12); camera.lookAt(0, 1.86, 0); }
    }
    if (bokeh) bokeh.uniforms.focus.value = camera.position.z - 0.15;
  };
};

// Grand sommet international
decors.sommet = () => {
  base(0x14243d, { env: 0.35, cle: 1.0, hemi: 0.15, brouillard: [12, 30] });
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ map: texture(texParquet, 512, [8, 8]), roughness: 0.4 }));
  sol.rotation.x = -Math.PI / 2; sol.receiveShadow = true; scene.add(sol);
  scene.add(at(box(30, 12, 0.3, 0x2a5490, { roughness: 0.8 }), 0, 6, -7));
  for (let i = -3; i <= 3; i++) scene.add(at(box(0.25, 12, 0.4, 0x23477a), i * 3.2, 6, -6.8));
  const anneau = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.1, 16, 64), mat(0xe8c56a, { metalness: 0.8, roughness: 0.25 }));
  at(anneau, 0, 5.4, -6.6); scene.add(anneau);
  const globe = new THREE.Mesh(new THREE.SphereGeometry(1.15, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, wireframe: true, emissive: 0x8fb8ff, emissiveIntensity: 0.6 }));
  at(globe, 0, 5.4, -6.6); scene.add(globe);
  const bandeau = panneauTexte('SOMMET EXTRAORDINAIRE', 6, 0.7, '#e8c56a', '#14243d');
  at(bandeau, 0, 3.2, -6.6); scene.add(bandeau);
  scene.add(at(rbox(1.1, 1.15, 0.65, 0.04, 0x4a2e1e, { roughness: 0.5 }), 0, 0.575, -4));
  scene.add(at(sc(sphere(0.25, 0xe8c56a, { metalness: 0.8, roughness: 0.3 }), 1, 1, 0.2), 0, 0.8, -3.66));
  const orateur = personnage({ haut: 0xffffff, veste: 0x1f2233, bas: 0x1f2233, cravate: 0xb02020, cheveux: 0x9a9a9a, peau: PEAUX[1], corpulence: 1.12 });
  at(orateur.g, 0, 0, -4.5); scene.add(orateur.g);
  scene.add(at(rot(cyl(0.008, 0.008, 0.35, 0x222222), 0.5, 0, 0), 0, 1.25, -3.85));
  const delegues = [];
  const drapeaux = [[0xd02020, 0xffffff], [0x2050c0, 0xffd000], [0x10a050, 0xffffff], [0xffffff, 0xd02020], [0x111111, 0xffd000], [0xff8000, 0x10a050], [0x8020a0, 0xffffff], [0x2050c0, 0xd02020]];
  for (let i = 0; i < 12; i++) {
    const a = -1.15 + (i / 11) * 2.3, r = 5.5;
    const x = Math.sin(a) * r, z = -4 + Math.cos(a) * r * 0.7;
    const bureau = at(rbox(1.1, 0.75, 0.5, 0.03, 0x6e4a30, { roughness: 0.45 }), x, 0.375, z); bureau.rotation.y = a + Math.PI; scene.add(bureau);
    const d = personnage({ haut: 0xf4f4f4, veste: [0x1f2233, 0x2f3d50, 0x4a2a2a, 0x333333][i % 4], bas: 0x222222, cravate: [0x2050c0, 0xb02020, 0x10a050][i % 3],
      peau: PEAUX[i % 5], cheveux: [0x161616, 0x777777, 0x5a3a20, 0xdddddd][i % 4], coiffure: i % 5 === 2 ? 'chauve' : 'court', corpulence: 0.95 + rnd(i) * 0.25 });
    at(d.g, x + Math.sin(a) * 0.55, -0.25, z + Math.cos(a) * 0.55); d.g.rotation.y = a + Math.PI; scene.add(d.g); delegues.push(d);
    const [c1, c2] = drapeaux[i % drapeaux.length];
    const dx = x - Math.cos(a) * 0.35, dz = z + Math.sin(a) * 0.35;
    scene.add(at(cyl(0.006, 0.006, 0.35, 0x999999, { metalness: 0.8 }), dx, 0.92, dz));
    const drap = at(new THREE.Group(), dx, 1.03, dz);
    drap.add(at(box(0.22, 0.07, 0.005, c1), 0.11, 0.035, 0)); drap.add(at(box(0.22, 0.07, 0.005, c2), 0.11, -0.035, 0));
    drap.rotation.y = a + Math.PI; scene.add(drap);
  }
  const spot = new THREE.SpotLight(0xfff2cc, 160, 20, 0.35, 0.6); spot.position.set(0, 7, -1); spot.target = orateur.g; spot.castShadow = true; scene.add(spot);
  const salle = new THREE.PointLight(0x9fbfff, 20, 18); salle.position.set(0, 5, 2); scene.add(salle);
  return (t) => {
    vivant(orateur, t, 5, true);
    orienter(orateur.armR, V(0.3, -0.3 + Math.sin(t * 5) * 0.4, 0.8));
    orienter(orateur.armR.userData.coude, V(0.1, 0.6 + Math.sin(t * 5) * 0.3, 0.8), orateur.armR);
    orienter(orateur.armL, V(-0.2, -0.8, 0.4 + Math.cos(t * 4) * 0.2));
    delegues.forEach((d, i) => { vivant(d, t, 20 + i); d.tete.rotation.y = Math.sin(t * 0.8 + i) * 0.25; });
    camera.position.set(-5 + t * 1.0, 3.6, 6.0); camera.lookAt(0, 1.6, -4);
  };
};

// Rue la nuit, le héros titube
decors.rue_nuit = () => {
  base(0x070b1a, { env: 0.08, cle: 0.25, couleurCle: 0x8090ff, hemi: 0.05, contre: 0.5, brouillard: [8, 40] });
  const trottoir = new THREE.Mesh(new THREE.PlaneGeometry(4, 60), new THREE.MeshStandardMaterial({ map: texture(texCarrelage('#5a5468', null, 4, '#3a3546'), 256, [2, 30]), roughness: 0.6 }));
  trottoir.rotation.x = -Math.PI / 2; at(trottoir, 0, 0.001, -20); trottoir.receiveShadow = true; scene.add(trottoir);
  const route = new THREE.Mesh(new THREE.PlaneGeometry(8, 60), mat(0x1c1c22, { roughness: 0.35 }));
  route.rotation.x = -Math.PI / 2; at(route, 6, -0.1, -20); route.receiveShadow = true; scene.add(route);
  scene.add(at(box(0.2, 0.12, 60, 0x777777), 2.05, -0.04, -20));
  for (let i = 0; i < 10; i++) {
    const h = 6 + rnd(i) * 5;
    scene.add(at(box(0.3, h, 5.6, [0x2a2840, 0x342a2a, 0x283038][i % 3]), -2.2, h / 2, -i * 6));
    for (let f = 0; f < 6; f++) {
      const allume = rnd(i * 7 + f) > 0.45;
      scene.add(at(box(0.05, 0.9, 0.7, allume ? 0xffe9b0 : 0x1a1a2a, allume ? { emissive: 0xffc870, emissiveIntensity: 1.8 } : {}), -2.03, 1.8 + Math.floor(f / 3) * 1.8, -i * 6 + ((f % 3) - 1) * 1.7));
    }
    const lamp = new THREE.PointLight(0xffd090, 18, 10, 1.6); lamp.position.set(1.9, 3.9, -i * 6); scene.add(lamp);
    if (i < 2) { lamp.castShadow = true; lamp.shadow.mapSize.set(512, 512); }
    scene.add(at(cyl(0.05, 0.07, 4, 0x2a2a2a, { metalness: 0.6, roughness: 0.4 }), 2.1, 2, -i * 6));
    scene.add(at(sc(sphere(0.18, 0xffffee, { emissive: 0xffe0a0, emissiveIntensity: 6 }), 1, 0.6, 1), 1.95, 4.0, -i * 6));
  }
  const heros = personnage({ haut: 0xf4efe6, veste: 0x2f7d5a, bas: 0x2b3550, cheveux: 0xb7792e, peau: PEAUX[0], iris: 0x3d6fa0 });
  scene.add(heros.g);
  return (t) => {
    vivant(heros, t, 3);
    heros.yeux.forEach((y) => (y.userData.ouverture = 0.35));
    heros.g.position.set(Math.sin(t * 2.1) * 0.35, 0, 2 - t * 0.6);
    heros.g.rotation.z = Math.sin(t * 2.1) * 0.1;
    heros.torse.rotation.z = Math.sin(t * 1.7) * 0.14;
    heros.tete.rotation.z = Math.sin(t * 2.6) * 0.2;
    marche(heros, t, 4, 0.35);
    camera.position.set(0.5, 1.8, 6 - t * 0.6); camera.lookAt(0, 1.3, heros.g.position.z);
  };
};

window.decorsDisponibles = Object.keys(decors);
window.preparer = (nom, options) => {
  if (!decors[nom]) throw new Error(`Décor inconnu : ${nom}. Dispo : ${Object.keys(decors).join(', ')}`);
  update = decors[nom](options || {});
  monterComposer();
};
window.image = (t) => {
  update(t);
  // léger tremblement "caméra à l'épaule"
  camera.position.x += Math.sin(t * 1.7) * 0.012 + Math.sin(t * 4.3) * 0.004;
  camera.position.y += Math.sin(t * 2.3 + 1) * 0.008;
  camera.rotation.z += Math.sin(t * 1.1) * 0.004;
  composer.passes[composer.passes.length - 1].uniforms.temps.value = t;
  composer.render();
  return renderer.domElement.toDataURL('image/jpeg', 0.92);
};
window.pret = true;
