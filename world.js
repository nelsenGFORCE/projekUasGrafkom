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
const THRONE = new V3(0, 0, 0);     // ruang takhta Hela
const FIELD = new V3(300, 0, 0);    // padang rumput (penglihatan Odin)
const ASGARD = new V3(0, 0, -400);  // kota Asgard + medan perang
// Detik pindah lokasi (white-out kilat petir) dan durasi cutscene
const SWITCH = { toField: 17.7, toThrone: 92, toAsgard: 104.8 };
const END = 128;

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

// Mata Thor menyala (1:40)
const eyeLight = new THREE.PointLight(0x9fc4ff, 0, 8);
scene.add(eyeLight);

// Petir di sekitar Thor di Asgard (2:04)
const thorBoltLight = new THREE.PointLight(0x9fc4ff, 0, 20);
scene.add(thorBoltLight);

// Suasana tiap lokasi: background + fog (environment) + warna lampu
const moods = {
    throne: { bg: 0x1a1210, fog: [10, 70], amb: [0xffd9b0, 0.25], hemi: 0.3, sun: [0xffc080, 1.2], sunOff: new V3(5, 30, 15), center: new V3(0, 0, -3) },
    field: { bg: 0x8a8f96, fog: [25, 160], amb: [0xdde3ea, 0.55], hemi: 0.6, sun: [0xffffff, 0.6], sunOff: new V3(20, 40, 10), center: new V3(0, 0, 5) },
    asgard: { bg: 0x141a2a, fog: [30, 220], amb: [0x8090c0, 0.15], hemi: 0.25, sun: [0x9fb0ff, 0.6], sunOff: new V3(20, 50, 20), center: new V3(0, 0, -25) },
};
const locOrigin = { throne: THRONE, field: FIELD, asgard: ASGARD };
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
// OBJEK SCENE (placeholder)
// =====================================================================
const colliders = [];      // Box3 statis untuk collision kamera (Meet 10)
const colliderHelpers = [];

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

// Karakter: kapsul (badan) + bola (kepala). Ganti dengan GLTF aktor.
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

// Titik kepala dunia (dipakai sebagai target kamera)
function head(p) {
    return p.position.clone().add(new V3(0, p.userData.h * 0.92 * p.scale.y, 0));
}

// --- Ruang takhta ---
addGround(THRONE, 120, 0x5a4a3a);
const stone = phong(0x8a7f70, 0x333333, 20);
for (let i = 0; i < 4; i++) {
    for (const x of [-9, 9]) addBox(scene, new V3(2, 16, 2), THRONE.clone().add(new V3(x, 8, -15 + i * 8)), stone, true); // pilar
}
addBox(scene, new V3(14, 1, 5), THRONE.clone().add(new V3(0, 9.5, -16)), stone, true); // balkon
addBox(scene, new V3(6, 1, 4), THRONE.clone().add(new V3(0, 0.5, -6)), stone);          // dais takhta
const curtain = new THREE.Mesh(new THREE.PlaneGeometry(30, 20), phong(0x6a0a0a, 0x110000, 5, { side: THREE.DoubleSide }));
curtain.position.copy(THRONE).add(new V3(0, 10, -19));
curtain.receiveShadow = true;
scene.add(curtain);

// Hela: helm hitam mengkilap (demo specular)
const hela = makePerson(phong(0x0f2a1a, 0x88ffaa, 80), 1.8, phong(0x111111, 0xffffff, 120));
// Thor dirantai (berlutut), armor metalik (specular tinggi)
const thorArmor = phong(0x2a2f38, 0xffffff, 120);
const thorChained = makePerson(thorArmor, 1.9);
addCape(thorChained);
thorChained.position.copy(THRONE).add(new V3(2.5, 0, 2));
thorChained.rotation.y = Math.PI;
thorChained.scale.y = 0.7;

// --- Padang rumput ---
addGround(FIELD, 500, 0x4f6b3a);
const thorField = makePerson(thorArmor, 1.9);
addCape(thorField);
const odinMat = phong(0xd8cdb8, 0x222222, 10, { transparent: true }); // transparency: Odin memudar
const odin = makePerson(odinMat, 1.85, phong(0xe8e0d0, 0x222222, 10, { transparent: true }));
odin.rotation.y = Math.PI;

// --- Asgard + medan perang ---
addGround(ASGARD, 500, 0x3a3f4a);
// Lantai juga collider supaya kamera tidak menembus tanah (1:50)
const groundBB = new THREE.Box3(ASGARD.clone().add(new V3(-250, -5, -250)), ASGARD.clone().add(new V3(250, 0.4, 250)));
colliders.push(groundBB);
const gold = phong(0xc9a24a, 0xffffff, 90);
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
thorAsgard.position.copy(ASGARD).add(new V3(30, 0, -52));
thorAsgard.visible = false;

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
        o.material = phong(0xffffff, specular, shininess, { map: o.material.map, transparent });
    });
}

// Turunkan lengan dari T-pose/A-pose: putar tulang lengan atas (di ruang dunia,
// karena sumbu lokal tiap rig beda) supaya arah bahu->siku menunjuk ke bawah.
function lowerArms(root, upperArm) {
    root.updateMatrixWorld(true);
    root.traverse((bone) => {
        if (!bone.isBone || !upperArm.test(bone.name)) return;
        let elbow = null; // siku bisa cucu (mis. lewat tulang twist/roll)
        bone.traverse((c) => { if (!elbow && c !== bone && /fore/i.test(c.name)) elbow = c; });
        if (!elbow) return;
        const from = elbow.getWorldPosition(new V3()).sub(bone.getWorldPosition(new V3())).normalize();
        const to = new V3(from.x * 0.2, -1, from.z * 0.2).normalize();
        const turn = new THREE.Quaternion().setFromUnitVectors(from, to);
        const parentQ = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
        bone.quaternion.copy(parentQ.multiply(turn.multiply(bone.getWorldQuaternion(new THREE.Quaternion()))));
        bone.updateMatrixWorld(true);
    });
}

function attachModel(person, model) {
    person.children.forEach((c) => (c.visible = false)); // sembunyikan placeholder
    person.scale.y = 1;
    person.userData.model = true;
    person.add(model);
}

loader.load('thor.glb', (gltf) => {
    toPhong(gltf.scene, 0x777777, 60);
    lowerArms(gltf.scene, /UpperArm/);
    for (const p of [thorChained, thorField, thorAsgard]) attachModel(p, SkeletonUtils.clone(gltf.scene));
});
loader.load('hela.glb', (gltf) => {
    toPhong(gltf.scene, 0x99bbaa, 90);
    lowerArms(gltf.scene, /^(Left|Right)Arm_/);
    attachModel(hela, gltf.scene);
});
loader.load('odin.glb', (gltf) => {
    toPhong(gltf.scene, 0x222222, 10, true); // transparent: Odin memudar
    lowerArms(gltf.scene, /^(Left|Right)Arm_/);
    attachModel(odin, gltf.scene);
});

// =====================================================================
// PETIR: tube bercahaya (transparan, additive) + flash white-out
// =====================================================================
const flashPeaks = [SWITCH.toField - 0.05, SWITCH.toThrone, 102.7, SWITCH.toAsgard, 108.7, 109.6, 119.0, 121.2, 123.5];
const boltMat = new THREE.MeshBasicMaterial({ color: 0xe6eeff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
const bolt = new THREE.Mesh(new THREE.BufferGeometry(), boltMat);
scene.add(bolt);
let boltPeak = -1;

function flashAmount(t) {
    let f = 0, idx = -1;
    flashPeaks.forEach((p, i) => {
        const v = Math.max(0, 1 - Math.abs(t - p) / 0.35);
        if (v > f) { f = v; idx = i; }
    });
    return { f, idx };
}

function regenBolt(target) {
    const pts = [];
    const start = target.clone().add(new V3((Math.random() - 0.5) * 30, 50, -25));
    const end = new V3(target.x + (Math.random() - 0.5) * 6, 0, target.z - 8);
    for (let i = 0; i <= 10; i++) {
        const p = start.clone().lerp(end, i / 10);
        if (i > 0 && i < 10) p.add(new V3((Math.random() - 0.5) * 4, 0, (Math.random() - 0.5) * 4));
        pts.push(p);
    }
    bolt.geometry.dispose();
    bolt.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.18, 6, false);
}

// =====================================================================
// UPDATE DUNIA (gerak karakter + lighting) berdasarkan waktu
// camTarget = titik yang sedang dilihat kamera (dari camera.js), untuk posisi petir
// =====================================================================
const white = new THREE.Color(0xffffff);

function locationAt(t) {
    if (t < SWITCH.toField) return 'throne';
    if (t < SWITCH.toThrone) return 'field';
    if (t < SWITCH.toAsgard) return 'throne';
    return 'asgard';
}

function updateWorld(t, camTarget) {
    // Hela melompat dari balkon (parabola)
    const hp = seg(t, 0, 2.3);
    hela.position.copy(THRONE).add(new V3(0, lerp(10, 0, hp) + Math.sin(hp * PI) * 3, lerp(-15, -3, hp)));

    // Thor berjalan di padang, lalu berlutut
    thorField.position.copy(FIELD).add(new V3(0, 0, lerp(-15, 2, seg(t, 17.7, 31))));
    // shortcut: berlutut = placeholder dipipihkan; model asli butuh animasi berlutut (Mixamo)
    if (!thorField.userData.model) thorField.scale.y = lerp(1, 0.65, ease(seg(t, 86.2, 87.2)));

    // Odin berjalan pergi dan memudar (transparency)
    odin.position.copy(FIELD).add(new V3(0, 0, 14 + 10 * ease(seg(t, 80.4, 86.2))));
    const op = 1 - seg(t, 82, 86);
    odin.traverse((o) => { if (o.isMesh) { o.material.opacity = op; o.castShadow = op > 0.3; } });

    // Mata Thor menyala
    eyeLight.position.copy(head(thorChained));
    eyeLight.intensity = t >= 100.2 && t < 104.8 ? 20 * ease(seg(t, 100.2, 100.8)) : 0;

    // Thor muncul di Asgard dikelilingi petir
    thorAsgard.visible = t >= 123.7;
    thorBoltLight.position.copy(head(thorAsgard));
    thorBoltLight.intensity = thorAsgard.visible ? 30 + Math.random() * 40 : 0;

    // Suasana lokasi
    const loc = locationAt(t);
    const m = moods[loc];
    const o = locOrigin[loc];
    sun.position.copy(o).add(m.sunOff);
    sun.target.position.copy(o).add(m.center);
    sun.color.set(m.sun[0]);
    sun.intensity = m.sun[1];
    hemi.intensity = m.hemi;
    ambient.color.set(m.amb[0]);

    // Kilat petir: white-out + point light + bolt
    const { f, idx } = flashAmount(t);
    if (idx !== boltPeak && f > 0) { boltPeak = idx; regenBolt(camTarget); }
    boltMat.opacity = f;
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
    THRONE, FIELD, ASGARD,           // posisi lokasi
    SWITCH, END,                     // detik pindah lokasi, durasi cutscene
    flashPeaks, locationAt,          // jadwal kilat petir, lokasi pada detik t
    hela, thorChained, thorField, odin, loki, thorAsgard, // karakter (Group, userData.h = tinggi)
    head,                            // titik kepala (target kamera)
    colliders,                       // Box3 yang ditabrak kamera
    // dipakai main.js
    updateWorld,                     // updateWorld(t, camTarget): camTarget dikirim main.js
    lighting, toggleSpecular,        // toggle demo ambient/diffuse/specular
    colliderHelpers,                 // kotak debug collider (tombol H)
};
