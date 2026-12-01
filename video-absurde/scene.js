// Moteur de décors 3D "low-cost" : personnages en blocs, décors simples.
// Chaque décor est une fonction qui construit la scène et renvoie update(t).
import * as THREE from './node_modules/three/build/three.module.js';

const W = 720, H = 1280;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H);
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

let scene, camera, update = () => {};

// ---------- outils ----------
const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
function box(w, h, d, color, o) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, o));
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function cyl(rt, rb, h, color, seg = 16) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(color));
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function at(obj, x, y, z) { obj.position.set(x, y, z); return obj; }
function textureDamier(c1, c2, n = 8) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    g.fillStyle = (i + j) % 2 ? c1 : c2; g.fillRect(i * 256 / n, j * 256 / n, 256 / n, 256 / n);
  }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function panneauTexte(texte, w, h, fond = '#ffffff', encre = '#111111') {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = Math.round(512 * h / w);
  const g = cv.getContext('2d');
  g.fillStyle = fond; g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = encre; g.font = `bold ${Math.round(cv.height * 0.45)}px DejaVu Sans, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(texte, cv.width / 2, cv.height / 2);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }));
}
function base(fond, hemi = 0.9) {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(fond);
  camera = new THREE.PerspectiveCamera(40, W / H, 0.1, 200);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x666655, hemi));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(4, 8, 6); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10 });
  scene.add(sun);
  return sun;
}

// ---------- personnage en blocs ----------
function personnage(o = {}) {
  const p = { peau: 0xe2b48e, haut: 0xf2f2f2, veste: null, bas: 0x3d5f8f, cheveux: 0x4a3020,
    chaussures: 0x222222, casque: null, cravate: null, ...o };
  const g = new THREE.Group();
  const couleurBras = p.veste ?? p.haut;

  const jambe = (x) => {
    const piv = at(new THREE.Group(), x, 0.95, 0);
    piv.add(at(box(0.21, 0.9, 0.23, p.bas), 0, -0.45, 0));
    piv.add(at(box(0.23, 0.1, 0.32, p.chaussures), 0, -0.9, 0.05));
    g.add(piv); return piv;
  };
  const legL = jambe(-0.13), legR = jambe(0.13);

  const torse = at(new THREE.Group(), 0, 0.95, 0); g.add(torse);
  torse.add(at(box(0.58, 0.72, 0.32, couleurBras), 0, 0.38, 0));
  if (p.veste) torse.add(at(box(0.16, 0.7, 0.02, p.haut), 0, 0.38, 0.165));
  if (p.cravate) torse.add(at(box(0.07, 0.42, 0.02, p.cravate), 0, 0.46, 0.178));

  const bras = (x) => {
    const piv = at(new THREE.Group(), x, 0.68, 0);
    piv.add(at(box(0.16, 0.36, 0.18, couleurBras), 0, -0.16, 0));
    const coude = at(new THREE.Group(), 0, -0.33, 0); piv.add(coude);
    coude.add(at(box(0.15, 0.3, 0.17, couleurBras), 0, -0.13, 0));
    const main = at(box(0.13, 0.14, 0.13, p.peau), 0, -0.34, 0);
    coude.add(main); piv.userData.main = main; piv.userData.coude = coude;
    torse.add(piv); return piv;
  };
  const armL = bras(-0.38), armR = bras(0.38);

  torse.add(at(box(0.13, 0.1, 0.13, p.peau), 0, 0.78, 0));
  const tete = at(new THREE.Group(), 0, 1.0, 0); torse.add(tete);
  tete.add(box(0.36, 0.42, 0.36, p.peau));
  const yeux = [];
  for (const x of [-0.08, 0.08]) {
    const oeil = at(box(0.065, 0.04, 0.01, 0x111111), x, 0.04, 0.182); tete.add(oeil); yeux.push(oeil);
    tete.add(at(box(0.09, 0.02, 0.01, p.cheveux), x, 0.1, 0.182));
  }
  tete.add(at(box(0.05, 0.08, 0.05, p.peau), 0, -0.02, 0.2));
  const bouche = at(box(0.12, 0.025, 0.01, 0x7a3030), 0, -0.11, 0.182); tete.add(bouche);
  if (p.casque) {
    tete.add(at(box(0.44, 0.24, 0.44, p.casque, { roughness: 0.4 }), 0, 0.22, 0));
    tete.add(at(box(0.46, 0.05, 0.46, p.casque, { roughness: 0.4 }), 0, 0.11, 0));
  } else {
    tete.add(at(box(0.38, 0.12, 0.38, p.cheveux), 0, 0.25, 0));
    tete.add(at(box(0.38, 0.3, 0.06, p.cheveux), 0, 0.08, -0.17));
  }
  return { g, legL, legR, armL, armR, torse, tete, yeux, bouche };
}

// cligne des yeux et bouge la bouche quand il "parle"
function vivant(perso, t, graine = 0, parle = false) {
  const cl = ((t + rnd(graine) * 3) % 2.7) < 0.12;
  perso.yeux.forEach((o) => (o.scale.y = cl ? 0.15 : 1));
  perso.bouche.scale.y = parle ? 1 + 2.5 * Math.abs(Math.sin(t * 14 + graine)) : 1;
  perso.torse.rotation.z = Math.sin(t * 1.3 + graine) * 0.015;
}
function marche(perso, t, vitesse = 7, amp = 0.5) {
  const s = Math.sin(t * vitesse) * amp;
  perso.legL.rotation.x = s; perso.legR.rotation.x = -s;
  perso.armL.rotation.x = -s * 0.8; perso.armR.rotation.x = s * 0.8;
}
// oriente l'avant-bras dans une direction donnée (repère du torse)
const BAS = new THREE.Vector3(0, -1, 0);
function orienterAvantBras(bras, direction) {
  const d = direction.clone().normalize().applyQuaternion(bras.quaternion.clone().invert());
  bras.userData.coude.quaternion.setFromUnitVectors(BAS, d);
}
function pot(couleur = 0xff8fb8) {
  const g = new THREE.Group();
  g.add(cyl(0.07, 0.055, 0.14, 0xffffff));
  g.add(at(cyl(0.072, 0.072, 0.01, couleur), 0, 0.075, 0));
  return g;
}

// ---------- décors ----------
const decors = {};

// Cuisine d'appart. options: action (mange | panique | rend | attend), soldats, flashs
decors.cuisine = (o = {}) => {
  base(0xc9d7c4);
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshStandardMaterial({ map: textureDamier('#e8e2d4', '#b9b2a2'), roughness: 0.9 }));
  sol.material.map.repeat.set(5, 5); sol.rotation.x = -Math.PI / 2; sol.receiveShadow = true; scene.add(sol);
  scene.add(at(box(14, 5, 0.2, 0xdfe9d8), 0, 2.5, -2.5));
  scene.add(at(box(0.2, 5, 14, 0xd3dfcc), -4, 2.5, 0));
  // plan de travail + placards
  scene.add(at(box(3.2, 0.9, 0.7, 0x8a6a4a), 0.4, 0.45, -2.05));
  scene.add(at(box(3.3, 0.06, 0.75, 0xeeeeee), 0.4, 0.93, -2.05));
  scene.add(at(box(3.2, 0.7, 0.4, 0x8a6a4a), 0.4, 2.2, -2.2));
  // frigo
  scene.add(at(box(0.9, 2.0, 0.8, 0xf4f4f4, { roughness: 0.35 }), -2.6, 1.0, -1.9));
  scene.add(at(box(0.04, 0.5, 0.06, 0x999999), -2.25, 1.3, -1.48));
  // fenêtre
  scene.add(at(box(1.4, 1.0, 0.05, 0x9fd0ff, { emissive: 0x5a8fc0, emissiveIntensity: 0.4 }), 2.6, 2.1, -2.38));
  // table
  scene.add(at(box(1.4, 0.06, 0.9, 0xa07850), 1.6, 0.78, 0.2));
  for (const [x, z] of [[1.0, -0.15], [2.2, -0.15], [1.0, 0.55], [2.2, 0.55]]) scene.add(at(box(0.06, 0.78, 0.06, 0xa07850), x, 0.39, z));

  const coloc = personnage({ haut: 0xd94b4b, bas: 0x333344, cheveux: 0x1d1d1d, peau: 0xc98f6a });
  at(coloc.g, -0.6, 0, 0.3); coloc.g.rotation.y = 0.25; scene.add(coloc.g);
  const yaourt = pot(); coloc.armL.userData.main.add(at(yaourt, 0, -0.12, 0.05));
  const cuillere = box(0.03, 0.22, 0.03, 0xbbbbbb, { metalness: 0.8, roughness: 0.3 });
  coloc.armR.userData.main.add(at(cuillere, 0, -0.12, 0.04));

  const soldats = [];
  if (o.soldats) {
    for (let i = 0; i < 4; i++) {
      const s = personnage({ haut: 0x5f6b45, bas: 0x4e5838, casque: 0x3b8de0, peau: [0xe2b48e, 0x8d5a3b, 0xf0c8a0, 0xb07850][i], chaussures: 0x1a1a1a });
      scene.add(s.g); soldats.push(s);
    }
  }
  let flash;
  if (o.flashs) { flash = new THREE.PointLight(0xffffff, 0, 30); flash.position.set(0, 3, 4); scene.add(flash); }

  const action = o.action ?? 'mange';
  return (t) => {
    vivant(coloc, t, 1, action === 'mange');
    if (action === 'mange') {
      coloc.armL.rotation.x = -1.1; coloc.armL.rotation.z = 0.3;
      const c = (t * 1.6) % 1, montee = Math.sin(Math.min(c, 0.5) * 2 * Math.PI) ;
      coloc.armR.rotation.x = -1.2 - 1.2 * Math.max(0, montee); coloc.armR.rotation.z = -0.35;
      coloc.tete.rotation.x = 0.1;
      camera.position.set(0.3 - t * 0.08, 1.7, 4.6 - t * 0.25); camera.lookAt(-0.5, 1.4, 0);
    } else if (action === 'panique') {
      coloc.armL.rotation.x = -2.9 + Math.sin(t * 20) * 0.2; coloc.armR.rotation.x = -2.9 + Math.cos(t * 20) * 0.2;
      coloc.armL.rotation.z = 0.4; coloc.armR.rotation.z = -0.4;
      coloc.g.position.x = -0.6 + Math.sin(t * 25) * 0.03;
      coloc.bouche.scale.set(0.6, 6, 1);
      camera.position.set(0.8, 1.9, 6.2); camera.lookAt(0, 1.2, 0);
    } else if (action === 'rend') {
      // bras tendus vers l'avant, le yaourt offert
      coloc.armL.quaternion.setFromUnitVectors(BAS, new THREE.Vector3(0.25, -0.25, 1).normalize());
      coloc.armR.quaternion.setFromUnitVectors(BAS, new THREE.Vector3(-0.25, -0.25, 1).normalize());
      coloc.tete.rotation.x = 0.35; coloc.g.rotation.y = 0;
      coloc.g.position.set(-0.3, 0, 0.6);
      camera.position.set(0.6, 1.8, 5.4 - t * 0.2); camera.lookAt(-0.3, 1.3, 0);
    } else {
      camera.position.set(0.5, 1.7, 5); camera.lookAt(-0.5, 1.3, 0);
    }
    soldats.forEach((s, i) => {
      const entree = Math.min(1, (t - i * 0.25) / 1.2);
      const cibleX = [-1.9, 0.8, 1.7, -2.8][i], cibleZ = [1.0, 1.3, -0.6, -0.4][i];
      const e = Math.max(0, entree);
      s.g.position.set(4.5 + (cibleX - 4.5) * e, 0, cibleZ);
      s.g.rotation.y = e < 1 ? -Math.PI / 2 : Math.atan2(coloc.g.position.x - cibleX, coloc.g.position.z - cibleZ);
      if (e < 1) marche(s, t + i, 9, 0.6);
      else { s.legL.rotation.x = s.legR.rotation.x = 0; s.armL.rotation.x = s.armR.rotation.x = -0.9; s.armL.rotation.z = 0.5; s.armR.rotation.z = -0.5; }
      vivant(s, t, 10 + i);
    });
    if (flash) {
      const k = Math.floor(t * 8);
      flash.intensity = rnd(k) > 0.6 && (t * 8 - k) < 0.3 ? 70 : 0;
    }
  };
};

// Gros plan sur le héros. options: telephone, regard (regarde la caméra), fond
decors.gros_plan = (o = {}) => {
  base(0xb8a48a);
  scene.add(at(box(12, 6, 0.2, 0xcdb89a), 0, 3, -1.5));
  scene.add(at(box(1.0, 0.7, 0.05, 0x553322), -1.1, 2.4, -1.38));
  scene.add(at(box(0.85, 0.55, 0.02, 0x7fb06f), -1.1, 2.4, -1.35));
  scene.add(at(box(1.2, 1.6, 0.05, 0x223355, { emissive: 0x112244, emissiveIntensity: 0.6 }), 1.3, 2.2, -1.38));
  const lampe = new THREE.PointLight(0xffd59a, 8, 8); lampe.position.set(-1.5, 2.6, 1.2); scene.add(lampe);

  const heros = personnage({ haut: 0x2f8a5b, veste: 0x2f8a5b, bas: 0x2b3550, cheveux: 0xc08a3a });
  heros.g.position.set(0, 0, 0); scene.add(heros.g);
  let tel;
  if (o.telephone) {
    tel = box(0.09, 0.18, 0.02, 0x111111, { roughness: 0.3 });
    heros.armR.userData.main.add(at(tel, -0.04, -0.06, 0.06));
  }
  return (t) => {
    vivant(heros, t, 3, o.telephone && t > 0.6);
    if (o.telephone) {
      const lever = Math.min(1, t / 0.5);
      // bras vers l'avant, avant-bras orienté vers l'oreille
      heros.armR.rotation.set(-1.25 * lever, 0, 0.25 * lever);
      orienterAvantBras(heros.armR, new THREE.Vector3(0, -1, 0).lerp(new THREE.Vector3(-0.5, 0.75, -0.3), lever));
      heros.tete.rotation.z = -0.1 * lever;
    } else {
      heros.armR.rotation.x = 0; heros.armL.rotation.x = 0;
    }
    if (o.regard) {
      heros.tete.rotation.z = 0.12 * Math.min(1, t / 0.8);
      heros.yeux.forEach((y) => (y.scale.x = 1.2));
      camera.position.set(0, 1.95, 1.9 - t * 0.12); camera.lookAt(0, 1.92, 0);
    } else {
      camera.position.set(0.15, 1.9, 2.6 - t * 0.18); camera.lookAt(0, 1.85, 0);
    }
  };
};

// Grand sommet international. options: aucune
decors.sommet = () => {
  base(0x1f3b63, 0.7);
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), mat(0x6b4b3a)); sol.rotation.x = -Math.PI / 2; sol.receiveShadow = true; scene.add(sol);
  scene.add(at(box(30, 12, 0.3, 0x2e5c96), 0, 6, -7));
  // grand cercle doré
  const anneau = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.12, 12, 48), mat(0xe8c56a, { metalness: 0.6, roughness: 0.3 }));
  at(anneau, 0, 5.2, -6.8); scene.add(anneau);
  const globe = new THREE.Mesh(new THREE.SphereGeometry(1.1, 16, 12), mat(0xf2f2f2, { wireframe: true }));
  at(globe, 0, 5.2, -6.8); scene.add(globe);
  const bandeau = panneauTexte('SOMMET EXTRAORDINAIRE', 6, 0.7, '#e8c56a', '#1f3b63');
  at(bandeau, 0, 3.0, -6.8); scene.add(bandeau);
  // tribune
  scene.add(at(box(1.0, 1.1, 0.6, 0x5a3a28), 0, 0.55, -4));
  const orateur = personnage({ haut: 0xffffff, veste: 0x222233, bas: 0x222233, cravate: 0xb02020, cheveux: 0x888888 });
  at(orateur.g, 0, 0, -4.5); scene.add(orateur.g);
  // délégués en arc de cercle
  const delegues = [];
  const couleursDrapeaux = [[0xd02020, 0xffffff], [0x2050c0, 0xffd000], [0x10a050, 0xffffff], [0xffffff, 0xd02020], [0x000000, 0xffd000], [0xff8000, 0x10a050], [0x8020a0, 0xffffff], [0x2050c0, 0xd02020]];
  for (let i = 0; i < 12; i++) {
    const a = -1.15 + (i / 11) * 2.3, r = 5.5;
    const x = Math.sin(a) * r, z = -4 + Math.cos(a) * r * 0.7;
    const bureau = at(box(1.1, 0.75, 0.5, 0x7a5236), x, 0.375, z); bureau.rotation.y = a + Math.PI; scene.add(bureau);
    const d = personnage({ haut: 0xf4f4f4, veste: [0x222233, 0x334455, 0x553333, 0x3a3a3a][i % 4], bas: 0x222222, cravate: [0x2050c0, 0xb02020, 0x10a050][i % 3],
      peau: [0xe2b48e, 0x8d5a3b, 0xf0c8a0, 0xb07850, 0x6a4028][i % 5], cheveux: [0x222222, 0x777777, 0x5a3a20, 0xdddddd][i % 4] });
    const zz = z + Math.cos(a) * 0.55, xx = x + Math.sin(a) * 0.55;
    at(d.g, xx, -0.25, zz); d.g.rotation.y = a + Math.PI; scene.add(d.g); delegues.push(d);
    const [c1, c2] = couleursDrapeaux[i % couleursDrapeaux.length];
    const mat1 = at(box(0.01, 0.35, 0.01, 0x999999), x - 0.35, 0.92, z); scene.add(mat1);
    const drap = new THREE.Group(); at(drap, x - 0.35, 1.0, z);
    drap.add(at(box(0.22, 0.07, 0.01, c1), 0.11, 0.035, 0)); drap.add(at(box(0.22, 0.07, 0.01, c2), 0.11, -0.035, 0));
    drap.rotation.y = a + Math.PI; scene.add(drap);
  }
  const spot = new THREE.SpotLight(0xfff2cc, 120, 20, 0.4, 0.5); spot.position.set(0, 7, 0); spot.target = orateur.g; scene.add(spot);
  return (t) => {
    vivant(orateur, t, 5, true);
    orateur.armR.rotation.x = -1.4 + Math.sin(t * 5) * 0.5; orateur.armR.rotation.z = -0.3;
    orateur.armL.rotation.x = -0.6 + Math.cos(t * 4) * 0.3;
    delegues.forEach((d, i) => { vivant(d, t, 20 + i); d.tete.rotation.y = Math.sin(t * 0.8 + i) * 0.2; });
    camera.position.set(-6 + t * 1.2, 4.2, 6.5); camera.lookAt(0, 1.5, -4);
  };
};

// Rue la nuit, le héros titube. options: aucune
decors.rue_nuit = () => {
  base(0x0b1024, 0.25);
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(10, 60), new THREE.MeshStandardMaterial({ map: textureDamier('#59506a', '#4a4258', 4), roughness: 0.9 }));
  sol.material.map.repeat.set(5, 30); sol.rotation.x = -Math.PI / 2; sol.receiveShadow = true; scene.add(sol);
  for (let i = 0; i < 10; i++) {
    const h = 6 + rnd(i) * 5;
    scene.add(at(box(0.3, h, 5.5, 0x2a2840), -2.5, h / 2, -i * 6));
    for (let f = 0; f < 3; f++) if (rnd(i * 7 + f) > 0.35)
      scene.add(at(box(0.05, 0.9, 0.7, 0xfff0b0, { emissive: 0xffd070, emissiveIntensity: 1.2 }), -2.33, 2 + f * 1.6, -i * 6 + (f - 1) * 1.6));
    const lamp = new THREE.PointLight(0xffe0a0, 14, 9); lamp.position.set(2, 4, -i * 6); scene.add(lamp);
    scene.add(at(box(0.08, 4, 0.08, 0x333333), 2.1, 2, -i * 6));
    scene.add(at(box(0.3, 0.12, 0.3, 0xffffee, { emissive: 0xffffcc, emissiveIntensity: 2 }), 2.0, 4, -i * 6));
  }
  const heros = personnage({ haut: 0x2f8a5b, veste: 0x2f8a5b, bas: 0x2b3550, cheveux: 0xc08a3a });
  scene.add(heros.g);
  return (t) => {
    vivant(heros, t, 3);
    heros.yeux.forEach((y) => (y.scale.y = 0.35));
    heros.g.position.set(Math.sin(t * 2.1) * 0.35, 0, 2 - t * 0.6);
    heros.g.rotation.z = Math.sin(t * 2.1) * 0.12;
    heros.torse.rotation.z = Math.sin(t * 1.7) * 0.15;
    heros.tete.rotation.z = Math.sin(t * 2.6) * 0.2;
    marche(heros, t, 4, 0.35);
    camera.position.set(0.4, 1.8, 6 - t * 0.6); camera.lookAt(0, 1.3, heros.g.position.z);
  };
};

window.decorsDisponibles = Object.keys(decors);
window.preparer = (nom, options) => {
  if (!decors[nom]) throw new Error(`Décor inconnu : ${nom}. Dispo : ${Object.keys(decors).join(', ')}`);
  update = decors[nom](options || {});
};
window.image = (t) => {
  update(t);
  renderer.render(scene, camera);
  return renderer.domElement.toDataURL('image/jpeg', 0.9);
};
window.pret = true;
