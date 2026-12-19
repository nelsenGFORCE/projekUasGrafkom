import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { V3, lerp, seg, ease, PI, scene } from './core.js';
import { noiseTexture, skyDome as makeSkyDome, meadow } from './assets/scenery.js'; // dari branch job-b (Orang B)
import { buildBalcony, buildAsgardCity, bifrostMaterial } from './assets/sets.js';
import { buildOdin, buildHeimdall, buildKorg, berserkerFactory } from './assets/characters.js'; // karakter prosedural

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
    balcony: { sky: 0xb79c80, bg: 0x4c5562, fog: [60, 700], amb: [0xd8c8b4, 0.28], hemi: 0.4, sun: [0xffd6a8, 0.85], sunOff: new V3(-10, 25, -25), center: new V3(0, 0, 2) }, // senja keemasan (film 0:00); cahaya dari arah luar: wajah Hela & Thor terang
    field: { sky: 0x9ba3aa, bg: 0x4a5058, fog: [40, 420], amb: [0xdde3ea, 0.5], hemi: 0.55, sun: [0xf2f4f6, 0.55], sunOff: new V3(20, 40, 10), center: new V3(0, 0, -3) },
    asgard: { sky: 0x5d6982, bg: 0x262d3c, fog: [80, 600], amb: [0x8090c0, 0.25], hemi: 0.35, sun: [0xb0bcff, 0.7], sunOff: new V3(-60, 80, 60), center: new V3(-20, 0, 0) }, // langit badai, cahaya dingin
};
// 1:42-1:44 langit di atas balkon berubah jadi badai biru gelap penuh kilat (film)
moods.storm = { ...moods.balcony, sky: 0x4a6c80, bg: 0x16222e, amb: [0x9db4d0, 0.3], hemi: 0.3, sun: [0xa8c4ff, 0.6] };
const locOrigin = { balcony: BALCONY, field: FIELD, asgard: ASGARD };
scene.fog = new THREE.Fog(0x000000, 10, 100);

// Langit berawan badai (environment): kubah ShaderMaterial dari job-b, awan noise bergerak pelan,
// gradasi horizon -> zenit per lokasi, memutih saat kilat; ikut titik bidik kamera, tidak terkena fog
THREE.MathUtils.seededRandom(2077); // noise sama tiap dibuka
const noise = noiseTexture();
const skyDome = makeSkyDome(noise);
skyDome.scale.setScalar(800 / 470); // radius 800 m seperti kubah lama (jurang & pegunungan tetap di dalamnya)
scene.add(skyDome);
// Lantai batu bertekstur noise + bump (job-b): repeat sesuai ukuran lantai
const floorMat = (color, specular, shininess, rx, ry) => {
    const map = noise.clone();
    map.repeat.set(rx, ry);
    map.needsUpdate = true;
    return phong(color, specular, shininess, { map, bumpMap: map, bumpScale: 0.07 });
};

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
    const geo = new THREE.PlaneGeometry(0.9, 1.3, 6, 12);
    geo.userData.rest = geo.attributes.position.array.slice(); // posisi awal: dipakai untuk animasi berkibar
    const cape = new THREE.Mesh(geo, phong(0x8b0000, 0x220000, 10, { side: THREE.DoubleSide }));
    cape.position.set(0, person.userData.h * 0.55, -0.4);
    cape.castShadow = true;
    person.add(cape);
    person.userData.cape = cape;
}
// Jubah berkibar: tepi atas tetap di bahu, makin ke bawah makin terseret ke belakang (k = kekuatan angin)
function flapCape(person, t, k) {
    const cape = person.userData.cape;
    if (!cape) return;
    const pos = cape.geometry.attributes.position, rest = cape.geometry.userData.rest;
    for (let i = 0; i < pos.count; i++) {
        const x = rest[i * 3], y = rest[i * 3 + 1];
        const d = (0.65 - y) / 1.3; // 0 di bahu, 1 di ujung bawah
        const wave = Math.sin(t * 14 - d * 7 + x * 3) * 0.12 * d + Math.sin(t * 23 + x * 9) * 0.04 * d;
        pos.setXYZ(i, x * (1 + 0.25 * d * k), y + (0.65 - y) * 0.55 * k, -(d * d) * 1.1 * k + wave * k);
    }
    pos.needsUpdate = true;
    cape.geometry.computeVertexNormals();
    cape.rotation.x = -0.5 * k; // terangkat ke belakang oleh angin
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
// Set balkon prosedural (assets/sets.js): pagar filigri emas, fasad relief, kolom beralur, tirai merah,
// sirip miring, menara di luar pagar, pegunungan bersalju. Disembunyikan di luar lokasi balkon.
const balconySet = buildBalcony(BALCONY, phong, RAIL_TOP);
scene.add(balconySet);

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
// tanah berbukit + ~45 ribu rumpun rumput yang bergoyang tertiup angin (shader), dari job-b
const fieldSet = new THREE.Group();
fieldSet.position.copy(FIELD);
scene.add(fieldSet);
const wind = meadow(fieldSet, noise, phong);
{
    // laut kelabu di bawah tebing (di belakang Odin, arah -Z), menyatu dengan kabut di cakrawala
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000).rotateX(-PI / 2), phong(0x3e4a55, 0x8899aa, 30));
    sea.position.set(0, -18, -1400);
    fieldSet.add(sea);
    // batu-batu besar berserakan di rumput kiri-kanan Odin
    const rockMat = phong(0x6d6a63, 0x111111, 6, { flatShading: true });
    const rr = (k) => { const x = Math.sin(k * 127.1) * 43758.5453; return x - Math.floor(x); };
    for (let i = 0; i < 26; i++) {
        const side = i % 2 ? 1 : -1;
        const g = new THREE.IcosahedronGeometry(1, 1);
        const pp = g.attributes.position;
        for (let j = 0; j < pp.count; j++) pp.setXYZ(j, pp.getX(j) * (1 + 0.25 * rr(i * 31 + j)), pp.getY(j) * (0.9 + 0.2 * rr(j * 7 + i)), pp.getZ(j) * (1 + 0.25 * rr(i + j * 13)));
        g.computeVertexNormals();
        const s = 0.25 + rr(i * 3.1) * (i < 8 ? 1.3 : 0.6);
        const rock = new THREE.Mesh(g, rockMat);
        rock.scale.set(s * 1.4, s * 0.55, s);
        rock.rotation.y = rr(i * 9.7) * 6;
        rock.position.set(side * (3.5 + rr(i * 5.3) * 14), 0.05, -9 - rr(i * 2.2) * 15);
        rock.castShadow = rock.receiveShadow = true;
        fieldSet.add(rock);
    }
}
const thorField = makePerson(thorArmor, 1.9);
addCape(thorField);
thorField.position.copy(FIELD);
const odinMat = phong(0xd8cdb8, 0x222222, 10, { transparent: true }); // transparency: Odin memudar
const odin = makePerson(odinMat, 1.85, phong(0xe8e0d0, 0x222222, 10, { transparent: true }));
const ODIN_SPOT = at(FIELD, -0.38, 0, -6.5); // tepat di belakang Thor segaris kamera dolly: tertutup badan Thor sampai kamera berpindah

// --- Asgard (film 1:45-2:08): Jembatan Pelangi (Bifrost) memanjang di sumbu X di atas jurang,
// gerbang emas + kota menara di ujung -X, pasukan Hela berbaris di jembatan ---
const A = ASGARD;
addGround(at(A, 0, -60, 0), 4000, 0x1a2030); // lebih besar dari kubah langit (r 800) supaya tepinya tak terlihat                                   // laut/jurang jauh di bawah
const deck = phong(0x6c7686, 0x8899bb, 60);
const deckFloor = bifrostMaterial(phong); // kaca gelap bergurat cahaya pelangi (film 2:04)
addBox(scene, new V3(420, 1.2, 16), at(A, 40, -0.6, 0), deckFloor, true);          // lantai jembatan (collider)
const rainbow = new THREE.Mesh(new THREE.PlaneGeometry(420, 3), new THREE.MeshBasicMaterial({ color: 0x7fd6ff, transparent: true, opacity: 0.35 }));
rainbow.rotation.x = -PI / 2;
rainbow.position.copy(at(A, 40, 0.02, 0));                                    // jalur cahaya pelangi (transparan)
scene.add(rainbow);
for (const z of [-7.6, 7.6]) {
    addBox(scene, new V3(420, 0.25, 0.4), at(A, 40, 1.25, z), deck);           // palang atas pagar jembatan
    for (let x = -168; x <= 248; x += 6) addBox(scene, new V3(0.5, 1.3, 0.5), at(A, x, 0.65, z), deck);
}
// Tampak samping (film 1:58): pilar besar di tepi jembatan + garis cahaya pelangi di sisi lantai
const stripTex = (() => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 4;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 256, 0);
    ['#1fd1ff', '#1fff8a', '#ff2bd6', '#2b7bff', '#1fd1ff'].forEach((col, i) => grad.addColorStop(i / 4, col));
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 4);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.repeat.x = 6;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
})();
for (const z of [-8.02, 8.02]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(420, 0.3), new THREE.MeshBasicMaterial({ map: stripTex, side: THREE.DoubleSide }));
    strip.position.copy(at(A, 40, -0.45, z));
    scene.add(strip);
    for (let x = -166; x <= 246; x += 12) addBox(scene, new V3(1.4, 3.0, 1.6), at(A, x, 0.3, z * 1.04), deck);
}
// Daratan kota + menara emas (tampak atas 1:51) dan gerbang emas di ujung jembatan (latar close-up 2:06)
addBox(scene, new V3(160, 4, 160), at(A, -150, -2, 0), darkStone, true);
// Kota, gugus menara istana, gerbang sabit emas, tiang pengapit jembatan (assets/sets.js)
const asgardSet = new THREE.Group();
asgardSet.position.copy(A);
scene.add(asgardSet);
buildAsgardCity(asgardSet, phong);
// Pasukan monster Hela (berserker berzirah, helm bertanduk, tombak): satu gerombolan rapat yang menyerbu
// ke satu arah (-X, ke gerbang). Thor menukik ke barisan depan mereka (film 1:58-2:04, tampak samping).
const HORDE_C = at(A, -42, 0, 0); // titik pendaratan Thor
const HORDE_RUN = 117.8;          // mulai berlari menyerbu
// x barisan depan gerombolan: berbaris pelan, lalu lari ~5 m/s sampai melewati titik pendaratan
const hordeFront = (t) => t < HORDE_RUN ? lerp(5, -28, seg(t, SWITCH.toAsgard, HORDE_RUN)) : lerp(-28, -43, seg(t, HORDE_RUN, 124.2)); // slow-mo; barisan depan berhenti tepat di bawah Thor (x -42), tidak ada monster di belakangnya
const armor = [phong(0x262b36, 0x8894aa, 50), phong(0x1e2129, 0x8894aa, 50), phong(0x30333a, 0x8894aa, 50)];
const horde = [];
let zr = 11;
const zrnd = () => ((zr = (zr * 16807) % 2147483647) / 2147483647); // acak tetap
const makeBerserker = berserkerFactory(phong); // zirah, helm bertanduk, mata hijau (assets/characters.js)
for (let i = 0; i < 170; i++) {
    const { group: g, legs } = makeBerserker(i % 10 < 3 ? 1 : 0, armor[i % 3]); // 30% pedang + perisai, sisanya tombak
    // makin rapat & ramai di barisan depan (base.x kecil), ekor gerombolan memanjang ke belakang (+X)
    const base = new V3(Math.pow(zrnd(), 1.7) * 32, 0, (zrnd() * 2 - 1) * 6.6);
    g.scale.setScalar(0.92 + zrnd() * 0.22);
    g.userData = { base, ph: zrnd() * 10, legs };
    g.rotation.order = 'YXZ'; // putar badan dulu, baru condong/terjengkang di sumbu lokal
    scene.add(g);
    horde.push(g);
}
// Loki (film 1:53): placeholder berjubah hijau (diganti loki.glb setelah dimuat), rambut hitam, helm emas bertanduk melengkung
const loki = makePerson(phong(0x123018, 0x335544, 30), 1.85);
const lokiHair = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 10, 0, 2 * PI, 0, PI * 0.55), phong(0x0b0b0b, 0x444444, 40));
lokiHair.position.y = 1.7;
lokiHair.rotation.x = -0.75; // menutup atas & belakang kepala, wajah terbuka
const lokiHelm = new THREE.Group();
lokiHelm.add(new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.04, 6, 24), gold).rotateX(PI / 2 - 0.3));
for (const sx of [-1, 1]) {
    const horn = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.045, 6, 16, PI * 0.55), gold);
    horn.position.set(sx * 0.12, 0.05, -0.35);
    horn.rotation.set(0, PI / 2, sx > 0 ? 0.3 : PI - 0.3); // melengkung ke atas-belakang
    lokiHelm.add(horn);
}
lokiHelm.position.y = 1.78;
loki.add(lokiHair, lokiHelm);
loki.position.copy(at(A, -58, 0, -4)); // dekat gerbang, di luar frame wide shot pasukan
loki.rotation.y = 0.5; // menghadap kamera close-up, sedikit ke arah datangnya Thor
// Korg (film 1:48): manusia batu besar, menengadah ke langit
const rockMat = phong(0x6d7178, 0x222222, 8, { flatShading: true });
const korg = makePerson(rockMat, 2.6, rockMat); // diganti model batu prosedural setelah fungsi rig siap (lihat bawah)
korg.position.copy(at(A, -27, 0, -5.5)); // di tepi gerombolan, tidak menghalangi crane
korg.rotation.y = 0.2;
// Heimdall (film 1:46): bertarung dengan pedang Hofund di barisan depan pasukan Hela
const heimdall = makePerson(phong(0x4a3324), 1.92);
heimdall.rotation.y = PI / 2; // menghadap +X, ke arah pasukan yang datang

const thorAsgard = makePerson(thorArmor, 1.9);
addCape(thorAsgard);
const LANDING = HORDE_C; // tepat di tengah gerombolan, di depan gerbang emas
thorAsgard.position.copy(LANDING);
thorAsgard.visible = false;
// Thor terbang di dalam petir: dari awan kanan atas (1:56) menukik menyeberang frame wide shot, mendarat 2:04,2
const flightPath = new THREE.CatmullRomCurve3([at(A, -130, 70, 4), at(A, -90, 40, 3), at(A, -62, 16, 1), LANDING]); // langsung dari kanan atas kamera samping (-X), menukik ke barisan depan
const FLIGHT = [115.6, 124.2];
// Jejak petir di belakang Thor (tube transparan additive, dibentuk ulang tiap frame dengan getaran acak)
const trailMat = new THREE.MeshBasicMaterial({ color: 0xcfe0ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
const trails = Array.from({ length: 5 }, () => new THREE.Mesh(new THREE.BufferGeometry(), trailMat)); // 1 inti + 4 cabang petir
trails.forEach((tr) => scene.add(tr));
// Gelombang kejut pendaratan (cincin transparan melebar) + retakan listrik di lantai
const shock = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.2, 48), new THREE.MeshBasicMaterial({ color: 0xbfd4ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
shock.rotation.x = -PI / 2;
shock.position.copy(LANDING).add(new V3(0, 0.05, 0));
scene.add(shock);
const groundSparkMat = new THREE.LineBasicMaterial({ color: 0xdde8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending });
const groundSparks = Array.from({ length: 8 }, () => new THREE.Line(new THREE.BufferGeometry(), groundSparkMat));
groundSparks.forEach((s) => scene.add(s));
// Asap di atas kota (sprite transparan, tampak atas 1:51)
const smokeTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(70,72,80,0.75)');
    grad.addColorStop(1, 'rgba(70,72,80,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
})();
for (let i = 0; i < 40; i++) {
    const sm = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false }));
    sm.position.copy(at(A, -150 + Math.cos(i * 1.3) * (20 + i * 1.6), 25 + (i % 5) * 8, Math.sin(i * 1.3) * (20 + i * 1.6)));
    sm.scale.setScalar(30 + (i % 4) * 10);
    scene.add(sm);
}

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

// Rig tubuh untuk pose prosedural (jalan, jongkok, napas). re: regex tulang per bagian, [kiri, kanan] untuk anggota badan.
// Rest dicatat setelah lowerArms, jadi reset = lengan turun & kaki lurus.
function makeBody(model, re) {
    model.updateMatrixWorld(true);
    const P = (o) => o.getWorldPosition(new V3());
    const limb = (a, b, c) => [0, 1].map((i) => {
        const l = { upper: findBone(model, re[a][i]), fore: findBone(model, re[b][i]), hand: findBone(model, re[c][i]) };
        l.len = [P(l.upper).distanceTo(P(l.fore)), P(l.fore).distanceTo(P(l.hand))];
        l.side = i === 0 ? 1 : -1; // kiri karakter = +X model
        return l;
    });
    const b = { legs: limb('thigh', 'calf', 'foot'), arms: limb('arm', 'fore', 'hand'),
        spine: findBone(model, re.spine), neck: findBone(model, re.neck), head: findBone(model, re.head) };
    b.footY = P(b.legs[0].hand).y; // tinggi pergelangan kaki dari lantai saat berdiri
    b.all = [...b.legs, ...b.arms].flatMap((l) => [l.upper, l.fore, l.hand]).concat([b.spine, b.neck, b.head]);
    b.rest = b.all.map((o) => o.quaternion.clone());
    return b;
}
function resetBody(b) { b.all.forEach((o, i) => o.quaternion.copy(b.rest[i])); }
// sumbu dunia karakter: kiri (L), depan (F), atas (U)
function bodyAxes(person) {
    person.updateMatrixWorld(true);
    const q = person.userData.rig.getWorldQuaternion(new THREE.Quaternion());
    return { L: new V3(1, 0, 0).applyQuaternion(q), F: new V3(0, 0, 1).applyQuaternion(q), U: new V3(0, 1, 0) };
}
const dirOf = (...terms) => terms.reduce((a, [v, k]) => a.addScaledVector(v, k), new V3()).normalize();
// Kaki menapak: geser rig naik/turun supaya pergelangan kaki terendah tepat setinggi footY di atas lantai
function plant(person, b) {
    const rig = person.userData.rig;
    rig.position.y = 0;
    person.updateMatrixWorld(true);
    const low = Math.min(...b.legs.map((l) => l.hand.getWorldPosition(new V3()).y));
    rig.position.y = person.position.y + b.footY - low;
}
// Siklus jalan: phase dalam radian (2 PI = dua langkah), amt 0..1
function walkPose(person, b, phase, amt) {
    const { L, F, U } = bodyAxes(person);
    const D = U.clone().negate();
    b.legs.forEach((l, i) => {
        const ph = phase + i * PI;
        const swing = 0.38 * amt * Math.sin(ph);                    // paha maju-mundur
        const knee = amt * (0.12 + 0.6 * Math.max(0, Math.cos(ph))); // lutut menekuk saat kaki diayun ke depan
        aim(l.upper, l.fore, dirOf([D, Math.cos(swing)], [F, Math.sin(swing)]));
        aim(l.fore, l.hand, dirOf([D, Math.cos(swing - knee)], [F, Math.sin(swing - knee)]));
    });
    b.arms.forEach((a, i) => { // lengan berayun berlawanan dengan kaki di sisi yang sama
        const sw = 0.3 * amt * Math.sin(phase + (1 - i) * PI);
        aim(a.upper, a.fore, dirOf([D, 1], [F, sw], [L, 0.22 * a.side]));
        aim(a.fore, a.hand, dirOf([D, 1], [F, sw + 0.15 * amt], [L, 0.12 * a.side]));
    });
    bend(b.spine, L, 0.06 * amt + 0.03 * amt * Math.sin(phase * 2)); // condong ke depan, mengangguk tiap langkah
    bend(b.spine, U, 0.06 * amt * Math.sin(phase));                  // pinggul memutar
}
// Napas + gerak kepala kecil (tidak pernah diam total seperti patung)
function idlePose(person, b, t, talk = 0) {
    const { L, U } = bodyAxes(person);
    bend(b.spine, L, 0.025 * Math.sin(t * 1.6));
    bend(b.neck, L, 0.04 * Math.sin(t * 0.9) + talk * 0.05 * Math.sin(t * 4.3) * Math.sin(t * 1.1));
    bend(b.head, U, 0.07 * Math.sin(t * 0.45) + talk * 0.04 * Math.sin(t * 2.7));
}
// Pendaratan superhero: jongkok kaki lebar, kepalan kanan menghantam lantai, kepala menunduk. c 0..1
// Terbang di dalam petir (film 1:58-2:04): badan condong menukik, kepalan kanan memimpin ke depan-bawah,
// lengan kiri terseret ke belakang, lutut kiri ditekuk ke dada, kaki kanan terseret lurus; semua bergetar diterpa angin
function flyPose(person, b, t) {
    person.updateMatrixWorld(true);
    const q = person.userData.rig.getWorldQuaternion(new THREE.Quaternion());
    const L = new V3(1, 0, 0).applyQuaternion(q), F = new V3(0, 0, 1).applyQuaternion(q), U = new V3(0, 1, 0).applyQuaternion(q);
    const D = U.clone().negate(), B = F.clone().negate();
    const j = (f, a) => Math.sin(t * f) * a; // getaran angin
    const [left, right] = b.arms, [ll, rl] = b.legs;
    bend(b.spine, L, -0.15 + j(5.1, 0.05)); // dada membusung menahan angin
    bend(b.neck, L, -0.35 + j(4.3, 0.04)); // kepala menatap ke depan (arah tukikan)
    aim(right.upper, right.fore, dirOf([F, 1], [D, 0.35], [L, -0.15 + j(6.2, 0.06)]));
    aim(right.fore, right.hand, dirOf([F, 1], [D, 0.2], [U, j(7.3, 0.08)]));
    aim(left.upper, left.fore, dirOf([B, 0.8], [D, 0.7], [L, 0.45 + j(5.7, 0.1)]));
    aim(left.fore, left.hand, dirOf([B, 1], [D, 0.4], [L, 0.2 + j(8.1, 0.1)]));
    aim(ll.upper, ll.fore, dirOf([F, 0.75], [D, 0.65], [L, 0.12]));          // lutut kiri naik
    aim(ll.fore, ll.hand, dirOf([D, 1], [B, 0.55 + j(9.1, 0.12)]));
    aim(rl.upper, rl.fore, dirOf([D, 1], [B, 0.45 + j(6.6, 0.08)], [L, -0.1])); // kaki kanan terseret
    aim(rl.fore, rl.hand, dirOf([D, 1], [B, 0.75 + j(7.9, 0.15)]));
}

function landPose(person, b, c, look) {
    const { L, F, U } = bodyAxes(person);
    const D = U.clone().negate();
    b.legs.forEach((l, i) => {
        const side = L.clone().multiplyScalar(l.side);
        const back = i === 1 ? 0.55 : 0; // kaki kanan ditarik ke belakang (kuda-kuda)
        aim(l.upper, l.fore, dirOf([D, 1 - 0.82 * c], [F, c * (1 - 1.7 * back)], [side, 0.45 * c]));
        aim(l.fore, l.hand, dirOf([D, 1], [F, -c * (0.4 + 0.9 * back)], [side, 0.1 * c]));
    });
    bend(b.spine, L, 1.0 * c);
    bend(b.neck, L, 0.35 * c - 0.45 * look); // menunduk, lalu menatap ke depan
    plant(person, b);
    person.updateMatrixWorld(true);
    const [left, right] = b.arms;
    const ground = person.position.clone().addScaledVector(F, 0.5).addScaledVector(L, -0.25);
    ground.y += 0.12;
    const hang = right.upper.getWorldPosition(new V3()).addScaledVector(D, 0.55).addScaledVector(L, -0.25);
    reach(right, hang.lerp(ground, c), dirOf([F, -1], [L, -0.6]));
    aim(left.upper, left.fore, dirOf([D, 1], [L, 0.2 + 0.9 * c], [F, -0.4 * c]));
    aim(left.fore, left.hand, dirOf([D, 1], [L, 0.2 + 0.6 * c], [F, -0.2 * c]));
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
let thorArms = [];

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

const THOR_RE = { thigh: [/L-Thigh/, /R-Thigh/], calf: [/L-Calf/, /R-Calf/], foot: [/L-Foot/, /R-Foot/],
    arm: [/L-UpperArm/, /R-UpperArm/], fore: [/L-Forearm/, /R-Forearm/], hand: [/L-Hand/, /R-Hand/], spine: /Spine1/, neck: /Neck/, head: /Head_/ };
loader.load('thor.glb', (gltf) => {
    toPhong(gltf.scene, 0x777777, 60);
    [thorRail, thorField, thorAsgard].forEach((p, i) => {
        const m = SkeletonUtils.clone(gltf.scene);
        addHairCap(m);
        if (p !== thorRail) lowerArms(m, /UpperArm/); // di pagar lengan tetap terbentang di sepanjang pagar
        prepareKneel(m, /Calf/); // dihitung di ruang model, sebelum model ditempel ke karakter
        if (p !== thorRail) p.userData.body = makeBody(m, THOR_RE);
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
                const fingers = [0, 1, 2].map((k) => { const f = findBone(m, new RegExp(`${s}-Finger${k}_`)); return { f, c: f.children.find((o) => o.isBone), rest: f.quaternion.clone() }; });
                return { upper, fore, hand, x, fingers, rest: [upper.quaternion.clone(), fore.quaternion.clone(), hand.quaternion.clone()] };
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
// Odin, Korg, Heimdall: model prosedural (assets/characters.js) dengan kerangka THREE.Bone bernama ala Mixamo
const PROC_RE = { thigh: [/^LeftUpLeg_/, /^RightUpLeg_/], calf: [/^LeftLeg_/, /^RightLeg_/], foot: [/^LeftFoot_/, /^RightFoot_/],
    arm: [/^LeftArm_/, /^RightArm_/], fore: [/^LeftForeArm_/, /^RightForeArm_/], hand: [/^LeftHand_/, /^RightHand_/], spine: /^Spine1_/, neck: /^Neck_/, head: /^Head_/ };
for (const [person, build] of [[odin, buildOdin], [korg, buildKorg], [heimdall, buildHeimdall]]) {
    const m = build(phong);
    person.userData.body = makeBody(m, PROC_RE);
    attachModel(person, m);
}
loader.load('loki.glb', (gltf) => {
    toPhong(gltf.scene, 0x667766, 60); // mantel kulit hijau-hitam sedikit mengkilap
    lowerArms(gltf.scene, /[LR][ _]UpperArm_/); // rig Biped (3ds Max)
    attachModel(loki, gltf.scene);
});

// =====================================================================
// PETIR: tube bercahaya (transparan, additive) + flash white-out
// [detik puncak, lebar]: kilasan vision Odin dibuat singkat (0,15 s) seperti potongan film
// =====================================================================
const flashPeaks = [
    ...VISIONS.flat().map((t) => [t, 0.15]),
    [SWITCH.toField, 0.35], [SWITCH.toBalcony, 0.35], [102.2, 0.35], [102.75, 0.3, 0.1], [103.4, 0.35], [104.0, 0.35], [SWITCH.toAsgard, 0.35],
    [107.8, 0.35], [108.8, 0.35], [109.6, 0.35], [109.15, 0.75], [110.0, 0.6], [110.8, 0.35], [113.4, 0.35], [117.8, 0.35], [124.2, 0.35], // tiap pindah shot jauh = kilat; 124,2 Thor mendarat
];
const boltMat = new THREE.MeshBasicMaterial({ color: 0xe6eeff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
const bolt = new THREE.Mesh(new THREE.BufferGeometry(), boltMat);
scene.add(bolt);
let boltPeak = -1;

function flashAmount(t) {
    let f = 0, idx = -1;
    flashPeaks.forEach(([p, w, s = 1], i) => { // s: kekuatan (kilat di langit tanpa white-out penuh)
        const v = Math.max(0, 1 - Math.abs(t - p) / w) * s;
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
    // 1:37,2: listrik muncul, tangan kanan terangkat sedikit dengan telapak terbuka & jari mengembang
    const open = a => (a.x < 0 && t >= 97.0 && t < SWITCH.toAsgard ? ease(seg(t, 97.0, 97.9)) : 0);
    thorArms.forEach((a) => {
        const o = open(a);
        a.upper.quaternion.copy(a.rest[0]); a.fore.quaternion.copy(a.rest[1]); a.hand.quaternion.copy(a.rest[2]);
        aim(a.upper, a.fore, new V3(a.x, -0.3 + 0.15 * o, -0.15));
        aim(a.fore, a.hand, new V3(a.x, -0.05 + 0.4 * o, -0.2 + 0.05 * Math.sin(t * 0.9 + a.x)));
        a.fingers.forEach((g, k) => {
            g.f.quaternion.copy(g.rest);
            if (!o || !g.c) return;
            const along = a.hand.getWorldPosition(new V3()).sub(a.fore.getWorldPosition(new V3())).normalize();
            const spread = new V3(0, 0, 1).multiplyScalar((k - 1) * 0.6 + (k === 0 ? -0.4 : 0)); // ibu jari ke samping
            const cur = g.c.getWorldPosition(new V3()).sub(g.f.getWorldPosition(new V3())).normalize();
            aim(g.f, g.c, cur.lerp(along.add(spread).add(new V3(0, 0.35, 0)).normalize(), o));
        });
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
    // film 0:17,6-0:22,4: berjalan pelan & limbung ke arah kamera sambil melihat sekeliling, lalu berbalik (0:23)
    const walkD = 2.4 * seg(t, SWITCH.toField, 22.4);
    thorField.position.copy(FIELD).add(new V3(0, 0, walkD - 2.4));
    thorField.rotation.y = PI * ease(seg(t, 22.6, 24.2)) + 0.15 * Math.sin(t * 0.7) * (1 - seg(t, 22, 23));
    const kneelF = ease(seg(t, 30.2, 31.2)); // berlutut di potongan ke close-up Thor (0:31)
    const fb = thorField.userData.body;
    if (fb) {
        resetBody(fb);
        setKneel(thorField, kneelF);
        const stride = 1 - seg(t, 22.0, 22.6);
        if (t < 22.6) { walkPose(thorField, fb, walkD / 0.75 * PI, stride); plant(thorField, fb); }
        idlePose(thorField, fb, t, t > 31 ? 1 : 0); // bicara ke Odin saat berlutut
    } else thorField.scale.y = lerp(1, 0.65, kneelF); // placeholder sebelum model termuat

    // Odin selalu berdiri di belakang Thor (tertutup badan Thor di shot dolly); kamera yang me-reveal-nya
    const walk = ease(seg(t, 71.2, 87));
    odin.position.copy(ODIN_SPOT).add(new V3(0, 0, -14 * walk));
    const lookBack = seg(t, 79.4, 80.4) * (1 - seg(t, 85, 86));
    odin.rotation.y = PI * ease(seg(t, 70.2, 71.2)) - 1.5 * ease(lookBack); // film 1:20: badan berputar, wajah 3/4 ke arah Thor // berbalik pergi, lalu menoleh ke Thor
    // langkah kaki sederhana: paha diayun bergantian sebanding jarak tempuh (tanpa file animasi)
    const ob = odin.userData.body;
    if (ob) {
        resetBody(ob);
        const moving = seg(t, 71.2, 71.8) * (1 - seg(t, 86.4, 87));
        walkPose(odin, ob, 14 * walk / 0.7 * PI, moving);
        plant(odin, ob);
        idlePose(odin, ob, t + 3, t > 31 && t < 70 ? 1 : 0); // Odin berbicara selama dialog
    }
    // Odin selalu ada (tidak memudar masuk); hanya memudar saat pergi seperti di film
    const op = 1 - seg(t, 84.5, 87.5);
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
    // slow-mo: 80% lintasan (langit) sampai 117,8, lalu 20% terakhir (di dalam frame wide shot) pelan sampai mendarat
    const fp = t < 117.8 ? 0.8 * seg(t, FLIGHT[0], 117.8) : 0.8 + 0.2 * seg(t, 117.8, FLIGHT[1]);
    thorAsgard.visible = t >= FLIGHT[0];
    const flying = t >= FLIGHT[0] && t < FLIGHT[1];
    thorAsgard.position.copy(flightPath.getPointAt(fp)); // getPointAt: kecepatan rata sepanjang lintasan
    const dir = flightPath.getTangentAt(fp);
    thorAsgard.rotation.y = flying ? Math.atan2(dir.x, dir.z) : PI / 2; // setelah mendarat menghadap +X (gerbang di belakangnya)
    if (thorAsgard.userData.rig) {
        // mendarat berjongkok sambil membungkuk (2:04,2), lalu bangkit perlahan (2:05-2:06,6)
        const crouch = flying ? 0 : 1 - 0.85 * ease(seg(t, 125.2, 127.8)); // film: masih setengah jongkok di 2:07,6
        const ab = thorAsgard.userData.body;
        resetBody(ab);
        // terbang: turun kaki dulu, badan condong ke depan, lutut setengah ditekuk; 0,9 s terakhir masuk jongkok penuh
        const up = flying ? ease(seg(t, FLIGHT[1] - 0.9, FLIGHT[1])) : 1;
        const rig = thorAsgard.userData.rig;
        // badan miring mengikuti tukikan + bergoyang diterpa angin (tidak kaku)
        rig.rotation.x = flying ? lerp(0.95 + Math.sin(t * 3.1) * 0.06, 0, up) : 0;
        rig.rotation.z = flying ? (1 - up) * (Math.sin(t * 2.3) * 0.14 + Math.sin(t * 7.7) * 0.03) : 0;
        let flyQ = null;
        if (flying && up < 1) { flyPose(thorAsgard, ab, t); flyQ = ab.all.map((o) => o.quaternion.clone()); resetBody(ab); }
        landPose(thorAsgard, ab, flying ? lerp(0.35, 1, up) : crouch, flying ? 0 : ease(seg(t, 126.6, 127.8))); // jongkok kepalan ke lantai (2:04,4), bangkit, menatap (2:07)
        if (flyQ) ab.all.forEach((o, i) => o.quaternion.slerp(flyQ[i], 1 - up)); // transisi halus ke kuda-kuda mendarat
        flapCape(thorAsgard, t, flying ? 1 - 0.7 * up : 0);
    }
    flyGlow.material.opacity = flying ? 0.9 : 0;
    thorBoltLight.intensity = t >= FLIGHT[0] ? (flying ? 80 : 30 * (1 - 0.6 * seg(t, 125, 127))) + Math.random() * 40 : 0;
    // jejak petir: 22% lintasan terakhir di belakang Thor, bergetar acak; memudar 0,6 s setelah mendarat
    const trailOp = t < FLIGHT[0] ? 0 : flying ? 0.9 : 0.9 * (1 - seg(t, FLIGHT[1], FLIGHT[1] + 0.6));
    trailMat.opacity = trailOp;
    if (trailOp > 0) {
        trails.forEach((tr, k) => {
            const pts = [];
            const n = 36;
            for (let i = 0; i <= n; i++) {
                const p = flightPath.getPointAt(Math.max(0, fp - 0.3 + 0.3 * i / n));
                const amp = k ? 2.6 * (1 - i / n) + 0.5 : 0.35 * (1 - i / n) + 0.08; // inti hampir lurus, cabang zig-zag
                if (i < n) p.add(new V3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(amp));
                pts.push(p);
            }
            tr.geometry.dispose();
            const c = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0); // tension 0: patahan tajam seperti petir
            tr.geometry = new THREE.TubeGeometry(c, n * 2, k ? 0.05 : 0.16, 4, false);
        });
    }
    // Gerombolan monster: berbaris lalu lari menyerbu ke -X; saat Thor mendarat, yang dekat terlempar menjauhi titik petir
    const blast = t >= FLIGHT[1] ? 1 - (1 - seg(t, FLIGHT[1], FLIGHT[1] + 0.7)) ** 2 : 0; // ease-out
    const front = hordeFront(Math.min(t, FLIGHT[1]));
    const running = t >= HORDE_RUN && t < FLIGHT[1];
    for (const m of horde) {
        const { base, ph, legs } = m.userData;
        const x0 = A.x + front + base.x, z0 = A.z + base.z;
        const dx = x0 - HORDE_C.x, dz = z0 - HORDE_C.z, r = Math.hypot(dx, dz) || 0.1;
        const hit = Math.max(0, 1 - r / 14); // 0 = jauh dari petir
        const push = blast * hit * 9;
        m.position.set(x0 + dx / r * push, 0.08 * Math.abs(Math.sin(t * (running ? 5 : 4) + ph)) + 3 * hit * Math.sin(PI * blast), Math.max(A.z - 7.3, Math.min(A.z + 7.3, z0 + dz / r * push)));
        const fall = 1.45 * blast * Math.min(1, hit * 3) * Math.sign(dx || 1); // belakang Thor: terjengkang; depannya: tersungkur
        m.rotation.set((running ? 0.3 : 0.08) * (1 - blast) - fall, -PI / 2 + 0.15 * Math.sin(ph * 3), 0);
        const swing = (1 - blast) * (running ? 0.8 : 0.3) * Math.sin(t * (running ? 5 : 4) + ph);
        legs[0].rotation.x = swing;
        legs[1].rotation.x = -swing;
    }
    // Korg menengadah ke langit badai (1:48); Heimdall mengayunkan pedang di depan barisan pasukan (1:46)
    const kb = korg.userData.body;
    if (kb) {
        resetBody(kb);
        idlePose(korg, kb, t);
        const { L } = bodyAxes(korg);
        bend(kb.neck, L, -0.5 * ease(seg(t, 107.8, 108.6)));
        kb.arms.forEach((a) => bend(a.upper, bodyAxes(korg).F, 0.25 * a.side));
    }
    heimdall.visible = t >= 106.2 && t < 107.8; // hanya di potongan 1:46
    heimdall.position.set(A.x + hordeFront(t) - 3.2, 0, A.z + 1.0); // kamera di depannya harus tetap di luar gerombolan
    const hb = heimdall.userData.body;
    if (hb) {
        resetBody(hb);
        const { L, F, U } = bodyAxes(heimdall);
        const D = U.clone().negate();
        const sw = 0.5 + 0.5 * Math.sin(t * 5.2);                        // 0 = pedang terangkat ke belakang, 1 = tebasan ke depan
        hb.legs.forEach((l, i) => { // kuda-kuda lebar: kaki kiri maju, kanan di belakang
            const k = i === 0 ? 1 : -1;
            aim(l.upper, l.fore, dirOf([D, 1], [F, 0.35 * k], [L, 0.18 * l.side]));
            aim(l.fore, l.hand, dirOf([D, 1], [F, 0.05 * k - 0.1]));
        });
        plant(heimdall, hb);
        bend(hb.spine, U, lerp(0.45, -0.35, ease(sw)));                  // badan memutar mengikuti tebasan
        bend(hb.spine, L, 0.12);
        const [left, right] = hb.arms;
        aim(right.upper, right.fore, dirOf([U, lerp(0.9, -0.2, sw)], [F, lerp(-0.2, 0.9, sw)], [L, -0.5]));
        aim(right.fore, right.hand, dirOf([U, lerp(1.0, -0.5, sw)], [F, lerp(-0.5, 0.8, sw)], [L, lerp(-0.2, 0.4, sw)]));
        aim(left.upper, left.fore, dirOf([D, 0.6], [F, 0.5], [L, 0.5]));
        aim(left.fore, left.hand, dirOf([F, 1], [L, 0.3]));
    }
    // gelombang kejut + retakan listrik di lantai jembatan saat mendarat
    const land = t >= FLIGHT[1] ? seg(t, FLIGHT[1], FLIGHT[1] + 1.2) : 0;
    shock.scale.setScalar(1 + land * 16);
    shock.material.opacity = t >= FLIGHT[1] ? 0.9 * (1 - land) : 0;
    const gs = t >= FLIGHT[1] ? 1 - seg(t, FLIGHT[1] + 0.8, FLIGHT[1] + 2.4) : 0;
    groundSparkMat.opacity = gs;
    if (gs > 0) groundSparks.forEach((sp) => crackle(sp, LANDING.clone().add(new V3(0, 0.1, 0)), 1.2));

    // Suasana lokasi
    const m = loc === 'balcony' && t >= 102.2 ? moods.storm : moods[loc];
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
    boltMat.opacity = idx >= 0 && flashPeaks[idx][1] > 0.2 ? Math.min(1, f / (flashPeaks[idx][2] ?? 1)) : 0; // bolt tetap terang walau white-out lemah
    flashLight.position.copy(camTarget).add(new V3(0, 25, 0));
    flashLight.intensity = f * 800;
    ambient.intensity = m.amb[1] + f * 6;
    skyDome.position.copy(camTarget);
    const su = skyDome.material.uniforms;
    su.horizon.value.set(m.sky);
    su.zenith.value.set(m.bg);
    su.time.value = wind.value = t;
    su.flash.value = f * 0.85;
    fieldSet.visible = loc === 'field'; // rumput hanya digambar di padang
    balconySet.visible = loc === 'balcony';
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
    hela, thorRail, thorField, odin, loki, korg, heimdall, thorAsgard, // karakter (Group, userData.h = tinggi, userData.drop = turun saat berlutut)
    head, eye, mark,                 // titik kepala / mata kiri / penanda tulang ('rhand', 'lhand') di dunia
    colliders,                       // Box3 yang ditabrak kamera
    // dipakai main.js
    updateWorld,                     // updateWorld(t, camTarget): camTarget dikirim main.js
    lighting, toggleSpecular,        // toggle demo ambient/diffuse/specular
    colliderHelpers,                 // kotak debug collider (tombol H)
};
