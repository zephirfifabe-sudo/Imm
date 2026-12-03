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
  mise = { flou: o.flou ?? null, secousse: o.secousse ?? 0, blanc: null };
  return cle;
}

const VignetteGrain = {
  uniforms: { tDiffuse: { value: null }, temps: { value: 0 }, force: { value: 0.45 }, blanc: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float temps; uniform float force; uniform float blanc; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv);
      vec2 d = (vUv - 0.5) * vec2(1.0, 0.75);
      c.rgb *= mix(1.0 - force, 1.0, smoothstep(0.62, 0.18, length(d)));
      float n = fract(sin(dot(vUv * 913.0 + temps, vec2(12.9898, 78.233))) * 43758.5453);
      c.rgb += (n - 0.5) * 0.03;
      c.rgb = mix(c.rgb, vec3(1.0), clamp(blanc, 0.0, 1.0));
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
  const yeux = [], sourcils = [];
  const blanc = mat(0xfafafa, { roughness: 0.15 }), iris = mat(p.iris, { roughness: 0.2 }), pupille = mat(0x080808, { roughness: 0.1 });
  for (const s of [-1, 1]) {
    const oeil = at(new THREE.Group(), s * 0.074, 0.035, 0.158); tete.add(oeil);
    oeil.add(sc(sphere(0.042, blanc), 1, 1, 0.8));
    oeil.add(at(sc(sphere(0.022, iris), 1, 1, 0.5), 0, 0, 0.03));
    oeil.add(at(sc(sphere(0.011, pupille), 1, 1, 0.5), 0, 0, 0.038));
    // paupière supérieure
    oeil.add(rot(new THREE.Mesh(new THREE.SphereGeometry(0.045, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), peau), -0.25, 0, 0));
    yeux.push(oeil);
    const sourcil = at(rot(capsule(0.011, 0.05, p.cheveux ?? 0x2a1a10), 0, 0, Math.PI / 2 - s * 0.12), s * 0.075, 0.098, 0.18);
    sourcil.userData.cote = s; tete.add(sourcil); sourcils.push(sourcil);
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
    if (p.coiffure === 'long') { tete.add(at(sc(capsule(0.19, 0.22, mh), 1.05, 1, 0.55), 0, -0.14, -0.11)); }
    if (p.coiffure === 'banane') tete.add(at(rot(sc(capsule(0.07, 0.16, mh), 1, 1, 0.9), 0, 0, Math.PI / 2), 0, 0.2, 0.1));
  }
  g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return { g, legL, legR, armL, armR, torse, tete, yeux, bouche, sourcils };
}

// clignements, respiration, bouche qui parle
function vivant(perso, t, graine = 0, parle = false) {
  const cl = ((t + rnd(graine) * 3) % 2.9) < 0.11;
  perso.yeux.forEach((o) => (o.scale.y = cl ? 0.12 : (o.userData.ouverture ?? 1)));
  const f = perso.bouche.userData.forme || [1, 1];
  perso.bouche.scale.set(f[0], f[1] * (parle ? 1 + 1.8 * Math.abs(Math.sin(t * 13 + graine)) : 1), 1);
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
decors.rue_nuit = (o = {}) => {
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
  const heros = window.__heros(o.tenue ?? 'normal');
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

// @@HISTOIRE_LIKE@@
// =====================================================================
// Outils pour l'histoire « Le like de 2017 »
// =====================================================================
const HEROS = { haut: 0xf4efe6, veste: 0x2f7d5a, bas: 0x2b3550, cheveux: 0xb7792e, peau: PEAUX[0], iris: 0x3d6fa0 };
function heros(tenue = 'normal') {
  const tenues = {
    normal: HEROS,
    pyjama: { ...HEROS, veste: null, haut: 0x6f8fd9, bas: 0x6f8fd9 },
    costume: { ...HEROS, haut: 0xffffff, veste: 0x151515, bas: 0x151515, cravate: 0x151515 },
    legion: { ...HEROS, veste: null, haut: 0x8b8a5c, bas: 0x6e6d47, chaussures: 0x1a1a1a },
    licorne: { ...HEROS, veste: null, haut: 0xf7e6f2, bas: 0xf7e6f2, chaussures: 0xffb0d0 },
    moine: { ...HEROS, veste: null, haut: 0xe07b1f, bas: 0xd06a18, coiffure: 'chauve', chaussures: 0x6a4a2a },
  };
  const p = personnage(tenues[tenue] || HEROS);
  if (tenue === 'moine') p.torse.add(at(rot(box(0.13, 0.82, 0.335, 0xa8361a, { roughness: 0.9 }), 0, 0, 0.6), 0, 0.37, 0));
  if (tenue === 'legion') kepi(p);
  if (tenue === 'licorne') {
    const corne = at(rot(cyl(0.0, 0.045, 0.22, 0xffd84a, { roughness: 0.3, metalness: 0.4, emissive: 0x8a6a00, emissiveIntensity: 0.3 }, 12), 0.35, 0, 0), 0, 0.3, 0.08); p.tete.add(corne);
    for (const s of [-1, 1]) p.tete.add(at(rot(cyl(0.0, 0.04, 0.09, 0xf7e6f2, {}, 8), 0, 0, -s * 0.4), s * 0.13, 0.24, -0.02));
    const criniere = mat(0xc77dff, { roughness: 0.8 });
    for (let i = 0; i < 4; i++) p.tete.add(at(sc(sphere(0.045, [0xff7eb6, 0xc77dff, 0x7ec8ff, 0xffd84a][i]), 1, 1, 0.8), 0, 0.2 - i * 0.07, -0.19 - i * 0.01));
  }
  return p;
}
function kepi(p, echelle = 1) {
  const g = new THREE.Group();
  g.add(at(cyl(0.17, 0.2, 0.2, 0xffffff, { roughness: 0.6 }), 0, 0.12, 0));
  g.add(at(cyl(0.172, 0.172, 0.012, 0x222222), 0, 0.225, 0));
  g.add(at(rot(sc(cyl(0.16, 0.16, 0.015, 0x111111, { roughness: 0.2 }), 1, 1, 0.55), 0.25, 0, 0), 0, 0.03, 0.15));
  at(g, 0, 0.15, 0); g.scale.setScalar(echelle); p.tete.add(g); return g;
}
function lunettes(p) {
  const g = new THREE.Group(), m = mat(0x050505, { roughness: 0.08, metalness: 0.6 });
  for (const s of [-1, 1]) {
    g.add(at(rbox(0.11, 0.075, 0.02, 0.025, m), s * 0.075, 0.035, 0.215));
    g.add(at(box(0.012, 0.012, 0.22, m), s * 0.185, 0.05, 0.1));
  }
  g.add(at(box(0.05, 0.012, 0.012, m), 0, 0.055, 0.215));
  p.tete.add(g); return g;
}
function expression(p, type) {
  const e = { neutre: [1, 1, 1, 0, 0], horreur: [1.35, 1.5, 4.5, 0.035, -0.25], cri: [1.25, 2.2, 6.5, 0.035, -0.3],
    triste: [0.75, 1.3, 1, 0.012, 0.4], ferme: [0.07, 1, 1, -0.005, 0], content: [0.85, 1.6, 1.4, 0.02, 0], blase: [0.5, 0.8, 1, -0.01, 0] }[type] || [1, 1, 1, 0, 0];
  p.yeux.forEach((y) => { y.userData.ouverture = e[0]; y.scale.x = e[0] > 1 ? Math.min(1.25, e[0]) : 1; });
  p.bouche.userData.forme = [e[1], e[2]];
  p.sourcils.forEach((b) => { const s = b.userData.cote; b.position.y = 0.098 + e[3]; b.rotation.z = Math.PI / 2 - s * 0.12 + s * e[4]; });
}
function larmes(p, n = 12) {
  const m = mat(0x8fd2ff, { roughness: 0.05, transparent: true, opacity: 0.85, emissive: 0x2a6aa0, emissiveIntensity: 0.3 });
  const L = [];
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const g = sphere(0.016, m); g.castShadow = false; p.tete.add(g); L.push({ g, s, i }); }
  return (t, fort = false) => L.forEach(({ g, s, i }) => {
    const ph = (t * (fort ? 1.5 : 0.6) + i / n) % 1;
    if (fort) { g.position.set(s * (0.08 + ph * 0.55), 0.03 + ph * 0.45 - ph * ph * 1.1, 0.18 + ph * 0.3); g.scale.setScalar(1.7); }
    else { g.position.set(s * 0.09, -0.0 - ph * 0.3, 0.195 - ph * 0.03); g.scale.setScalar(1 - ph * 0.4); }
  });
}
function asseoir(p, chaise = false) {
  for (const l of [p.legL, p.legR]) { l.rotation.set(-Math.PI / 2, 0, 0); l.userData.genou.rotation.x = chaise ? Math.PI / 2 : 0; }
}
const CHEMIN_COEUR = [[0, 0.25], [[0, 0.3], [-0.05, 0.4], [-0.2, 0.4]], [[-0.45, 0.4], [-0.45, 0.12], [-0.45, 0.12]], [[-0.45, -0.05], [-0.3, -0.25], [0, -0.45]],
  [[0.3, -0.25], [0.45, -0.05], [0.45, 0.12]], [[0.45, 0.12], [0.45, 0.4], [0.2, 0.4]], [[0.05, 0.4], [0, 0.3], [0, 0.25]]];
function coeurCanvas(g, cx, cy, s) {
  g.beginPath(); g.moveTo(cx + CHEMIN_COEUR[0][0] * s, cy - CHEMIN_COEUR[0][1] * s);
  for (const b of CHEMIN_COEUR.slice(1)) g.bezierCurveTo(...b.flatMap(([x, y]) => [cx + x * s, cy - y * s]));
  g.closePath();
}
let _geoCoeur;
function coeur3D(taille = 0.2) {
  if (!_geoCoeur) {
    const sh = new THREE.Shape(); sh.moveTo(...CHEMIN_COEUR[0]);
    for (const b of CHEMIN_COEUR.slice(1)) sh.bezierCurveTo(...b.flat());
    _geoCoeur = new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 4 });
    _geoCoeur.center();
  }
  const m = new THREE.Mesh(_geoCoeur, mat(0xff2a4a, { roughness: 0.3, emissive: 0xff1030, emissiveIntensity: 0.6 }));
  m.scale.setScalar(taille); return m;
}
// pluie de coeurs 3D qui jaillissent d'un point
function jaillissement(parent, n, origine, debut = 0, force = 1) {
  const C = [];
  for (let i = 0; i < n; i++) { const c = coeur3D(0.05 + rnd(i) * 0.05); parent.add(c); C.push(c); }
  return (t) => C.forEach((c, i) => {
    const d = t - debut - i * 0.06;
    c.visible = d > 0;
    if (d <= 0) return;
    const a = rnd(i * 3) * Math.PI * 2, v = (0.8 + rnd(i * 5)) * force;
    c.position.set(origine.x + Math.cos(a) * v * d * 0.6, origine.y + v * d * 1.6 - 1.2 * d * d, origine.z + Math.sin(a) * v * d * 0.4 + d * 0.4);
    c.rotation.set(d * 3 * (rnd(i) - 0.5), d * 4, 0);
  });
}
function particules(parent, n, couleur, taille = 0.02, o = {}) {
  const m = mat(couleur, { roughness: 0.3, emissive: o.emissif ?? 0x000000, emissiveIntensity: o.emissif ? 2 : 0, transparent: !!o.opacite, opacity: o.opacite ?? 1 });
  const P = []; for (let i = 0; i < n; i++) { const s = sphere(taille * (0.6 + rnd(i) * 0.8), m); s.castShadow = false; parent.add(s); P.push(s); }
  return P;
}
function ecranCanvas(w, h, px = 540) {
  const cv = document.createElement('canvas'); cv.width = px; cv.height = Math.round(px * h / w);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }));
  return { mesh: m, g: cv.getContext('2d'), tex, W: cv.width, H: cv.height };
}
const POLICE = (poids, taille) => `${poids} ${taille}px Montserrat, "Noto Color Emoji", sans-serif`;
function rondRect(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }

// --- petites illustrations dessinées dans les photos ---
function dessinerPhoto(g, x, y, w, h, graine = 0) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  const type = graine === 0 ? 0 : Math.floor(rnd(graine * 13) * 5);
  const ciel = g.createLinearGradient(0, y, 0, y + h * 0.55);
  if (type === 3) { ciel.addColorStop(0, '#ff7a59'); ciel.addColorStop(1, '#ffd08a'); } else { ciel.addColorStop(0, '#6fc0ff'); ciel.addColorStop(1, '#d6efff'); }
  g.fillStyle = ciel; g.fillRect(x, y, w, h);
  if (type === 4) { // chat
    g.fillStyle = '#e9dcc8'; g.fillRect(x, y, w, h);
    g.fillStyle = '#f09a3e'; g.beginPath(); g.ellipse(x + w * 0.5, y + h * 0.65, w * 0.3, h * 0.22, 0, 0, 7); g.fill();
    g.beginPath(); g.arc(x + w * 0.5, y + h * 0.38, w * 0.18, 0, 7); g.fill();
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x + w * (0.5 + s * 0.16), y + h * 0.3); g.lineTo(x + w * (0.5 + s * 0.13), y + h * 0.16); g.lineTo(x + w * (0.5 + s * 0.05), y + h * 0.25); g.fill(); }
    g.fillStyle = '#222'; for (const s of [-1, 1]) { g.beginPath(); g.arc(x + w * (0.5 + s * 0.07), y + h * 0.37, w * 0.022, 0, 7); g.fill(); }
    g.restore(); return;
  }
  if (type === 2) { // gâteau
    g.fillStyle = '#ffe6f0'; g.fillRect(x, y, w, h);
    g.fillStyle = '#c0703a'; g.fillRect(x + w * 0.22, y + h * 0.5, w * 0.56, h * 0.3);
    g.fillStyle = '#ff9ac4'; g.fillRect(x + w * 0.22, y + h * 0.46, w * 0.56, h * 0.08);
    for (let i = 0; i < 5; i++) { g.fillStyle = '#5ab0ff'; g.fillRect(x + w * (0.3 + i * 0.1), y + h * 0.32, w * 0.025, h * 0.14); g.fillStyle = '#ffcc33'; g.beginPath(); g.ellipse(x + w * (0.3125 + i * 0.1), y + h * 0.3, w * 0.015, h * 0.03, 0, 0, 7); g.fill(); }
    g.restore(); return;
  }
  // plage
  g.fillStyle = type === 3 ? '#ffe28a' : '#fff3a0'; g.beginPath(); g.arc(x + w * 0.78, y + h * (type === 3 ? 0.42 : 0.17), w * 0.08, 0, 7); g.fill();
  g.fillStyle = type === 3 ? '#3a5f9a' : '#2a8bd8'; g.fillRect(x, y + h * 0.48, w, h * 0.2);
  g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 3;
  for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(x + w * (i / 6), y + h * (0.53 + (i % 3) * 0.04)); g.lineTo(x + w * (i / 6 + 0.08), y + h * (0.53 + (i % 3) * 0.04)); g.stroke(); }
  g.fillStyle = '#f2d79a'; g.fillRect(x, y + h * 0.66, w, h * 0.34);
  // parasol
  g.strokeStyle = '#666'; g.lineWidth = 5; g.beginPath(); g.moveTo(x + w * 0.18, y + h * 0.9); g.lineTo(x + w * 0.22, y + h * 0.48); g.stroke();
  for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#fff' : '#e83a3a'; g.beginPath(); g.moveTo(x + w * 0.22, y + h * 0.42); g.arc(x + w * 0.22, y + h * 0.5, w * 0.16, Math.PI + i * Math.PI / 6, Math.PI + (i + 1) * Math.PI / 6); g.fill(); }
  // la fille
  const cx = x + w * (0.55 + (graine ? (rnd(graine) - 0.5) * 0.15 : 0)), cy = y + h * 0.5, u = w / 540;
  const robe = ['#ff6b8a', '#ffb02e', '#7c5cff', '#2ec4b6'][graine % 4];
  g.fillStyle = '#e8b48c'; g.fillRect(cx - 18 * u, cy + 120 * u, 12 * u, 70 * u); g.fillRect(cx + 6 * u, cy + 120 * u, 12 * u, 70 * u);
  g.fillStyle = robe; g.beginPath(); g.moveTo(cx - 30 * u, cy); g.lineTo(cx + 30 * u, cy); g.lineTo(cx + 55 * u, cy + 130 * u); g.lineTo(cx - 55 * u, cy + 130 * u); g.fill();
  g.strokeStyle = '#e8b48c'; g.lineWidth = 11 * u; g.lineCap = 'round';
  g.beginPath(); g.moveTo(cx - 26 * u, cy + 10 * u); g.lineTo(cx - 60 * u, cy + 70 * u); g.stroke();
  g.beginPath(); g.moveTo(cx + 26 * u, cy + 10 * u); g.lineTo(cx + 55 * u, cy - 45 * u); g.stroke();
  g.fillStyle = '#e8b48c'; g.font = POLICE(400, 34 * u); g.fillText('✌️', cx + 38 * u, cy - 48 * u);
  g.fillStyle = '#5a3420'; g.beginPath(); g.ellipse(cx, cy - 32 * u, 38 * u, 46 * u, 0, 0, 7); g.fill();
  g.fillStyle = '#efc19a'; g.beginPath(); g.arc(cx, cy - 40 * u, 30 * u, 0, 7); g.fill();
  g.fillStyle = '#111'; rondRect(g, cx - 26 * u, cy - 50 * u, 22 * u, 13 * u, 5 * u); g.fill(); rondRect(g, cx + 4 * u, cy - 50 * u, 22 * u, 13 * u, 5 * u); g.fill();
  g.fillStyle = '#d9b26a'; g.beginPath(); g.ellipse(cx, cy - 68 * u, 70 * u, 14 * u, 0, 0, 7); g.fill();
  g.beginPath(); g.ellipse(cx, cy - 80 * u, 34 * u, 20 * u, 0, Math.PI, 0); g.fill();
  g.restore();
}
function dessinerPost(g, y, o = {}) {
  const W = 540;
  g.fillStyle = '#ffffff'; g.fillRect(0, y, W, 800);
  const ring = g.createLinearGradient(16, y + 16, 64, y + 64); ring.addColorStop(0, '#ffb13b'); ring.addColorStop(1, '#e8327a');
  g.strokeStyle = ring; g.lineWidth = 4; g.beginPath(); g.arc(40, y + 40, 24, 0, 7); g.stroke();
  g.fillStyle = '#e8b48c'; g.beginPath(); g.arc(40, y + 40, 19, 0, 7); g.fill();
  g.fillStyle = '#111'; g.font = POLICE(700, 22); g.fillText(o.user || 'camille_du_83', 76, y + 47);
  g.fillStyle = '#111'; g.font = POLICE(700, 26); g.fillText('···', 490, y + 45);
  dessinerPhoto(g, 0, y + 80, W, W, o.graine || 0);
  if (o.pop) { // gros coeur blanc sur la photo
    const s = o.pop; g.save(); g.globalAlpha = Math.min(1, 2.5 - s * 1.6);
    g.fillStyle = '#fff'; g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 20;
    coeurCanvas(g, W / 2, y + 80 + W / 2, 260 * Math.min(1.1, s * 1.6) - Math.max(0, s - 0.7) * 40); g.fill(); g.restore();
  }
  const ya = y + 650;
  if (o.like) { g.fillStyle = '#ff2a4a'; coeurCanvas(g, 40, ya, 40 * (o.echelleCoeur || 1)); g.fill(); }
  else { g.strokeStyle = '#111'; g.lineWidth = 3.5; coeurCanvas(g, 40, ya, 40); g.stroke(); }
  g.strokeStyle = '#111'; g.lineWidth = 3.5; g.beginPath(); g.arc(98, ya, 16, 0.6, Math.PI * 2.3); g.lineTo(84, ya + 18); g.stroke();
  g.beginPath(); g.moveTo(138, ya - 16); g.lineTo(172, ya - 16); g.lineTo(150, ya + 18); g.closePath(); g.stroke();
  g.fillStyle = '#111'; g.font = POLICE(700, 21); g.fillText(`J'aime : ${o.like ? 1 : 0}`, 20, y + 712);
  g.font = POLICE(700, 21); g.fillText(o.user || 'camille_du_83', 20, y + 745);
  const lu = g.measureText(o.user || 'camille_du_83').width;
  g.font = POLICE(400, 21); g.fillText(o.legende || 'Palavas 2017 ☀️🌊', 30 + lu, y + 745);
  g.fillStyle = '#8e8e8e'; g.font = POLICE(400, 17); g.fillText(o.date || 'Il y a 8 ans', 20, y + 775);
}
function barreApp(g, titre = 'camille_du_83', heure = '03:07', sombre = false) {
  g.fillStyle = sombre ? '#000' : '#fff'; g.fillRect(0, 0, 540, 100);
  g.fillStyle = sombre ? '#fff' : '#111'; g.font = POLICE(700, 20); g.fillText(heure, 34, 34);
  g.fillText('📶 🔋', 430, 34);
  g.font = POLICE(800, 26); g.textAlign = 'center'; g.fillText(titre, 270, 82); g.textAlign = 'left';
  g.font = POLICE(700, 34); g.fillText('‹', 22, 86);
}

// =====================================================================
// Décor : la chambre la nuit
// modes : insomnie | stalk | horreur | ordi | nuage | double | cri | sursaut
// =====================================================================
decors.chambre = (o = {}) => {
  const mode = o.mode ?? 'stalk';
  const proche = mode === 'horreur' || mode === 'cri';
  base(0x0a0f24, { env: 0.14, cle: 0.4, couleurCle: 0x6f86ff, posCle: [-3, 5, 3], contre: 0.8, couleurContre: 0x4a64ff, hemi: 0.1,
    flou: proche ? { focus: 1.4, ouverture: 0.003 } : null, secousse: mode === 'cri' ? 0.06 : mode === 'sursaut' ? 0.03 : 0 });
  const murM = mat(0x3a3f6a, { roughness: 0.95 });
  scene.add(at(box(10, 5, 0.2, murM), 0, 2.5, -1.6));
  scene.add(at(box(0.2, 5, 10, murM), -2.6, 2.5, 0));
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.MeshStandardMaterial({ map: texture(texParquet, 512, [4, 4]), roughness: 0.6 }));
  sol.rotation.x = -Math.PI / 2; sol.receiveShadow = true; scene.add(sol);
  // fenêtre avec la lune
  const fen = ecranCanvas(1.2, 1.0, 256);
  const fg = fen.g, gr = fg.createLinearGradient(0, 0, 0, fen.H); gr.addColorStop(0, '#0b1640'); gr.addColorStop(1, '#25306a');
  fg.fillStyle = gr; fg.fillRect(0, 0, fen.W, fen.H);
  for (let i = 0; i < 40; i++) { fg.fillStyle = '#fff'; fg.fillRect(rnd(i) * fen.W, rnd(i + 50) * fen.H * 0.8, 2, 2); }
  fg.fillStyle = '#f4f1d0'; fg.beginPath(); fg.arc(fen.W * 0.7, fen.H * 0.3, 30, 0, 7); fg.fill();
  scene.add(at(fen.mesh, 1.4, 2.1, -1.48));
  scene.add(at(box(1.3, 0.06, 0.08, 0xdddddd), 1.4, 2.6, -1.46)); scene.add(at(box(1.3, 0.06, 0.08, 0xdddddd), 1.4, 1.6, -1.46));
  scene.add(at(box(0.05, 1.0, 0.08, 0xdddddd), 1.4, 2.1, -1.46));
  const lune = new THREE.PointLight(0x8fa8ff, 3, 6); lune.position.set(1.4, 2.1, -1.0); scene.add(lune);
  // posters
  for (const [x, c1, c2] of [[-1.2, '#ff4d6d', '#ffd166'], [-0.3, '#06d6a0', '#118ab2']]) {
    const pst = ecranCanvas(0.55, 0.75, 128); const pg = pst.g;
    pg.fillStyle = c1; pg.fillRect(0, 0, pst.W, pst.H); pg.fillStyle = c2; pg.beginPath(); pg.arc(64, 80, 40, 0, 7); pg.fill();
    pg.fillStyle = '#fff'; pg.font = POLICE(900, 22); pg.textAlign = 'center'; pg.fillText(x < -1 ? 'GAME' : 'CHILL', 64, 160);
    pst.mesh.material = new THREE.MeshStandardMaterial({ map: pst.tex, roughness: 0.8 });
    scene.add(at(pst.mesh, x, 2.3, -1.49));
  }
  // lit
  scene.add(at(rbox(1.6, 0.35, 2.3, 0.04, 0x6b4a32), 0, 0.18, 0.1));
  scene.add(at(rbox(1.5, 0.2, 2.2, 0.06, 0xf0f0f0), 0, 0.45, 0.1));
  scene.add(at(rbox(1.6, 1.1, 0.12, 0.04, 0x6b4a32), 0, 0.6, -1.1));
  scene.add(at(rbox(0.75, 0.16, 0.4, 0.07, 0xffffff), 0, 0.62, -0.85));
  const couette = at(rbox(1.56, 0.2, 1.45, 0.08, 0x3e64c8, { roughness: 0.95 }), 0, 0.64, 0.45); scene.add(couette);
  // table de nuit + réveil 03:00
  scene.add(at(rbox(0.5, 0.55, 0.45, 0.03, 0x6b4a32), 1.15, 0.28, -0.85));
  const rev = ecranCanvas(0.26, 0.11, 128); rev.g.fillStyle = '#100'; rev.g.fillRect(0, 0, rev.W, rev.H);
  rev.g.fillStyle = '#ff2a2a'; rev.g.font = POLICE(800, 44); rev.g.textAlign = 'center'; rev.g.fillText('03:07', 64, 48);
  scene.add(at(rbox(0.3, 0.14, 0.12, 0.02, 0x111111), 1.15, 0.63, -0.85)); scene.add(at(rev.mesh, 1.15, 0.63, -0.788));
  const lr = new THREE.PointLight(0xff3030, 0.6, 1.5); lr.position.set(1.15, 0.7, -0.6); scene.add(lr);
  // bureau + ordi
  scene.add(at(rbox(1.2, 0.05, 0.6, 0.02, 0xd8d0c0), -1.75, 0.78, -1.0));
  for (const [x, z] of [[-2.3, -1.25], [-1.2, -1.25], [-2.3, -0.75], [-1.2, -0.75]]) scene.add(at(cyl(0.02, 0.02, 0.78, 0x333333), x, 0.39, z));
  const ordi = ecranCanvas(0.62, 0.4, 512);
  scene.add(at(rbox(0.66, 0.44, 0.02, 0.01, 0x222222), -1.75, 1.03, -1.2));
  ordi.mesh.position.set(-1.75, 1.03, -1.188); scene.add(ordi.mesh);
  { const g = ordi.g; g.fillStyle = '#fff'; g.fillRect(0, 0, ordi.W, ordi.H); g.save(); g.scale(512 / 540 * 0.6, 512 / 540 * 0.6); g.translate(150, -60); dessinerPost(g, 60, { like: true }); g.restore();
    g.fillStyle = '#eee'; g.fillRect(0, 0, ordi.W, 28); g.fillStyle = '#555'; g.font = POLICE(600, 15); g.fillText('🔒 photos.app/camille_du_83/2017', 12, 19); }
  const lo = new THREE.PointLight(0xcfe0ff, mode === 'ordi' || mode === 'nuage' ? 4 : 0.8, 3); lo.position.set(-1.75, 1.1, -0.8); scene.add(lo);
  scene.add(at(rbox(0.5, 0.05, 0.5, 0.02, 0x222222), -1.75, 0.5, -0.3));

  // personnages
  const passe = heros(o.tenue ?? 'licorne');
  const auBureau = mode === 'ordi' || mode === 'nuage';
  if (auBureau) { asseoir(passe, true); passe.g.position.set(-1.75, -0.42, -0.3); passe.g.rotation.y = Math.PI; }
  else { asseoir(passe); passe.g.position.set(0, -0.3, -0.55); }
  scene.add(passe.g);
  // téléphone tenu devant lui (écran vers son visage)
  const tel = new THREE.Group();
  tel.add(rbox(0.085, 0.17, 0.012, 0.005, 0x151515, { roughness: 0.2, metalness: 0.5 }));
  tel.add(at(box(0.075, 0.155, 0.002, 0xeaf2ff, { emissive: 0xcfe0ff, emissiveIntensity: 0.5 }), 0, 0, 0.007));
  rot(at(tel, 0, 0.52, 0.34), -2.0, 0, 0);
  const lumTel = new THREE.PointLight(0x9fc0ff, 1.2, 1.2); lumTel.position.set(0, 0.75, 0.32);
  if (!auBureau && mode !== 'insomnie') { passe.torse.add(tel); passe.torse.add(lumTel); }
  if (mode === 'horreur') { lumTel.intensity = 3.5; }

  let futur = null, nuage = null, coeursSortent = null;
  if (mode === 'double' || mode === 'cri' || mode === 'sursaut') {
    futur = heros('moine'); futur.g.position.set(1.1, 0, 0.9); futur.g.rotation.y = -2.3; scene.add(futur.g);
    expression(futur, mode === 'double' ? 'horreur' : 'cri');
  }
  if (mode === 'nuage') {
    nuage = new THREE.Group();
    for (let i = 0; i < 9; i++) nuage.add(at(sphere(0.18 + rnd(i) * 0.1, 0xf4f6ff, { roughness: 1, emissive: 0x8090c0, emissiveIntensity: 0.25 }), (i - 4) * 0.13, rnd(i + 3) * 0.12, rnd(i + 7) * 0.1));
    const c = coeur3D(0.28); at(c, 0, 0.05, 0.25); nuage.add(c); nuage.userData.coeur = c;
    at(nuage, -1.75, 2.3, -0.5); scene.add(nuage);
  }
  if (mode === 'sursaut') coeursSortent = jaillissement(passe.torse, 24, V(0, 0.6, 0.4), 0.35, 1.1);
  if (mode === 'double') mise.blanc = (t) => Math.max(0, 1 - t * 2.2);
  let porte = null, agents = [];
  if (mode === 'raid') {
    porte = at(new THREE.Group(), -2.48, 0, 0.9); porte.add(at(rbox(0.06, 2.1, 0.9, 0.01, 0x8a6a4a), 0, 1.05, 0)); scene.add(porte);
    for (let i = 0; i < 3; i++) { const a = agentRaid(); scene.add(a.g); agents.push(a); }
    const aube = new THREE.PointLight(0xffffff, 0, 8); aube.position.set(-2.3, 2, 0.9); scene.add(aube); porte.userData.l = aube;
  }

  return (t) => {
    vivant(passe, t, 3);
    if (!auBureau) {
      orienter(passe.armR, V(0.12, -0.8, 0.55)); orienter(passe.armR.userData.coude, V(-0.45, 0.35, 1), passe.armR);
      orienter(passe.armL, V(-0.12, -0.8, 0.55)); orienter(passe.armL.userData.coude, V(0.45, 0.35, 1), passe.armL);
      passe.tete.rotation.x = mode === 'insomnie' ? -0.05 : 0.38;
    }
    if (mode === 'insomnie') {
      expression(passe, 'blase'); passe.armL.quaternion.identity(); passe.armR.quaternion.identity();
      passe.armL.userData.coude.quaternion.identity(); passe.armR.userData.coude.quaternion.identity();
      camera.position.set(0.9, 1.5, 2.6 - t * 0.15); camera.lookAt(0.3, 1.1, -0.4);
    } else if (mode === 'determine') {
      expression(passe, 'blase'); passe.yeux.forEach((y) => (y.userData.ouverture = 0.4));
      passe.sourcils.forEach((b) => { b.position.y = 0.088; b.rotation.z = Math.PI / 2 - b.userData.cote * 0.12 - b.userData.cote * 0.4; });
      passe.tete.rotation.x = 0.05; tel.visible = false; lumTel.intensity = 0;
      orienter(passe.armR, V(0.3, -0.3, 0.7)); orienter(passe.armR.userData.coude, V(-0.3, 1, 0.3), passe.armR);
      camera.position.set(0.05, 1.7, 1.0 - t * 0.15); camera.lookAt(0, 1.62, -0.55);
    } else if (mode === 'raid') {
      expression(passe, 'horreur');
      const e = Math.min(1, t / 0.35);
      porte.rotation.z = e * 1.4; porte.position.x = -2.48 + e * 0.6; porte.position.y = e * 0.2; porte.userData.l.intensity = e * 12;
      orienter(passe.armL, V(-0.6, 0.7, 0.2)); orienter(passe.armR, V(0.6, 0.7, 0.2));
      passe.armL.userData.coude.quaternion.identity(); passe.armR.userData.coude.quaternion.identity(); passe.tete.rotation.x = 0;
      tel.visible = false; lumTel.intensity = 0;
      agents.forEach((a, i) => { const d = Math.max(0, Math.min(1, (t - 0.25 - i * 0.15) / 0.7)); a.g.position.set(-2.6 + d * (1.4 + i * 0.25), 0, 0.9 + (i - 1) * 0.55 * d); a.g.rotation.y = Math.PI / 2 - 0.3; if (d < 1) marche(a, t * 1.3 + i, 10, 0.6); vivant(a, t, 60 + i); });
      mise.secousse = t > 0.2 && t < 0.6 ? 0.06 : 0.01;
      camera.position.set(1.6, 1.8, 3.8); camera.lookAt(-0.4, 1.1, -0.1);
    } else if (mode === 'stalk') {
      expression(passe, 'neutre');
      passe.armR.userData.coude.rotateX(Math.sin(t * 9) * 0.06);
      camera.position.set(0.7, 1.45, 2.0 - t * 0.12); camera.lookAt(0, 1.25, -0.5);
    } else if (mode === 'horreur') {
      expression(passe, 'horreur'); passe.tete.rotation.x = 0.1;
      camera.position.set(0.05, 1.68, 0.75 - t * 0.12); camera.lookAt(0, 1.62, -0.55);
      if (bokeh) bokeh.uniforms.focus.value = 1.25 - t * 0.12;
    } else if (auBureau) {
      expression(passe, mode === 'nuage' ? 'horreur' : 'blase');
      orienter(passe.armR, V(0.1, -0.5, 0.8)); orienter(passe.armR.userData.coude, V(0, 0.1, 1), passe.armR);
      orienter(passe.armL, V(-0.1, -0.5, 0.8)); orienter(passe.armL.userData.coude, V(0, 0.1, 1), passe.armL);
      if (mode === 'ordi') {
        passe.tete.rotation.x = 0.05;
        camera.position.set(-1.35 + t * 0.03, 1.6, 0.55 - t * 0.12); camera.lookAt(-1.75, 1.05, -1.2);
      } else {
        passe.tete.rotation.x = -0.6 * Math.min(1, t / 0.6); passe.g.rotation.y = Math.PI - 0.3;
        nuage.position.y = 2.3 + Math.sin(t * 1.5) * 0.06; nuage.rotation.y = Math.sin(t) * 0.2;
        nuage.userData.coeur.scale.setScalar(0.28 * (1 + 0.15 * Math.abs(Math.sin(t * 5))));
        camera.position.set(-0.9, 1.4, 1.6); camera.lookAt(-1.75, 1.75, -0.5);
      }
    } else if (mode === 'double') {
      expression(passe, 'neutre');
      orienter(futur.armL, V(-0.7, 0.2, 0.3)); orienter(futur.armR, V(0.7, 0.2, 0.3));
      futur.tete.rotation.y = Math.sin(t * 2) * 0.3;
      camera.position.set(-1.0, 1.7, 3.0); camera.lookAt(0.4, 1.0, 0);
    } else if (mode === 'cri') {
      vivant(futur, t, 8, true); expression(futur, 'cri');
      orienter(futur.armL, V(-0.5, 0.9, 0.2)); orienter(futur.armR, V(0.5, 0.9, 0.2));
      orienter(futur.armL.userData.coude, V(-0.2, 1, 0), futur.armL); orienter(futur.armR.userData.coude, V(0.2, 1, 0), futur.armR);
      futur.tete.rotation.x = -0.2;
      const fp = futur.g.position;
      camera.position.set(fp.x - 0.9, 1.85, fp.z - 0.9); camera.lookAt(fp.x, 1.85, fp.z);
      if (bokeh) bokeh.uniforms.focus.value = 1.25;
    } else if (mode === 'sursaut') {
      const saut = Math.max(0, Math.sin(Math.min(1, t / 0.6) * Math.PI)) * 0.35;
      passe.g.position.y = -0.3 + saut;
      expression(passe, 'horreur');
      orienter(passe.armL, V(-0.6, 0.7, 0.2)); orienter(passe.armR, V(0.6, 0.7, 0.2));
      passe.armL.userData.coude.quaternion.identity(); passe.armR.userData.coude.quaternion.identity();
      tel.position.set(0, 0.52 + Math.min(t, 1.2) * 1.0 - Math.min(t, 1.2) ** 2 * 0.5, 0.34 + t * 0.15); tel.rotation.x = -2 + t * 9;
      coeursSortent(t);
      orienter(futur.armL, V(-0.5, 0.9, 0.2)); orienter(futur.armR, V(0.5, 0.9, 0.2));
      camera.position.set(0.3, 1.55, 2.6); camera.lookAt(0, 1.0, -0.3);
    }
  };
};

// =====================================================================
// Décor : l'écran du téléphone en plein cadre
// modes : scroll | photo | pouce | like | galerie | stories | notif | message
// =====================================================================
decors.ecran = (o = {}) => {
  const mode = o.mode ?? 'photo', D = o.duree ?? 3;
  base(0x070a18, { env: 0.3, cle: 0.6, hemi: 0.1, contre: 0.4 });
  for (let i = 0; i < 7; i++) { // lumières floues en fond
    const b = sphere(0.25 + rnd(i) * 0.3, 0x000000, { emissive: [0x2a3a8a, 0x8a2a6a, 0x2a6a8a][i % 3], emissiveIntensity: 1.2 });
    at(b, (rnd(i * 3) - 0.5) * 6, (rnd(i * 5) - 0.5) * 8, -6 - rnd(i) * 3); scene.add(b);
  }
  const tel = new THREE.Group(); scene.add(tel);
  tel.add(rbox(0.92, 1.84, 0.09, 0.11, 0x101010, { roughness: 0.25, metalness: 0.7 }));
  const ec = ecranCanvas(0.84, 1.76, 540); at(ec.mesh, 0, 0, 0.047); tel.add(ec.mesh);
  // mains
  const peau = mat(HEROS.peau, { roughness: 0.55 });
  for (let i = 0; i < 3; i++) tel.add(at(rot(capsule(0.055, 0.12, peau), 0, 0, Math.PI / 2), -0.48, -0.15 - i * 0.16, 0.0));
  tel.add(at(rot(capsule(0.07, 0.3, peau), 0, 0, -0.4), 0.55, -0.85, -0.05));
  const pouce = new THREE.Group(); pouce.add(at(capsule(0.075, 0.35, peau), 0, -0.2, 0));
  pouce.add(at(sc(sphere(0.06, 0xf6c8b8, { roughness: 0.25 }), 1, 1.2, 0.4), 0, -0.02, 0.05)); tel.add(pouce);
  const avecPouce = mode === 'pouce' || mode === 'like' || mode === 'galerie';
  pouce.visible = avecPouce;
  const coeurs = mode === 'galerie' || mode === 'stories' ? jaillissement(tel, 30, V(0, -0.2, 0.2), 0.2, 1.3) : null;
  const g = ec.g, W = ec.W, H = ec.H;
  const cible = (u, v) => V((u / W - 0.5) * 0.84, (0.5 - v / H) * 1.76, 0.1);

  return (t) => {
    const k = t / D;
    g.textAlign = 'left'; g.globalAlpha = 1;
    if (mode === 'scroll') {
      g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
      const off = (t * 1600 + t * t * 900);
      for (let i = -1; i < 4; i++) {
        const idx = Math.floor(off / 800) + i, y = 100 + idx * 800 - off;
        dessinerPost(g, y, { graine: idx + 7, legende: ['sushi time 🍣', 'ma reine 👑', 'lundi... 😴', 'vacances !!', 'soirée 🎉'][((idx % 5) + 5) % 5], date: `${2024 - Math.floor(k * 7)}` });
      }
      g.fillStyle = 'rgba(0,0,0,0.75)'; rondRect(g, 190, 130, 160, 52, 26); g.fill();
      g.fillStyle = '#fff'; g.font = POLICE(800, 28); g.textAlign = 'center'; g.fillText(`${2024 - Math.floor(k * 7.2)}`, 270, 167); g.textAlign = 'left';
      barreApp(g);
      tel.rotation.x = -0.05; tel.position.y = Math.sin(t * 2) * 0.01;
    } else if (mode === 'photo' || mode === 'pouce' || mode === 'like') {
      g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
      const lk = mode === 'like';
      const pop = lk ? Math.min(1.3, t * 2.2) : 0;
      dessinerPost(g, 110, { like: lk, pop: lk && t < 1.0 ? pop : 0, echelleCoeur: lk ? 1 + 0.4 * Math.max(0, 1 - t * 3) : 1 });
      barreApp(g);
      const c = cible(40, 110 + 650);
      if (mode === 'pouce') {
        const e = Math.pow(k, 2.2);
        pouce.position.set(0.55 + (c.x + 0.03 - 0.55) * e, -1.15 + (c.y - 0.1 + 1.15) * e, 0.12 + Math.sin(t * 30) * 0.004);
        pouce.rotation.z = 0.6 - e * 0.25;
      } else if (lk) {
        const r = Math.min(1, t * 3);
        pouce.position.set(c.x + 0.03 + r * 0.4, c.y - 0.1 - r * 0.6, 0.12 + r * 0.1); pouce.rotation.z = 0.35;
      }
      tel.rotation.x = -0.03;
      if (lk) camera.position.z -= 0;
    } else if (mode === 'galerie') {
      g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
      const off = t * 220;
      g.save(); g.translate(0, -off);
      g.fillStyle = '#e8b48c'; g.beginPath(); g.arc(90, 190, 56, 0, 7); g.fill();
      g.fillStyle = '#111'; g.font = POLICE(800, 24); g.fillText('248', 200, 180); g.fillText('1 203', 300, 180); g.fillText('980', 430, 180);
      g.font = POLICE(400, 16); g.fillText('publications', 182, 205); g.fillText('abonnés', 298, 205); g.fillText('suivi(e)s', 418, 205);
      g.font = POLICE(800, 20); g.fillText('Camille 🌸', 34, 285);
      const T = 178;
      for (let i = 0; i < 60; i++) {
        const x = (i % 3) * (T + 3), y = 320 + Math.floor(i / 3) * (T + 3);
        dessinerPhoto(g, x, y, T, T, i + 1);
        const apparition = i * 0.09;
        if (t > apparition) {
          const s = Math.min(1, (t - apparition) * 5);
          g.fillStyle = '#ff2a4a'; g.shadowColor = 'rgba(0,0,0,0.4)'; g.shadowBlur = 10;
          coeurCanvas(g, x + T / 2, y + T / 2, 90 * (s < 1 ? 0.5 + s * 0.7 : 1)); g.fill(); g.shadowBlur = 0;
        }
      }
      g.restore();
      barreApp(g);
      g.fillStyle = '#ff2a4a'; rondRect(g, 300, 120, 210, 60, 30); g.fill();
      g.fillStyle = '#fff'; g.font = POLICE(800, 28); g.fillText(`❤️ ${Math.min(248, Math.floor(t / 0.09))}`, 330, 160);
      const ph = (t * 8) % 1;
      pouce.position.set(0.05 + Math.sin(t * 7) * 0.25, -0.2 + Math.cos(t * 5) * 0.3, 0.12 + (ph < 0.5 ? 0 : 0.08)); pouce.rotation.z = 0.4;
      coeurs(t);
    } else if (mode === 'stories') {
      g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
      barreApp(g);
      g.fillStyle = '#111'; g.font = POLICE(800, 30); g.textAlign = 'center'; g.fillText('Stories à la une', 270, 200);
      const noms = ['Ibiza 🌴', 'Mamie 👵', 'Mon chat', 'Ski ⛷️', '2016 🥴', 'Brevet 📚'];
      noms.forEach((n, i) => {
        const cx = 120 + (i % 3) * 150, cy = 330 + Math.floor(i / 3) * 260;
        const ring = g.createLinearGradient(cx - 60, cy - 60, cx + 60, cy + 60); ring.addColorStop(0, '#ffb13b'); ring.addColorStop(1, '#e8327a');
        g.strokeStyle = ring; g.lineWidth = 7; g.beginPath(); g.arc(cx, cy, 62, 0, 7); g.stroke();
        g.save(); g.beginPath(); g.arc(cx, cy, 54, 0, 7); g.clip(); dessinerPhoto(g, cx - 54, cy - 54, 108, 108, i + 3); g.restore();
        g.fillStyle = '#111'; g.font = POLICE(600, 20); g.fillText(n, cx, cy + 100);
        const ap = 0.25 + i * 0.22;
        if (t > ap) { const s = Math.min(1, (t - ap) * 5); g.fillStyle = '#ff2a4a'; coeurCanvas(g, cx + 45, cy + 40, 50 * (0.6 + 0.4 * s)); g.fill(); }
      });
      g.textAlign = 'left';
      coeurs(t);
    } else if (mode === 'horsligne') {
      g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, W, H);
      barreApp(g, '', '03:41');
      g.fillStyle = '#fff'; g.fillRect(380, 10, 150, 36); g.fillStyle = '#ff3a3a'; g.font = POLICE(700, 20); g.fillText('✕ réseau', 420, 34);
      const apps = ['🎵', '📷', '▶️', '👻', '🐦', '💬'];
      apps.forEach((a, i) => { const x = 80 + (i % 3) * 150, y = 260 + Math.floor(i / 3) * 170; g.globalAlpha = 0.35; g.fillStyle = '#ccc'; rondRect(g, x, y, 110, 110, 26); g.fill(); g.font = POLICE(400, 60); g.fillText(a, x + 22, y + 78); g.globalAlpha = 1; });
      g.strokeStyle = '#999'; g.lineWidth = 10; g.lineCap = 'round';
      for (let i = 1; i <= 3; i++) { g.beginPath(); g.arc(270, 820, i * 45, Math.PI * 1.2, Math.PI * 1.8); g.stroke(); }
      g.strokeStyle = '#ff3a3a'; g.beginPath(); g.moveTo(170, 690); g.lineTo(370, 850); g.stroke();
      g.fillStyle = '#333'; g.font = POLICE(800, 34); g.textAlign = 'center'; g.fillText('Aucune connexion', 270, 920);
      g.fillStyle = '#888'; g.font = POLICE(500, 22); g.fillText('Nouvelle tentative' + '.'.repeat(1 + Math.floor(t * 3) % 3), 270, 965); g.textAlign = 'left';
    } else if (mode === 'notif' || mode === 'message') {
      if (mode === 'notif') {
        const fond = g.createLinearGradient(0, 0, 0, H); fond.addColorStop(0, '#ff9a5a'); fond.addColorStop(1, '#ffd6a0');
        g.fillStyle = fond; g.fillRect(0, 0, W, H);
        g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = POLICE(600, 26); g.fillText('mardi 2 décembre', 270, 170);
        g.font = POLICE(800, 130); g.fillText(o.heure ?? '08:12', 270, 300); g.textAlign = 'left';
        const y = -150 + Math.min(1, Math.max(0, (t - 0.4) * 3)) * 520;
        g.fillStyle = 'rgba(255,255,255,0.92)'; rondRect(g, 24, y, 492, 120, 26); g.fill();
        const ic = g.createLinearGradient(44, y + 22, 100, y + 78); ic.addColorStop(0, '#ffb13b'); ic.addColorStop(1, '#e8327a');
        g.fillStyle = ic; rondRect(g, 44, y + 24, 56, 56, 14); g.fill();
        g.fillStyle = '#111'; g.font = POLICE(800, 22); g.fillText(o.titre ?? 'camille_du_83', 116, y + 50);
        g.font = POLICE(400, 21); g.fillText(o.texte ?? "t'es réveillé ? 😳", 116, y + 84);
        g.fillStyle = '#777'; g.font = POLICE(400, 16); g.fillText('maintenant', 410, y + 50);
      } else {
        g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
        barreApp(g, 'camille_du_83', '08:13');
        g.fillStyle = '#2ec45c'; g.beginPath(); g.arc(160, 120, 6, 0, 7); g.fill();
        g.fillStyle = '#888'; g.font = POLICE(400, 17); g.textAlign = 'center'; g.fillText('En ligne', 270, 125); g.textAlign = 'left';
        g.fillStyle = '#888'; g.textAlign = 'center'; g.font = POLICE(400, 16); g.fillText("Aujourd'hui 08:12", 270, 560); g.textAlign = 'left';
        g.fillStyle = '#e8b48c'; g.beginPath(); g.arc(50, 640, 22, 0, 7); g.fill();
        if (t < 0.7) {
          g.fillStyle = '#efefef'; rondRect(g, 86, 612, 110, 56, 28); g.fill();
          for (let i = 0; i < 3; i++) { g.fillStyle = `rgba(80,80,80,${0.4 + 0.6 * Math.max(0, Math.sin(t * 10 - i))})`; g.beginPath(); g.arc(116 + i * 25, 640, 8, 0, 7); g.fill(); }
        } else {
          const s = Math.min(1, (t - 0.7) * 6);
          g.save(); g.translate(86, 640); g.scale(s, s);
          g.font = POLICE(500, 26);
          const mots = (o.texte ?? "t'es réveillé ? 😳").split(' '), lignes = [''];
          for (const m of mots) { const l = lignes[lignes.length - 1]; if (g.measureText(l + ' ' + m).width > 330 && l) lignes.push(m); else lignes[lignes.length - 1] = l ? l + ' ' + m : m; }
          const hb = 30 + lignes.length * 34;
          g.fillStyle = '#efefef'; rondRect(g, 0, -30, 380, hb, 28); g.fill();
          g.fillStyle = '#111'; lignes.forEach((l, i) => g.fillText(l, 22, 9 + i * 34)); g.restore();
        }
        g.fillStyle = '#f2f2f2'; rondRect(g, 20, H - 90, 500, 60, 30); g.fill();
        g.fillStyle = '#999'; g.font = POLICE(400, 20); g.fillText('Votre message…', 50, H - 52);
      }
      tel.rotation.x = -0.04;
    }
    ec.tex.needsUpdate = true;
    tel.rotation.y = Math.sin(t * 0.9) * 0.04; tel.rotation.z = Math.sin(t * 0.7) * 0.02;
    const zoom = mode === 'like' ? 0.25 * Math.min(1, t * 1.5) : mode === 'message' ? 0.2 : 0;
    camera.position.set(0, -0.02, 3.25 - zoom - k * 0.15); camera.lookAt(0, 0, 0);
  };
};

// @@DOMINO@@
// =====================================================================
// Version « domino » : nouveaux personnages et décors
// =====================================================================
function agentRaid(texte = 'RAID') {
  const p = personnage({ haut: 0x16181c, bas: 0x16181c, casque: 0x0c0c0e, cheveux: null, chaussures: 0x050505, peau: PEAUX[1] });
  p.tete.add(at(rbox(0.3, 0.12, 0.05, 0.03, 0x111111, { roughness: 0.1, metalness: 0.4 }), 0, 0.03, 0.2));
  const bouclier = new THREE.Group();
  bouclier.add(rbox(0.55, 1.0, 0.04, 0.03, 0x222630, { roughness: 0.3, metalness: 0.3 }));
  const pt = panneauTexte(texte, 0.4, 0.14, '#222630', '#ffffff'); at(pt, 0, 0.3, 0.025); bouclier.add(pt);
  at(bouclier, -0.1, 0.35, 0.35); p.torse.add(bouclier);
  return p;
}
function gerant() {
  const p = personnage({ haut: 0xf4f4f4, bas: 0x2e2e2e, cheveux: 0x1a1a1a, peau: PEAUX[2], corpulence: 1.35 });
  p.torse.add(at(sc(capsule(0.2, 0.25, 0xffffff, { roughness: 0.9 }), 1.38, 0.95, 0.85), 0, 0.3, 0.02));
  p.tete.add(at(rot(sc(capsule(0.025, 0.1, 0x1a1a1a), 1, 1, 0.6), 0, 0, Math.PI / 2), 0, -0.065, 0.2));
  return p;
}
function broche() {
  const g = new THREE.Group();
  g.add(cyl(0.012, 0.012, 1.1, 0xbbbbbb, { metalness: 1, roughness: 0.2 }));
  const viande = cyl(0.17, 0.08, 0.6, 0x9a5a2a, { roughness: 0.8 }, 12);
  g.add(at(viande, 0, 0.05, 0)); g.userData.viande = viande;
  return g;
}
function camille() {
  const p = personnage({ haut: 0xff6b8a, bas: 0x3a4a7a, cheveux: 0x5a3420, coiffure: 'long', peau: PEAUX[1], iris: 0x3a2a1a, corpulence: 0.9 });
  for (const s of [-1, 1]) { const j = at(sc(sphere(0.04, 0xff8fa0, { roughness: 0.6, transparent: true, opacity: 0.0 }), 1, 0.6, 0.4), s * 0.11, -0.04, 0.17); p.tete.add(j); (p.joues = p.joues || []).push(j); }
  return p;
}
function rueNocturne(o = {}) {
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ map: texture(texCarrelage(o.jour ? '#b8b2bc' : '#5a5468', null, 4, o.jour ? '#8a8490' : '#3a3546'), 256, [12, 12]), roughness: 0.6 }));
  sol.rotation.x = -Math.PI / 2; sol.receiveShadow = true; scene.add(sol);
  const route = new THREE.Mesh(new THREE.PlaneGeometry(30, 8), mat(o.jour ? 0x4a4a52 : 0x1c1c22, { roughness: 0.4 })); route.rotation.x = -Math.PI / 2; at(route, 0, 0.005, 6); scene.add(route);
  for (let i = -3; i <= 3; i++) {
    const h = 6 + rnd(i + 10) * 4;
    scene.add(at(box(4.2, h, 0.4, [0x3a3446, 0x463a3a, 0x34404a][(i + 3) % 3]), i * 4.3, h / 2, -2.2));
    for (let f = 0; f < 6; f++) {
      const allume = !o.jour && rnd(i * 7 + f + 40) > 0.5;
      scene.add(at(box(0.7, 0.9, 0.05, allume ? 0xffe9b0 : o.jour ? 0x8fb0d0 : 0x1a1a2a, allume ? { emissive: 0xffc870, emissiveIntensity: 1.6 } : { roughness: 0.2 }), i * 4.3 + ((f % 3) - 1) * 1.3, 3 + Math.floor(f / 3) * 1.8, -1.98));
    }
  }
}
function lampadaire(x, z, allume = true) {
  scene.add(at(cyl(0.05, 0.07, 4, 0x2a2a2a, { metalness: 0.6, roughness: 0.4 }), x, 2, z));
  const ampoule = at(sc(sphere(0.18, 0xffffee, { emissive: 0xffe0a0, emissiveIntensity: allume ? 6 : 0 }), 1, 0.6, 1), x, 4.0, z); scene.add(ampoule);
  const l = new THREE.PointLight(0xffd090, allume ? 16 : 0, 10, 1.6); l.position.set(x, 3.8, z + 0.2); scene.add(l);
  return { ampoule, l, on(v) { ampoule.material = mat(0xffffee, { emissive: 0xffe0a0, emissiveIntensity: v ? 6 : 0 }); l.intensity = v ? 16 : 0; } };
}
function feuRouge(x, z) {
  scene.add(at(cyl(0.05, 0.05, 2.6, 0x333333), x, 1.3, z));
  scene.add(at(rbox(0.28, 0.75, 0.22, 0.04, 0x1a1a1a), x, 2.8, z));
  const feux = [0xff2020, 0xffa000, 0x20ff60].map((c, i) => { const m = sphere(0.075, 0x111111, { emissive: c, emissiveIntensity: i === 0 ? 3 : 0.05 }); at(m, x, 3.03 - i * 0.23, z + 0.11); scene.add(m); return m; });
  return { on(v) { feux[0].material = mat(0x111111, { emissive: 0xff2020, emissiveIntensity: v ? 3 : 0 }); } };
}
function cables(parent, n, origine, taille) {
  const couleurs = [0xff3030, 0xffd020, 0x30c050, 0xffffff, 0x222222, 0xff8020, 0xa040ff, 0x30d0ff];
  for (let i = 0; i < n; i++) {
    const pts = []; for (let k = 0; k < 5; k++) pts.push(V(origine.x + (rnd(i * 11 + k) - 0.5) * taille.x, origine.y + (k / 4 - 0.5) * taille.y + (rnd(i + k * 3) - 0.5) * 0.2, origine.z + (rnd(i * 7 + k) - 0.5) * taille.z));
    const t = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.008, 5), mat(couleurs[i % couleurs.length], { roughness: 0.5 }));
    parent.add(t);
  }
}

// ---------- boîtier de la fibre ----------  modes : arrive | ouvre | tire | direct
decors.boitier = (o = {}) => {
  const mode = o.mode ?? 'arrive', jour = mode === 'direct', D = o.duree ?? 3;
  base(jour ? 0x9cc8ec : 0x070b1a, jour ? { env: 0.7, cle: 2.4, hemi: 0.3 } : { env: 0.12, cle: 0.7, couleurCle: 0x8090ff, hemi: 0.06, contre: 0.5, brouillard: [8, 30] });
  rueNocturne({ jour });
  const lamp = lampadaire(2.2, 0.4, !jour); feuRouge(-2.4, 1.6);
  const boite = new THREE.Group(); at(boite, 0, 0, -1.5); scene.add(boite);
  const tole = mat(0x9a9e98, { roughness: 0.5, metalness: 0.3 });
  boite.add(at(box(1.0, 1.4, 0.03, tole), 0, 0.7, -0.21));
  for (const s of [-1, 1]) boite.add(at(box(0.03, 1.4, 0.45, tole), s * 0.485, 0.7, 0));
  for (const y of [0.015, 1.385]) boite.add(at(box(1.0, 0.03, 0.45, tole), 0, y, 0));
  const portes = [-1, 1].map((s) => { const piv = at(new THREE.Group(), s * 0.5, 0.7, 0.23); piv.add(at(rbox(0.5, 1.36, 0.03, 0.01, 0xa4a8a2, { roughness: 0.5, metalness: 0.3 }), -s * 0.25, 0, 0)); boite.add(piv); return { piv, s }; });
  const plaque = panneauTexte('⚡ FIBRE', 0.4, 0.12, '#ffd020', '#111'); at(plaque, 0.25, 1.2, 0.02); portes[1].piv.add(plaque);
  boite.add(at(box(0.92, 1.3, 0.02, 0x2a2a2a), 0, 0.7, -0.19));
  cables(boite, 70, V(0, 0.7, 0.12), V(0.8, 1.1, 0.15));
  const bleuPts = [V(0, 0.75, 0.12), V(0.1, 0.7, 0.3), V(0.3, 0.85, 0.5), V(0.5, 1.0, 0.7)];
  let bleu = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bleuPts), 30, 0.022, 8), mat(0x1e5aff, { roughness: 0.3, emissive: 0x0a2aaa, emissiveIntensity: 0.4 }));
  boite.add(bleu); bleu.visible = mode !== 'arrive';
  const h = heros('licorne'); scene.add(h.g);
  const etincelles = particules(boite, 30, 0xffe060, 0.012, { emissif: 0xffc020 });
  etincelles.forEach((e) => (e.visible = false));
  let pubs = [];
  if (jour) {
    for (let i = 0; i < 5; i++) {
      const ph = personnage({ haut: [0x333333, 0x5a5a8a, 0x8a3a3a, 0x3a6a4a, 0x444444][i], bas: 0x222222, peau: PEAUX[(i + 1) % 5], cheveux: [0x222222, 0x8a6a3a, 0x111111, 0xcccccc, 0x5a3a20][i] });
      const ang = -0.9 + i * 0.45; at(ph.g, Math.sin(ang) * 3.2, 0, -1.2 + Math.cos(ang) * 3.2); ph.g.rotation.y = ang + Math.PI;
      const cam = new THREE.Group(); cam.add(rbox(0.22, 0.16, 0.14, 0.02, 0x111111)); cam.add(at(rot(cyl(0.05, 0.05, 0.12, 0x222222), Math.PI / 2, 0, 0), 0, 0, 0.12));
      at(cam, 0, 0.75, 0.25); ph.torse.add(cam);
      const f = new THREE.PointLight(0xffffff, 0, 6); f.position.set(0, 0.85, 0.4); ph.torse.add(f);
      scene.add(ph.g); pubs.push({ ph, f, i });
    }
    const direct = panneauTexte('● EN DIRECT', 1.4, 0.32, '#e02020', '#ffffff'); at(direct, -1.6, 2.6, -1.9); scene.add(direct);
  }
  return (t) => {
    vivant(h, t, 3);
    const k = t / D;
    if (mode === 'arrive') {
      const hx = -2.6 + k * 1.9; h.g.position.set(hx, 0, -0.5); h.g.rotation.y = Math.PI / 2; marche(h, t, 6, 0.45);
      camera.position.set(hx + 0.7, 1.6, 4.4); camera.lookAt(hx + 0.6, 1.0, -0.8);
    } else {
      const ouv = mode === 'ouvre' ? Math.min(1, t / 0.5) : 1;
      portes.forEach(({ piv, s }) => (piv.rotation.y = s * ouv * 1.9));
      h.g.position.set(0.95, 0, -0.75); h.g.rotation.y = -0.9;
      if (mode === 'ouvre') {
        expression(h, t > 0.5 ? 'horreur' : 'neutre');
        camera.position.set(0.15, 1.25, 1.2 - t * 0.12); camera.lookAt(0, 0.85, -1.5);
      } else if (mode === 'tire') {
        expression(h, 'blase');
        const tire = Math.min(1, Math.max(0, (t - 0.3) / 0.6));
        orienter(h.armR, V(-0.6, -0.2, 0.6 - tire * 0.9)); orienter(h.armR.userData.coude, V(-0.4, 0, 0.5 - tire), h.armR);
        orienter(h.armL, V(-0.7, -0.3, 0.6 - tire * 0.7));
        h.torse.rotation.x = -tire * 0.2; h.g.position.x = 0.95 + tire * 0.25;
        if (tire > 0.95) {
          etincelles.forEach((e, i) => { e.visible = true; const d = (t - 0.9 + i * 0.01) % 0.6; e.position.set((rnd(i) - 0.5) * d * 2, 0.8 + d * 1.2 - d * d * 3, 0.2 + rnd(i + 1) * d); });
          lamp.on(Math.floor(t * 20) % 3 !== 0);
        }
        camera.position.set(-0.3, 1.55, 2.5); camera.lookAt(0.6, 1.0, -1.0);
      } else if (mode === 'direct') {
        expression(h, 'blase');
        const r = Math.min(1, t / 0.8);
        orienter(h.armR, V(-0.7, -0.2, 0.3 + r * 0.3)); orienter(h.armR.userData.coude, V(-0.6, 0, 0.6), h.armR);
        pubs.forEach(({ ph, f, i }) => { vivant(ph, t, 30 + i); f.intensity = rnd(Math.floor(t * 7) + i * 13) > 0.7 ? 25 : 0; });
        if (t > 0.8) etincelles.forEach((e, i) => { e.visible = t < 1.4; const d = (t - 0.8 + i * 0.01) % 0.6; e.position.set((rnd(i) - 0.5) * d * 2, 0.8 + d * 1.2 - d * d * 3, 0.2 + rnd(i + 1) * d); });
        camera.position.set(2.3, 1.7, 1.8 - k * 0.3); camera.lookAt(0.35, 1.0, -1.1);
      }
    }
  };
};

// ---------- rue du kebab ----------  modes : eteint | poursuite | date | gerant | regard
decors.kebab = (o = {}) => {
  const mode = o.mode ?? 'eteint', D = o.duree ?? 3, jour = mode === 'date' || mode === 'gerant' || mode === 'regard';
  base(jour ? 0x9cc8ec : 0x070b1a, jour ? { env: 0.65, cle: 2.2, hemi: 0.3, flou: mode !== 'date' ? { focus: 1.6, ouverture: 0.002 } : null } : { env: 0.12, cle: 0.7, couleurCle: 0x8090ff, hemi: 0.06, contre: 0.5, brouillard: [8, 30] });
  rueNocturne({ jour });
  // façade du kebab
  scene.add(at(box(3.0, 3.0, 0.3, 0xb83a2a), 0, 1.5, -1.9));
  const vitrine = at(box(1.9, 1.6, 0.05, 0xffd9a0, { emissive: 0xffb860, emissiveIntensity: jour ? 0.3 : 1.2 }), -0.3, 1.1, -1.74); scene.add(vitrine);
  const enseigne = ecranCanvas(2.8, 0.56, 512);
  const dessinEnseigne = (on) => { const g = enseigne.g; g.fillStyle = on ? '#1a0505' : '#111'; g.fillRect(0, 0, enseigne.W, enseigne.H);
    g.font = POLICE(900, 62); g.textAlign = 'center'; g.fillStyle = on ? '#ffe14a' : '#3a3520'; if (on) { g.shadowColor = '#ff8a00'; g.shadowBlur = 25; }
    g.fillText('KEBAB 🌯 MOMO', enseigne.W / 2, 75); g.shadowBlur = 0; enseigne.tex.needsUpdate = true; };
  dessinEnseigne(true); at(enseigne.mesh, 0, 2.55, -1.73); scene.add(enseigne.mesh);
  const lumKebab = new THREE.PointLight(0xffb860, jour ? 0 : 10, 6); lumKebab.position.set(0, 1.5, -0.8); scene.add(lumKebab);
  const brocheVitrine = broche(); at(brocheVitrine, 0.6, 1.1, -1.82); scene.add(brocheVitrine);
  const lamps = [lampadaire(-1.9, 0.6, !jour), lampadaire(2.0, 0.6, !jour)];
  const feu = feuRouge(-1.1, 1.8);
  const m = gerant(); const br = broche(); scene.add(m.g);
  const h = heros('licorne'); scene.add(h.g);
  let c = null;
  if (jour) {
    c = camille(); scene.add(c.g);
    scene.add(at(rbox(1.0, 0.05, 0.7, 0.02, 0xeeeeee), 0, 0.75, 0.3));
    scene.add(at(cyl(0.04, 0.04, 0.75, 0x888888), 0, 0.375, 0.3));
    for (const x of [-0.25, 0.25]) { const w = rot(sc(cyl(0.05, 0.06, 0.2, 0xf0d9a0), 1, 1, 0.7), 0, 0, Math.PI / 2.5); at(w, x, 0.82, 0.3); scene.add(w); }
    for (const x of [-0.75, 0.75]) { scene.add(at(cyl(0.2, 0.2, 0.05, 0xd03a2a), x, 0.5, 0.3)); scene.add(at(cyl(0.03, 0.03, 0.5, 0x888888), x, 0.25, 0.3)); }
    asseoir(h, true); h.g.position.set(-0.75, -0.42, 0.3); h.g.rotation.y = Math.PI / 2;
    asseoir(c, true); c.g.position.set(0.75, -0.42, 0.3); c.g.rotation.y = -Math.PI / 2;
    m.g.position.set(0.0, 0, -0.9); m.torse.add(at(rot(br, 0, 0, 0.2), 0.42, 0.25, 0.25));
    c.joues.forEach((j) => (j.material.opacity = 0.7));
    expression(c, 'content');
  } else {
    m.torse.add(at(rot(br, -0.4, 0, -0.5), 0.42, 0.35, 0.3));
  }
  const sueur = mode === 'regard' ? larmes(h, 5) : null;
  if (mode === 'poursuite') { dessinEnseigne(false); vitrine.material = mat(0x332a20); lumKebab.intensity = 0; lamps.forEach((l) => l.on(false)); feu.on(false); }
  return (t) => {
    const k = t / D;
    vivant(h, t, 3); vivant(m, t, 9);
    brocheVitrine.rotation.y = t * 1.5; br.userData.viande.rotation.y = t * 2;
    if (mode === 'eteint') {
      const a = k > 0.22, b = k > 0.45, cK = k > 0.72 && !(k < 0.8 && Math.floor(t * 25) % 2);
      lamps.forEach((l) => l.on(!a)); feu.on(!b);
      const on = !(k > 0.72) || (k < 0.8 && Math.floor(t * 25) % 2 === 0);
      if (enseigne.userData !== on) { dessinEnseigne(on); enseigne.userData = on; }
      vitrine.material = mat(0xffd9a0, { emissive: 0xffb860, emissiveIntensity: on ? 1.2 : 0 }); lumKebab.intensity = on ? 10 : 0;
      h.g.position.set(0.9, 0, 1.4); h.g.rotation.y = -0.3; expression(h, k > 0.72 ? 'horreur' : 'neutre');
      m.g.visible = false;
      camera.position.set(0.3, 2.2, 10.5 - k * 0.8); camera.lookAt(0, 2.0, -1.0);
    } else if (mode === 'poursuite') {
      h.g.position.set(-1 - t * 3.2, 0, 1.2); h.g.rotation.y = -Math.PI / 2; marche(h, t, 14, 0.9); expression(h, 'cri');
      orienter(h.armL, V(-0.4, 0.8, 0.2)); orienter(h.armR, V(0.4, 0.8, 0.2));
      m.g.position.set(0.4 - t * 3.2, 0, 1.4); m.g.rotation.y = -Math.PI / 2; marche(m, t + 0.3, 12, 0.7); expression(m, 'cri');
      orienter(m.armR, V(0.3, 0.6, 0.6));
      camera.position.set(-0.3 - t * 3.2, 1.5, 7.2); camera.lookAt(-0.3 - t * 3.2, 1.0, 1.2);
    } else if (mode === 'date') {
      vivant(c, t, 4, true);
      expression(h, 'blase'); expression(m, 'horreur');
      m.sourcils.forEach((s) => { s.rotation.z = Math.PI / 2 - s.userData.cote * 0.12 - s.userData.cote * 0.45; });
      camera.position.set(0, 1.55, 5.6 - k * 0.4); camera.lookAt(0, 1.15, -0.2);
    } else if (mode === 'gerant') {
      expression(m, 'horreur'); m.bouche.userData.forme = [1.6, 1.0];
      m.sourcils.forEach((s) => { s.position.y = 0.085; s.rotation.z = Math.PI / 2 - s.userData.cote * 0.12 - s.userData.cote * 0.5; });
      m.yeux.forEach((y) => (y.userData.ouverture = 0.45));
      camera.position.set(0.2, 2.0, 0.6 - k * 0.15); camera.lookAt(0, 1.92, -0.9);
      if (bokeh) bokeh.uniforms.focus.value = 1.45;
    } else if (mode === 'regard') {
      h.g.rotation.y = 0.4; expression(h, 'horreur'); h.bouche.userData.forme = [1.4, 1.0];
      sueur(t, false);
      camera.position.set(-0.35, 1.5, 1.45); camera.lookAt(-0.75, 1.45, 0.3);
      if (bokeh) bokeh.uniforms.focus.value = 1.2;
    }
  };
};

// ---------- la France vue du ciel ----------  modes : eteint | rallume
const FRANCE = [[2.5, 51.1], [1.6, 50.9], [1.5, 50.2], [0.2, 49.7], [-1.1, 49.4], [-1.3, 49.7], [-1.9, 49.7], [-1.6, 48.7], [-3.0, 48.8], [-4.7, 48.5], [-4.3, 47.8], [-2.8, 47.4], [-2.1, 47.1], [-1.2, 46.2], [-1.2, 44.6], [-1.5, 43.5], [-1.7, 43.3], [-0.5, 42.8], [1.5, 42.4], [3.2, 42.4], [3.1, 43.1], [4.0, 43.5], [5.0, 43.3], [6.0, 43.1], [7.5, 43.8], [7.0, 44.3], [6.9, 45.4], [7.0, 45.9], [6.1, 46.2], [6.6, 46.5], [7.0, 47.4], [7.6, 47.6], [8.2, 48.9], [6.4, 49.5], [5.0, 49.8], [4.8, 50.1], [4.2, 50.0], [2.6, 51.0]];
const CORSE = [[9.4, 43.0], [9.6, 42.2], [9.3, 41.4], [8.6, 41.8], [8.7, 42.6]];
const VILLES = [[2.35, 48.85, 3], [4.85, 45.76, 2], [5.37, 43.3, 2], [1.44, 43.6, 1.6], [3.06, 50.63, 1.6], [-0.58, 44.84, 1.6], [-1.55, 47.2, 1.5], [7.26, 43.7, 1.4], [7.75, 48.58, 1.4], [-1.68, 48.11, 1.3], [3.88, 43.61, 1.3], [0.69, 47.39, 1], [5.04, 47.32, 1], [6.18, 48.69, 1], [1.09, 49.44, 1.1], [-4.49, 48.39, 1], [2.3, 49.9, 0.9], [4.03, 49.26, 1], [0.34, 46.58, 0.9], [3.08, 45.78, 1.1]];
decors.france = (o = {}) => {
  const mode = o.mode ?? 'eteint', D = o.duree ?? 3;
  base(0x02030a, { env: 0.05, cle: 0.2, hemi: 0.05, contre: 0.2 });
  const etoiles = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 1500 }, (_, i) => (rnd(i) - 0.5) * (i % 3 === 2 ? 10 : 30) - (i % 3 === 2 ? 15 : 0)), 3)), new THREE.PointsMaterial({ color: 0xffffff, size: 0.04 }));
  scene.add(etoiles);
  const carte = ecranCanvas(4, 4, 1024); carte.mesh.rotation.x = -Math.PI / 2; scene.add(carte.mesh);
  const g = carte.g, W = carte.W;
  const proj = ([lon, lat]) => [W * 0.5 + (lon - 2.5) * Math.cos(46.5 * Math.PI / 180) * W / 15, W * 0.5 - (lat - 46.6) * W / 15];
  const dedans = (x, y, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) c = !c; } return c; };
  const PF = FRANCE.map(proj), PC = CORSE.map(proj), paris = proj([2.35, 48.85]);
  const points = [];
  for (let i = 0; points.length < 900 && i < 20000; i++) {
    const x = rnd(i * 2) * W, y = rnd(i * 2 + 1) * W;
    if (dedans(x, y, PF) || dedans(x, y, PC)) points.push([x, y, 0.6 + rnd(i * 5) * 1.2]);
  }
  for (const [lon, lat, s] of VILLES) { const [x, y] = proj([lon, lat]); for (let i = 0; i < 25 * s; i++) points.push([x + (rnd(i + lon * 99) - 0.5) * 30 * s, y + (rnd(i + lat * 77) - 0.5) * 30 * s, 1 + rnd(i) * 1.6]); }
  const dmax = W * 0.5;
  return (t) => {
    const k = t / D;
    g.fillStyle = '#02030a'; g.fillRect(0, 0, W, W);
    const mer = g.createRadialGradient(W / 2, W / 2, 50, W / 2, W / 2, W * 0.7); mer.addColorStop(0, '#0a1430'); mer.addColorStop(1, '#02030a');
    g.fillStyle = mer; g.fillRect(0, 0, W, W);
    for (const P of [PF, PC]) { g.beginPath(); P.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = '#141a2a'; g.fill(); g.strokeStyle = 'rgba(120,150,220,0.5)'; g.lineWidth = 2; g.stroke(); }
    const front = mode === 'eteint' ? (k - 0.15) * 1.4 * dmax : (k - 0.05) * 1.6 * dmax;
    g.globalCompositeOperation = 'lighter';
    for (const [x, y, s] of points) {
      const d = Math.hypot(x - paris[0], y - paris[1]);
      const on = mode === 'eteint' ? d > front : d < front;
      if (!on) continue;
      const tw = 0.7 + 0.3 * Math.sin(t * 6 + x);
      const r = s * 1.7;
      const gr = g.createRadialGradient(x, y, 0, x, y, r * 2.5); gr.addColorStop(0, `rgba(255,220,140,${0.9 * tw})`); gr.addColorStop(1, 'rgba(255,160,60,0)');
      g.fillStyle = gr; g.fillRect(x - r * 2.5, y - r * 2.5, r * 5, r * 5);
      if (mode === 'rallume' && d > front - 40) { g.fillStyle = 'rgba(160,200,255,0.9)'; g.fillRect(x - 2, y - 4, 4, 8); }
    }
    g.globalCompositeOperation = 'source-over';
    carte.tex.needsUpdate = true;
    camera.position.set(0.05, 7.2 - k * 0.6, 0.9); camera.lookAt(0.05, 0, 0.05);
  };
};

// ---------- parc : les ados touchent l'herbe ----------
decors.parc = (o = {}) => {
  const D = o.duree ?? 4;
  base(0x8fd0ff, { env: 0.7, cle: 2.4, hemi: 0.35, brouillard: [15, 40] });
  const herbe = texture((g, s) => { g.fillStyle = '#4f9a3a'; g.fillRect(0, 0, s, s); for (let i = 0; i < 3000; i++) { g.fillStyle = `hsl(${95 + rnd(i) * 20},50%,${30 + rnd(i + 9) * 18}%)`; g.fillRect(rnd(i * 3) * s, rnd(i * 7) * s, 2, 5); } }, 512, [10, 10]);
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ map: herbe, roughness: 1 })); sol.rotation.x = -Math.PI / 2; sol.receiveShadow = true; scene.add(sol);
  for (let i = 0; i < 9; i++) {
    const x = (rnd(i) - 0.5) * 18, z = -4 - rnd(i + 4) * 10;
    scene.add(at(cyl(0.15, 0.2, 2.2, 0x6a4a2a), x, 1.1, z));
    for (let j = 0; j < 4; j++) scene.add(at(sphere(0.9 + rnd(i * 4 + j) * 0.4, 0x3f8a3a, { roughness: 0.9 }), x + (rnd(j + i) - 0.5) * 1.2, 2.6 + rnd(j * 3 + i) * 0.8, z + (rnd(j * 7) - 0.5) * 1.0));
  }
  scene.add(at(rbox(1.8, 0.08, 0.5, 0.02, 0x8a5a3a), 3, 0.5, -2.5));
  const ados = [];
  const tenues = [[0x111111, 0x2b3550, 0x1a1a1a], [0xff6b8a, 0x3a3a3a, 0x5a3420], [0x5ab0ff, 0xd0c090, 0xe0b060], [0xf0f0f0, 0x222222, 0x222222], [0xa040ff, 0x2b3550, 0x8a3a1a]];
  tenues.forEach(([haut, bas, cheveux], i) => {
    const a = personnage({ haut, bas, cheveux, peau: PEAUX[(i * 2) % 5], coiffure: i === 1 ? 'long' : i === 3 ? 'banane' : 'court', corpulence: 0.9 + rnd(i) * 0.15 });
    scene.add(a.g); ados.push(a);
  });
  const pos = [[-1.4, 0.6, 0.5], [0.2, 0.2, -0.3], [1.5, 0.8, -0.6], [-0.4, -0.8, 0.2], [2.4, -0.6, -1.2]];
  return (t) => {
    const k = t / D;
    ados.forEach((a, i) => {
      const [x, z, r] = pos[i]; a.g.position.set(x, 0, z); a.g.rotation.set(0, r, 0); vivant(a, t, 40 + i);
      if (i === 0 || i === 2) { // à genoux, touche l'herbe
        a.legL.rotation.x = a.legR.rotation.x = 0; a.legL.userData.genou.rotation.x = a.legR.userData.genou.rotation.x = Math.PI / 2;
        a.g.position.y = -0.44; a.torse.rotation.x = 0.7;
        orienter(a.armR, V(0.1, -0.6, 0.8)); orienter(a.armR.userData.coude, V(0, -1, 0.4), a.armR);
        a.armR.userData.coude.rotateZ(Math.sin(t * 3 + i) * 0.2);
        expression(a, 'horreur'); a.bouche.userData.forme = [1.2, 3];
      } else if (i === 1) { // allongée, câline l'herbe
        a.g.rotation.x = Math.PI / 2; a.g.position.y = 0.2; a.g.position.z = z + 0.9;
        orienter(a.armL, V(-1, 0.1, 0.2)); orienter(a.armR, V(1, 0.1, 0.2)); expression(a, 'ferme');
      } else if (i === 3) { // cherche du réseau
        orienter(a.armR, V(0.15, 1, 0.1)); a.armR.userData.coude.quaternion.identity();
        a.g.rotation.y = r + Math.sin(t * 2) * 0.6; expression(a, 'triste');
        if (!a.userData) a.userData = 1;
      } else { // découvre un papillon
        a.tete.rotation.x = -0.4; expression(a, 'horreur'); a.bouche.userData.forme = [1, 3.5];
        orienter(a.armL, V(-0.3, 0.3, 0.8));
      }
    });
    camera.position.set(-0.6 + k * 0.8, 2.2, 7.5 - k * 0.6); camera.lookAt(0.4, 0.5, -0.2);
  };
};

// ---------- papy et son Minitel ----------
decors.minitel = (o = {}) => {
  const D = o.duree ?? 4;
  base(0x6a5040, { env: 0.4, cle: 1.4, couleurCle: 0xffe0b0, posCle: [2, 4, 3], hemi: 0.2, flou: { focus: 1.8, ouverture: 0.002 } });
  const papier = new THREE.MeshStandardMaterial({ map: texture((g, s) => { g.fillStyle = '#c9a77a'; g.fillRect(0, 0, s, s); for (let i = 0; i < 40; i++) { const x = rnd(i) * s, y = rnd(i + 3) * s; g.fillStyle = '#a8456a'; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); g.fillStyle = '#5a7a3a'; g.fillRect(x - 2, y + 8, 4, 14); } }, 256, [5, 2]), roughness: 0.9 });
  scene.add(at(mesh(new THREE.BoxGeometry(10, 5, 0.2), papier), 0, 2.5, -1.4));
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), mat(0x7a2a2a, { roughness: 0.95 })); sol.rotation.x = -Math.PI / 2; sol.receiveShadow = true; scene.add(sol);
  scene.add(at(rbox(1.3, 0.05, 0.7, 0.02, 0x6a4a2a), 0, 0.75, 0));
  scene.add(at(box(1.0, 0.01, 0.5, 0xffffff), 0, 0.78, 0));
  for (const [x, z] of [[-0.55, -0.25], [0.55, -0.25], [-0.55, 0.25], [0.55, 0.25]]) scene.add(at(cyl(0.03, 0.03, 0.75, 0x6a4a2a), x, 0.375, z));
  // le Minitel
  const mt = new THREE.Group(); at(mt, 0, 0.78, -0.05); scene.add(mt);
  mt.add(at(rbox(0.42, 0.05, 0.22, 0.02, 0x3a3530), 0, 0.03, 0.18));
  mt.add(at(rot(rbox(0.42, 0.36, 0.3, 0.04, 0xd8cdb4, { roughness: 0.5 }), -0.15, 0, 0), 0, 0.2, -0.02));
  const ec = ecranCanvas(0.3, 0.22, 256); at(rot(ec.mesh, -0.15, 0, 0), 0, 0.22, 0.135); mt.add(ec.mesh);
  const lm = new THREE.PointLight(0xa0ffa0, 1.5, 1.5); lm.position.set(0, 1.1, 0.4); scene.add(lm);
  // fauteuil + papy
  scene.add(at(rbox(0.9, 0.5, 0.8, 0.1, 0x5a7a4a, { roughness: 1 }), 0, 0.25, 0.9));
  scene.add(at(rbox(0.9, 0.9, 0.2, 0.1, 0x5a7a4a, { roughness: 1 }), 0, 0.7, 1.25));
  const papy = personnage({ haut: 0xf2f2f2, veste: 0x8a6a42, bas: 0x6a6a6a, cheveux: 0xeeeeee, coiffure: 'chauve', peau: PEAUX[0], corpulence: 1.1 });
  for (const s of [-1, 1]) papy.tete.add(at(sc(sphere(0.08, 0xeeeeee, { roughness: 1 }), 0.6, 0.8, 1), s * 0.18, 0.05, -0.05));
  lunettes(papy);
  asseoir(papy, true); papy.g.position.set(0, -0.35, 0.75); papy.g.rotation.y = Math.PI; scene.add(papy.g);
  // ados jaloux derrière la fenêtre
  scene.add(at(box(1.2, 1.0, 0.05, 0x9fd0ff, { emissive: 0x6fa0d0, emissiveIntensity: 0.6, transparent: true, opacity: 0.5 }), 1.6, 1.9, -1.28));
  const jaloux = [0, 1].map((i) => { const a = personnage({ haut: [0x111111, 0xff6b8a][i], cheveux: [0x222222, 0x5a3420][i], peau: PEAUX[i * 2 + 1], coiffure: i ? 'long' : 'court' }); at(a.g, 1.35 + i * 0.5, 0.1, -1.6); scene.add(a.g); expression(a, 'triste'); return a; });
  return (t) => {
    const k = t / D;
    const g = ec.g; g.fillStyle = '#081008'; g.fillRect(0, 0, ec.W, ec.H);
    g.fillStyle = '#9fff9f'; g.font = '700 22px DejaVu Sans Mono, monospace';
    const lignes = ['3615 PAPY', '', 'CONNEXION...', k > 0.35 ? '>> CONNECTÉ ✓' : '', k > 0.5 ? 'SEUL EN FRANCE' : ''];
    lignes.forEach((l, i) => g.fillText(l, 14, 34 + i * 30)); if (Math.floor(t * 3) % 2) g.fillRect(14, 34 + 5 * 30 - 18, 12, 20);
    ec.tex.needsUpdate = true;
    vivant(papy, t, 6, k > 0.5);
    if (k < 0.45) {
      expression(papy, 'neutre');
      orienter(papy.armL, V(-0.1, -0.5, 0.8)); orienter(papy.armR, V(0.1, -0.5, 0.8));
      orienter(papy.armL.userData.coude, V(0.1, 0, 1), papy.armL); orienter(papy.armR.userData.coude, V(-0.1, 0, 1), papy.armR);
      papy.armR.userData.coude.rotateX(Math.sin(t * 20) * 0.1); papy.armL.userData.coude.rotateX(Math.cos(t * 18) * 0.1);
    } else {
      expression(papy, 'content');
      const s = Math.sin(t * 8) * 0.2;
      orienter(papy.armL, V(-0.4, 1, 0.1 + s)); orienter(papy.armR, V(0.4, 1, 0.1 - s));
      papy.armL.userData.coude.quaternion.identity(); papy.armR.userData.coude.quaternion.identity();
    }
    jaloux.forEach((a, i) => vivant(a, t, 50 + i));
    camera.position.set(1.45, 1.65, 2.1 - k * 0.2); camera.lookAt(0.0, 1.1, -0.2);
    if (bokeh) bokeh.uniforms.focus.value = 1.9;
  };
};

// ---------- salon vide pendant l'allocution ----------
decors.salon = (o = {}) => {
  const D = o.duree ?? 4;
  base(0x14121a, { env: 0.12, cle: 0.3, hemi: 0.08, contre: 0.3 });
  scene.add(at(box(10, 5, 0.2, 0x3a3440), 0, 2.5, -1.6));
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.MeshStandardMaterial({ map: texture(texParquet, 512, [4, 4]), roughness: 0.6 })); sol.rotation.x = -Math.PI / 2; sol.receiveShadow = true; scene.add(sol);
  scene.add(at(rbox(2.0, 0.5, 0.4, 0.03, 0x2a2a2a), 0, 0.25, -1.3));
  scene.add(at(rbox(1.9, 1.1, 0.08, 0.02, 0x0a0a0a), 0, 1.15, -1.3));
  const tv = ecranCanvas(1.8, 1.0, 768); at(tv.mesh, 0, 1.15, -1.255); scene.add(tv.mesh);
  const ltv = new THREE.PointLight(0xa0b8ff, 6, 6); ltv.position.set(0, 1.2, -0.6); scene.add(ltv);
  // canapé vide + chat
  scene.add(at(rbox(2.2, 0.45, 0.9, 0.12, 0x6a3a3a, { roughness: 1 }), 0, 0.3, 1.6));
  scene.add(at(rbox(2.2, 0.75, 0.25, 0.12, 0x6a3a3a, { roughness: 1 }), 0, 0.75, 2.0));
  const chat = new THREE.Group(); at(chat, 0.5, 0.55, 1.5); scene.add(chat);
  chat.add(at(sc(sphere(0.15, 0xe08a3a), 0.9, 1.1, 1.2), 0, 0.12, 0));
  const tc = at(sphere(0.11, 0xe08a3a), 0, 0.32, -0.08); chat.add(tc);
  for (const s of [-1, 1]) { tc.add(at(rot(cyl(0, 0.04, 0.08, 0xe08a3a, {}, 4), 0, 0, -s * 0.3), s * 0.06, 0.1, 0)); tc.add(at(sc(sphere(0.02, 0x1a8a2a, { emissive: 0x40ff60, emissiveIntensity: 0.6 }), 1, 1.3, 0.5), s * 0.045, 0.02, -0.095)); }
  const queue = at(rot(capsule(0.025, 0.25, 0xe08a3a), 0.6, 0, 0), 0, 0.1, 0.22); chat.add(queue);
  chat.rotation.y = Math.PI;
  return (t) => {
    const k = t / D, g = tv.g, W = tv.W, H = tv.H;
    g.fillStyle = '#1a2a5a'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#0055a4'; g.fillRect(560, 60, 50, 230); g.fillStyle = '#fff'; g.fillRect(610, 60, 50, 230); g.fillStyle = '#ef4135'; g.fillRect(660, 60, 50, 230);
    g.fillStyle = '#5a3a2a'; g.fillRect(150, 300, 470, 130);
    g.fillStyle = '#1a1f33'; g.beginPath(); g.ellipse(380, 330, 120, 110, 0, Math.PI, 0); g.fill(); g.fillRect(260, 320, 240, 60);
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(350, 230); g.lineTo(410, 230); g.lineTo(380, 300); g.fill();
    g.fillStyle = '#b02020'; g.fillRect(372, 240, 16, 50);
    g.fillStyle = '#e8b896'; g.beginPath(); g.arc(380, 175, 62, 0, 7); g.fill();
    g.fillStyle = '#777'; g.beginPath(); g.ellipse(380, 128, 60, 22, 0, Math.PI, 0); g.fill();
    g.fillStyle = '#222'; g.fillRect(352, 165, 12, 8); g.fillRect(396, 165, 12, 8);
    g.fillStyle = '#5a1c1c'; const bo = 6 + 10 * Math.abs(Math.sin(t * 11)); g.beginPath(); g.ellipse(380, 205, 18, bo, 0, 0, 7); g.fill();
    g.fillStyle = '#e02020'; g.fillRect(0, H - 90, W, 50); g.fillStyle = '#fff'; g.font = POLICE(800, 30); g.fillText('ALLOCUTION D’URGENCE • INTERNET COUPÉ DANS TOUTE LA FRANCE', 20 - ((t * 120) % 400), H - 55);
    g.fillStyle = '#fff'; g.font = POLICE(800, 26); g.fillText('● DIRECT', 20, 40);
    tv.tex.needsUpdate = true;
    ltv.intensity = 5 + Math.sin(t * 9) * 1.2;
    chat.children[1].rotation.z = Math.sin(t * 1.3) * 0.15; queue.rotation.z = Math.sin(t * 2.5) * 0.4;
    camera.position.set(0.7, 1.45, 3.5 - k * 0.5); camera.lookAt(0, 1.0, -0.6);
  };
};

// ---------- labo de la police scientifique ----------  modes : analyse | empreinte | suspect
function dessinerEmpreinte(g, cx, cy, r, scan) {
  g.save(); g.strokeStyle = '#7fe6ff'; g.lineWidth = 3;
  for (let i = 1; i < 18; i++) { g.beginPath(); for (let a = 0; a <= 6.3; a += 0.1) { const rr = i * r / 18 * (1 + 0.08 * Math.sin(a * 3 + i)); const x = cx + Math.cos(a) * rr * 0.75, y = cy + Math.sin(a) * rr; a ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
  if (scan != null) { g.fillStyle = 'rgba(127,230,255,0.25)'; g.fillRect(cx - r, cy - r + scan * 2 * r - 6, 2 * r, 12); }
  g.restore();
}
decors.labo = (o = {}) => {
  const mode = o.mode ?? 'analyse', D = o.duree ?? 3;
  base(0x060a14, { env: 0.15, cle: 0.6, couleurCle: 0x7fa8ff, hemi: 0.1, contre: 1.0, couleurContre: 0x40c0ff, secousse: mode === 'suspect' ? 0.01 : 0 });
  scene.add(at(box(10, 5, 0.2, 0x1a2230), 0, 2.5, -1.6));
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), mat(0x22262e, { roughness: 0.3, metalness: 0.2 })); sol.rotation.x = -Math.PI / 2; sol.receiveShadow = true; scene.add(sol);
  scene.add(at(rbox(2.2, 0.06, 0.9, 0.02, 0xeeeeee, { roughness: 0.2 }), 0, 0.9, 0));
  scene.add(at(box(2.1, 0.88, 0.8, 0x8a929a, { metalness: 0.5, roughness: 0.4 }), 0, 0.44, 0));
  const bleu = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(-0.6, 0.95, 0.1), V(-0.2, 0.96, -0.05), V(0.2, 0.95, 0.12), V(0.6, 0.96, 0)]), 40, 0.022, 8), mat(0x1e5aff, { roughness: 0.3, emissive: 0x0a2aaa, emissiveIntensity: 0.4 }));
  scene.add(bleu);
  scene.add(at(new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.02, 12, 40), mat(0xdddddd, { emissive: 0xffffff, emissiveIntensity: 0.5 })), 0, 1.25, 0.05));
  const anneau = new THREE.SpotLight(0xffffff, 10, 3, 0.5, 0.5); anneau.position.set(0, 1.4, 0.05); anneau.target.position.set(0, 0.9, 0.05); scene.add(anneau, anneau.target);
  const moniteur = new THREE.Group(); at(moniteur, 0.9, 1.35, -0.6); moniteur.rotation.y = -0.3; scene.add(moniteur);
  moniteur.add(rbox(1.0, 0.62, 0.05, 0.02, 0x111111));
  const ec = ecranCanvas(0.94, 0.56, 640); at(ec.mesh, 0, 0, 0.027); moniteur.add(ec.mesh);
  const lm = new THREE.PointLight(0x7fe6ff, 3, 3); lm.position.set(0.8, 1.4, -0.2); scene.add(lm);
  const sci = personnage({ haut: 0xf4f4f4, veste: 0xffffff, bas: 0xdddddd, cheveux: 0x222222, peau: PEAUX[3] });
  lunettes(sci); at(sci.g, -0.5, 0, -0.75); sci.g.rotation.y = 0.4; scene.add(sci.g);
  return (t) => {
    const k = t / D, g = ec.g, W = ec.W, H = ec.H;
    g.fillStyle = '#04121c'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(127,230,255,0.15)'; for (let i = 0; i < W; i += 40) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, H); g.stroke(); }
    g.fillStyle = '#7fe6ff'; g.font = POLICE(800, 26);
    if (mode === 'analyse') {
      g.fillText('ANALYSE : CÂBLE BLEU', 30, 50);
      g.strokeStyle = '#7fe6ff'; g.strokeRect(30, 180, 580, 40); g.fillRect(34, 184, 572 * Math.min(1, k * 1.2), 32);
      g.fillText(`${Math.min(100, Math.floor(k * 120))} %`, 270, 280);
      dessinerEmpreinte(g, 520, 110, 50, null);
    } else if (mode === 'empreinte') {
      g.fillText('1 EMPREINTE TROUVÉE', 30, 50);
      dessinerEmpreinte(g, 320, 210, 140, (t * 0.8) % 1);
      if (k > 0.5) { g.fillStyle = '#ff4a4a'; g.font = POLICE(900, 34); g.fillText('POUCE DROIT', 220, 395); }
    } else {
      dessinerEmpreinte(g, 160, 200, 110, null);
      g.fillStyle = '#e8b48c'; g.beginPath(); g.arc(470, 190, 80, 0, 7); g.fill();
      g.fillStyle = '#b7792e'; g.beginPath(); g.ellipse(470, 130, 82, 40, 0, Math.PI, 0); g.fill();
      g.fillStyle = '#f7e6f2'; g.beginPath(); g.moveTo(450, 90); g.lineTo(470, 30); g.lineTo(490, 90); g.fill();
      g.fillStyle = '#222'; g.fillRect(440, 185, 14, 10); g.fillRect(486, 185, 14, 10); g.fillRect(450, 225, 40, 6);
      if (Math.floor(t * 4) % 2 === 0) { g.fillStyle = '#ff2a2a'; g.font = POLICE(900, 38); g.fillText('CORRESPONDANCE 100 %', 90, 380); }
      g.strokeStyle = '#ff2a2a'; g.lineWidth = 6; g.strokeRect(380, 100, 180, 180);
      lm.color.set(Math.floor(t * 4) % 2 ? 0xff3030 : 0x7fe6ff);
    }
    ec.tex.needsUpdate = true;
    vivant(sci, t, 7);
    orienter(sci.armR, V(0.4, -0.5, 0.7)); orienter(sci.armR.userData.coude, V(0.3, 0, 1), sci.armR);
    if (mode === 'analyse') { camera.position.set(0.1, 1.75, 2.6 - k * 0.3); camera.lookAt(0.45, 1.1, -0.3); }
    else { const d = mode === 'suspect' ? 2.7 - Math.min(1, k * 2.5) * 0.9 : 2.8 - k * 0.3; camera.position.set(0.9 - 0.3 * d, 1.38, -0.6 + 0.95 * d); camera.lookAt(0.9, 1.35, -0.6); }
  };
};

// ---------- interrogatoire ----------  modes : question | hacker
decors.interro = (o = {}) => {
  const mode = o.mode ?? 'question', D = o.duree ?? 3;
  base(0x050505, { env: 0.05, cle: 0.15, hemi: 0.03, contre: 0.4, couleurContre: 0x6080a0, secousse: 0 });
  scene.add(at(box(10, 5, 0.2, 0x2a2a2e), 0, 2.5, -2));
  scene.add(at(box(2.4, 1.2, 0.05, 0x050608, { roughness: 0.05, metalness: 0.8 }), 0.8, 1.8, -1.88));
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), mat(0x2a2a2a, { roughness: 0.8 })); sol.rotation.x = -Math.PI / 2; sol.receiveShadow = true; scene.add(sol);
  scene.add(at(rbox(1.4, 0.05, 0.8, 0.01, 0x8a8a8a, { metalness: 0.6, roughness: 0.3 }), 0, 0.75, 0));
  scene.add(at(cyl(0.004, 0.004, 1.4, 0x111111), 0, 2.8, 0));
  scene.add(at(cyl(0.06, 0.3, 0.22, 0x222222, { side: THREE.DoubleSide }), 0, 2.0, 0));
  const lampe = new THREE.SpotLight(0xfff0d0, 16, 5, 0.8, 0.5);
  const appoint = new THREE.PointLight(0xc0d0ff, 3, 6); appoint.position.set(0.3, 1.9, -0.9); scene.add(appoint); lampe.position.set(0, 1.95, 0); lampe.target.position.set(0, 0.7, 0); lampe.castShadow = true; scene.add(lampe, lampe.target);
  const h = heros('licorne'); asseoir(h, true); h.g.position.set(0, -0.42, 0.7); h.g.rotation.y = Math.PI; scene.add(h.g);
  const flic = personnage({ haut: 0xdfe6ee, bas: 0x2a2a3a, cravate: 0x2a2a3a, cheveux: 0x222222, peau: PEAUX[2], corpulence: 1.15 });
  flic.g.position.set(0.1, 0, -0.75); scene.add(flic.g);
  const flic2 = personnage({ haut: 0x3a3a3a, veste: 0x5a4a3a, bas: 0x2a2a2a, cheveux: 0x8a8a8a, coiffure: 'chauve', peau: PEAUX[0] });
  flic2.g.position.set(-1.1, 0, -1.2); flic2.g.rotation.y = 0.5; scene.add(flic2.g);
  let chapka = null;
  if (mode === 'hacker') {
    chapka = new THREE.Group();
    chapka.add(at(cyl(0.23, 0.24, 0.2, 0x5a3a22, { roughness: 1 }), 0, 0.2, 0));
    for (const s of [-1, 1]) chapka.add(at(rot(rbox(0.07, 0.2, 0.18, 0.03, 0x5a3a22, { roughness: 1 }), 0, 0, s * 0.15), s * 0.22, 0.02, 0));
    chapka.add(at(rot(rbox(0.4, 0.08, 0.06, 0.03, 0x6a4a2a, { roughness: 1 }), -0.3, 0, 0), 0, 0.28, 0.2));
    h.tete.add(chapka); lunettes(h);
  }
  const sueur = larmes(h, 4);
  return (t) => {
    const k = t / D;
    vivant(h, t, 3, mode === 'hacker'); vivant(flic, t, 11, mode === 'question'); vivant(flic2, t, 12);
    orienter(flic2.armL, V(0.6, -0.1, 0.6)); orienter(flic2.armR, V(-0.6, -0.1, 0.6));
    orienter(flic2.armL.userData.coude, V(1, 0.1, 0), flic2.armL); orienter(flic2.armR.userData.coude, V(-1, 0.1, 0), flic2.armR);
    if (mode === 'question') {
      const tape = t > 0.25 && t < 0.45;
      flic.torse.rotation.x = 0.35;
      orienter(flic.armR, V(0.2, tape ? -0.4 : 0.2, 0.9)); orienter(flic.armL, V(-0.2, tape ? -0.4 : 0.2, 0.9));
      orienter(flic.armR.userData.coude, V(0, tape ? -0.6 : 0.4, 1), flic.armR); orienter(flic.armL.userData.coude, V(0, tape ? -0.6 : 0.4, 1), flic.armL);
      mise.secousse = tape ? 0.05 : 0;
      expression(flic, 'horreur'); flic.bouche.userData.forme = [1.3, 1];
      flic.sourcils.forEach((s) => { s.position.y = 0.088; s.rotation.z = Math.PI / 2 - s.userData.cote * 0.12 - s.userData.cote * 0.45; });
      expression(h, 'horreur'); sueur(t);
      camera.position.set(1.5, 1.7, 2.9 - k * 0.2); camera.lookAt(0, 1.35, -0.1);
    } else {
      const pop = Math.min(1, t / 0.25);
      chapka.scale.setScalar(pop < 1 ? 0.3 + pop * 0.9 : 1);
      expression(h, 'content'); expression(flic, 'blase'); flic2.tete.rotation.y = -0.6; flic.tete.rotation.y = -0.4 + Math.sin(t) * 0.1;
      orienter(h.armR, V(0.3, 0.2, -0.6)); orienter(h.armR.userData.coude, V(0, 1, 0), h.armR);
      camera.position.set(-0.35, 1.75, -0.95 + k * 0.1); camera.lookAt(0, 1.75, 0.7);
    }
  };
};

// ---------- journal de 20h ----------
decors.jt = (o = {}) => {
  const D = o.duree ?? 4;
  base(0x0a1a3a, { env: 0.5, cle: 1.8, hemi: 0.2, contre: 1.5, couleurContre: 0x60a0ff });
  scene.add(at(box(10, 5, 0.2, 0x0f2a5a), 0, 2.5, -2.2));
  for (let i = 0; i < 8; i++) scene.add(at(box(0.08, 5, 0.1, 0x3a7aff, { emissive: 0x3a7aff, emissiveIntensity: 1.5 }), -4 + i * 1.15, 2.5, -2.1));
  const grand = ecranCanvas(2.4, 1.35, 768); at(grand.mesh, 0.9, 2.0, -2.05); scene.add(grand.mesh);
  scene.add(at(rbox(2.4, 0.8, 0.8, 0.05, 0xf0f4ff, { roughness: 0.2, metalness: 0.2 }), -0.4, 0.4, 0));
  const logo = panneauTexte('20H', 0.5, 0.25, '#e02020', '#ffffff'); at(logo, -1.3, 0.55, 0.41); scene.add(logo);
  const pres = personnage({ haut: 0xffffff, veste: 0x2a2a6a, bas: 0x222222, cheveux: 0xd9b26a, coiffure: 'long', peau: PEAUX[1], corpulence: 0.9 });
  at(pres.g, -0.4, 0, -0.55); scene.add(pres.g);
  const bandeau = ecranCanvas(1.6, 0.18, 1024); scene.add(bandeau.mesh);
  return (t) => {
    const k = t / D, g = grand.g, W = grand.W, H = grand.H;
    g.fillStyle = '#122'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#0a2a5a'; g.fillRect(0, 0, W, H);
    if (o.image === 'bowl') {
      g.fillStyle = '#f4f1ea'; g.beginPath(); g.ellipse(230, 300, 170, 60, 0, 0, Math.PI); g.fill(); g.fillRect(60, 240, 340, 60);
      g.fillStyle = '#6a7a4a'; g.beginPath(); g.ellipse(230, 245, 165, 40, 0, 0, 7); g.fill();
      g.fillStyle = 'rgba(120,200,60,0.55)'; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(150 + i * 40, 190 - ((t * 60 + i * 30) % 120), 22, 0, 7); g.fill(); }
      g.font = POLICE(400, 110); g.fillText('☠️', 170, 160);
    } else {
    g.fillStyle = '#e8b48c'; g.beginPath(); g.arc(230, 230, 110, 0, 7); g.fill();
    g.fillStyle = '#b7792e'; g.beginPath(); g.ellipse(230, 150, 112, 50, 0, Math.PI, 0); g.fill();
    g.fillStyle = '#f0c8e0'; g.beginPath(); g.moveTo(205, 110); g.lineTo(230, 20); g.lineTo(255, 110); g.fill();
    g.fillStyle = '#f7e6f2'; g.fillRect(110, 335, 240, 100);
    g.fillStyle = '#222'; g.fillRect(190, 220, 18, 12); g.fillRect(252, 220, 18, 12); g.fillRect(205, 275, 50, 8);
    }
    g.fillStyle = '#fff'; g.font = POLICE(900, 46); g.fillText(o.titre ?? 'HACKER RUSSE ?', 400, 170);
    g.fillStyle = '#ff3a3a'; g.font = POLICE(900, 40); (o.lignes ?? ['LA RUSSIE', 'DÉMENT']).forEach((l, i) => g.fillText(l, 400, 260 + i * 50));
    if (k > 0.4) { g.save(); g.translate(560, 380); g.rotate(-0.15); g.strokeStyle = '#ff2a2a'; g.lineWidth = 8; g.strokeRect(-150, -40, 300, 80); g.fillStyle = '#ff2a2a'; g.font = POLICE(900, 40); g.fillText(o.tampon ?? 'FAKE 🦄', -100, 14); g.restore(); }
    grand.tex.needsUpdate = true;
    const b = bandeau.g; b.fillStyle = '#e02020'; b.fillRect(0, 0, bandeau.W, bandeau.H); b.fillStyle = '#fff'; b.font = POLICE(800, 60);
    b.fillText(o.bandeau ?? 'ÉDITION SPÉCIALE • MOSCOU : « NOUS N’AVONS JAMAIS EMPLOYÉ DE HACKER EN PYJAMA LICORNE »', 900 - t * 320, 85);
    bandeau.tex.needsUpdate = true;
    vivant(pres, t, 13, true); expression(pres, 'neutre');
    orienter(pres.armR, V(0.2, -0.6, 0.8)); orienter(pres.armL, V(-0.2, -0.6, 0.8));
    camera.position.set(0.1, 1.6, 4.8 - k * 0.5); camera.lookAt(0.25, 1.5, -1);
    bandeau.mesh.position.copy(camera.position).add(V(0, -0.75, -1.6).applyQuaternion(camera.quaternion));
    bandeau.mesh.quaternion.copy(camera.quaternion);
  };
};

// ---------- Camille reçoit le like ----------
decors.camille = (o = {}) => {
  const D = o.duree ?? 3;
  base(0xffd6e0, { env: 0.6, cle: 2.0, couleurCle: 0xfff0d0, hemi: 0.3, flou: { focus: 1.6, ouverture: 0.002 } });
  scene.add(at(box(10, 5, 0.2, 0xf6c8d6), 0, 2.5, -1.6));
  scene.add(at(box(1.2, 1.0, 0.05, 0xffffff, { emissive: 0xfff6e0, emissiveIntensity: 1.5 }), 1.3, 2.1, -1.48));
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), mat(0xe8d8c8)); sol.rotation.x = -Math.PI / 2; scene.add(sol);
  scene.add(at(rbox(1.6, 0.4, 2.0, 0.05, 0xffffff), 0, 0.3, 0));
  scene.add(at(rbox(1.6, 0.2, 1.2, 0.08, 0xffa8c0), 0, 0.55, 0.3));
  const c = camille(); asseoir(c); c.g.position.set(0, -0.3, -0.5); scene.add(c.g);
  const tel = new THREE.Group(); tel.add(rbox(0.085, 0.17, 0.012, 0.005, 0xf0f0f0, { metalness: 0.3 }));
  tel.add(at(box(0.075, 0.155, 0.002, 0xffffff, { emissive: 0xffe0f0, emissiveIntensity: 1.2 }), 0, 0, 0.007));
  rot(at(tel, 0.05, 0.6, 0.34), -2.0, 0, 0); c.torse.add(tel);
  const coeurs = []; for (let i = 0; i < 14; i++) { const h = coeur3D(0.05 + rnd(i) * 0.04); scene.add(h); coeurs.push(h); }
  return (t) => {
    const k = t / D;
    vivant(c, t, 21); expression(c, 'content'); c.yeux.forEach((y) => (y.userData.ouverture = 0.7));
    c.joues.forEach((j) => (j.material.opacity = Math.min(0.85, t * 0.8)));
    orienter(c.armR, V(0.12, -0.8, 0.55)); orienter(c.armR.userData.coude, V(-0.45, 0.35, 1), c.armR);
    orienter(c.armL, V(-0.3, -0.2, 0.6)); orienter(c.armL.userData.coude, V(0.5, 1, -0.2), c.armL);
    c.tete.rotation.z = 0.15 + Math.sin(t * 2) * 0.05; c.tete.rotation.x = 0.2;
    coeurs.forEach((h, i) => { const ph = (t * 0.4 + i / 14) % 1; h.position.set(Math.sin(i * 2.3 + t) * 0.5, 1.2 + ph * 1.6, -0.4 + Math.cos(i * 1.7) * 0.3); h.rotation.y = t * 2 + i; h.scale.setScalar((0.05 + rnd(i) * 0.04) * Math.sin(ph * Math.PI)); });
    camera.position.set(0.35, 1.55, 1.4 - k * 0.2); camera.lookAt(0, 1.45, -0.4);
    if (bokeh) bokeh.uniforms.focus.value = 1.75;
  };
};

// @@MEALTHY@@
// =====================================================================
// Histoire « Le date chez Mealthy » : la façade, la salle, le chef, Jade
// =====================================================================
function joues(p, opacite = 0) {
  p.joues = [];
  for (const s of [-1, 1]) { const j = at(sc(sphere(0.04, 0xff8fa0, { roughness: 0.6, transparent: true, opacity: opacite }), 1, 0.6, 0.4), s * 0.11, -0.04, 0.17); j.material = j.material.clone(); p.tete.add(j); p.joues.push(j); }
  return p;
}
function jade() {
  const p = personnage({ haut: 0x7fd6c2, bas: 0xf4f1ea, cheveux: 0x2a1a12, coiffure: 'long', peau: PEAUX[2], iris: 0x3a2a1a, corpulence: 0.88, chaussures: 0xffffff });
  return joues(p);
}
function chef(nu = false) {
  const p = personnage({ haut: nu ? PEAUX[0] : 0x161616, bas: nu ? PEAUX[0] : 0x1a1a1a, cheveux: 0x6a3a1e, peau: PEAUX[0], iris: 0x4a6a8a, corpulence: 1.25, chaussures: 0x111111 });
  const noir = mat(0x111111, { roughness: 0.6 });
  const cq = new THREE.Group();
  cq.add(rot(sc(new THREE.Mesh(new THREE.SphereGeometry(0.214, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.42), noir), 1, 1.1, 1.04), -0.15, 0, 0));
  cq.add(at(rot(sc(cyl(0.13, 0.13, 0.015, noir), 1, 1, 0.7), -0.25, 0, 0), 0, 0.05, -0.27));
  at(cq, 0, 0.02, -0.01); p.tete.add(cq);
  const mb = mat(0x6a3a1e, { roughness: 0.95 });
  p.tete.add(at(sc(sphere(0.12, mb), 1.45, 0.9, 0.9), 0, -0.13, 0.1));
  p.tete.add(at(sphere(0.06, mb), 0, 0.02, -0.24));
  p.bouche.position.set(0, -0.085, 0.24);
  p.bouche.material = mat(0x2a0a0a, { roughness: 0.4 });
  if (nu) {
    const tb = mat(0x22b3ad, { roughness: 0.8 });
    p.torse.add(at(rbox(0.4, 0.42, 0.03, 0.02, tb), 0, 0.36, 0.215));
    p.g.add(at(rbox(0.48, 0.62, 0.03, 0.02, tb), 0, 0.72, 0.2));
    const logo = panneauTexte('Mealthy', 0.3, 0.08, '#22b3ad', '#ffffff'); at(logo, 0, 0.42, 0.232); p.torse.add(logo);
    p.torse.add(at(rot(box(0.02, 0.3, 0.015, tb), 0, 0, 0.5), -0.11, 0.66, 0.15)); p.torse.add(at(rot(box(0.02, 0.3, 0.015, tb), 0, 0, -0.5), 0.11, 0.66, 0.15));
  }
  p.g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return joues(p);
}
function tablier(p, couleur = 0xffffff) { p.torse.add(at(sc(capsule(0.2, 0.3, couleur, { roughness: 0.9 }), 1.3, 0.95, 0.84), 0, 0.3, 0.02)); }
function baguettes(p) {
  const g = new THREE.Group();
  for (const s of [-1, 1]) g.add(at(rot(cyl(0.004, 0.006, 0.24, 0xd9b483, { roughness: 0.5 }, 8), Math.PI / 2, 0, s * 0.05), s * 0.006, 0, 0.1));
  at(g, 0, -0.03, 0.02); p.armR.userData.main.add(g); return g;
}
// pose « bras vers la bouche » (assis ou debout), l = 0..1
function bouchee(p, l, cote = 'R') {
  const bras = cote === 'R' ? p.armR : p.armL, s = cote === 'R' ? 1 : -1;
  orienter(bras, V(0, -1, 0).lerp(V(s * 0.25, -0.35, 0.9), Math.min(1, l * 2)));
  orienter(bras.userData.coude, V(0, -1, 0.3).lerp(V(-s * 0.55, 0.8, 0.25), l), bras);
}
function singe() {
  const g = new THREE.Group(), b = mat(0x7a4a2a, { roughness: 1 }), f = mat(0xd9a882, { roughness: 1 });
  g.add(at(sc(sphere(0.12, b), 1, 1.25, 0.9), 0, -0.36, 0));
  const tete = at(new THREE.Group(), 0, -0.17, 0.03); g.add(tete);
  tete.add(sphere(0.1, b));
  tete.add(at(sc(sphere(0.07, f), 1.15, 0.85, 0.6), 0, -0.025, 0.07));
  for (const s of [-1, 1]) {
    tete.add(at(sc(sphere(0.035, f), 1, 1, 0.5), s * 0.1, 0.01, 0));
    tete.add(at(sphere(0.016, 0x111111, { roughness: 0.2 }), s * 0.035, 0.025, 0.09));
    g.add(at(rot(capsule(0.03, 0.22, b), 0, 0, -s * 0.2), s * 0.06, -0.12, 0));
    g.add(at(rot(capsule(0.032, 0.16, b), 0.3, 0, s * 0.3), s * 0.07, -0.52, 0.02));
  }
  tete.userData.p = { tete }; tete.userData.yeux = [];
  return { g, tete };
}
function texBois(c1 = '#c9a77a', c2 = '#b8935f') { return texture((g, s) => { g.fillStyle = c1; g.fillRect(0, 0, s, s); for (let i = 0; i < 60; i++) { g.strokeStyle = c2; g.globalAlpha = 0.35; g.lineWidth = 1 + rnd(i) * 3; g.beginPath(); g.moveTo(0, rnd(i * 3) * s); g.bezierCurveTo(s * 0.3, rnd(i * 5) * s, s * 0.6, rnd(i * 7) * s, s, rnd(i * 3) * s); g.stroke(); } g.globalAlpha = 1; }, 256); }
const texLattes = texture((g, s) => { for (let i = 0; i < 32; i++) { g.fillStyle = i % 2 ? '#5a3a22' : '#b88a5a'; g.fillRect(i * s / 32, 0, s / 32, s); } }, 256, [3, 1]);
const texTerrazzo = texture((g, s) => { g.fillStyle = '#eceae6'; g.fillRect(0, 0, s, s); for (let i = 0; i < 1400; i++) { g.fillStyle = ['#2a2a2a', '#8a8a8a', '#b9b4ac', '#5a5a5a'][i % 4]; g.beginPath(); g.arc(rnd(i * 3) * s, rnd(i * 7) * s, 0.6 + rnd(i) * 2.2, 0, 7); g.fill(); } g.strokeStyle = 'rgba(0,0,0,0.08)'; g.lineWidth = 2; g.strokeRect(0, 0, s, s); }, 512, [6, 6]);
const texPlantes = texture((g, s) => { g.fillStyle = '#1f4a22'; g.fillRect(0, 0, s, s); for (let i = 0; i < 1600; i++) { const x = rnd(i * 3) * s, y = rnd(i * 7) * s, a = rnd(i * 11) * 6.3, l = 6 + rnd(i * 13) * 16; g.fillStyle = `hsl(${95 + rnd(i) * 40},${40 + rnd(i + 2) * 30}%,${18 + rnd(i + 5) * 30}%)`; g.beginPath(); g.ellipse(x, y, l, l * 0.35, a, 0, 7); g.fill(); } }, 512, [3, 2]);
const texBriques = texture((g, s) => { g.fillStyle = '#d8cfc4'; g.fillRect(0, 0, s, s); const h = s / 16, w = s / 6; for (let r = 0; r < 16; r++) for (let c = -1; c < 7; c++) { g.fillStyle = `hsl(${10 + rnd(r * 9 + c) * 8},${45 + rnd(r + c * 5) * 15}%,${33 + rnd(r * 3 + c) * 10}%)`; g.fillRect(c * w + (r % 2) * w / 2 + 2, r * h + 2, w - 4, h - 4); } }, 512, [3, 3]);
function enseigneMealthy(w = 3.2, h = 1.4) {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = Math.round(1024 * h / w);
  const g = cv.getContext('2d'), W = cv.width, H = cv.height;
  g.fillStyle = '#cfeef2'; g.beginPath(); g.ellipse(W * 0.55, H * 0.62, W * 0.4, H * 0.3, -0.12, 0, 7); g.fill();
  g.strokeStyle = '#ffffff'; g.lineWidth = 14; g.stroke();
  g.fillStyle = '#ffffff'; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(W * (0.62 + i * 0.035), H * (0.32 - Math.sin(i) * 0.04), 26, 0, 7); g.fill(); }
  g.font = `italic 900 ${Math.round(H * 0.5)}px Montserrat, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineJoin = 'round'; g.strokeStyle = '#1c3c44'; g.lineWidth = 34; g.strokeText('Mealthy', W * 0.5 + 10, H * 0.5 + 12);
  g.strokeStyle = '#ffffff'; g.lineWidth = 20; g.strokeText('Mealthy', W * 0.5, H * 0.5);
  g.fillStyle = TURQUOISE; g.fillText('Mealthy', W * 0.5, H * 0.5);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.4, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.25 }));
}
const TURQUOISE = '#22b3ad';
function vitrineFruits(w, h, graine) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = Math.round(512 * h / w);
  const g = cv.getContext('2d'), W = cv.width, H = cv.height;
  const f = g.createLinearGradient(0, 0, 0, H); f.addColorStop(0, '#dff3ff'); f.addColorStop(1, '#b8d8e8'); g.fillStyle = f; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 16; i++) { const x = rnd(i * 5 + graine) * W, y = rnd(i * 9 + graine) * H * 0.7; g.fillStyle = ['#ff8a3a', '#7cc444', '#ff3a5a', '#ffd23a', '#a0e060'][i % 5]; g.beginPath(); g.ellipse(x, y, 30 + rnd(i) * 30, 18 + rnd(i + 1) * 20, rnd(i * 2) * 3, 0, 7); g.fill(); g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 4; g.stroke(); }
  g.fillStyle = '#e83aa0'; g.fillRect(0, H * 0.8, W, H * 0.2);
  g.fillStyle = '#fff'; g.font = POLICE(800, Math.round(H * 0.08)); g.textAlign = 'center'; g.fillText('MEALTHY POKÉ', W / 2, H * 0.92);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.15, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.2 }));
}
// le bowl : renvoie le groupe et ses ingrédients (riz, saumon, avocat, mangue, edamame, sauce)
const texRiz = texture((g, s) => { g.fillStyle = '#f7f5ee'; g.fillRect(0, 0, s, s); for (let i = 0; i < 500; i++) { g.strokeStyle = 'rgba(160,150,130,0.45)'; g.lineWidth = 1.5; g.beginPath(); g.ellipse(rnd(i * 3) * s, rnd(i * 7) * s, 6, 3, rnd(i) * 3, 0, 7); g.stroke(); } }, 256);
function bowl(o = {}) {
  const g = new THREE.Group();
  const prof = [[0, 0], [0.06, 0], [0.065, 0.006], [0.112, 0.036], [0.132, 0.072], [0.126, 0.074], [0.106, 0.042], [0.06, 0.013], [0, 0.013]].map(([x, y]) => new THREE.Vector2(x, y));
  g.add(mesh(new THREE.LatheGeometry(prof, 40), o.couleur ?? 0xe6dfd2, { roughness: 0.3, side: THREE.DoubleSide }));
  const rate = !!o.rate;
  const riz = at(mesh(new THREE.CylinderGeometry(0.112, 0.085, 0.04, 32), rate ? mat(0x8a8a6a, { roughness: 1 }) : new THREE.MeshStandardMaterial({ map: texRiz, roughness: 0.9 })), 0, 0.04, 0);
  const secteur = (a0, n, fab, r0 = 0.03, r1 = 0.085) => { const s = new THREE.Group(); for (let i = 0; i < n; i++) { const a = a0 + (rnd(i * 7 + a0 * 10) - 0.5) * 1.2, r = r0 + rnd(i * 3 + a0) * (r1 - r0); const m = fab(i); m.position.set(Math.cos(a) * r, 0.067 + rnd(i) * 0.008, Math.sin(a) * r); m.rotation.y = rnd(i * 5) * 3; s.add(m); } return s; };
  const saumon = secteur(0, 8, () => rbox(0.03, 0.022, 0.03, 0.006, rate ? 0x3a2a1a : 0xff7f50, { roughness: 0.45 }));
  const avocat = secteur(Math.PI / 2, 5, () => sc(sphere(0.03, rate ? 0x4a4a2a : 0x9fcf5a, { roughness: 0.5 }), 1.6, 0.4, 0.75));
  const mangue = secteur(Math.PI, 7, () => rbox(0.024, 0.022, 0.024, 0.005, rate ? 0x5a4a2a : 0xffb020, { roughness: 0.4 }));
  const edamame = secteur(Math.PI * 1.5, 12, () => sc(sphere(0.011, rate ? 0x2a3a1a : 0x7cc444, { roughness: 0.45 }), 1, 0.8, 0.8));
  const pts = []; for (let i = 0; i < 9; i++) pts.push(V(-0.09 + i * 0.0225, 0.085, (i % 2 ? 1 : -1) * 0.05));
  const sauce = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.004, 6), mat(rate ? 0x2a2a2a : 0xff8a5a, { roughness: 0.3 }));
  const parts = [riz, saumon, avocat, mangue, edamame, sauce];
  parts.forEach((p) => g.add(p));
  return { g, parts };
}
// la salle du resto (murs roses, murs végétaux, singes, tables en bois, comptoir en lattes)
const TABLE = V(-0.7, 0, 0.6);
let vitreComptoir = null;
function grandAngle(f = 55) { if (camera.fov !== f) { camera.fov = f; camera.updateProjectionMatrix(); } }
function salleMealthy() {
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshStandardMaterial({ map: texTerrazzo, roughness: 0.35 })); sol.rotation.x = -Math.PI / 2; sol.receiveShadow = true; scene.add(sol);
  const mur = (m, w, h, d, x, y, z) => { const b = at(box(w, h, d, m), x, y, z); b.castShadow = false; scene.add(b); return b; };
  const rose = mat(0xf2a3c2, { roughness: 0.9 }), plantes = new THREE.MeshStandardMaterial({ map: texPlantes, roughness: 1 });
  mur(rose, 14, 3.4, 0.2, 0, 1.7, -3.1);
  mur(rose, 0.2, 3.4, 14, 3.3, 1.7, 0);
  mur(plantes, 0.25, 3.4, 14, -3.2, 1.7, 0);
  mur(plantes, 3.6, 3.4, 0.3, -1.4, 1.7, -2.95);
  mur(mat(0xffffff, { roughness: 0.9 }), 14, 0.1, 14, 0, 3.4, 0);
  const logo = enseigneMealthy(1.6, 0.7); logo.material.color.set(0xffffff); at(logo, -1.4, 2.5, -2.79); scene.add(logo);
  // maillots de foot sur le mur rose
  for (let i = 0; i < 3; i++) { const m = new THREE.Group(); m.add(box(0.36, 0.42, 0.02, 0x1a1a2a)); for (const s of [-1, 1]) m.add(at(rot(box(0.14, 0.12, 0.02, 0x1a1a2a), 0, 0, s * 0.5), s * 0.22, 0.14, 0)); const n = panneauTexte(String([22, 3, 7][i]), 0.16, 0.14, '#1a1a2a', '#ffffff'); at(n, 0, 0.0, 0.012); m.add(n); at(m, 3.18, 2.1, -1.6 + i * 0.6); m.rotation.y = -Math.PI / 2; scene.add(m); }
  // comptoir en lattes + tableau noir
  const lattes = new THREE.MeshStandardMaterial({ map: texLattes, roughness: 0.7 });
  scene.add(at(box(2.7, 1.05, 0.5, lattes), 1.75, 0.525, -2.3));
  scene.add(at(box(2.8, 0.05, 0.62, 0x9a9a96, { roughness: 0.5 }), 1.75, 1.075, -2.3));
  mur(lattes, 2.9, 3.2, 0.05, 1.75, 1.6, -2.98);
  const vitre = at(box(2.5, 0.35, 0.01, 0xddeeff, { transparent: true, opacity: 0.25, roughness: 0.05 }), 1.75, 1.3, -2.05); vitre.castShadow = false; scene.add(vitre); vitreComptoir = vitre;
  [0xf7f5ee, 0xff7f50, 0x9fcf5a, 0xffb020, 0x7cc444, 0xb04aa0, 0xffe0a0].forEach((c, i) => { scene.add(at(box(0.3, 0.06, 0.2, 0xcccccc, { metalness: 0.7, roughness: 0.3 }), 0.75 + i * 0.33, 1.11, -2.4)); scene.add(at(box(0.27, 0.03, 0.17, c, { roughness: 0.6 }), 0.75 + i * 0.33, 1.14, -2.4)); });
  const menu = ecranCanvas(1.7, 0.62, 768); at(menu.mesh, 1.75, 2.45, -2.94); scene.add(menu.mesh);
  { const g = menu.g; g.fillStyle = '#141414'; g.fillRect(0, 0, menu.W, menu.H); g.fillStyle = '#7cdc5a'; g.font = POLICE(900, 34); g.fillText('BOWLS SIGNATURE', 30, 50); g.fillStyle = '#eee'; g.font = POLICE(600, 22);
    ['Salmon Lover', 'Spicy Chicken', 'Veggie Tropical', 'Crispy Shrimp', 'Teriyaki Beef', 'Tuna Mango'].forEach((n, i) => g.fillText('• ' + n, 30 + (i % 2) * 380, 100 + Math.floor(i / 2) * 50)); g.fillStyle = TURQUOISE; g.font = POLICE(800, 24); g.fillText('COMPOSE TON BOWL →', 30, 260); menu.tex.needsUpdate = true; }
  for (let i = 0; i < 6; i++) scene.add(at(cyl(0.05, 0.04, 0.14, 0xf0e8dc, { roughness: 0.5 }), 1.0 + i * 0.25, 1.85, -2.85));
  scene.add(at(box(1.8, 0.03, 0.2, 0x8a6a4a), 1.55, 1.77, -2.86));
  // tables
  const bois = new THREE.MeshStandardMaterial({ map: texBois(), roughness: 0.55 });
  const chaise = (x, z, ry) => { const c = at(new THREE.Group(), x, 0, z); c.rotation.y = ry; c.add(at(rbox(0.42, 0.06, 0.42, 0.02, 0x8fa894, { roughness: 1 }), 0, 0.46, 0)); c.add(at(rbox(0.42, 0.3, 0.04, 0.02, 0x161616, { roughness: 0.5 }), 0, 0.72, -0.2)); for (const [a, b] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) c.add(at(cyl(0.012, 0.012, 0.45, 0x161616), a, 0.22, b)); scene.add(c); return c; };
  const table = (x, z, chaises = true) => { scene.add(at(box(1.0, 0.045, 0.7, bois), x, 0.75, z)); scene.add(at(box(0.08, 0.72, 0.08, 0x161616), x, 0.37, z)); scene.add(at(box(0.55, 0.03, 0.45, 0x161616), x, 0.015, z)); if (chaises) { chaise(x - 0.85, z, Math.PI / 2); chaise(x + 0.85, z, -Math.PI / 2); } };
  table(TABLE.x, TABLE.z);
  table(-2.3, -1.6); table(-0.4, -1.9); table(-2.4, 1.0); table(0.9, 1.9);
  // cordes et singes en peluche
  for (const z of [-0.6, 1.0]) { const c = at(rot(cyl(0.012, 0.012, 7, 0xb89a6a, { roughness: 1 }, 6), 0, 0, Math.PI / 2 - 0.05), 0, 2.95, z); c.castShadow = false; scene.add(c); }
  const singes = [[-1.9, -0.6], [0.4, -0.6], [-0.9, 1.0], [1.6, 1.0]].map(([x, z], i) => { const s = singe(); at(s.g, x, 2.95 + x * 0.025, z); s.g.rotation.y = rnd(i) * 0.8 - 0.4; scene.add(s.g); return s; });
  // suspensions
  for (const [x, z] of [[-0.7, 0.6], [1.7, -1.4], [-2.3, -1.4]]) { scene.add(at(cyl(0.005, 0.005, 0.6, 0x111111), x, 3.1, z)); const abat = at(cyl(0.08, 0.2, 0.18, 0x2a2a2a, { metalness: 0.6, roughness: 0.4, side: THREE.DoubleSide }), x, 2.75, z); abat.castShadow = false; scene.add(abat); scene.add(at(sphere(0.06, 0xffffff, { emissive: 0xfff0d0, emissiveIntensity: 4 }), x, 2.66, z)); const l = new THREE.PointLight(0xffe2c0, 3, 5); l.position.set(x, 2.5, z); scene.add(l); }
  return { singes };
}
function baseSalle(o = {}) { base(0xf4eef0, { env: 0.75, cle: 1.4, posCle: [2, 6, 6], hemi: 0.35, contre: 0.6, ...o }); return salleMealthy(); }
function regarder(p, cible) { const d = cible.clone().sub(p.g.position); p.g.rotation.y = Math.atan2(d.x, d.z); }
function tourneTete(p, cible, max = 1.2) { const wp = new THREE.Vector3(); p.tete.getWorldPosition(wp); const d = cible.clone().sub(wp); let a = Math.atan2(d.x, d.z) - p.g.rotation.y; while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; p.tete.rotation.y = Math.max(-max, Math.min(max, a)); }
function confettis(n) { const P = []; for (let i = 0; i < n; i++) { const c = box(0.03, 0.002, 0.018, [0xff3a8a, 0x22b3ad, 0xffd23a, 0x7cc444, 0xffffff][i % 5], { roughness: 0.5 }); c.castShadow = false; scene.add(c); P.push(c); } return (t, cx = 0, cz = 0) => P.forEach((c, i) => { const ph = (t * 0.35 + rnd(i)) % 1; c.position.set(cx + (rnd(i * 3) - 0.5) * 4, 3.2 - ph * 3.2, cz + (rnd(i * 7) - 0.5) * 3); c.rotation.set(t * 3 + i, t * 2 + i, 0); }); }
function etincelles(parent, n = 14) { const P = particules(parent, n, 0xfff2a0, 0.012, { emissif: 0xffd040 }); return (t, c, r = 0.35) => P.forEach((s, i) => { const a = t * 2.5 + (i / n) * Math.PI * 2; s.position.set(c.x + Math.cos(a) * r, c.y + Math.sin(t * 3 + i) * 0.12, c.z + Math.sin(a) * r); s.scale.setScalar(0.5 + Math.abs(Math.sin(t * 6 + i))); }); }

// ---------- l'appli de rencontre ----------
decors.appli = (o = {}) => {
  const D = o.duree ?? 3;
  base(0x170a1a, { env: 0.3, cle: 0.6, hemi: 0.1, contre: 0.4 });
  for (let i = 0; i < 7; i++) { const b = sphere(0.25 + rnd(i) * 0.3, 0x000000, { emissive: [0x8a2a6a, 0x2a6a8a, 0x6a2a8a][i % 3], emissiveIntensity: 1.2 }); at(b, (rnd(i * 3) - 0.5) * 6, (rnd(i * 5) - 0.5) * 8, -6 - rnd(i) * 3); scene.add(b); }
  const tel = new THREE.Group(); scene.add(tel);
  tel.add(rbox(0.92, 1.84, 0.09, 0.11, 0x101010, { roughness: 0.25, metalness: 0.7 }));
  const ec = ecranCanvas(0.84, 1.76, 540); at(ec.mesh, 0, 0, 0.047); tel.add(ec.mesh);
  const peau = mat(HEROS.peau, { roughness: 0.55 });
  for (let i = 0; i < 3; i++) tel.add(at(rot(capsule(0.055, 0.12, peau), 0, 0, Math.PI / 2), -0.48, -0.15 - i * 0.16, 0.0));
  tel.add(at(rot(capsule(0.07, 0.3, peau), 0, 0, -0.4), 0.55, -0.85, -0.05));
  const coeurs = jaillissement(tel, 26, V(0, 0.1, 0.2), D * 0.45, 1.2);
  const g = ec.g, W = ec.W, H = ec.H;
  return (t) => {
    const k = t / D;
    g.textAlign = 'left'; g.globalAlpha = 1;
    g.fillStyle = '#fff4f8'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#111'; g.font = POLICE(700, 20); g.fillText('12:04', 34, 34); g.fillText('📶 🔋', 430, 34);
    g.fillStyle = '#ff3a7a'; g.font = POLICE(900, 34); g.textAlign = 'center'; g.fillText('🔥 Matchy', 270, 90); g.textAlign = 'left';
    // la carte de Jade
    g.save(); g.fillStyle = '#fff'; g.shadowColor = 'rgba(0,0,0,0.2)'; g.shadowBlur = 20; rondRect(g, 30, 120, 480, 760, 30); g.fill(); g.restore();
    g.save(); rondRect(g, 30, 120, 480, 600, 30); g.clip();
    const f = g.createLinearGradient(0, 120, 0, 720); f.addColorStop(0, '#9fe6d6'); f.addColorStop(1, '#ffd6e6'); g.fillStyle = f; g.fillRect(30, 120, 480, 600);
    g.fillStyle = '#2a1a12'; g.beginPath(); g.ellipse(270, 400, 140, 190, 0, 0, 7); g.fill();
    g.fillStyle = '#b57a52'; g.fillRect(240, 470, 60, 80);
    g.fillStyle = '#7fd6c2'; g.beginPath(); g.ellipse(270, 700, 200, 150, 0, Math.PI, 0); g.fill();
    g.fillStyle = '#c48a62'; g.beginPath(); g.ellipse(270, 380, 100, 120, 0, 0, 7); g.fill();
    g.fillStyle = '#2a1a12'; g.beginPath(); g.ellipse(270, 290, 115, 55, 0, Math.PI, 0); g.fill();
    g.fillStyle = '#1a1a1a'; g.beginPath(); g.arc(232, 370, 10, 0, 7); g.arc(308, 370, 10, 0, 7); g.fill();
    g.strokeStyle = '#7a2a2a'; g.lineWidth = 6; g.beginPath(); g.arc(270, 420, 30, 0.2, Math.PI - 0.2); g.stroke();
    g.font = POLICE(400, 60); g.fillText('🥑', 400, 220);
    g.restore();
    g.fillStyle = '#111'; g.font = POLICE(900, 40); g.fillText('Inès, 24', 60, 780);
    g.fillStyle = '#555'; g.font = POLICE(600, 24); g.fillText('📍 Tamines', 60, 815);
    g.fillStyle = '#111'; g.font = POLICE(700, 26); g.fillText('« Je cherche un mec healthy 🥑 »', 60, 855);
    if (k > 0.42) {
      const s = Math.min(1, (k - 0.42) * 6);
      g.save(); g.fillStyle = `rgba(255,58,122,${0.85 * s})`; g.fillRect(0, 0, W, H);
      g.translate(270, 500); g.rotate(-0.12); g.scale(0.4 + s * 0.6, 0.4 + s * 0.6);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = POLICE(900, 72); g.fillText("C'EST UN", 0, -40); g.fillText('MATCH !', 0, 50); g.restore();
    }
    ec.tex.needsUpdate = true;
    coeurs(t);
    camera.position.set(0, -0.02, 3.2 - k * 0.2); camera.lookAt(0, 0, 0);
  };
};

// ---------- la façade du resto ----------  modes : arrive
decors.devanture = (o = {}) => {
  const D = o.duree ?? 3;
  base(0x9cc8ec, { env: 0.75, cle: 2.4, hemi: 0.3, posCle: [4, 7, 6] });
  rueNocturne({ jour: true });
  const brique = new THREE.MeshStandardMaterial({ map: texBriques, roughness: 0.85 });
  scene.add(at(box(7, 7, 0.3, brique), 0, 3.5, -1.9));
  scene.add(at(box(7, 0.7, 0.35, 0x8a3a2a, { roughness: 0.9 }), 0, 0.35, -1.85));
  for (const x of [-2.15, 2.15]) { scene.add(at(box(2.3, 1.9, 0.08, 0x3a3430, { roughness: 0.5 }), x, 1.75, -1.73)); const v = vitrineFruits(2.1, 1.7, x > 0 ? 3 : 7); at(v, x, 1.75, -1.68); scene.add(v); }
  scene.add(at(box(1.3, 2.5, 0.1, 0x3a3430), 0, 1.25, -1.74));
  scene.add(at(box(1.0, 2.2, 0.05, 0x14161a, { emissive: 0x3a5a3a, emissiveIntensity: 0.25 }), 0, 1.15, -1.72));
  scene.add(at(box(1.5, 0.12, 0.6, 0x9a9a9a), 0, 0.06, -1.45));
  scene.add(at(box(1.3, 0.12, 0.3, 0x5a5a5a), 0, 2.55, -1.6));
  const ens = enseigneMealthy(3.4, 1.5); at(ens, 0.3, 3.4, -1.7); ens.rotation.z = 0.06; scene.add(ens);
  for (const x of [-2, 2]) { scene.add(at(box(1.3, 1.3, 0.05, 0x7a90a8, { roughness: 0.1, metalness: 0.4 }), x, 5.0, -1.73)); for (let i = 0; i < 8; i++) scene.add(at(box(0.02, 0.5, 0.02, 0x111111), x - 0.6 + i * 0.17, 4.5, -1.6)); scene.add(at(box(1.4, 0.03, 0.03, 0x111111), x, 4.75, -1.6)); }
  const h = heros('normal'), j = jade(); scene.add(h.g, j.g);
  return (t) => {
    const k = t / D;
    vivant(h, t, 3, k > 0.2 && k < 0.7); vivant(j, t, 5);
    const x = -3.2 + k * 2.6;
    h.g.position.set(x, 0, -0.4); h.g.rotation.y = Math.PI / 2 - 0.3 * Math.min(1, k * 2); marche(h, t, 6, 0.45);
    j.g.position.set(x - 0.8, 0, -0.2); j.g.rotation.y = Math.PI / 2; marche(j, t + 0.4, 6, 0.4);
    expression(h, 'content'); expression(j, 'neutre'); j.tete.rotation.y = -0.4;
    orienter(h.armR, V(0.6, 0.6, 0.3)); orienter(h.armR.userData.coude, V(0.8, 0.5, -0.2), h.armR);
    camera.position.set(x * 0.4 + 0.3, 1.6, 7.6 - k * 0.6); camera.lookAt(x * 0.4, 2.0, -1.5);
  };
};

// ---------- jus de céleri ----------
decors.celeri = (o = {}) => {
  const D = o.duree ?? 3;
  base(0xdfe6dc, { env: 0.5, cle: 1.6, posCle: [3, 6, 5], hemi: 0.25, secousse: 0 });
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshStandardMaterial({ map: texture(texCarrelage('#ece6da', '#bfb6a6', 8), 512, [5, 5]), roughness: 0.35 })); sol.rotation.x = -Math.PI / 2; sol.receiveShadow = true; scene.add(sol);
  scene.add(at(box(14, 5, 0.2, 0xcfe0cf), 0, 2.5, -2.0));
  scene.add(at(box(2.6, 0.9, 0.6, 0x6e8fa8), 0, 0.45, -1.6)); scene.add(at(box(2.7, 0.05, 0.65, 0xeeeeee), 0, 0.92, -1.6));
  const mixeur = new THREE.Group(); mixeur.add(at(cyl(0.09, 0.1, 0.12, 0x222222), 0, 0.06, 0)); mixeur.add(at(cyl(0.09, 0.07, 0.28, 0x9adf6a, { transparent: true, opacity: 0.8, roughness: 0.1 }), 0, 0.26, 0)); at(mixeur, -0.7, 0.945, -1.6); scene.add(mixeur);
  for (let i = 0; i < 4; i++) scene.add(at(rot(cyl(0.015, 0.02, 0.4, 0x8acb4a), 0, 0, Math.PI / 2 + rnd(i) * 0.4), 0.5 + i * 0.05, 0.96, -1.5 + i * 0.04));
  const h = heros('normal'); scene.add(h.g); h.g.position.set(0, 0, -0.6);
  const verre = new THREE.Group(); verre.add(cyl(0.035, 0.03, 0.12, 0x7ccb3a, { transparent: true, opacity: 0.9, roughness: 0.1 })); h.armR.userData.main.add(at(verre, 0, -0.06, 0.04));
  const peauVerte = mat(0x9ad06a, { roughness: 0.55 });
  return (t) => {
    const k = t / D; vivant(h, t, 3);
    if (k < 0.4) { bouchee(h, Math.min(1, t / 0.6)); expression(h, 'ferme'); }
    else {
      h.tete.children[0].material = peauVerte; expression(h, 'horreur'); h.yeux.forEach((y) => (y.userData.ouverture = 1.5));
      orienter(h.armL, V(-0.4, 0.2, 0.8)); orienter(h.armL.userData.coude, V(0.6, 0.8, 0.2), h.armL);
      orienter(h.armR, V(0.5, -0.6, 0.4)); h.armR.userData.coude.quaternion.identity();
      mise.secousse = 0.03;
    }
    camera.position.set(0.4, 1.7, 1.6 - k * 0.3); camera.lookAt(0, 1.6, -0.6);
  };
};

// ---------- la salle de sport ----------  modes : entre | ecrase
decors.sport = (o = {}) => {
  const mode = o.mode ?? 'entre', D = o.duree ?? 3;
  base(0x1a1c22, { env: 0.3, cle: 1.2, hemi: 0.15, contre: 1.2, couleurContre: 0xff5040, secousse: mode === 'ecrase' ? 0.0 : 0 });
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), mat(0x222222, { roughness: 0.95 })); sol.rotation.x = -Math.PI / 2; sol.receiveShadow = true; scene.add(sol);
  scene.add(at(box(14, 4, 0.2, 0x3a3a40), 0, 2, -2.5));
  const miroir = at(box(5, 2, 0.05, 0x9ab0c0, { roughness: 0.02, metalness: 0.95 }), 0, 1.6, -2.38); scene.add(miroir);
  const slogan = panneauTexte('NO PAIN NO GAIN', 3, 0.4, '#3a3a40', '#ff5040'); at(slogan, 0, 3.1, -2.38); scene.add(slogan);
  for (let i = 0; i < 6; i++) scene.add(at(rot(cyl(0.18, 0.18, 0.05, 0x111111), Math.PI / 2, 0, 0), -2.6 + i * 0.12, 0.25, -2.0));
  scene.add(at(rbox(0.4, 0.12, 1.3, 0.03, 0x1a1a1a), 0, 0.45, 0));
  for (const z of [-0.5, 0.5]) scene.add(at(cyl(0.03, 0.03, 0.42, 0x888888), 0, 0.21, z));
  for (const s of [-1, 1]) scene.add(at(cyl(0.025, 0.025, 1.1, 0xaaaaaa, { metalness: 0.8 }), s * 0.55, 0.55, -0.45));
  const barre = new THREE.Group(); barre.add(rot(cyl(0.018, 0.018, 1.9, 0xcccccc, { metalness: 0.9, roughness: 0.2 }), 0, 0, Math.PI / 2));
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) barre.add(at(rot(cyl(0.22 - i * 0.03, 0.22 - i * 0.03, 0.05, [0xd02020, 0x2050c0, 0x111111][i]), 0, 0, Math.PI / 2), s * (0.7 + i * 0.06), 0, 0));
  scene.add(barre);
  const costaud = personnage({ haut: 0x111111, bas: 0x333333, cheveux: 0x111111, coiffure: 'chauve', peau: PEAUX[3], corpulence: 1.5 }); at(costaud.g, 1.8, 0, -1.2); costaud.g.rotation.y = -0.6; scene.add(costaud.g);
  const h = heros('normal'); h.g.traverse(() => {}); scene.add(h.g);
  const sueur = larmes(h, 5);
  return (t) => {
    const k = t / D;
    vivant(h, t, 3); vivant(costaud, t, 8, mode === 'ecrase' && k > 0.5);
    if (mode === 'entre') {
      barre.position.set(0, 1.05, -0.45);
      h.g.position.set(-0.3, 0, 1.2); h.g.rotation.y = 0.3; expression(h, 'blase');
      h.sourcils.forEach((s) => { s.rotation.z = Math.PI / 2 - s.userData.cote * 0.12 - s.userData.cote * 0.35; });
      orienter(h.armL, V(-0.3, 0.2, 0.6)); orienter(h.armL.userData.coude, V(0, 1, 0), h.armL);
      orienter(h.armR, V(0.3, 0.2, 0.6)); orienter(h.armR.userData.coude, V(0, 1, 0), h.armR);
      expression(costaud, 'neutre');
      camera.position.set(0.9, 1.7, 4.8 - k * 0.4); camera.lookAt(-0.2, 1.3, 0.6);
    } else {
      // allongé sur le banc : la barre descend et l'écrase
      h.g.rotation.set(-Math.PI / 2, 0, 0); h.g.position.set(0, 0.55, 0.95);
      const chute = Math.min(1, Math.max(0, (k - 0.35) / 0.15));
      const y = 1.05 - chute * 0.42;
      barre.position.set(0, y, -0.25);
      mise.secousse = chute > 0.95 && k < 0.6 ? 0.06 : 0;
      const pousse = 1 - chute;
      orienter(h.armL, V(-0.25, 0.1, 1)); orienter(h.armR, V(0.25, 0.1, 1));
      h.armL.userData.coude.quaternion.identity(); h.armR.userData.coude.quaternion.identity();
      h.legL.rotation.x = chute > 0.9 ? Math.sin(t * 25) * 0.5 : 0; h.legR.rotation.x = chute > 0.9 ? -Math.sin(t * 25) * 0.5 : 0;
      expression(h, chute > 0.9 ? 'cri' : 'horreur'); sueur(t, chute > 0.9);
      expression(costaud, 'content'); costaud.bouche.userData.forme = [2, 3];
      orienter(costaud.armR, V(0.2, -0.2, 1)); orienter(costaud.armR.userData.coude, V(-0.6, 0.4, 0.6), costaud.armR);
      camera.position.set(1.4, 1.8, 2.0); camera.lookAt(0, 0.7, -0.1);
      void pousse;
    }
  };
};

// ---------- la salle de Mealthy ----------
// modes : comptoir | compose | gouter | larmes | regard | question | cuisinier | numero | derriere | avocat | client | police | sauvetage | applaudit | mariage | temoin | twist | fin
decors.mealthy = (o = {}) => {
  const mode = o.mode ?? 'gouter', D = o.duree ?? 3;
  const proche = ['amour', 'bisou', 'gouter', 'larmes', 'twist', 'fin', 'avocat', 'temoin', 'degoute', 'goute_h', 'erreur', 'dessert'].includes(mode);
  const { singes } = baseSalle({ flou: proche ? { focus: 1.4, ouverture: 0.0025 } : null, secousse: mode === 'avocat' ? 0 : 0 });
  const h = heros('normal'), j = jade(), c = chef(mode === 'dessert' || (mode === 'cuisinier' && o.tablier));
  scene.add(h.g, j.g, c.g);
  const T = TABLE;
  const assisH = () => { asseoir(h, true); h.g.position.set(T.x - 0.9, -0.42, T.z); h.g.rotation.y = Math.PI / 2; };
  const assisJ = () => { asseoir(j, true); j.g.position.set(T.x + 0.9, -0.42, T.z); j.g.rotation.y = -Math.PI / 2; };
  const bowlH = bowl({ rate: false }), bowlJ = bowl();
  at(bowlH.g, T.x - 0.25, 0.773, T.z); at(bowlJ.g, T.x + 0.25, 0.773, T.z); scene.add(bowlH.g, bowlJ.g);
  const bJ = baguettes(j), bH = baguettes(h);
  c.g.position.set(1.75, 0, -2.75); c.g.rotation.y = 0;
  const posChef = V(1.75, 1.6, -2.7);
  const sparkle = etincelles(scene, 16);
  const sueurH = larmes(h, 5), pleursJ = larmes(j, 10);
  let extra = {};
  if (mode === 'amour' || mode === 'bisou') { const b = bowl(); c.armR.userData.main.add(at(rot(b.g, -1.2, 0, 0), 0, -0.06, 0.08)); extra.bc = b.g; }

  if (mode === 'comptoir' || mode === 'compose' || mode === 'sauvetage' || mode === 'derriere' || mode === 'avocat') {
    scene.remove(bowlH.g); scene.remove(bowlJ.g);
  }
  if (mode === 'compose' || mode === 'sauvetage') { if (mode === 'compose') vitreComptoir.visible = false; const b = bowl(); at(b.g, 1.75, 1.1, -2.2); scene.add(b.g); extra.b = b; }
  if (mode === 'derriere') { tablier(h); }
  if (mode === 'avocat') {
    tablier(h);
    scene.add(at(rbox(0.45, 0.03, 0.3, 0.01, 0xe8d0a8), 1.6, 1.115, -2.15));
    const av = new THREE.Group(); av.add(sc(sphere(0.07, 0x3a5a1a, { roughness: 0.6 }), 1, 1.3, 1)); at(av, 1.6, 1.21, -2.15); scene.add(av); extra.av = av;
    const cout = new THREE.Group(); cout.add(at(box(0.02, 0.025, 0.11, 0x2a2a2a), 0, 0, -0.06)); cout.add(at(box(0.004, 0.04, 0.2, 0xdddddd, { metalness: 0.9, roughness: 0.15 }), 0, -0.005, 0.1));
    h.armR.userData.main.add(at(rot(cout, -0.3, 0, 0), 0, -0.04, 0.02)); extra.cout = cout;
  }
  if (mode === 'client' || mode === 'police') {
    scene.remove(bowlJ.g); const br = bowl({ rate: true }); at(br.g, T.x + 0.25, 0.773, T.z); scene.add(br.g);
    scene.remove(bowlH.g);
    extra.fumee = particules(scene, 18, 0x6a8a3a, 0.04, { opacite: 0.5 });
    const client = mode === 'client' ? personnage({ haut: 0xe0a030, bas: 0x3a3a5a, cheveux: 0x8a6a3a, peau: PEAUX[1] }) : personnage({ haut: 0x1e2a4a, bas: 0x1e2a4a, cheveux: 0x222222, peau: PEAUX[2], corpulence: 1.1 });
    if (mode === 'police') { const k2 = new THREE.Group(); k2.add(at(cyl(0.2, 0.2, 0.1, 0x1e2a4a), 0, 0.12, 0)); k2.add(at(rot(sc(cyl(0.15, 0.15, 0.015, 0x111111), 1, 1, 0.55), 0.2, 0, 0), 0, 0.07, 0.15)); k2.add(at(box(0.08, 0.05, 0.01, 0xffd040, { metalness: 0.8 }), 0, 0.13, 0.2)); at(k2, 0, 0.13, 0); client.tete.add(k2);
      const radio = rbox(0.05, 0.1, 0.03, 0.01, 0x111111); client.armL.userData.main.add(at(radio, 0, -0.05, 0.03));
      const flic2 = personnage({ haut: 0x1e2a4a, bas: 0x1e2a4a, cheveux: 0x8a6a3a, peau: PEAUX[0] }); at(flic2.g, T.x + 1.4, 0, T.z - 0.9); flic2.g.rotation.y = -0.8; scene.add(flic2.g); extra.flic2 = flic2; }
    asseoir(client, true); client.g.position.set(T.x + 0.9, -0.42, T.z); client.g.rotation.y = -Math.PI / 2; scene.add(client.g); baguettes(client); extra.client = client;
    j.g.visible = false;
    h.g.position.set(1.0, 0, -1.6); tablier(h); h.g.rotation.y = -0.9;
  }
  if (mode === 'applaudit' || mode === 'mariage') {
    extra.foule = [];
    for (let i = 0; i < 7; i++) { const p = personnage({ haut: [0xe0a030, 0x3a6ad0, 0xd03a5a, 0x6ad09a, 0xf0f0f0, 0x8a4ad0, 0x2a2a2a][i], bas: [0x2a3550, 0x333333][i % 2], cheveux: [0x222222, 0x8a6a3a, 0xcccccc, 0x5a3420][i % 4], peau: PEAUX[i % 5], coiffure: i % 3 === 1 ? 'long' : 'court', corpulence: 0.9 + rnd(i) * 0.3 }); scene.add(p.g); extra.foule.push(p); }
    extra.confettis = confettis(80);
    scene.remove(bowlH.g); scene.remove(bowlJ.g);
  }
  if (mode === 'mariage' || mode === 'temoin') {
    const voile = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.6, 24, 1, true), mat(0xffffff, { transparent: true, opacity: 0.6, side: THREE.DoubleSide, roughness: 0.3 }));
    at(voile, 0, -0.1, -0.06); j.tete.add(voile);
    j.torse.children[0].material = mat(0xffffff, { roughness: 0.6 });
    j.g.traverse((m) => { if (m.isMesh && m.material === mat(0xf4f1ea, { roughness: 0.9 })) m.material = mat(0xffffff, { roughness: 0.9 }); });
    const arche = new THREE.Group(); for (let i = 0; i <= 16; i++) { const a = Math.PI * i / 16; const f = sphere(0.18, i % 3 ? 0x2f7a3a : 0xff8fb8, { roughness: 0.9 }); at(f, Math.cos(a) * 1.0, Math.sin(a) * 1.9, 0); arche.add(f); } at(arche, 0.4, 0.2, -1.6); scene.add(arche);
    extra.coeurs = []; for (let i = 0; i < 12; i++) { const hh = coeur3D(0.06); scene.add(hh); extra.coeurs.push(hh); }
    scene.remove(bowlH.g); scene.remove(bowlJ.g);
    const ticket = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 1.2), new THREE.MeshStandardMaterial({ map: texture((g, s) => { g.fillStyle = '#fff'; g.fillRect(0, 0, s, s); g.fillStyle = '#333'; g.font = '700 14px monospace'; for (let i = 0; i < 30; i++) g.fillText(`BOWL ........ 13,50`, 6, 16 + i * 17); }, 256, [1, 1]), side: THREE.DoubleSide, roughness: 0.8 }));
    ticket.castShadow = false; extra.ticket = ticket; h.armR.userData.main.add(at(ticket, 0, -0.62, 0.05));
  }
  if (['twist', 'fin', 'boum', 'rivaux', 'serviette', 'coeur', 'dixieme', 'cuisinier', 'dessert', 'bilan', 'amour', 'bisou'].includes(mode)) { joues(h); }
  if (['dixieme', 'bilan', 'coeur'].includes(mode)) { extra.pile = []; for (let i = 0; i < 10; i++) { const b = bowl(); b.parts.forEach((p) => (p.visible = false)); b.g.position.set(T.x - 0.3, 0.773 + i * 0.05, T.z - 0.15); b.g.visible = false; scene.add(b.g); extra.pile.push(b.g); } }
  if (mode === 'serviette') { const sv = box(0.16, 0.003, 0.16, 0xffffff, { roughness: 0.9 }); j.armR.userData.main.add(at(sv, 0, -0.05, 0.06)); const bil = box(0.14, 0.003, 0.07, 0x8ac06a, { roughness: 0.8 }); h.armR.userData.main.add(at(bil, 0, -0.05, 0.06)); }
  if (mode === 'rivaux') { extra.eclairs = []; for (let i = 0; i < 6; i++) { const e = box(0.02, 0.02, 0.1, 0xfff060, { emissive: 0xffe040, emissiveIntensity: 4 }); e.castShadow = false; scene.add(e); extra.eclairs.push(e); } }
  if (['boum', 'rivaux', 'coeur'].includes(mode)) { extra.c4 = []; for (let i = 0; i < 8; i++) { const hh = coeur3D(0.04); scene.add(hh); extra.c4.push(hh); } }

  return (t) => {
    const k = t / D;
    vivant(h, t, 3); vivant(j, t, 5); vivant(c, t, 9);
    singes.forEach((s, i) => { s.g.rotation.z = Math.sin(t * 1.2 + i) * 0.06; });
    if (['gouter', 'larmes', 'regard', 'question', 'cuisinier', 'numero', 'twist', 'fin', 'degoute', 'goute_h', 'erreur', 'boum', 'rivaux', 'serviette', 'coeur', 'dixieme', 'dessert', 'bilan', 'amour', 'bisou'].includes(mode)) { assisH(); if (!['question', 'numero', 'bilan'].includes(mode)) assisJ(); }

    if (mode === 'comptoir') {
      h.g.position.set(1.4, 0, -1.3); h.g.rotation.y = 0.2 + Math.PI; j.g.position.set(2.2, 0, -1.1); j.g.rotation.y = Math.PI - 0.4;
      vivant(h, t, 3, k > 0.05 && k < 0.45);
      expression(h, 'content'); expression(j, k > 0.5 ? 'blase' : 'neutre'); j.tete.rotation.y = -0.6;
      orienter(h.armR, V(0.5, 0.3, 0.6)); orienter(h.armR.userData.coude, V(0.2, 0.9, 0.4), h.armR);
      expression(c, k > 0.5 ? 'blase' : 'neutre');
      orienter(c.armL, V(-0.2, -0.6, 0.6)); orienter(c.armR, V(0.2, -0.6, 0.6));
      camera.position.set(3.2, 1.75, 0.8 - k * 0.3); camera.lookAt(1.6, 1.45, -2.0);
    } else if (mode === 'compose') {
      const b = extra.b;
      b.parts.forEach((p, i) => { const t0 = D * (0.04 + i * 0.13), d = t - t0; p.visible = d > 0; if (d > 0) { const l = Math.min(1, d / 0.18); p.position.y = (i === 0 ? 0.04 : 0) + (1 - l) * 0.25 + (l >= 1 ? Math.max(0, Math.sin((d - 0.18) * 20) * 0.01 * Math.exp(-(d - 0.18) * 8)) : 0); p.scale.setScalar(i === 0 ? 1 : 0.6 + l * 0.4); } });
      c.g.position.set(1.75, 0, -2.75); expression(c, 'content');
      orienter(c.armR, V(0.1, -0.2, 1)); orienter(c.armR.userData.coude, V(-0.2, 0.2, 1), c.armR);
      c.armR.userData.coude.rotateX(Math.sin(t * 18) * 0.2);
      camera.position.set(1.75 + Math.sin(t * 0.4) * 0.05, 1.5, -1.9); camera.lookAt(1.75, 1.12, -2.2);
    } else if (mode === 'gouter') {
      const l = Math.min(1, t / 0.8);
      bouchee(j, l); expression(j, l > 0.9 ? 'ferme' : 'neutre');
      vivant(j, t, 5, l > 0.9); expression(h, 'content');
      camera.position.set(T.x + 0.2, 1.5, T.z + 1.5); camera.lookAt(T.x + 0.85, 1.4, T.z);
      if (bokeh) bokeh.uniforms.focus.value = 1.5;
    } else if (mode === 'larmes') {
      orienter(j.armR, V(0.2, -0.6, 0.8)); orienter(j.armR.userData.coude, V(0, -0.3, 1), j.armR);
      expression(j, 'triste'); j.bouche.userData.forme = [1.1, 1.8]; pleursJ(t, false);
      j.yeux.forEach((y) => (y.userData.ouverture = 0.9));
      expression(h, 'horreur');
      camera.position.set(T.x + 0.0, 1.55, T.z + 0.55); camera.lookAt(T.x + 0.9, 1.45, T.z);
      if (bokeh) bokeh.uniforms.focus.value = 0.8;
    } else if (mode === 'regard') {
      expression(j, 'neutre');
      if (k < 0.45) { j.tete.rotation.y = 0; } else { tourneTete(j, posChef, 1.4); }
      expression(h, k > 0.45 ? 'horreur' : 'content');
      c.g.position.set(1.75, 0, -2.75); expression(c, 'neutre');
      camera.position.set(T.x - 1.55, 1.7, T.z + 0.45); camera.lookAt(T.x + 0.9, 1.4, T.z - 0.3);
    } else if (mode === 'question') {
      j.g.position.set(T.x + 0.9, 0, T.z); regarder(j, V(1.75, 0, -2.75));
      vivant(j, t, 5, k < 0.6); expression(j, 'horreur'); j.bouche.userData.forme = [1.3, 2.5];
      orienter(j.armR, V(0.2, 0.25, 1)); j.armR.userData.coude.quaternion.identity();
      expression(h, 'blase'); tourneTete(h, V(1.75, 1.6, -2.75), 1.2);
      camera.position.set(T.x + 0.2, 1.55, T.z + 2.4); camera.lookAt(T.x + 0.9, 1.4, T.z - 0.6);
    } else if (mode === 'cuisinier') {
      const z = -2.75 + k * 1.8, x = 1.75 - k * 0.9;
      c.g.position.set(x, 0, z); c.g.rotation.y = -0.4; marche(c, t * 0.35, 5, 0.4);
      expression(c, 'content'); c.yeux.forEach((y) => (y.userData.ouverture = 0.6));
      j.g.rotation.y = -Math.PI / 2 - 1.6 * Math.min(1, k * 2); expression(j, 'content'); j.joues.forEach((jj) => (jj.material.opacity = Math.min(0.85, k)));
      tourneTete(h, c.g.position.clone().setY(1.6)); expression(h, o.tablier ? 'content' : 'blase'); if (o.tablier) { h.joues.forEach((jj) => (jj.material.opacity = 0.8)); c.yeux.forEach((y) => (y.userData.ouverture = 0.75)); }
      singes.forEach((s, i) => { s.g.rotation.y = s.g.rotation.y * 0.8 + Math.atan2(x - s.g.position.x, z - s.g.position.z) * 0.2 * Math.min(1, k * 3); });
      sparkle(t, V(x, 1.9, z), 0.45);
      camera.position.set(x + 0.25, 1.0, z + 2.0); camera.lookAt(x, 1.7, z);
    } else if (mode === 'numero') {
      c.g.position.set(T.x + 1.2, 0, T.z - 0.8); regarder(c, V(T.x + 0.6, 0, T.z)); expression(c, 'content');
      j.g.position.set(T.x + 0.7, 0, T.z - 0.1); regarder(j, c.g.position); expression(j, 'content'); j.joues.forEach((jj) => (jj.material.opacity = 0.85));
      orienter(j.armR, V(0.1, 0.1, 1)); j.armR.userData.coude.quaternion.identity();
      bouchee(h, 0.55); expression(h, 'blase'); tourneTete(h, j.g.position.clone().setY(1.6));
      if (!extra.c3) { extra.c3 = []; for (let i = 0; i < 10; i++) { const hh = coeur3D(0.05); scene.add(hh); extra.c3.push(hh); } }
      extra.c3.forEach((hh, i) => { const ph = (t * 0.5 + i / 10) % 1; hh.position.set(T.x + 0.95 + Math.sin(i * 2.3 + t) * 0.3, 1.5 + ph * 1.2, T.z - 0.45 + Math.cos(i) * 0.2); hh.scale.setScalar(0.05 * Math.sin(ph * Math.PI)); hh.rotation.y = t * 2 + i; });
      camera.position.set(T.x - 1.6, 1.75, T.z + 0.9); camera.lookAt(T.x + 0.9, 1.4, T.z - 0.5);
    } else if (mode === 'derriere') {
      c.g.visible = false;
      h.g.position.set(1.75 - 1.2 + k * 1.2, 0, -2.7); h.g.rotation.y = Math.PI / 2 * (1 - Math.min(1, k * 1.5)); marche(h, t, k < 0.66 ? 6 : 0, 0.4);
      expression(h, 'content');
      camera.position.set(1.6, 1.6, 0.6); camera.lookAt(1.6, 1.4, -2.4);
    } else if (mode === 'avocat') {
      c.g.visible = false;
      h.g.position.set(1.6, 0, -2.65); expression(h, k > 0.45 ? 'cri' : 'blase');
      const coupe = k < 0.4 ? Math.max(0, Math.sin(t * 12)) : 0;
      orienter(h.armR, V(0.15, -0.3, 0.9)); orienter(h.armR.userData.coude, V(-0.1, -0.3 - coupe * 0.6, 1), h.armR);
      const av = extra.av;
      if (k > 0.4) { const d = t - 0.4 * D; av.position.set(1.6 + d * 0.6, 1.21 + d * 2.2 - d * d * 3, -2.15 + d * 0.8); av.rotation.x = d * 8;
        extra.cout.parent && extra.cout.parent.remove(extra.cout); if (!extra.cv) { extra.cv = extra.cout; scene.add(extra.cv); } extra.cv.position.set(1.7 + d * 1.5, 1.4 + d * 2.0, -2.1); extra.cv.rotation.set(d * 15, d * 6, 0);
        mise.secousse = d < 0.4 ? 0.04 : 0;
        orienter(h.armR, V(0.4, 0.8, 0.4)); orienter(h.armL, V(-0.4, 0.8, 0.4)); h.armR.userData.coude.quaternion.identity(); }
      camera.position.set(1.95, 1.5, -1.2); camera.lookAt(1.6, 1.3, -2.3);
      if (bokeh) bokeh.uniforms.focus.value = 1.1;
    } else if (mode === 'client' || mode === 'police') {
      const cl = extra.client;
      const l = Math.min(1, t / 0.6);
      bouchee(cl, k < 0.35 ? l : 0.2); vivant(cl, t, 7, k > 0.45);
      expression(cl, k > 0.3 ? 'horreur' : 'neutre'); if (k > 0.3) cl.bouche.userData.forme = [1.4, 3];
      if (k > 0.45) { orienter(cl.armL, V(-0.6, 0.6, 0.3)); orienter(cl.armL.userData.coude, V(0.4, 1, 0.2), cl.armL); }
      extra.fumee.forEach((f, i) => { const ph = (t * 0.4 + i / 18) % 1; f.position.set(T.x + 0.25 + Math.sin(i * 3 + t) * 0.08 * (1 + ph * 3), 0.85 + ph * 1.2, T.z + Math.cos(i * 5) * 0.08); f.scale.setScalar(0.5 + ph * 2); });
      expression(h, 'content'); orienter(h.armR, V(0.4, 0.6, 0.4)); h.armR.userData.coude.quaternion.identity();
      if (extra.flic2) { vivant(extra.flic2, t, 22); expression(extra.flic2, 'horreur'); }
      c.g.visible = false;
      camera.position.set(T.x + 0.6, 1.5, T.z + 2.2); camera.lookAt(T.x + 0.8, 1.2, T.z - 0.4);
    } else if (mode === 'sauvetage') {
      const b = extra.b;
      b.parts.forEach((p, i) => { const t0 = D * (0.15 + i * 0.07), d = t - t0; p.visible = d > 0; if (d > 0) { const l = Math.min(1, d / 0.1); p.position.y = (i === 0 ? 0.04 : 0) + (1 - l) * 0.3; } });
      expression(c, 'content'); c.sourcils.forEach((s) => { s.rotation.z = Math.PI / 2 - s.userData.cote * 0.12 - s.userData.cote * 0.35; });
      const f = t * 40;
      orienter(c.armR, V(0.3 + Math.sin(f) * 0.3, -0.1, 0.9)); orienter(c.armL, V(-0.3 + Math.cos(f) * 0.3, -0.1, 0.9));
      c.armR.userData.coude.quaternion.identity(); c.armL.userData.coude.quaternion.identity();
      sparkle(t, V(1.75, 1.3, -2.2), 0.35);
      h.g.position.set(0.9, 0, -0.9); h.g.rotation.y = Math.PI - 0.6; expression(h, 'horreur');
      j.g.position.set(2.5, 0, -0.9); j.g.rotation.y = Math.PI + 0.5; expression(j, 'content'); j.joues.forEach((jj) => (jj.material.opacity = 0.8));
      camera.position.set(1.75 + Math.sin(t) * 0.3, 1.7, -0.3 - k * 0.4); camera.lookAt(1.75, 1.5, -2.5);
    } else if (mode === 'applaudit') {
      c.g.position.set(0.5, 0, -1.4); expression(c, 'content'); orienter(c.armR, V(0.3, 1, 0.2)); orienter(c.armL, V(-0.3, 1, 0.2)); c.armR.userData.coude.quaternion.identity(); c.armL.userData.coude.quaternion.identity();
      j.g.position.set(1.2, 0, -1.2); regarder(j, c.g.position); expression(j, 'content'); j.joues.forEach((jj) => (jj.material.opacity = 0.85));
      h.g.position.set(-0.5, 0, 0.6); expression(h, 'blase'); regarder(h, V(0.5, 0, -1.4));
      extra.foule.forEach((p, i) => { const a = -0.9 + i * 0.3; p.g.position.set(0.5 + Math.sin(a) * 2.2, 0, -1.4 + Math.cos(a) * 2.0); regarder(p, c.g.position); vivant(p, t, 30 + i); expression(p, 'content');
        const cl = Math.abs(Math.sin(t * 9 + i)); orienter(p.armR, V(0.1, 0.1, 1)); orienter(p.armL, V(-0.1, 0.1, 1)); orienter(p.armR.userData.coude, V(-0.6 * cl, 0.3, 0.6), p.armR); orienter(p.armL.userData.coude, V(0.6 * cl, 0.3, 0.6), p.armL); });
      singes.forEach((s, i) => { s.tete.rotation.x = 0.4; s.tete.scale.y = 1 + Math.sin(t * 8 + i) * 0.04; });
      if (!extra.pl) { extra.pl = singes.map((s) => { const L = particules(s.tete, 6, 0x8fd2ff, 0.012, { opacite: 0.85 }); return L; }); }
      extra.pl.forEach((L) => L.forEach((g, i) => { const ph = (t + i / 6) % 1; g.position.set((i % 2 ? 1 : -1) * 0.035, 0.02 - ph * 0.25, 0.09); }));
      extra.confettis(t, 0.5, -0.6);
      camera.position.set(-1.6 + k * 0.4, 1.6, 2.8); camera.lookAt(0.4, 1.6, -1.2);
    } else if (mode === 'mariage') {
      c.g.position.set(0.15, 0, -1.4); c.g.rotation.y = 0.25; expression(c, 'content');
      j.g.position.set(0.7, 0, -1.4); j.g.rotation.y = -0.25; expression(j, 'content'); j.joues.forEach((jj) => (jj.material.opacity = 0.85));
      orienter(j.armL, V(-0.6, -0.4, 0.3)); orienter(c.armR, V(0.5, -0.5, 0.3));
      h.g.position.set(-0.8, 0, -1.1); h.g.rotation.y = 0.5; expression(h, 'blase');
      extra.foule.forEach((p, i) => { p.g.position.set(-1.5 + (i % 4) * 0.9, 0, 0.6 + Math.floor(i / 4) * 0.8); p.g.rotation.y = Math.PI; vivant(p, t, 30 + i); });
      extra.coeurs.forEach((hh, i) => { const ph = (t * 0.4 + i / 12) % 1; hh.position.set(0.4 + Math.sin(i * 2.3 + t) * 0.7, 1.2 + ph * 1.8, -1.5); hh.rotation.y = t * 2 + i; hh.scale.setScalar(0.07 * Math.sin(ph * Math.PI)); });
      extra.confettis(t, 0.4, -1.0);
      extra.ticket.visible = false;
      camera.position.set(0.1 + Math.sin(t * 0.5) * 0.2, 1.65, 2.4 - k * 0.4); camera.lookAt(0.2, 1.4, -1.4);
    } else if (mode === 'temoin') {
      c.g.position.set(0.15, 0, -1.4); c.g.rotation.y = 0.25; j.g.position.set(0.7, 0, -1.4); j.g.rotation.y = -0.25; expression(j, 'content'); expression(c, 'content');
      h.g.position.set(-0.6, 0, -0.6); h.g.rotation.y = 0.4; expression(h, 'triste'); sueurH(t);
      orienter(h.armR, V(0.3, -0.1, 0.9)); orienter(h.armR.userData.coude, V(0, 0.3, 1), h.armR);
      extra.ticket.scale.y = Math.min(1, 0.2 + k * 1.2); extra.ticket.position.y = -0.62 * extra.ticket.scale.y;
      extra.coeurs.forEach((hh) => (hh.visible = false));
      camera.position.set(-0.25, 1.6, 0.6); camera.lookAt(-0.6, 1.35, -0.6);
      if (bokeh) bokeh.uniforms.focus.value = 1.25;

    } else if (mode === 'degoute') {
      expression(h, 'blase'); h.sourcils.forEach((s) => { s.rotation.z = Math.PI / 2 - s.userData.cote * 0.12 + s.userData.cote * 0.3; });
      j.g.rotation.y = -Math.PI / 2 - 1.2; expression(j, 'content'); j.joues.forEach((jj) => (jj.material.opacity = 0.85));
      if (k > 0.5) { tourneTete(h, V(T.x - 0.25, 0.8, T.z), 1.2); h.tete.rotation.x = 0.35; expression(h, 'horreur'); h.bouche.userData.forme = [1, 2]; }
      sparkle(t, V(T.x - 0.25, 0.9, T.z), 0.18);
      camera.position.set(T.x + 0.05, 1.65, T.z + 0.6); camera.lookAt(T.x - 0.85, 1.35, T.z);
      if (bokeh) bokeh.uniforms.focus.value = 0.85;
    } else if (mode === 'goute_h') {
      const l = Math.min(1, t / 0.8); bouchee(h, l); expression(h, l > 0.9 ? 'ferme' : 'neutre'); vivant(h, t, 3, l > 0.9);
      j.g.rotation.y = -Math.PI / 2 - 1.2; expression(j, 'content');
      camera.position.set(T.x + 0.0, 1.55, T.z + 0.55); camera.lookAt(T.x - 0.9, 1.45, T.z);
      if (bokeh) bokeh.uniforms.focus.value = 0.8;
    } else if (mode === 'erreur') {
      expression(h, 'horreur'); h.yeux.forEach((y) => (y.userData.ouverture = 1.6)); h.bouche.userData.forme = [1, 1.5];
      mise.secousse = k < 0.5 ? 0.025 : 0;
      camera.position.set(T.x - 0.05, 1.5, T.z + 0.12 - k * 0.05); camera.lookAt(T.x - 0.9, 1.5, T.z);
      if (bokeh) bokeh.uniforms.focus.value = 0.85;
    } else if (mode === 'boum' || mode === 'twist') {
      j.g.visible = mode === 'boum';
      if (mode === 'boum') { j.g.rotation.y = -Math.PI / 2 - 1.2; expression(j, 'content'); }
      c.g.position.set(1.75, 0, -2.75); expression(c, 'content');
      tourneTete(h, posChef, 1.3); expression(h, 'content'); h.joues.forEach((jj) => (jj.material.opacity = Math.min(0.9, k * 2))); h.yeux.forEach((y) => (y.userData.ouverture = 0.75));
      const bat = 1 + Math.max(0, Math.sin(t * 9)) * 0.06; h.torse.scale.set(bat, bat, bat);
      if (extra.c4) extra.c4.forEach((hh, i) => { const ph = (t * 0.6 + i / 8) % 1; hh.position.set(T.x - 0.9 + Math.sin(i * 2 + t) * 0.25, 1.6 + ph * 0.8, T.z + Math.cos(i) * 0.2); hh.scale.setScalar(0.05 * Math.sin(ph * Math.PI)); hh.rotation.y = t * 2 + i; });
      camera.position.set(T.x - 0.25, 1.55, T.z - 0.5); camera.lookAt(T.x - 0.9, 1.5, T.z);
      if (bokeh) bokeh.uniforms.focus.value = 0.85;
    } else if (mode === 'rivaux') {
      expression(h, 'blase'); expression(j, 'blase');
      for (const p of [h, j]) p.sourcils.forEach((s) => { s.position.y = 0.085; s.rotation.z = Math.PI / 2 - s.userData.cote * 0.12 - s.userData.cote * 0.5; });
      h.torse.rotation.x = 0.15; j.torse.rotation.x = 0.15;
      extra.eclairs.forEach((e, i) => { e.position.set(T.x + (i - 2.5) * 0.12, 1.5 + Math.sin(t * 30 + i * 2) * 0.05, T.z); e.rotation.set(0, Math.PI / 2, Math.sin(t * 40 + i) * 1.2); e.visible = Math.floor(t * 15 + i) % 2 === 0; });
      extra.c4.forEach((hh) => (hh.visible = false));
      grandAngle(); camera.position.set(T.x + 0.1, 1.9, T.z + 3.4 - k * 0.3); camera.lookAt(T.x, 1.25, T.z);
    } else if (mode === 'serviette') {
      orienter(j.armR, V(0.2, -0.3, 1)); j.armR.userData.coude.quaternion.identity();
      orienter(h.armR, V(-0.2, -0.3, 1)); h.armR.userData.coude.quaternion.identity();
      j.g.rotation.y = -Math.PI / 2 - 0.9; h.g.rotation.y = Math.PI / 2 + 0.6;
      expression(j, 'content'); expression(h, 'content'); j.joues.forEach((jj) => (jj.material.opacity = 0.8));
      c.g.position.set(0.6, 0, -0.6); c.g.rotation.y = -1.0; expression(c, 'neutre');
      grandAngle(); camera.position.set(T.x + 0.4, 1.9, T.z + 3.4); camera.lookAt(T.x + 0.4, 1.2, T.z - 0.3);
    } else if (mode === 'coeur') {
      orienter(j.armR, V(0.15, 0.8, 0.5)); orienter(j.armL, V(-0.15, 0.8, 0.5)); orienter(j.armR.userData.coude, V(-0.6, 0.6, 0.3), j.armR); orienter(j.armL.userData.coude, V(0.6, 0.6, 0.3), j.armL);
      j.g.rotation.y = -Math.PI / 2 - 0.9; expression(j, 'content');
      const n = Math.min(10, 1 + Math.floor(k * 4)); extra.pile.forEach((b, i) => (b.visible = i < n));
      bouchee(h, Math.abs(Math.sin(t * 6))); expression(h, 'ferme');
      extra.c4.forEach((hh, i) => { const ph = (t * 0.6 + i / 8) % 1; hh.position.set(T.x + 0.6 + Math.sin(i * 2 + t) * 0.2, 1.7 + ph * 0.8, T.z - 0.3); hh.scale.setScalar(0.05 * Math.sin(ph * Math.PI)); hh.rotation.y = t * 2 + i; });
      grandAngle(); camera.position.set(T.x + 0.1, 1.9, T.z + 3.4 - k * 0.3); camera.lookAt(T.x, 1.25, T.z);
    } else if (mode === 'dixieme' || mode === 'bilan') {
      extra.pile.forEach((b) => (b.visible = true));
      if (mode === 'dixieme') {
        h.g.rotation.z = Math.sin(t * 2) * 0.12; expression(h, 'ferme'); h.bouche.userData.forme = [1.6, 1.2]; h.joues.forEach((jj) => (jj.material.opacity = 0.6));
        j.g.rotation.y = -Math.PI / 2 - 0.9; expression(j, 'blase');
        sparkle(t, V(T.x - 0.9, 2.0, T.z), 0.3);
        camera.position.set(T.x + 0.3, 1.75, T.z + 1.3 - k * 0.2); camera.lookAt(T.x - 0.7, 1.3, T.z);
      } else {
        j.g.visible = false; c.g.visible = false; expression(h, 'triste'); h.tete.rotation.x = 0.2;
        h.joues.forEach((jj) => (jj.material.opacity = 0));
        camera.position.set(T.x + 1.4, 2.4, T.z + 3.2 - k * 0.4); camera.lookAt(T.x - 0.5, 1.0, T.z);
      }
    } else if (mode === 'dessert') {
      c.g.position.set(T.x + 0.2, 0, T.z - 0.9); c.g.rotation.y = 0;
      expression(c, 'content'); c.yeux[1].userData.ouverture = k > 0.4 && k < 0.7 ? 0.08 : 0.7; c.yeux[0].userData.ouverture = 0.7;
      c.sourcils.forEach((s) => { s.position.y = 0.11; });
      vivant(c, t, 9, k > 0.1 && k < 0.6); c.yeux[1].scale.y = c.yeux[1].userData.ouverture;
      orienter(c.armL, V(-0.3, 0.9, -0.1)); orienter(c.armL.userData.coude, V(0.6, 0.6, -0.4), c.armL);
      orienter(c.armR, V(0.6, -0.4, 0.3));
      c.torse.rotation.z = Math.sin(t * 2) * 0.05; c.g.rotation.y = Math.sin(t * 1.5) * 0.15;
      expression(h, 'horreur'); expression(j, 'horreur'); h.joues.forEach((jj) => (jj.material.opacity = 0.9)); j.joues.forEach((jj) => (jj.material.opacity = 0.9));
      if (!extra.c5) { extra.c5 = []; for (let i = 0; i < 10; i++) { const hh = coeur3D(0.05); scene.add(hh); extra.c5.push(hh); } }
      extra.c5.forEach((hh, i) => { const ph = (t * 0.5 + i / 10) % 1; hh.position.set(T.x + 0.2 + Math.sin(i * 2.3 + t) * 0.6, 1.0 + ph * 1.6, T.z - 0.7); hh.scale.setScalar(0.06 * Math.sin(ph * Math.PI)); hh.rotation.y = t * 2 + i; });
      camera.position.set(T.x + 0.2, 1.75, T.z + 1.3 - k * 0.15); camera.lookAt(T.x + 0.2, 1.6, T.z - 0.9);
      if (bokeh) bokeh.uniforms.focus.value = 2.1;
    } else if (mode === 'amour' || mode === 'bisou') {
      c.g.position.set(T.x + 0.2, 0, T.z - 0.9);
      expression(h, 'horreur'); expression(j, 'horreur'); h.joues.forEach((jj) => (jj.material.opacity = 0.6)); j.joues.forEach((jj) => (jj.material.opacity = 0.6));
      tourneTete(h, V(T.x + 0.2, 1.9, T.z - 0.9)); tourneTete(j, V(T.x + 0.2, 1.9, T.z - 0.9));
      if (!extra.c5) { extra.c5 = []; for (let i = 0; i < 12; i++) { const hh = coeur3D(0.05); scene.add(hh); extra.c5.push(hh); } }
      if (mode === 'amour') {
        vivant(c, t, 9, k > 0.15 && k < 0.85); expression(c, 'triste'); c.g.rotation.y = 0;
        orienter(c.armR, V(0.25, -0.5, 0.6)); orienter(c.armR.userData.coude, V(-0.2, 0.3, 1), c.armR);
        orienter(c.armL, V(-0.2, -0.2, 0.9)); orienter(c.armL.userData.coude, V(0.9, 0.4, 0.2), c.armL);
        extra.c5.forEach((hh) => (hh.visible = false));
        camera.position.set(T.x + 0.2, 1.8, T.z + 1.1 - k * 0.2); camera.lookAt(T.x + 0.2, 1.75, T.z - 0.9);
        if (bokeh) bokeh.uniforms.focus.value = 1.95;
      } else {
        const l = Math.min(1, t / (D * 0.45));
        expression(c, 'ferme'); c.bouche.userData.forme = [0.6, 2.2]; c.g.rotation.y = 0.25;
        orienter(c.armR, V(0.15, -0.3 + l * 0.2, 0.9)); orienter(c.armR.userData.coude, V(-0.6, 0.75, 0.3).lerp(V(-0.85, 0.55, 0.3), l), c.armR);
        orienter(c.armL, V(-0.2, -0.2, 0.9)); orienter(c.armL.userData.coude, V(0.7, 0.7, 0.1), c.armL);
        c.tete.rotation.z = 0.25 * l; c.tete.rotation.x = 0.15 * l;
        c.joues.forEach((jj) => (jj.material.opacity = 0.8 * l));
        extra.c5.forEach((hh, i) => { const ph = (t * 0.25 + i / 12) % 1; hh.position.set(T.x + 0.2 + Math.sin(i * 2.3 + t * 0.5) * 0.6, 1.2 + ph * 1.5, T.z - 0.7); hh.scale.setScalar(0.06 * Math.sin(ph * Math.PI)); hh.rotation.y = t + i; });
        const a = -0.5 + k * 1.0;
        camera.position.set(T.x + 0.2 + Math.sin(a) * 1.3, 1.85, T.z - 0.9 + Math.cos(a) * 1.3); camera.lookAt(T.x + 0.2, 1.75, T.z - 0.9);
        if (bokeh) bokeh.uniforms.focus.value = 1.3;
      }
    } else if (mode === 'twist_old') {
      j.g.visible = false;
      const l = Math.min(1, t / 0.6);
      bouchee(h, k < 0.4 ? l : 0.3);
      c.g.position.set(1.75, 0, -2.75); expression(c, 'content');
      if (k > 0.45) { tourneTete(h, posChef, 1.3); expression(h, 'content'); h.joues.forEach((jj) => (jj.material.opacity = Math.min(0.9, (k - 0.45) * 3))); h.yeux.forEach((y) => (y.userData.ouverture = 0.75)); }
      else expression(h, 'ferme');
      camera.position.set(T.x - 0.3, 1.5, T.z + 1.0); camera.lookAt(T.x - 0.9, 1.45, T.z);
      if (bokeh) bokeh.uniforms.focus.value = 1.1;
    } else if (mode === 'fin') {
      j.g.position.set(1.1, 0, -1.9); j.g.rotation.y = 0.6; asseoir(j, false); j.legL.rotation.x = j.legR.rotation.x = 0; j.legL.userData.genou.rotation.x = j.legR.userData.genou.rotation.x = 0;
      c.g.position.set(1.6, 0, -2.2); c.g.rotation.y = -0.5; expression(c, 'content'); expression(j, 'content');
      h.g.rotation.y = 0.5; expression(h, 'content'); h.joues.forEach((jj) => (jj.material.opacity = 0.75)); vivant(h, t, 3, true);
      camera.position.set(T.x - 0.55, 1.47, T.z + 0.8); camera.lookAt(T.x - 0.9, 1.45, T.z);
      if (bokeh) bokeh.uniforms.focus.value = 0.85;
    }
  };
};

window.__heros = heros;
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
  if (mise.secousse) { camera.position.x += (rnd(Math.floor(t * 30)) - 0.5) * mise.secousse; camera.position.y += (rnd(Math.floor(t * 30) + 99) - 0.5) * mise.secousse; }
  const vg = composer.passes[composer.passes.length - 1].uniforms;
  vg.temps.value = t; vg.blanc.value = mise.blanc ? mise.blanc(t) : 0;
  composer.render();
  return renderer.domElement.toDataURL('image/jpeg', 0.92);
};
window.pret = true;
