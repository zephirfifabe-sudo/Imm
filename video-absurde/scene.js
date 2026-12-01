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
    moine: { ...HEROS, veste: null, haut: 0xe07b1f, bas: 0xd06a18, coiffure: 'chauve', chaussures: 0x6a4a2a },
  };
  const p = personnage(tenues[tenue] || HEROS);
  if (tenue === 'moine') p.torse.add(at(rot(box(0.13, 0.82, 0.335, 0xa8361a, { roughness: 0.9 }), 0, 0, 0.6), 0, 0.37, 0));
  if (tenue === 'legion') kepi(p);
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
  const passe = heros('pyjama');
  const auBureau = mode === 'ordi' || mode === 'nuage';
  if (auBureau) { asseoir(passe, true); passe.g.position.set(-1.75, -0.42, -0.3); passe.g.rotation.y = Math.PI; }
  else { asseoir(passe); passe.g.position.set(0, -0.3, -0.55); }
  scene.add(passe.g);
  // téléphone tenu devant lui (écran vers son visage)
  const tel = new THREE.Group();
  tel.add(rbox(0.085, 0.17, 0.012, 0.005, 0x151515, { roughness: 0.2, metalness: 0.5 }));
  tel.add(at(box(0.075, 0.155, 0.002, 0xeaf2ff, { emissive: 0xcfe0ff, emissiveIntensity: 1.5 }), 0, 0, 0.007));
  rot(at(tel, 0, 0.52, 0.34), -2.0, 0, 0);
  const lumTel = new THREE.PointLight(0x9fc0ff, 2.5, 1.2); lumTel.position.set(0, 0.75, 0.32);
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
    } else if (mode === 'notif' || mode === 'message') {
      if (mode === 'notif') {
        const fond = g.createLinearGradient(0, 0, 0, H); fond.addColorStop(0, '#ff9a5a'); fond.addColorStop(1, '#ffd6a0');
        g.fillStyle = fond; g.fillRect(0, 0, W, H);
        g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = POLICE(600, 26); g.fillText('mardi 2 décembre', 270, 170);
        g.font = POLICE(800, 130); g.fillText('08:12', 270, 300); g.textAlign = 'left';
        const y = -150 + Math.min(1, Math.max(0, (t - 0.4) * 3)) * 520;
        g.fillStyle = 'rgba(255,255,255,0.92)'; rondRect(g, 24, y, 492, 120, 26); g.fill();
        const ic = g.createLinearGradient(44, y + 22, 100, y + 78); ic.addColorStop(0, '#ffb13b'); ic.addColorStop(1, '#e8327a');
        g.fillStyle = ic; rondRect(g, 44, y + 24, 56, 56, 14); g.fill();
        g.fillStyle = '#111'; g.font = POLICE(800, 22); g.fillText('camille_du_83', 116, y + 50);
        g.font = POLICE(400, 22); g.fillText("t'es réveillé ? 😳", 116, y + 84);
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
          g.fillStyle = '#efefef'; rondRect(g, 0, -30, 300, 60, 30); g.fill();
          g.fillStyle = '#111'; g.font = POLICE(500, 26); g.fillText("t'es réveillé ? 😳", 22, 9); g.restore();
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
