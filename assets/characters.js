import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// =====================================================================
// KARAKTER PROSEDURAL (murni geometri three.js, tanpa file model):
// Odin, Heimdall, Korg, dan prajurit Berserker Hela.
// Odin/Heimdall/Korg punya kerangka THREE.Bone dengan nama tulang yang sama seperti rig Mixamo
// (Hips_, Spine1_, Neck_, Head_, LeftArm_, LeftForeArm_, LeftHand_, LeftUpLeg_, LeftLeg_, LeftFoot_ ...),
// jadi fungsi pose di world.js (makeBody, walkPose, idlePose, reach, addMarks) langsung bisa dipakai.
// Ruang model: kaki di y = 0, menghadap +Z, kiri karakter = +X. Bagian tubuh = mesh kaku anak tulang.
// =====================================================================

const { PI, sin, cos } = Math;
const V = (x, y, z) => new T.Vector3(x, y, z);

function rng(seed) {
    let s = seed >>> 0;
    return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// Tekstur serat (rambut, jenggot, rambut gimbal): garis-garis vertikal halus
function strandTex(base, seed, dark = 0.5) {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 256;
    const g = c.getContext('2d'), r = rng(seed);
    g.fillStyle = base; g.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 300; i++) {
        const k = r() < dark ? 'rgba(0,0,0,' : 'rgba(255,255,255,';
        g.strokeStyle = k + (0.06 + r() * (k[5] === '0' ? 0.12 : 0.3)) + ')'; g.lineWidth = 0.6 + r() * 1.8;
        const x = r() * 128;
        g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + (r() - 0.5) * 16, 90, x + (r() - 0.5) * 16, 170, x + (r() - 0.5) * 10, 256); g.stroke();
    }
    const t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.colorSpace = T.SRGBColorSpace;
    return t;
}
// Tekstur kain kasar / kulit (noise butir)
function grainTex(base, seed, amt = 0.12) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d'), r = rng(seed);
    g.fillStyle = base; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 2200; i++) {
        g.fillStyle = (r() < 0.5 ? 'rgba(255,255,255,' : 'rgba(0,0,0,') + r() * amt + ')';
        g.fillRect(r() * 128, r() * 128, 1 + r() * 2, 1 + r() * 2);
    }
    const t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(3, 3);
    t.colorSpace = T.SRGBColorSpace;
    return t;
}

// ---------------------------------------------------------------------
// GEOMETRI DASAR (dalam koordinat model absolut)
// ---------------------------------------------------------------------
// Ruas anggota badan dari titik a ke b: tabung meruncing + ujung bulat (kapsul meruncing)
function seg(a, b, r1, r2, sz = 1, n = 14) {
    const d = b.clone().sub(a), len = d.length();
    const parts = [new T.CylinderGeometry(r2, r1, len, n, 1, true).translate(0, len / 2, 0),
        new T.SphereGeometry(r1, n, 8).toNonIndexed(), new T.SphereGeometry(r2, n, 8).translate(0, len, 0).toNonIndexed()];
    const g = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
    g.scale(1, 1, sz);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()));
    return g.translate(a.x, a.y, a.z);
}
// Badan bulat dari profil [[y, jari-jari]] (lathe), dipipihkan di sumbu z
function trunk(profile, sz = 0.65, n = 28) {
    const g = new T.LatheGeometry(profile.map(([y, r]) => new T.Vector2(Math.max(r, 0.001), y)), n);
    return g.scale(1, 1, sz);
}
const ball = (x, y, z, rx, ry = rx, rz = rx, n = 16) => new T.SphereGeometry(1, n, Math.max(6, n / 2)).scale(rx, ry, rz).translate(x, y, z);
const boxG = (x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) => new T.BoxGeometry(w, h, d).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
const cylG = (x, y, z, rt, rb, h, n = 12, rx = 0, ry = 0, rz = 0) => new T.CylinderGeometry(rt, rb, h, n).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);

// ---------------------------------------------------------------------
// KERANGKA (THREE.Bone). P: proporsi karakter
// ---------------------------------------------------------------------
function skeleton(P) {
    const { h, sh, hip } = P;
    const J = {
        Hips: V(0, 0.53 * h, 0), Spine1: V(0, 0.64 * h, 0), Neck: V(0, 0.845 * h, -0.005 * h), Head: V(0, 0.875 * h, 0),
    };
    for (const [side, s] of [['Left', 1], ['Right', -1]]) {
        J[side + 'Arm'] = V(s * sh, 0.815 * h, -0.012 * h);
        J[side + 'ForeArm'] = V(s * (sh + 0.025 * h), 0.635 * h, -0.02 * h);
        J[side + 'Hand'] = V(s * (sh + 0.035 * h), 0.478 * h, 0);
        J[side + 'HandEnd'] = V(s * (sh + 0.038 * h), 0.39 * h, 0.01 * h);
        J[side + 'UpLeg'] = V(s * hip, 0.515 * h, 0);
        J[side + 'Leg'] = V(s * hip * 0.95, 0.285 * h, 0.006 * h);
        J[side + 'Foot'] = V(s * hip * 0.92, 0.05 * h, -0.012 * h);
        J[side + 'Toe'] = V(s * hip * 0.95, 0.012 * h, 0.075 * h);
    }
    const parent = { Spine1: 'Hips', Neck: 'Spine1', Head: 'Neck' };
    for (const s of ['Left', 'Right']) Object.assign(parent, { [s + 'Arm']: 'Spine1', [s + 'ForeArm']: s + 'Arm', [s + 'Hand']: s + 'ForeArm', [s + 'UpLeg']: 'Hips', [s + 'Leg']: s + 'UpLeg', [s + 'Foot']: s + 'Leg' });
    const root = new T.Group();
    const bones = {};
    for (const k of ['Hips', 'Spine1', 'Neck', 'Head', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand',
        'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot']) {
        const b = new T.Bone();
        b.name = k + '_';
        const par = parent[k];
        b.position.copy(J[k]).sub(par ? J[par] : V(0, 0, 0));
        (par ? bones[par] : root).add(b);
        bones[k] = b;
    }
    // put(tulang, geometri absolut, material): geometri dipindah ke ruang lokal tulang lalu dijadikan anak tulang
    const put = (k, geo, mat, shadow = true) => {
        const g = geo.clone().translate(-J[k].x, -J[k].y, -J[k].z);
        const m = new T.Mesh(g, mat);
        m.castShadow = shadow; m.receiveShadow = true;
        bones[k].add(m);
        return m;
    };
    return { root, bones, J, put };
}

// Lengan & kaki standar (lengan baju, tangan, celana, sepatu)
function limbs(S, M, o) {
    const { J, put } = S;
    for (const s of ['Left', 'Right']) {
        const x = s === 'Left' ? 1 : -1;
        put(s + 'Arm', seg(J[s + 'Arm'], J[s + 'ForeArm'], o.arm[0], o.arm[1], 0.95), M.sleeve);
        put(s + 'Arm', ball(J[s + 'Arm'].x - x * 0.01, J[s + 'Arm'].y - 0.005, J[s + 'Arm'].z, o.arm[0] * 1.08, o.arm[0] * 1.05, o.arm[0] * 1.05), M.sleeve);
        put(s + 'ForeArm', seg(J[s + 'ForeArm'], J[s + 'Hand'], o.fore[0], o.fore[1], 0.92), M.fore || M.sleeve);
        const hd = seg(J[s + 'Hand'], J[s + 'HandEnd'], o.hand, o.hand * 0.85, 0.55);
        put(s + 'Hand', hd, M.skin);
        put(s + 'Hand', ball(J[s + 'Hand'].x, J[s + 'Hand'].y - 0.03, J[s + 'Hand'].z + o.hand * 0.6, o.hand * 0.45, o.hand * 0.9, o.hand * 0.45), M.skin); // ibu jari
        put(s + 'UpLeg', seg(J[s + 'UpLeg'], J[s + 'Leg'], o.thigh[0], o.thigh[1], 0.95), M.pants);
        put(s + 'Leg', seg(J[s + 'Leg'], J[s + 'Foot'], o.calf[0], o.calf[1], 0.95), M.lower || M.pants);
        const f = J[s + 'Foot'];
        put(s + 'Foot', ball(f.x, f.y - 0.005, f.z + 0.055, o.foot[0], o.foot[1], o.foot[2]), M.shoe);
        put(s + 'Foot', boxG(f.x, 0.012, f.z + 0.055, o.foot[0] * 2, 0.024, o.foot[2] * 2), M.sole || M.shoe);
    }
}

// Tekstur linen (blazer Odin): anyaman halus, kontras rendah
function linenTex(base, seed) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d'), r = rng(seed);
    g.fillStyle = base; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 128; i += 2) {
        g.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.05})`; g.fillRect(0, i, 128, 1);
        g.fillStyle = `rgba(255,255,255,${0.02 + r() * 0.04})`; g.fillRect(i, 0, 1, 128);
    }
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.05})`; g.fillRect(r() * 128, r() * 128, 20 + r() * 40, 1); } // kusut linen
    const t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(4, 4);
    t.colorSpace = T.SRGBColorSpace;
    return t;
}
// Kemeja pink bergaris tipis vertikal
function stripeTex() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#d6a39e'; g.fillRect(0, 0, 64, 64);
    for (let x = 0; x < 64; x += 8) { g.fillStyle = 'rgba(150,80,80,0.14)'; g.fillRect(x, 0, 1, 64); g.fillStyle = 'rgba(255,240,235,0.18)'; g.fillRect(x + 4, 0, 1, 64); }
    const t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(10, 3);
    t.colorSpace = T.SRGBColorSpace;
    return t;
}
// Kulit wajah tua: dasar pucat kemerahan, pipi & hidung memerah, kerut dahi, kerut mata (u = 0,25 = depan bola)
function faceTex() {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#dcae98'; g.fillRect(0, 0, 512, 256);
    const blush = (x, y, r, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(200,95,85,${a})`); gr.addColorStop(1, 'rgba(200,95,85,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); };
    blush(128, 150, 34, 0.35); blush(98, 150, 30, 0.3); blush(158, 150, 30, 0.3);
    g.strokeStyle = 'rgba(110,60,45,0.45)'; g.lineWidth = 1.6;
    for (const y of [62, 72, 82]) { g.beginPath(); g.moveTo(96, y + 4); g.quadraticCurveTo(128, y - 3, 160, y + 4); g.stroke(); } // kerut dahi
    for (const s of [-1, 1]) for (const k of [0, 6, 12]) { g.beginPath(); g.moveTo(128 + s * 40, 118 + k); g.lineTo(128 + s * 54, 112 + k * 1.4); g.stroke(); } // kerut mata
    g.beginPath(); g.moveTo(110, 165); g.quadraticCurveTo(100, 185, 104, 200); g.moveTo(146, 165); g.quadraticCurveTo(156, 185, 152, 200); g.stroke(); // garis senyum
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    return t;
}

// ---------------------------------------------------------------------
// ODIN (film 0:24-1:27, referensi close-up 0:36): rambut putih disisir ke belakang dengan dahi tinggi,
// rambut panjang jatuh di belakang telinga sampai bahu, jenggot putih bulat lebat, penutup mata logam cembung
// di mata kanan, blazer linen krem TERBUKA di atas kemeja pink bergaris berkancing, celana biru tua lurus
// ---------------------------------------------------------------------
export function buildOdin(phong) {
    const P = { h: 1.85, sh: 0.25, hip: 0.12 }; // bahu & pinggul lebar (badan besar seperti di film)
    const S = skeleton(P), { J, put } = S;
    const tr = { transparent: true }; // Odin memudar saat pergi
    const hairTex = strandTex('#f3f1ec', 3, 0.2);
    hairTex.repeat.set(2, 1);
    const M = {
        skin: phong(0xdcae98, 0x332222, 14, tr),
        face: phong(0xffffff, 0x332222, 14, { ...tr, map: faceTex() }),
        blazer: phong(0xffffff, 0x221e18, 6, { ...tr, map: linenTex('#cfb59c', 1), side: T.DoubleSide }),
        shirt: phong(0xffffff, 0x221818, 10, { ...tr, map: stripeTex() }),
        pants: phong(0x1f2433, 0x222233, 12, tr),
        shoe: phong(0x3e2a1c, 0x553322, 40, tr),
        sole: phong(0x1c140e, 0x111111, 5, tr),
        hair: phong(0xffffff, 0x555555, 20, { ...tr, map: hairTex, side: T.DoubleSide }),
        patch: phong(0xc8ac78, 0xffffff, 120, tr),
        eye: phong(0x2a2420, 0xffffff, 120, tr),
        white: phong(0xe8e0d6, 0x666666, 60, tr),
        button: phong(0xf0e8e0, 0x888888, 60, tr),
        lip: phong(0x8a4a44, 0x221111, 10, tr),
    };
    // --- kemeja pink (badan dalam), dimasukkan ke celana ---
    const shirtP = [[0.93, 0.2], [1.02, 0.212], [1.12, 0.218], [1.22, 0.214], [1.32, 0.214], [1.42, 0.222], [1.48, 0.21], [1.53, 0.15], [1.565, 0.075]];
    put('Spine1', trunk(shirtP.filter(([y]) => y >= 1.12), 0.78), M.shirt);
    put('Hips', trunk(shirtP.filter(([y]) => y <= 1.12), 0.78), M.shirt);
    const shirtZ = (y) => { let r = 0.16; for (let i = 1; i < shirtP.length; i++) if (y <= shirtP[i][0]) { const [y0, r0] = shirtP[i - 1], [y1, r1] = shirtP[i]; r = r0 + (r1 - r0) * (y - y0) / (y1 - y0); break; } return r * 0.78; };
    for (let y = 1.0; y <= 1.46; y += 0.075) put(y > 1.1 ? 'Spine1' : 'Hips', ball(0.004, y, shirtZ(y) + 0.003, 0.007, 0.007, 0.004, 8), M.button); // kancing
    put('Spine1', boxG(0, 1.28, shirtZ(1.28) + 0.001, 0.022, 0.4, 0.004, -0.06), M.shirt);                        // plaket kancing
    for (const s of [-1, 1]) put('Spine1', boxG(s * 0.045, 1.555, 0.075, 0.06, 0.045, 0.012, -0.6, s * 0.25, s * 0.55), M.shirt); // kerah terbuka
    // --- celana: pinggang tinggi ---
    put('Hips', trunk([[0.82, 0.2], [0.9, 0.212], [0.96, 0.21]], 0.78), M.pants);
    // --- blazer terbuka: lathe dengan celah di depan (phiStart/phiLength), lebih lebar di bawah ---
    const openTrunk = (prof, sz, gap) => new T.LatheGeometry(prof.map(([y, r]) => new T.Vector2(r, y)), 32, gap, 2 * PI - 2 * gap).scale(1, 1, sz);
    put('Spine1', openTrunk([[1.08, 0.232], [1.2, 0.236], [1.32, 0.238], [1.42, 0.25], [1.47, 0.252], [1.51, 0.228], [1.545, 0.16], [1.57, 0.095]], 0.8, 0.42), M.blazer);
    put('Hips', openTrunk([[0.78, 0.262], [0.88, 0.256], [0.98, 0.244], [1.09, 0.234]], 0.8, 0.62), M.blazer);
    // kerah jas (lapel) terlipat ke luar di sepanjang celah, + kerah belakang leher
    for (const s of [-1, 1]) {
        const top = V(s * 0.06, 1.55, 0.1), bot = V(s * 0.105, 1.22, 0.188);
        const d = top.clone().sub(bot), len = d.length();
        const lap = new T.BoxGeometry(0.055, len, 0.01).translate(s * 0.02, 0, 0);
        lap.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()));
        lap.rotateY(s * 0.35).translate((top.x + bot.x) / 2, (top.y + bot.y) / 2, (top.z + bot.z) / 2);
        put('Spine1', lap, M.blazer);
        put('Hips', boxG(s * 0.17, 0.92, 0.17, 0.12, 0.014, 0.04, 0.2, s * 0.6, 0), M.blazer);              // tutup saku bawah
        put('Spine1', boxG(s * 0.15, 1.41, 0.168, 0.08, 0.008, 0.02, 0.1, s * 0.6, 0), M.blazer);
        put('Spine1', ball(s * 0.19, 1.465, -0.01, 0.07, 0.042, 0.085), M.blazer); // bahu jas lebar & landai             // saku dada
    }
    put('Spine1', new T.TorusGeometry(0.085, 0.02, 6, 20, PI * 1.1).rotateX(PI / 2).rotateY(PI * 0.45).scale(1, 1, 0.85).translate(0, 1.565, -0.005), M.blazer);
    // --- leher & kepala ---
    put('Neck', seg(V(0, 1.54, -0.01), V(0, 1.64, -0.005), 0.052, 0.05), M.skin);
    put('Head', ball(0, 1.727, 0.0, 0.09, 0.114, 0.102, 32), M.face);
    put('Head', ball(0, 1.68, 0.03, 0.08, 0.055, 0.075, 16), M.skin);                    // rahang
    put('Head', ball(0, 1.712, 0.096, 0.019, 0.03, 0.025), M.skin);                      // hidung besar, ujung membulat
    put('Head', ball(0, 1.692, 0.108, 0.018, 0.015, 0.017), M.skin);
    for (const s of [-1, 1]) {
        put('Head', ball(s * 0.012, 1.688, 0.103, 0.01, 0.008, 0.01), M.skin);           // cuping hidung
        put('Head', ball(s * 0.09, 1.716, -0.006, 0.012, 0.03, 0.021), M.skin);          // telinga
        put('Head', ball(s * 0.034, 1.758, 0.09, 0.027, 0.011, 0.014), M.hair);          // alis putih tebal
    }
    // mata kiri (setengah terpejam, kelopak tua) + penutup mata logam cembung bertepi di mata kanan
    put('Head', ball(0.034, 1.737, 0.084, 0.013, 0.009, 0.008), M.white);
    put('Head', ball(0.035, 1.736, 0.091, 0.006, 0.006, 0.004), M.eye);
    put('Head', new T.SphereGeometry(1, 16, 6, 0, 2 * PI, 0, PI / 2).scale(0.016, 0.012, 0.012).rotateX(0.5).translate(0.034, 1.741, 0.085), M.skin);
    put('Head', new T.SphereGeometry(1, 20, 8, 0, 2 * PI, 0, PI / 2).rotateX(PI / 2).scale(0.031, 0.027, 0.016).translate(-0.034, 1.738, 0.086), M.patch);
    put('Head', new T.TorusGeometry(0.03, 0.004, 6, 24).scale(1, 0.87, 1).translate(-0.034, 1.738, 0.087), M.patch);
    // rambut: disisir ke belakang (garis rambut tinggi), volume di belakang kepala, untaian panjang sampai bahu
    put('Head', new T.SphereGeometry(1, 28, 12, 0, 2 * PI, 0, PI * 0.5).scale(0.097, 0.12, 0.11).rotateX(-0.62).translate(0, 1.732, -0.018), M.hair);
    put('Head', ball(0, 1.715, -0.05, 0.096, 0.105, 0.08, 20), M.hair);
    const r = rng(41);
    for (let i = 0; i < 16; i++) {
        const a = PI * 0.62 + (i / 15) * PI * 0.76; // dari belakang telinga kiri, melewati belakang, ke kanan
        const sx = sin(a), sz = cos(a);
        const start = V(sx * 0.09, 1.74, sz * 0.09 - 0.03);
        const end = V(sx * 0.12 + (r() - 0.5) * 0.02, 1.53 - r() * 0.04, sz * 0.1 - 0.065); // sampai kerah jas
        put('Head', seg(start, end, 0.024, 0.008 + r() * 0.006, 0.75, 8), M.hair);
    }
    // jenggot putih bulat lebat: bola yang ditarik meruncing ke bawah, menutup pipi sampai dada atas
    const beard = new T.SphereGeometry(1, 32, 20);
    const bp = beard.attributes.position;
    for (let i = 0; i < bp.count; i++) {
        let x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i);
        if (y < 0) { y *= 1.65; x *= 1 + 0.1 * y; z *= 1 + 0.15 * y; }
        x += 0.04 * sin(i * 1.7) * (y < 0 ? -y : 0); // ujung jenggot tidak rata
        bp.setXYZ(i, x * 0.1, y * 0.085, z * 0.082);
    }
    beard.computeVertexNormals();
    put('Head', beard.translate(0, 1.64, 0.038), M.hair);
    for (const s of [-1, 1]) {
        put('Head', ball(s * 0.078, 1.69, 0.02, 0.026, 0.055, 0.045), M.hair);                         // cambang ke pipi
        put('Head', seg(V(s * 0.004, 1.683, 0.11), V(s * 0.05, 1.665, 0.088), 0.013, 0.009, 1, 10), M.hair); // kumis
    }
    put('Head', boxG(0, 1.668, 0.106, 0.035, 0.006, 0.01), M.lip);                                       // mulut di bawah kumis
    // --- lengan blazer longgar, tangan, celana lurus, sepatu ---
    limbs(S, { skin: M.skin, sleeve: M.blazer, pants: M.pants, shoe: M.shoe, sole: M.sole },
        { arm: [0.078, 0.07], fore: [0.068, 0.062], hand: 0.04, thigh: [0.115, 0.098], calf: [0.094, 0.086], foot: [0.052, 0.04, 0.125] });
    for (const s of ['Left', 'Right']) put(s + 'Hand', cylG(J[s + 'Hand'].x, J[s + 'Hand'].y + 0.012, J[s + 'Hand'].z, 0.055, 0.055, 0.02, 12), M.shirt); // manset kemeja
    return S.root;
}

// ---------------------------------------------------------------------
// HEIMDALL (film 1:46): kulit gelap, rambut gimbal sebahu, jenggot pendek, mata keemasan,
// tunik kulit cokelat + syal wol kasar, ikat pinggang, pelindung lengan, sepatu bot tinggi, pedang Hofund
// ---------------------------------------------------------------------
export function buildHeimdall(phong) {
    const P = { h: 1.92, sh: 0.215, hip: 0.105 };
    const S = skeleton(P), { J, put, bones } = S;
    const M = {
        skin: phong(0x6b4531, 0x664433, 30),
        tunic: phong(0xffffff, 0x221a12, 12, { map: grainTex('#4a3324', 5, 0.18) }),
        wool: phong(0xffffff, 0x111111, 4, { map: grainTex('#6e5d48', 6, 0.22) }),
        leather: phong(0x2a1c12, 0x443322, 30),
        pants: phong(0x2b2621, 0x111111, 8),
        boot: phong(0x1b140e, 0x332211, 25),
        dread: phong(0xffffff, 0x222222, 10, { map: strandTex('#2a2018', 7, 0.85) }),
        gold: phong(0xc9a24a, 0xffe2a0, 90),
        steel: phong(0xd6dde4, 0xffffff, 140),
        iris: new T.MeshBasicMaterial({ color: 0xffb43a }),
        white: phong(0xe9e2d6, 0x666666, 60),
    };
    // badan: tunik kulit + rok tunik sampai lutut, rompi berlapis, ikat pinggang emas
    put('Spine1', trunk([[1.1, 0.175], [1.25, 0.18], [1.4, 0.205], [1.5, 0.218], [1.56, 0.205], [1.6, 0.16], [1.625, 0.08]], 0.64), M.tunic);
    put('Hips', trunk([[0.66, 0.235], [0.78, 0.215], [0.92, 0.19], [1.04, 0.18], [1.12, 0.176]], 0.7), M.tunic);
    put('Hips', new T.TorusGeometry(0.18, 0.024, 8, 28).rotateX(PI / 2).scale(1, 1, 0.72).translate(0, 1.03, 0), M.leather);
    put('Hips', boxG(0, 1.03, 0.135, 0.07, 0.06, 0.02), M.gold);
    put('Spine1', new T.TorusGeometry(0.2, 0.022, 6, 28).rotateX(PI / 2 - 0.5).scale(1, 1, 0.72).translate(0, 1.38, 0.02), M.leather); // tali silang
    for (const s of [-1, 1]) put('Spine1', boxG(s * 0.09, 1.42, 0.128, 0.11, 0.2, 0.02, -0.1, 0, s * 0.15), M.leather);
    // syal wol tebal melilit leher & menutup bahu (kerudung)
    put('Spine1', new T.TorusGeometry(0.115, 0.06, 10, 24).rotateX(PI / 2).scale(1, 1, 0.85).translate(0, 1.61, -0.01), M.wool);
    for (const s of [-1, 1]) put('Spine1', ball(s * 0.15, 1.565, -0.01, 0.12, 0.07, 0.13), M.wool);
    put('Spine1', new T.CylinderGeometry(0.16, 0.24, 0.42, 20, 1, true, PI / 2, PI).translate(0, 1.38, -0.04), M.wool);
    // kepala
    put('Neck', seg(V(0, 1.6, -0.005), V(0, 1.7, 0.0), 0.058, 0.055), M.skin);
    put('Head', ball(0, 1.787, 0.0, 0.09, 0.115, 0.102, 24), M.skin);
    put('Head', ball(0, 1.77, 0.093, 0.02, 0.028, 0.022), M.skin);
    put('Head', ball(0, 1.755, 0.103, 0.022, 0.012, 0.014), M.skin);
    for (const s of [-1, 1]) {
        put('Head', ball(s * 0.033, 1.8, 0.083, 0.012, 0.009, 0.008), M.white);
        put('Head', ball(s * 0.034, 1.8, 0.09, 0.006, 0.006, 0.004), M.iris);                  // mata keemasan
        put('Head', ball(s * 0.033, 1.82, 0.088, 0.022, 0.006, 0.01), M.dread);                 // alis
        put('Head', ball(s * 0.09, 1.78, -0.005, 0.012, 0.026, 0.02), M.skin);
    }
    put('Head', ball(0, 1.705, 0.06, 0.07, 0.055, 0.06), M.dread);                               // jenggot pendek
    put('Head', seg(V(-0.035, 1.738, 0.098), V(0.035, 1.738, 0.098), 0.011, 0.011), M.dread);    // kumis
    put('Head', new T.SphereGeometry(1, 24, 12, 0, 2 * PI, 0, PI * 0.6).scale(0.096, 0.12, 0.108).rotateX(-0.3).translate(0, 1.795, -0.008), M.dread);
    // rambut gimbal: puluhan untai dari kulit kepala bagian belakang & samping, menjuntai ke bahu
    const r = rng(17);
    for (let i = 0; i < 34; i++) {
        const a = PI * 0.35 + (i / 33) * PI * 1.3 + (r() - 0.5) * 0.08; // sisi kiri -> belakang -> kanan
        const tilt = 0.35 + r() * 0.4;
        const sx = sin(a) * 0.094, sz = cos(a) * 0.104;
        const start = V(sx, 1.79 + tilt * 0.06, sz);
        const end = V(sx * 1.5, 1.79 - 0.24 - r() * 0.14, sz * 1.5 - 0.02);
        put('Head', seg(start, end, 0.016, 0.012, 1, 6), M.dread);
    }
    limbs(S, { skin: M.skin, sleeve: M.tunic, fore: M.leather, pants: M.pants, lower: M.boot, shoe: M.boot },
        { arm: [0.066, 0.056], fore: [0.058, 0.048], hand: 0.035, thigh: [0.094, 0.068], calf: [0.07, 0.054], foot: [0.052, 0.042, 0.125] });
    for (const s of ['Left', 'Right']) for (const k of [0.25, 0.55, 0.8]) { // tali pelindung lengan
        const p = J[s + 'ForeArm'].clone().lerp(J[s + 'Hand'], k);
        put(s + 'ForeArm', cylG(p.x, p.y, p.z, 0.056, 0.056, 0.014, 12), M.gold);
    }
    // pedang Hofund di tangan kanan (anak tulang tangan -> ikut setiap ayunan)
    const sword = new T.Group();
    const blade = new T.Shape([new T.Vector2(-0.028, 0), new T.Vector2(0.028, 0), new T.Vector2(0.024, 0.95), new T.Vector2(0, 1.06), new T.Vector2(-0.024, 0.95)]);
    sword.add(new T.Mesh(new T.ExtrudeGeometry(blade, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1 }).translate(0, 0.12, -0.004), M.steel));
    sword.add(new T.Mesh(cylG(0, 0.03, 0, 0.017, 0.017, 0.2, 8), M.leather));
    sword.add(new T.Mesh(new T.TorusGeometry(0.11, 0.014, 6, 16, PI).rotateZ(PI).translate(0, 0.2, 0), M.gold)); // pelindung tangan melengkung
    sword.add(new T.Mesh(boxG(0, 0.13, 0, 0.12, 0.03, 0.03), M.gold));
    sword.add(new T.Mesh(ball(0, -0.08, 0, 0.026), M.gold));
    sword.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    const wrist = J.RightHand, tip = J.RightHandEnd;
    sword.position.copy(tip.clone().lerp(wrist, 0.35).sub(wrist));
    sword.quaternion.setFromUnitVectors(V(0, 1, 0), tip.clone().sub(wrist).normalize());
    bones.RightHand.add(sword);
    S.root.userData.sword = sword;
    return S.root;
}

// ---------------------------------------------------------------------
// KORG (film 1:46-1:48): manusia batu besar 2,6 m, bongkah batu biru-abu bersudut (flat shading),
// mata biru muda, bahu dan lengan sangat besar
// ---------------------------------------------------------------------
export function buildKorg(phong) {
    const P = { h: 2.6, sh: 0.36, hip: 0.16 };
    const S = skeleton(P), { J, put } = S;
    const M = {
        rockA: phong(0x6f7d8e, 0x2a3340, 14, { flatShading: true }),
        rockB: phong(0x8e9aa8, 0x334050, 18, { flatShading: true }),
        core: phong(0x515b69, 0x111111, 5, { flatShading: true }),
        eye: new T.MeshBasicMaterial({ color: 0xa8e2ff }),
    };
    const r = rng(29);
    // gugus bongkah di permukaan elipsoid: pusat c, jari-jari (ax, ay, az)
    const cluster = (bone, c, ax, ay, az, n, size) => {
        put(bone, ball(c.x, c.y, c.z, ax * 0.9, ay * 0.9, az * 0.9, 10), M.core);
        for (let i = 0; i < n; i++) {
            const u = r() * 2 * PI, v = Math.acos(2 * r() - 1);
            const p = V(c.x + ax * sin(v) * cos(u), c.y + ay * cos(v), c.z + az * sin(v) * sin(u));
            const s = size * (0.7 + r() * 0.6);
            const g = new T.IcosahedronGeometry(s, 0).scale(1, 0.7 + r() * 0.6, 1).rotateX(r() * PI).rotateY(r() * PI).translate(p.x, p.y, p.z);
            put(bone, g, r() < 0.55 ? M.rockA : M.rockB);
        }
    };
    const along = (bone, a, b, rad, n, size) => {
        for (let i = 0; i < n; i++) {
            const c = a.clone().lerp(b, (i + 0.5) / n);
            cluster(bone, c, rad, a.distanceTo(b) / n * 0.6, rad * 0.9, 4, size);
        }
    };
    cluster('Spine1', V(0, 1.86, 0.02), 0.36, 0.3, 0.26, 26, 0.13);  // dada
    cluster('Spine1', V(0, 1.6, 0.0), 0.3, 0.2, 0.22, 14, 0.11);     // perut
    cluster('Hips', V(0, 1.36, 0.0), 0.27, 0.14, 0.2, 12, 0.1);      // panggul
    for (const s of [-1, 1]) cluster('Spine1', V(s * 0.36, 2.08, -0.02), 0.17, 0.13, 0.16, 8, 0.1); // bahu besar
    // kepala kecil menjorok ke depan: alis batu menonjol, mata biru muda, mulut celah gelap
    cluster('Head', V(0, 2.36, 0.06), 0.13, 0.15, 0.13, 12, 0.06);
    put('Head', boxG(0, 2.4, 0.17, 0.2, 0.04, 0.06, 0.2), M.rockB);
    for (const s of [-1, 1]) put('Head', ball(s * 0.045, 2.37, 0.175, 0.016, 0.012, 0.01), M.eye);
    put('Head', boxG(0, 2.3, 0.175, 0.08, 0.012, 0.02), M.core);
    for (const s of ['Left', 'Right']) {
        along(s + 'Arm', J[s + 'Arm'], J[s + 'ForeArm'], 0.13, 3, 0.08);
        along(s + 'ForeArm', J[s + 'ForeArm'], J[s + 'Hand'], 0.12, 3, 0.075);
        cluster(s + 'Hand', J[s + 'Hand'].clone().lerp(J[s + 'HandEnd'], 0.5), 0.09, 0.1, 0.08, 6, 0.06); // kepalan
        along(s + 'UpLeg', J[s + 'UpLeg'], J[s + 'Leg'], 0.15, 3, 0.09);
        along(s + 'Leg', J[s + 'Leg'], J[s + 'Foot'], 0.13, 3, 0.085);
        const f = J[s + 'Foot'];
        put(s + 'Foot', new T.DodecahedronGeometry(0.12, 0).scale(0.9, 0.55, 1.5).translate(f.x, 0.06, f.z + 0.08), M.rockA);
    }
    return S.root;
}

// ---------------------------------------------------------------------
// BERSERKER (prajurit mayat hidup Hela, film 1:45-2:04): zirah hitam kebiruan, helm topeng bertanduk
// melengkung, mata hijau menyala, tabard compang-camping. Dua varian: tombak / pedang + perisai bundar.
// Geometri dibuat sekali per varian lalu dipakai bersama (hemat memori); kaki di pivot pinggul (animasi langkah).
// make(variant, armorMat) -> { group, legs: [pivotKiri, pivotKanan] }
// ---------------------------------------------------------------------
export function berserkerFactory(phong) {
    const M = {
        trim: phong(0x5b6676, 0xaabbcc, 70),
        cloth: phong(0xffffff, 0x111111, 4, { map: grainTex('#1b1d22', 8, 0.2), side: T.DoubleSide }),
        wood: phong(0x2a2119, 0x221a12, 10),
        eye: new T.MeshBasicMaterial({ color: 0x8dffb8 }),
    };
    const H = 2.0, SH = 0.25;
    const part = () => ({ armor: [], trim: [], cloth: [], wood: [], eye: [] });
    const merge = (list) => list.length ? mergeGeometries(list.map((g) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); return n; })) : null;
    const jag = (w, top, bot, z, n) => { // tabard: panel kain dengan ujung bawah bergerigi
        const pts = [new T.Vector2(-w / 2, top), new T.Vector2(w / 2, top)];
        for (let i = 0; i <= n; i++) pts.push(new T.Vector2(w / 2 - (i / n) * w, bot + (i % 2 ? 0.08 : 0) + sin(i * 2.3) * 0.03));
        return new T.ShapeGeometry(new T.Shape(pts)).translate(0, 0, z);
    };
    function body(variant) {
        const p = part();
        // badan: pelat dada, sabuk berlapis, rok zirah (faulds)
        p.armor.push(trunk([[1.02, 0.2], [1.18, 0.21], [1.36, 0.25], [1.52, 0.27], [1.6, 0.22], [1.65, 0.1]], 0.68, 18));
        for (const y of [1.06, 1.12, 1.18]) p.trim.push(new T.TorusGeometry(0.205, 0.012, 5, 18).rotateX(PI / 2).scale(1, 1, 0.68).translate(0, y, 0));
        p.armor.push(trunk([[0.78, 0.25], [0.9, 0.23], [1.04, 0.2]], 0.72, 18));
        p.cloth.push(jag(0.26, 1.0, 0.5, 0.17, 7), jag(0.3, 1.0, 0.45, -0.17, 7));
        p.trim.push(boxG(0, 1.4, 0.18, 0.05, 0.3, 0.02)); // rusuk tengah pelat dada
        for (const s of [-1, 1]) { // bahu berlapis tiga
            for (let k = 0; k < 3; k++) p.armor.push(new T.SphereGeometry(1, 12, 6, 0, 2 * PI, 0, PI / 2).scale(0.15 - k * 0.012, 0.1, 0.15).rotateZ(-s * (0.5 + k * 0.25)).translate(s * (0.27 + k * 0.03), 1.61 - k * 0.07, 0));
            p.trim.push(new T.TorusGeometry(0.15, 0.01, 4, 16).rotateX(PI / 2).rotateZ(-s * 0.5).translate(s * 0.27, 1.6, 0));
        }
        // kepala: helm bulat + topeng, celah mata hijau, tanduk melengkung ke atas-belakang, jambul
        p.armor.push(ball(0, 1.81, 0.0, 0.125, 0.145, 0.135, 16));
        p.trim.push(boxG(0, 1.78, 0.115, 0.17, 0.12, 0.04, -0.1));
        p.armor.push(boxG(0, 1.95, -0.02, 0.025, 0.08, 0.26));
        for (const s of [-1, 1]) {
            p.eye.push(ball(s * 0.038, 1.8, 0.138, 0.02, 0.009, 0.006));
            p.trim.push(new T.TorusGeometry(0.17, 0.025, 6, 12, PI * 0.62).rotateY(PI / 2).rotateZ(PI).translate(s * 0.11, 2.0, -0.1).rotateZ(s * 0.25));
            p.trim.push(new T.ConeGeometry(0.03, 0.12, 6).rotateX(-0.9).translate(s * 0.11, 2.1, -0.24));
        }
        // lengan dalam pose memegang senjata
        const shR = V(-SH, 1.6, 0), shL = V(SH, 1.6, 0);
        let hR, hL, eR, eL;
        if (variant === 0) { // tombak dipegang dua tangan, condong ke depan-atas
            hR = V(-0.12, 1.2, 0.38); hL = V(0.06, 1.42, 0.55); eR = V(-0.3, 1.32, 0.12); eL = V(0.28, 1.4, 0.25);
            const a = V(-0.2, 0.75, 0.05), b = V(0.2, 2.2, 1.2), d = b.clone().sub(a);
            p.wood.push(seg(a, b, 0.02, 0.02, 1, 6));
            const tip = b.clone().addScaledVector(d.normalize(), 0.18);
            p.trim.push(new T.ConeGeometry(0.045, 0.36, 4).scale(1, 1, 0.3).applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0, 1, 0), d)).translate(tip.x, tip.y, tip.z));
        } else { // pedang di tangan kanan terangkat, perisai bundar di lengan kiri
            hR = V(-0.32, 1.72, 0.22); eR = V(-0.4, 1.42, 0.05); hL = V(0.2, 1.22, 0.32); eL = V(0.32, 1.3, 0.12);
            p.trim.push(new T.BoxGeometry(0.06, 0.8, 0.012).translate(0, 0.45, 0).rotateX(-0.6).translate(hR.x, hR.y, hR.z));
            p.trim.push(boxG(hR.x, hR.y + 0.04, hR.z, 0.16, 0.025, 0.03, -0.6));
            p.armor.push(new T.CylinderGeometry(0.36, 0.36, 0.04, 24).rotateX(PI / 2).translate(0.26, 1.3, 0.45));
            p.trim.push(new T.TorusGeometry(0.36, 0.02, 5, 28).translate(0.26, 1.3, 0.47), ball(0.26, 1.3, 0.48, 0.07, 0.07, 0.04, 10));
        }
        for (const [sh, el, hd] of [[shR, eR, hR], [shL, eL, hL]]) {
            p.cloth.push(seg(sh, el, 0.06, 0.055, 1, 8));
            p.armor.push(seg(el, hd, 0.062, 0.05, 1, 8));
            p.trim.push(ball(hd.x, hd.y, hd.z, 0.055, 0.06, 0.055, 8));
        }
        return p;
    }
    // kaki di ruang pivot pinggul (pivot di (±0.12, 0.95, 0))
    const legGeo = merge([seg(V(0, 0, 0), V(0, -0.42, 0.02), 0.1, 0.08, 1, 8), ball(0, -0.44, 0.06, 0.07, 0.07, 0.05, 8),
        seg(V(0, -0.46, 0.02), V(0, -0.85, -0.01), 0.075, 0.06, 1, 8), boxG(0, -0.9, 0.06, 0.12, 0.09, 0.26)]);
    const variants = [body(0), body(1)].map((p) => Object.fromEntries(Object.entries(p).map(([k, l]) => [k, merge(l)])));
    return function make(variant, armorMat) {
        const group = new T.Group();
        const v = variants[variant % 2];
        for (const k of ['armor', 'trim', 'cloth', 'wood', 'eye']) {
            if (!v[k]) continue;
            const m = new T.Mesh(v[k], k === 'armor' ? armorMat : M[k]);
            m.castShadow = k !== 'eye';
            group.add(m);
        }
        const legs = [1, -1].map((s) => {
            const hip = new T.Group();
            hip.position.set(s * 0.12, 0.95, 0);
            const leg = new T.Mesh(legGeo, armorMat);
            leg.castShadow = true;
            hip.add(leg);
            group.add(hip);
            return hip;
        });
        return { group, legs };
    };
}
