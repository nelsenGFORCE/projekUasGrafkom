import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { V3, lerp, seg, ease, PI, scene } from './core.js';

// =====================================================================
// WORLD (Orang B): lighting, set, karakter, model GLTF, petir, gerak karakter.
// Tidak pernah meng-import camera.js. Yang boleh dipakai file lain hanya
// daftar KONTRAK di paling bawah file ini (lihat PEMBAGIAN_TUGAS.md).
// =====================================================================

// --- Konstanta cerita (bagian dari kontrak, satu-satunya sumber) ---
// Lokasi set (dipisah jauh supaya tidak saling terlihat)
const BALCONY = new V3(0, 0, 0);    // balkon istana Asgard: Thor ditekan Hela di atas pagar batu
const FIELD = new V3(300, 0, 0);    // padang rumput (penglihatan Odin)
const ASGARD = new V3(0, 0, -1200); // kota Asgard + medan perang
// Detik pindah lokasi (white-out kilat petir), sama dengan potongan di film
const SWITCH = { toField: 17.6, toBalcony: 92, toAsgard: 104.8 };
const VISIONS = [[9.0, 9.8], [12.0, 12.6], [15.0, 15.8]]; // kilasan Odin di padang selagi Thor ditekan Hela
const END = 128;
const RAIL_TOP = 1.0; // tinggi permukaan atas pagar batu (setinggi pinggang Thor, seperti di film)

// =====================================================================
// LIGHTING (Meet 9): ambient, hemisphere, directional + shadow, point
// =====================================================================
const ambient = new THREE.AmbientLight(0xffffff, 0.3);
scene.add(ambient);

const hemi = new THREE.HemisphereLight(0xb1e1ff, 0xb97a20, 0.5); // langit & tanah
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xffffff, 1);
sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 0.1, far: 200 });
sun.shadow.mapSize.set(2048, 2048);
scene.add(sun);
scene.add(sun.target);

// Point light kilat petir (dipakai juga untuk transisi white-out)
const flashLight = new THREE.PointLight(0xcfdcff, 0, 0, 1);
scene.add(flashLight);

// Mata Thor menyala (1:40 dan 2:06)
const eyeLight = new THREE.PointLight(0x9fc4ff, 0, 1.5, 0); // decay 0: tidak meledak terang di jarak 2 cm dari kulit
scene.add(eyeLight);

// Percikan listrik di tangan Thor (1:37)
const handLight = new THREE.PointLight(0x9fc4ff, 0, 3, 1);
scene.add(handLight);

// Petir yang membawa Thor terbang & mendarat di Asgard (1:56-2:08)
const thorBoltLight = new THREE.PointLight(0x9fc4ff, 0, 25);
scene.add(thorBoltLight);

// Suasana tiap lokasi: background + fog (environment) + warna lampu
const moods = {
    balcony: { bg: 0x69717c, fog: [30, 420], amb: [0xd8dce6, 0.35], hemi: 0.45, sun: [0xfff0dd, 0.9], sunOff: new V3(-10, 25, -25), center: new V3(0, 0, 2) }, // cahaya dari arah luar: wajah Hela & Thor terang
    field: { bg: 0x8a8f96, fog: [25, 160], amb: [0xdde3ea, 0.55], hemi: 0.6, sun: [0xffffff, 0.6], sunOff: new V3(20, 40, 10), center: new V3(0, 0, -3) },
    asgard: { bg: 0x141a2a, fog: [30, 220], amb: [0x8090c0, 0.15], hemi: 0.25, sun: [0x9fb0ff, 0.6], sunOff: new V3(20, 50, 20), center: new V3(0, 0, -25) },
};
const locOrigin = { balcony: BALCONY, field: FIELD, asgard: ASGARD };
scene.fog = new THREE.Fog(0x000000, 10, 100);

// Toggle demo lighting (rubrik ambient/diffuse/specular), diubah dari keyboard di main.js
const lighting = { ambientOn: true, diffuseOn: true, specularOn: true };
const phongMats = []; // semua MeshPhongMaterial, untuk toggle specular

function toggleSpecular() {
    lighting.specularOn = !lighting.specularOn;
    phongMats.forEach((m) => m.specular.copy(lighting.specularOn ? m.userData.specular : new THREE.Color(0x000000)));
}

function phong(color, specular = 0x222222, shininess = 30, extra = {}) {
    const m = new THREE.MeshPhongMaterial({ color, specular, shininess, ...extra });
    m.userData.specular = m.specular.clone();
    phongMats.push(m);
    return m;
}

// =====================================================================
// OBJEK SCENE
// =====================================================================
const colliders = [];      // Box3 statis untuk collision kamera (Meet 10)
const colliderHelpers = [];
const at = (o, x, y, z) => o.clone().add(new V3(x, y, z));

function addBox(parent, size, pos, mat, isCollider = false) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), mat);
    mesh.position.copy(pos);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    if (isCollider) {
        mesh.updateMatrixWorld(true);
        const bb = new THREE.Box3().setFromObject(mesh);
        colliders.push(bb);
        const helper = new THREE.Box3Helper(bb, 0x0066ff);
        helper.visible = false;
        colliderHelpers.push(helper);
        scene.add(helper);
    }
    return mesh;
}

function addGround(origin, size, color) {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(size, size), phong(color, 0x111111, 5));
    plane.rotation.x = -Math.PI / 2;
    plane.position.copy(origin);
    plane.receiveShadow = true;
    scene.add(plane);
}

// Karakter: kapsul (badan) + bola (kepala), tampil sampai model GLTF selesai dimuat.
function makePerson(color, h, headMat) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, h * 0.55, 6, 12), color);
    body.position.y = h * 0.45;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), headMat || phong(0xe0b090));
    head.position.y = h * 0.92;
    body.castShadow = head.castShadow = true;
    g.add(body, head);
    g.userData.h = h;
    scene.add(g);
    return g;
}

function addCape(person) {
    const cape = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.3), phong(0x8b0000, 0x220000, 10, { side: THREE.DoubleSide }));
    cape.position.set(0, person.userData.h * 0.55, -0.4);
    cape.castShadow = true;
    person.add(cape);
}

// Titik penanda di tubuh (dipasang di tulang model saat dimuat, jadi ikut pose apa pun:
// berdiri, berlutut, telentang). name: 'head' | 'eye' (mata kiri Thor) | 'rhand' | 'lhand'
function mark(p, name) {
    const m = p.userData.marks && p.userData.marks[name];
    if (m) return m.getWorldPosition(new V3());
    return p.position.clone().add(new V3(0, p.userData.h * 0.92 * p.scale.y - (p.userData.drop || 0), 0)); // placeholder
}
const head = (p) => mark(p, 'head');
const eye = (p) => mark(p, 'eye');

// --- Balkon istana: lantai teras, pagar batu (z = 0), dinding istana + tirai merah di belakang ---
const stone = phong(0x9a8f7e, 0x333333, 20);
const darkStone = phong(0x5e564c, 0x222222, 15);
const gold = phong(0xc9a24a, 0xffffff, 90);
addBox(scene, new V3(40, 0.2, 16), at(BALCONY, 0, -0.1, 8.4), stone);              // lantai teras
addBox(scene, new V3(40, 0.15, 0.5), at(BALCONY, 0, 0.075, 0), stone);             // kaki pagar
addBox(scene, new V3(40, 0.22, 0.5), at(BALCONY, 0, RAIL_TOP - 0.11, 0), stone);   // papan atas pagar (selebar punggung Thor)
const BAL_H = RAIL_TOP - 0.37; // baluster mengisi celah antara kaki pagar dan papan atas
const baluster = new THREE.CylinderGeometry(0.07, 0.09, BAL_H, 8);
for (let x = -19.8; x <= 19.8; x += 0.35) {
    const b = new THREE.Mesh(baluster, stone);
    b.position.copy(at(BALCONY, x, 0.15 + BAL_H / 2, 0));
    b.castShadow = b.receiveShadow = true;
    scene.add(b);
}
for (const x of [-18, -14, -10, -6, -2.4, 2.4, 6, 10, 14, 18]) addBox(scene, new V3(0.8, RAIL_TOP + 0.24, 0.65), at(BALCONY, x, (RAIL_TOP + 0.24) / 2, 0), stone); // tiang pagar
addBox(scene, new V3(40, 22, 1.5), at(BALCONY, 0, 11, 9), darkStone);             // dinding istana
for (const x of [-12, -7, -3.2, 3.2, 7, 12]) addBox(scene, new V3(1.4, 14, 1.4), at(BALCONY, x, 7, 7.8), stone); // pilar
addBox(scene, new V3(8, 1.2, 1.6), at(BALCONY, 0, 9.6, 7.9), gold);               // ambang pintu
addBox(scene, new V3(40, 0.4, 0.3), at(BALCONY, 0, 14.2, 8.2), gold);             // list emas
const curtain = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 9), phong(0x7a0a0a, 0x110000, 5, { side: THREE.DoubleSide }));
curtain.position.copy(at(BALCONY, 0, 4.5, 8.2));
curtain.rotation.y = PI;
curtain.receiveShadow = true;
scene.add(curtain);
// Menara istana di luar pagar (terlihat di 0:00) dan jurang + pegunungan bersalju di kejauhan
for (const [x, z, r, hgt] of [[16, -14, 2.6, 70], [23, -7, 2, 60]]) {
    const tw = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.15, hgt, 16), gold);
    tw.position.copy(at(BALCONY, x, -hgt / 2 + 18, z));
    const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 1.2, r * 2.2, 16), gold);
    cap.position.copy(at(BALCONY, x, 18 + r * 1.1, z));
    scene.add(tw, cap);
}
addGround(at(BALCONY, 0, -60, -300), 1000, 0x3c4038);
const rock = phong(0x4a4d55, 0x111111, 5), snow = phong(0xe8ecf2, 0x222222, 10);
for (let i = 0; i < 16; i++) {
    const r = 35 + 25 * Math.abs(Math.sin(i * 7.3)), hgt = 60 + 50 * Math.abs(Math.sin(i * 3.1));
    const pos = at(BALCONY, -260 + i * 34 + 10 * Math.sin(i), -60 + hgt / 2, -210 - 70 * Math.abs(Math.sin(i * 1.7)));
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, hgt, 7), rock);
    m.position.copy(pos);
    const s = new THREE.Mesh(new THREE.ConeGeometry(r * 0.32, hgt * 0.32, 7), snow);
    s.position.copy(pos).add(new V3(0, hgt * 0.34 + 0.5, 0));
    scene.add(m, s);
}

// Hela: helm hitam mengkilap (demo specular)
const hela = makePerson(phong(0x0f2a1a, 0x88ffaa, 80), 1.8, phong(0x111111, 0xffffff, 120));
hela.rotation.y = PI; // menghadap ke luar pagar (ke wajah Thor)
// Belati Hela (bilah hitam mengkilap)
const dagger = new THREE.Group();
const bladeGeo = new THREE.ConeGeometry(0.03, 0.42, 4).translate(0, 0.27, 0).rotateX(PI / 2);
dagger.add(new THREE.Mesh(bladeGeo, phong(0x0c140f, 0x99ffbb, 140)));
dagger.add(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.12, 6).rotateX(PI / 2), phong(0x1a3a22, 0x447755, 40)));
dagger.visible = false; // dipasang sebagai anak tulang tangan kiri Hela saat hela.glb selesai dimuat

// Thor didorong melengkung ke belakang di atas pagar: kaki di lantai teras, punggung di papan atas,
// kepala menggantung ke luar (-Z), lengan terbentang di sepanjang pagar. Armor metalik
const thorArmor = phong(0x2a2f38, 0xffffff, 120);
const thorRail = makePerson(thorArmor, 1.9);
addCape(thorRail);
thorRail.position.copy(BALCONY);

// --- Padang rumput: Thor berdiri lalu berbalik ke Odin di belakangnya ---
addGround(FIELD, 500, 0x4f6b3a);
const thorField = makePerson(thorArmor, 1.9);
addCape(thorField);
thorField.position.copy(FIELD);
const odinMat = phong(0xd8cdb8, 0x222222, 10, { transparent: true }); // transparency: Odin memudar
const odin = makePerson(odinMat, 1.85, phong(0xe8e0d0, 0x222222, 10, { transparent: true }));
const ODIN_SPOT = at(FIELD, 1.4, 0, -6.5);

// --- Asgard + medan perang ---
addGround(ASGARD, 500, 0x3a3f4a);
// Lantai juga collider supaya kamera tidak menembus tanah (1:50)
const groundBB = new THREE.Box3(ASGARD.clone().add(new V3(-250, -5, -250)), ASGARD.clone().add(new V3(250, 0.4, 250)));
colliders.push(groundBB);
addBox(scene, new V3(80, 30, 10), ASGARD.clone().add(new V3(0, 15, -65)), gold, true); // dinding istana (collision utama)
for (const x of [-30, -10, 10, 30]) addBox(scene, new V3(6, 60, 6), ASGARD.clone().add(new V3(x, 30, -80)), gold, true); // menara
const soldierMat = phong(0x555a66, 0x888888, 40);
for (let i = 0; i < 24; i++) {
    const s = makePerson(soldierMat, 1.8);
    s.position.copy(ASGARD).add(new V3((i % 6 - 2.5) * 5 + (i % 2), 0, 5 + Math.floor(i / 6) * 9));
}
const loki = makePerson(phong(0x123018, 0xaaffaa, 60), 1.85, phong(0xd4af37, 0xffffff, 100));
loki.position.copy(ASGARD).add(new V3(4, 0, -14));
loki.rotation.y = Math.PI;
const thorAsgard = makePerson(thorArmor, 1.9);
addCape(thorAsgard);
const LANDING = ASGARD.clone().add(new V3(30, 0, -52));
thorAsgard.position.copy(LANDING);
thorAsgard.visible = false;
// Thor terbang di dalam petir: dari awan (1:56) melintas di atas jembatan, mendarat 2:03,6
const flightPath = new THREE.CatmullRomCurve3([at(ASGARD, -70, 120, -150), at(ASGARD, -10, 70, -70), at(ASGARD, 25, 30, -50), LANDING]);
const FLIGHT = [115.6, 123.6];

// =====================================================================
// MODEL KARAKTER GLTF (pola GLTFLoader Meet 9). Placeholder tetap tampil
// sampai model selesai dimuat. Model sudah dinormalisasi di Blender:
// tinggi asli, kaki di y=0, menghadap +Z.
// =====================================================================
const loader = new GLTFLoader().setPath('assets/');

// Ganti material PBR bawaan GLTF ke Phong supaya demo ambient/diffuse/specular konsisten
function toPhong(root, specular, shininess, transparent = false) {
    root.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = o.receiveShadow = true;
        const src = o.material;
        o.material = phong(0xffffff, specular, shininess, { map: src.map, side: src.side, // side: kulit kepala Thor doubleSided
            transparent: transparent || src.transparent, depthWrite: !src.transparent }); // src.transparent: lebam mata Thor (PNG alpha)
    });
}

const findBone = (root, re) => {
    let b = null;
    root.traverse((o) => { if (!b && o.isBone && re.test(o.name)) b = o; });
    return b;
};

// Putar tulang (di ruang dunia, karena sumbu lokal tiap rig beda) supaya arah tulang -> anak menunjuk ke dir
function aim(bone, child, dir) {
    bone.updateWorldMatrix(true, true);
    const from = child.getWorldPosition(new V3()).sub(bone.getWorldPosition(new V3())).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(from, dir.clone().normalize());
    const parentQ = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    bone.quaternion.copy(parentQ.multiply(turn.multiply(bone.getWorldQuaternion(new THREE.Quaternion()))));
    bone.updateWorldMatrix(false, true);
}

// Putar tulang sebesar angle di sekitar sumbu dunia (menekuk punggung/pinggul tanpa peduli sumbu lokal rig)
function bend(bone, axis, angle) {
    bone.updateWorldMatrix(true, false);
    const turn = new THREE.Quaternion().setFromAxisAngle(axis, angle);
    const parentQ = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    bone.quaternion.copy(parentQ.multiply(turn.multiply(bone.getWorldQuaternion(new THREE.Quaternion()))));
    bone.updateWorldMatrix(false, true);
}
const X_AXIS = new V3(1, 0, 0), Z_AXIS = new V3(0, 0, 1);

// IK dua tulang (bahu -> siku -> tangan): tangan menuju target, siku menekuk ke arah pole (hukum cosinus)
function reach(arm, target, pole) {
    const S = arm.upper.getWorldPosition(new V3());
    const a = arm.len[0], b = arm.len[1];
    const d = target.clone().sub(S);
    const dist = THREE.MathUtils.clamp(d.length(), Math.abs(a - b) + 1e-3, (a + b) * 0.999);
    d.normalize();
    const cosA = (a * a + dist * dist - b * b) / (2 * a * dist);
    const side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
    const elbow = S.clone().addScaledVector(d, a * cosA).addScaledVector(side, a * Math.sqrt(Math.max(0, 1 - cosA * cosA)));
    aim(arm.upper, arm.fore, elbow.sub(S));
    aim(arm.fore, arm.hand, target.clone().sub(arm.fore.getWorldPosition(new V3())));
}

// Keyframe: [[detik, nilai atau fungsi -> nilai]] (angka atau V3), spline Catmull-Rom:
// gerak mengalir melewati key tanpa berhenti di tiap key (ease per segmen terlihat kaku seperti robot)
const catmull = (a, b, c, d, u) => 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
function keyed(t, keys) {
    let i = 0;
    while (i + 1 < keys.length && keys[i + 1][0] <= t) i++;
    const val = (j) => { const k = keys[Math.max(0, Math.min(keys.length - 1, j))]; return typeof k[1] === 'function' ? k[1]() : k[1]; };
    const B = val(i);
    if (i + 1 >= keys.length || t <= keys[i][0]) return B;
    const u = seg(t, keys[i][0], keys[i + 1][0]);
    const A = val(i - 1), C = val(i + 1), D = val(i + 2);
    if (typeof B === 'number') return catmull(A, B, C, D, u);
    return new V3(catmull(A.x, B.x, C.x, D.x, u), catmull(A.y, B.y, C.y, D.y, u), catmull(A.z, B.z, C.z, D.z, u));
}

// Turunkan lengan dari T-pose/A-pose: lengan atas menunjuk ke bawah
function lowerArms(root, upperArm) {
    root.updateMatrixWorld(true);
    root.traverse((bone) => {
        if (!bone.isBone || !upperArm.test(bone.name)) return;
        let elbow = null; // siku bisa cucu (mis. lewat tulang twist/roll)
        bone.traverse((c) => { if (!elbow && c !== bone && /fore/i.test(c.name)) elbow = c; });
        if (!elbow) return;
        const from = elbow.getWorldPosition(new V3()).sub(bone.getWorldPosition(new V3())).normalize();
        aim(bone, elbow, new V3(from.x * 0.2, -1, from.z * 0.2));
    });
}

// Penanda kepala / mata kiri / tangan, dipasang di tulang (koordinat model: menghadap +Z, kaki di y=0)
function addMarks(model, h) {
    model.updateMatrixWorld(true);
    const marks = {};
    const put = (name, bone, p) => {
        if (!bone) return;
        const m = new THREE.Object3D();
        m.position.copy(bone.worldToLocal(p.clone()));
        bone.add(m);
        marks[name] = m;
    };
    const hb = findBone(model, /Head/);
    put('head', hb, new V3(0, h * 0.92, 0.05));
    put('eye', hb, new V3(0.045, h * 0.94, 0.26)); // mata kiri Thor; wajah ~0,25 m di depan titik tengah badan
    for (const [name, re] of [['rhand', /R-Hand|^RightHand_/], ['lhand', /L-Hand|^LeftHand_/]]) {
        const b = findBone(model, re);
        if (b) put(name, b, b.getWorldPosition(new V3()));
    }
    return marks;
}

function attachModel(person, model) {
    person.children.forEach((c) => (c.visible = false)); // sembunyikan placeholder
    person.scale.y = 1;
    person.userData.model = true;
    person.userData.rig = model;
    person.userData.marks = addMarks(model, person.userData.h);
    person.add(model);
}

// Pose berlutut tanpa file animasi: tulang betis diputar ke belakang (paha tetap tegak),
// lalu seluruh badan diturunkan setinggi lutut. Dihitung sekali di ruang model.
function prepareKneel(model, calfRe) {
    model.updateMatrixWorld(true);
    const legs = [];
    let drop = 0;
    model.traverse((calf) => {
        if (!calf.isBone || !calfRe.test(calf.name)) return;
        const foot = calf.children.find((c) => /Foot/.test(c.name) && !/Fx/.test(c.name));
        if (!foot) return;
        const knee = calf.getWorldPosition(new V3());
        const from = foot.getWorldPosition(new V3()).sub(knee).normalize();
        const turn = new THREE.Quaternion().setFromUnitVectors(from, new V3(0, -0.15, -1).normalize());
        const parentQ = calf.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
        const kneel = parentQ.multiply(turn.multiply(calf.getWorldQuaternion(new THREE.Quaternion())));
        legs.push({ bone: calf, rest: calf.quaternion.clone(), kneel });
        drop = Math.max(drop, knee.y - 0.06); // lutut menyentuh lantai
    });
    model.userData.kneel = { legs, drop };
}

// k: 0 = berdiri, 1 = berlutut penuh
function setKneel(person, k) {
    const kn = person.userData.rig && person.userData.rig.userData.kneel;
    if (!kn) return;
    kn.legs.forEach((l) => l.bone.quaternion.slerpQuaternions(l.rest, l.kneel, k));
    person.userData.rig.position.y = -kn.drop * k;
    person.userData.drop = kn.drop * k;
}

// Cahaya: sprite additive bergradasi (mata menyala, listrik di tangan, Thor di dalam petir)
const glowTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.3, 'rgba(160,200,255,0.8)');
    grad.addColorStop(1, 'rgba(160,200,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
})();
const glowSprite = (scale) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x9fc4ff, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false }));
    s.scale.setScalar(scale);
    return s;
};
const eyeGlows = [glowSprite(0.09), glowSprite(0.09)]; // [Thor di pagar, Thor di Asgard]
const handGlow = glowSprite(0.35); // anak penanda tangan kanan Thor di pagar
const flyGlow = glowSprite(7);      // anak penanda kepala Thor di Asgard
// Retakan listrik kecil di sekitar tangan Thor
const sparkMat = new THREE.LineBasicMaterial({ color: 0xdde8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending });
const sparks = Array.from({ length: 4 }, () => new THREE.Line(new THREE.BufferGeometry(), sparkMat));
sparks.forEach((s) => scene.add(s));

// Rest pose lengan Hela (diarahkan ulang setiap frame ke leher Thor & ke atas wajahnya)
let helaArms = null;
let helaSpine = [];
let thorSpine = null;
let thorCape = [];
let thorArms = []; // punggung atas Thor di pagar: diangkat lalu didorong Hela (0:00-0:01)

// Rambut atas kepala Thor: model aslinya memakai helm, jadi puncak kepalanya botak. Tudung rambut
// (setengah bola pipih, tekstur helai dari canvas) ditempel ke tulang kepala -> ikut semua pose
const hairTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#6b4a2c';
    g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 900; i++) { // helai pendek searah meridian (dari ubun-ubun ke tepi)
        const x = (i * 37.7) % 128, y = (i * 53.3) % 128, l = 6 + (i % 7) * 2;
        g.strokeStyle = i % 3 ? 'rgba(40,26,14,0.55)' : 'rgba(150,110,70,0.5)';
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + (i % 5 - 2) * 0.6, y + l); g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 2); // helai lebih halus
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
})();
const HAIR = { pos: new V3(0, 1.79, 0.165), scale: new V3(0.087, 0.11, 0.112), tilt: -0.42 }; // ruang model berdiri: tengkorak ~ elipsoid ini
function addHairCap(model) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, 2 * PI, 0, PI / 2), phong(0xffffff, 0x222222, 15, { map: hairTex }));
    cap.position.copy(HAIR.pos);
    cap.scale.copy(HAIR.scale);
    cap.rotation.x = HAIR.tilt; // depan (garis rambut di dahi) lebih tinggi dari belakang
    cap.castShadow = true;
    model.updateMatrixWorld(true);
    findBone(model, /Head_/).attach(cap); // model belum punya induk: ruang dunia = ruang model
    return cap;
}

loader.load('thor.glb', (gltf) => {
    toPhong(gltf.scene, 0x777777, 60);
    [thorRail, thorField, thorAsgard].forEach((p, i) => {
        const m = SkeletonUtils.clone(gltf.scene);
        addHairCap(m);
        if (p !== thorRail) lowerArms(m, /UpperArm/); // di pagar lengan tetap terbentang di sepanjang pagar
        prepareKneel(m, /Calf/); // dihitung di ruang model, sebelum model ditempel ke karakter
        attachModel(p, m);
        if (p === thorRail) {
            // tulang yang ditekuk tiap frame (poseThorRail); simpan rest pose-nya
            thorSpine = [/Spine_/, /Spine1/, /Spine2/, /Neck/, /Head_/].map((re) => {
                const bone = findBone(m, re);
                return { bone, rest: bone.quaternion.clone() };
            });
            // lengan terbentang di atas papan pagar (kanan Thor = -X, kiri = +X)
            thorArms = [['R', -1], ['L', 1]].map(([s, x]) => {
                const upper = findBone(m, new RegExp(`${s}-UpperArm`)), fore = findBone(m, new RegExp(`${s}-Forearm`)), hand = findBone(m, new RegExp(`${s}-Hand`));
                return { upper, fore, hand, x, rest: [upper.quaternion.clone(), fore.quaternion.clone()] };
            });
            // jubah: 3 rantai tulang (bahu kiri, bahu kanan, tengah punggung), dijatuhkan ke luar pagar
            thorCape = [/^Bone00[1-4]\(mirrored\)_/, /^Bone00[1-4]\(mirrored\)\(mirrored\)_/, /^Bone00[6-9]_/].map((re) => {
                const chain = [];
                m.traverse((b) => { if (b.isBone && re.test(b.name)) chain.push({ bone: b, child: b.children.find((c) => c.isBone), rest: b.quaternion.clone() }); });
                return chain;
            });
        }
        // Hierarki: efek ikut tulang karakter (karakter -> rig -> model -> tulang -> penanda -> efek)
        p.userData.marks.eye.add(eyeGlows[i === 0 ? 0 : 1]);
        if (p === thorRail) p.userData.marks.rhand.add(handGlow, handLight);
        if (p === thorAsgard) p.userData.marks.head.add(flyGlow, thorBoltLight);
    });
});
loader.load('hela.glb', (gltf) => {
    toPhong(gltf.scene, 0x99bbaa, 90);
    lowerArms(gltf.scene, /^(Left|Right)Arm_/);
    prepareKneel(gltf.scene, /^(Left|Right)Leg_/);
    attachModel(hela, gltf.scene);
    helaSpine = [/^Spine_/, /^Spine1_/, /^Neck_/].map((re) => { const bone = findBone(gltf.scene, re); return { bone, rest: bone.quaternion.clone() }; });
    helaArms = ['Right', 'Left'].map((side) => {
        const upper = findBone(gltf.scene, new RegExp(`^${side}Arm_`));
        const fore = findBone(gltf.scene, new RegExp(`^${side}ForeArm_`));
        const hand = findBone(gltf.scene, new RegExp(`^${side}Hand_`));
        const finger = hand.children.find((c) => c.isBone && /Middle/.test(c.name)) || hand.children.find((c) => c.isBone);
        const P = (o) => o.getWorldPosition(new V3());
        const len = [P(upper).distanceTo(P(fore)), P(fore).distanceTo(P(hand))];
        return { upper, fore, hand, finger, len, rest: [upper.quaternion.clone(), fore.quaternion.clone(), hand.quaternion.clone()] };
    });
    // Belati = anak tulang tangan kiri: digenggam searah jari, jadi ikut setiap gerak lengan & badan Hela
    const hand = helaArms[1].hand;
    hela.updateMatrixWorld(true);
    const wrist = hand.getWorldPosition(new V3());
    const fingers = hand.children.filter((c) => c.isBone);
    const tip = fingers.reduce((a, c) => a.add(c.getWorldPosition(new V3())), new V3()).divideScalar(fingers.length || 1);
    const along = tip.sub(wrist).normalize();
    dagger.position.copy(wrist).addScaledVector(along, 0.07); // gagang di telapak
    dagger.lookAt(dagger.position.clone().add(along));       // bilah (+Z) searah jari
    scene.add(dagger);
    hand.attach(dagger); // attach(): posisi dunia tetap, lalu jadi anak tulang
    // jari tangan kiri menggenggam gagang: ruas jari dipendekkan jadi kepalan (tanpa animasi jari)
    fingers.forEach((f) => f.scale.setScalar(0.35));
});
// Penutup mata Odin (film 0:36): pelat logam krem berbentuk oval di mata kanan, tanpa tali.
// Anak tulang kepala (hierarki) -> ikut menoleh; transparent supaya ikut memudar bersama Odin
function addEyepatch(model) {
    const patch = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 6, 0, 2 * PI, 0, 0.6).rotateX(PI / 2),
        phong(0xcdbd9c, 0xffffff, 110, { transparent: true }));
    patch.position.set(-0.02, 1.722, 0.0); // mata kanan Odin (-X), permukaan mata di z ~ 0,06
    patch.scale.set(0.055, 0.045, 0.07);
    patch.rotation.y = -0.2; // condong mengikuti lengkung wajah ke samping
    patch.castShadow = true;
    model.updateMatrixWorld(true);
    findBone(model, /^Head_/).attach(patch);
}
loader.load('odin.glb', (gltf) => {
    toPhong(gltf.scene, 0x222222, 10, true); // transparent: Odin memudar
    lowerArms(gltf.scene, /^(Left|Right)Arm_/);
    addEyepatch(gltf.scene);
    attachModel(odin, gltf.scene);
});

// =====================================================================
// PETIR: tube bercahaya (transparan, additive) + flash white-out
// [detik puncak, lebar]: kilasan vision Odin dibuat singkat (0,15 s) seperti potongan film
// =====================================================================
const flashPeaks = [
    ...VISIONS.flat().map((t) => [t, 0.15]),
    [SWITCH.toField, 0.35], [SWITCH.toBalcony, 0.35], [102.8, 0.35], [104.0, 0.35], [SWITCH.toAsgard, 0.35],
    [108.8, 0.35], [109.6, 0.35], [119.0, 0.35], [121.2, 0.35], [123.6, 0.35],
];
const boltMat = new THREE.MeshBasicMaterial({ color: 0xe6eeff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
const bolt = new THREE.Mesh(new THREE.BufferGeometry(), boltMat);
scene.add(bolt);
let boltPeak = -1;

function flashAmount(t) {
    let f = 0, idx = -1;
    flashPeaks.forEach(([p, w], i) => {
        const v = Math.max(0, 1 - Math.abs(t - p) / w);
        if (v > f) { f = v; idx = i; }
    });
    return { f, idx };
}

function regenBolt(target) {
    const pts = [];
    const start = target.clone().add(new V3((Math.random() - 0.5) * 30, 50, -25));
    const end = new V3(target.x + (Math.random() - 0.5) * 6, target.y - 2, target.z - 8);
    for (let i = 0; i <= 10; i++) {
        const p = start.clone().lerp(end, i / 10);
        if (i > 0 && i < 10) p.add(new V3((Math.random() - 0.5) * 4, 0, (Math.random() - 0.5) * 4));
        pts.push(p);
    }
    bolt.geometry.dispose();
    bolt.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.18, 6, false);
}

function crackle(line, center, r) {
    const pts = [center.clone()];
    for (let i = 1; i < 6; i++) pts.push(center.clone().add(new V3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(r * i / 3)));
    line.geometry.setFromPoints(pts);
}

// =====================================================================
// UPDATE DUNIA (gerak karakter + lighting) berdasarkan waktu
// camTarget = titik yang sedang dilihat kamera (dari camera.js), untuk posisi petir
// =====================================================================
const white = new THREE.Color(0xffffff);
const inVision = (t) => VISIONS.some(([a, b]) => t >= a && t < b);

function locationAt(t) {
    if (t < SWITCH.toField) return inVision(t) ? 'field' : 'balcony';
    if (t < SWITCH.toBalcony) return 'field';
    if (t < SWITCH.toAsgard) return 'balcony';
    return 'asgard';
}

// Pose Thor di pagar (sudut negatif = melengkung ke belakang, ke luar pagar)
const TP = { feetZ: 0.62, tilt: 0.45, bends: [0.7, 0.35, 0.1, 0.15, 0.1] }; // [Spine, Spine1, Spine2, Neck, Head]
const HELA_SPOT = at(BALCONY, 0.35, 0, 0.85); // Hela berdiri di lantai teras, di depan Thor, membungkuk di atasnya

// Thor didorong ke pagar: badan bersandar ke belakang dari pergelangan kaki, punggung melengkung di atas pagar.
// 0-1,1 dada masih terangkat (melawan), lalu ditekan rata ke pagar; setelahnya hanya napas
function poseThorRail(t) {
    if (!thorSpine) return;
    const rig = thorRail.userData.rig;
    rig.position.set(0, 0, TP.feetZ);
    rig.rotation.x = -TP.tilt;
    thorSpine.forEach((s) => s.bone.quaternion.copy(s.rest));
    const lift = t < 2.6 ? 0.38 * (1 - ease(seg(t, 0, 1.1))) + 0.05 * Math.sin(t * 11) * (1 - seg(t, 1.6, 2.6)) : 0.015 * Math.sin(t * 1.7);
    thorSpine.forEach((s, i) => bend(s.bone, X_AXIS, -TP.bends[i] + (i === 1 ? lift : 0)));
    thorArms.forEach((a) => {
        a.upper.quaternion.copy(a.rest[0]); a.fore.quaternion.copy(a.rest[1]);
        aim(a.upper, a.fore, new V3(a.x, -0.3, -0.15));
        aim(a.fore, a.hand, new V3(a.x, -0.05, -0.2 + 0.05 * Math.sin(t * 0.9 + a.x)));
    });
    // jubah tergantung (gravitasi): pangkal menyusur papan pagar ke luar, ujung jatuh lurus ke bawah
    thorCape.forEach((chain) => chain.forEach((c, i) => {
        c.bone.quaternion.copy(c.rest);
        if (c.child) aim(c.bone, c.child, i === 0 ? new V3(0, -0.8, -1) : new V3(0, -1, -0.15 + 0.03 * Math.sin(t * 2 + i)));
    }));
}

// Lengan Hela (IK): kanan menekan dada lalu mencekik leher Thor; kiri memegang belati.
// 0-1,2 bergulat, 1,2-2,05 belati diangkat tinggi, 2,05-2,35 dihujamkan, lalu ditahan di atas mata Thor
function poseHela(t) {
    if (!helaArms) return;
    const [right, left] = helaArms;
    for (const a of helaArms) { a.upper.quaternion.copy(a.rest[0]); a.fore.quaternion.copy(a.rest[1]); a.hand.quaternion.copy(a.rest[2]); }
    // membungkuk di pinggang (bukan memiringkan seluruh badan, supaya kaki tetap menapak):
    // menekan Thor -> tegak saat mengangkat belati -> menukik saat menghujam -> menahan di atas wajahnya
    helaSpine.forEach((s) => s.bone.quaternion.copy(s.rest));
    const fwd = t < 101.4 ? keyed(t, [[0, 0.95], [1.2, 0.85], [2.05, 0.45], [2.35, 1.2], [2.9, 1.1]]) + 0.04 * Math.sin(t * 1.3) + (t < 1.2 ? 0.06 * Math.sin(t * 9) : 0) : 0;
    const twist = t < 1.4 ? 0.08 * Math.sin(t * 7) : 0; // gulat: badan bergoyang kiri-kanan
    helaSpine.forEach((s, i) => {
        if (i === 2) return bend(s.bone, X_AXIS, 0.45 * fwd); // leher menegak: wajah tetap menatap wajah Thor
        bend(s.bone, X_AXIS, -fwd / 2); bend(s.bone, Z_AXIS, twist / 2);
    });
    const holding = t < 100.2; // 1:40 mata Thor menyala, Hela melepas cengkeraman
    dagger.visible = holding; // belati sendiri tidak digerakkan: ikut tulang tangan (hierarki)
    if (!holding) return;
    hela.updateMatrixWorld(true);
    const q = hela.userData.rig.getWorldQuaternion(new THREE.Quaternion());
    const L = new V3(1, 0, 0).applyQuaternion(q), F = new V3(0, 0, 1).applyQuaternion(q), U = new V3(0, 1, 0);
    const sh = left.upper.getWorldPosition(new V3());
    const off = (o, l, u, f) => o.clone().addScaledVector(L, l).addScaledVector(U, u).addScaledVector(F, f);
    const tremble = new V3(Math.sin(t * 13), Math.sin(t * 17), 0).multiplyScalar(0.008);

    // tangan kanan: dada (bergulat) -> leher
    const chest = () => head(thorRail).add(new V3(0, -0.12, 0.42));
    const throat = () => head(thorRail).add(new V3(0, -0.08, 0.2));
    reach(right, keyed(t, [[0, chest], [2.0, chest], [2.6, throat]]).add(tremble), L.clone().negate().addScaledVector(U, -0.4));

    // tangan kiri + belati
    const low = () => off(sh, 0.2, -0.3, 0.12);            // memegang belati dekat badan saat bergulat
    const overhead = () => off(sh, 0.08, 0.55, -0.05);     // diangkat tinggi (antisipasi)
    const strike = () => eye(thorRail).addScaledVector(U, 0.2); // hujaman berhenti tepat di atas mata
    const cocked = () => off(sh, 0.2, 0.18, 0.18);         // ditahan di samping kepala Hela, siap menusuk
    const near = () => eye(thorRail).addScaledVector(U, 0.24);
    const target = keyed(t, [[0, low], [1.2, low], [2.05, overhead], [2.35, strike], [2.6, strike], [3.6, cocked], [94, cocked], [100.2, near]]);
    reach(left, target.add(tremble), L.clone().addScaledVector(U, t > 1.2 && t < 2.2 ? 0.3 : -0.5));
    // pergelangan menunduk ke mata Thor: belati (anak tulang tangan) ikut mengarah ke mata
    if (left.finger) aim(left.hand, left.finger, eye(thorRail).sub(left.hand.getWorldPosition(new V3())));
}

function updateWorld(t, camTarget) {
    const loc = locationAt(t);

    // --- Balkon (film 0:00): Hela sudah di atas Thor, bergulat mendorongnya ke pagar, lalu menghujamkan belati ---
    poseThorRail(t);
    if (t < 101.4) {
        hela.position.copy(HELA_SPOT); // kaki tetap menapak lantai; gerak gulat lewat pinggang & punggung
    } else { // 1:41 terpental oleh ledakan petir
        const k = seg(t, 101.4, 102.4);
        hela.position.copy(HELA_SPOT).lerp(at(BALCONY, 0.4, 0, 4.5), ease(k));
        hela.position.y += Math.sin(k * PI) * 1.8;
    }
    if (hela.userData.rig) {
        setKneel(hela, 0);
        hela.userData.rig.rotation.x = t < 101.4 ? 0 : lerp(0, -1.2, ease(seg(t, 101.4, 102.4)));
    }
    poseHela(t);
    hela.visible = thorRail.visible = loc === 'balcony';

    // Listrik di tangan Thor (1:37) sampai petir menyambar
    const spark = t >= 97.2 && t < SWITCH.toAsgard ? ease(seg(t, 97.2, 97.8)) : 0;
    const handPos = mark(thorRail, 'rhand'); // percikan (garis) tetap di ruang dunia
    handGlow.material.opacity = spark * (0.7 + 0.3 * Math.random());
    handLight.intensity = spark * (2 + 2 * Math.random());
    sparkMat.opacity = spark;
    if (spark > 0) sparks.forEach((s) => crackle(s, handPos, 0.18));

    // --- Padang: Thor berdiri, berbalik ke Odin (0:23), berlutut (0:29); Odin pergi (1:10) dan memudar ---
    thorField.visible = t >= SWITCH.toField && t < SWITCH.toBalcony;
    thorField.rotation.y = PI * ease(seg(t, 22.6, 24.2)) + 0.15 * Math.sin(t * 0.7) * (1 - seg(t, 22, 23));
    const kneelF = ease(seg(t, 30.2, 31.2)); // berlutut di potongan ke close-up Thor (0:31)
    if (thorField.userData.model) setKneel(thorField, kneelF);
    else thorField.scale.y = lerp(1, 0.65, kneelF); // placeholder sebelum model termuat

    const walk = ease(seg(t, 71.2, 87));
    odin.position.copy(ODIN_SPOT).add(new V3(0, 0, -14 * walk));
    const lookBack = seg(t, 79.4, 80.4) * (1 - seg(t, 85, 86));
    odin.rotation.y = PI * ease(seg(t, 70.2, 71.2)) - 0.8 * ease(lookBack); // berbalik pergi, lalu menoleh ke Thor
    // Odin: muncul di kilasan vision, lalu baru terlihat saat Thor berbalik (0:23); memudar saat pergi
    const op = t < SWITCH.toField ? 1 : seg(t, 23.0, 23.8) * (1 - seg(t, 84.5, 87.5));
    odin.visible = loc === 'field' && op > 0;
    odin.traverse((o) => { if (o.isMesh) { o.material.opacity = op; o.castShadow = op > 0.3; } });

    // --- Mata kiri Thor menyala: 1:40 di pagar, 2:05 di Asgard ---
    const glowRail = t >= 100.2 && t < SWITCH.toAsgard ? ease(seg(t, 100.2, 100.8)) : 0;
    const glowAsg = t >= 124.4 ? ease(seg(t, 124.4, 125.2)) : 0;
    const glow = Math.max(glowRail, glowAsg);
    eyeGlows.forEach((g, i) => {
        g.material.opacity = i === 0 ? glowRail : glowAsg;
        g.scale.setScalar(0.09 + 0.02 * Math.sin(t * 30) * glow); // berdenyut seperti listrik
    });
    eyeGlows[glowRail > 0 ? 0 : 1].getWorldPosition(eyeLight.position);
    eyeLight.intensity = 0.8 * glow;

    // --- Asgard: Thor terbang di dalam petir lalu mendarat ---
    const fp = seg(t, FLIGHT[0], FLIGHT[1]);
    thorAsgard.visible = t >= FLIGHT[0];
    const flying = t >= FLIGHT[0] && t < FLIGHT[1];
    thorAsgard.position.copy(flightPath.getPoint(fp));
    const dir = flightPath.getTangent(fp);
    thorAsgard.rotation.y = flying ? Math.atan2(dir.x, dir.z) : 0;
    if (thorAsgard.userData.rig) thorAsgard.userData.rig.rotation.x = flying ? PI / 2 - 0.3 : 0; // kepala ke depan saat terbang
    flyGlow.material.opacity = flying ? 0.9 : 0;
    thorBoltLight.intensity = t >= FLIGHT[0] ? (flying ? 80 : 30) + Math.random() * 40 : 0;

    // Suasana lokasi
    const m = moods[loc];
    const o = locOrigin[loc];
    sun.position.copy(o).add(m.sunOff);
    sun.target.position.copy(o).add(m.center);
    sun.color.set(m.sun[0]);
    sun.intensity = m.sun[1];
    hemi.intensity = m.hemi;
    ambient.color.set(m.amb[0]);

    // Kilat petir: white-out + point light + bolt (bolt tidak dipakai di kilasan vision)
    const { f, idx } = flashAmount(t);
    if (idx !== boltPeak && f > 0) { boltPeak = idx; regenBolt(camTarget); }
    boltMat.opacity = idx >= 0 && flashPeaks[idx][1] > 0.2 ? f : 0;
    flashLight.position.copy(camTarget).add(new V3(0, 25, 0));
    flashLight.intensity = f * 800;
    ambient.intensity = m.amb[1] + f * 6;
    const bg = new THREE.Color(m.bg).lerp(white, f * 0.85);
    scene.background = bg;
    scene.fog.color.copy(bg);
    scene.fog.near = m.fog[0];
    scene.fog.far = m.fog[1];

    // Toggle demo lighting
    ambient.visible = lighting.ambientOn;
    sun.visible = hemi.visible = lighting.diffuseOn;
}

// =====================================================================
// KONTRAK world.js: hanya ini yang boleh dipakai file lain.
// Ganti nama / arti salah satu export = WAJIB kabari partner (Orang A).
// =====================================================================
export {
    // dipakai camera.js
    BALCONY, FIELD, ASGARD, RAIL_TOP, // posisi lokasi, tinggi atas pagar
    SWITCH, VISIONS, END,            // detik pindah lokasi, kilasan Odin, durasi cutscene
    flashPeaks, locationAt,          // jadwal kilat petir [detik, lebar], lokasi pada detik t
    hela, thorRail, thorField, odin, loki, thorAsgard, // karakter (Group, userData.h = tinggi, userData.drop = turun saat berlutut)
    head, eye, mark,                 // titik kepala / mata kiri / penanda tulang ('rhand', 'lhand') di dunia
    colliders,                       // Box3 yang ditabrak kamera
    // dipakai main.js
    updateWorld,                     // updateWorld(t, camTarget): camTarget dikirim main.js
    lighting, toggleSpecular,        // toggle demo ambient/diffuse/specular
    colliderHelpers,                 // kotak debug collider (tombol H)
};
