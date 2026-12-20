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

// Gabungkan ornamen kaku yang mengikuti tulang dan material yang sama.
// Grup terpisah (misalnya pedang) tetap punya transformasi sendiri.
function finishRig({ root, bones }) {
    const parts = Object.values(bones);
    if (root.userData.sword) parts.push(root.userData.sword);
    for (const bone of parts) {
        const batches = new Map();
        for (const child of bone.children) {
            if (!child.isMesh) continue;
            if (!batches.has(child.material)) batches.set(child.material, []);
            batches.get(child.material).push(child);
        }
        for (const [material, meshes] of batches) {
            if (meshes.length < 2) continue;
            const geometry = mergeGeometries(meshes.map(({ geometry: g }) => g.index ? g.toNonIndexed() : g));
            const mesh = new T.Mesh(geometry, material);
            mesh.castShadow = mesh.receiveShadow = true;
            bone.remove(...meshes);
            bone.add(mesh);
        }
    }
    return root;
}

// Kurva meruncing untuk rambut, lipatan dan jahitan. UV mengikuti arah serat.
function sweep(points, width, tip = width, steps = 9, sides = 6) {
    const path = new T.CatmullRomCurve3(points);
    const g = new T.TubeGeometry(path, steps, 1, sides);
    const { position, uv } = g.attributes;
    for (let i = 0; i <= steps; i++) {
        const u = i / steps, c = path.getPointAt(u);
        const radius = T.MathUtils.lerp(width, tip, u);
        for (let j = 0; j <= sides; j++) {
            const k = i * (sides + 1) + j;
            const p = V().fromBufferAttribute(position, k).sub(c).multiplyScalar(radius).add(c);
            position.setXYZ(k, p.x, p.y, p.z);
            uv.setXY(k, j / sides, u);
        }
    }
    return g;
}

// Bidang melengkung dari pasangan tepi kiri/kanan, mis. lapel atau selempang.
function ribbon(rows) {
    const p = [], uv = [], index = [];
    rows.forEach(([a, b], i) => {
        p.push(...a.toArray(), ...b.toArray());
        const v = i / (rows.length - 1), k = 2 * i;
        uv.push(0, v, 1, v);
        if (i) index.push(k - 2, k, k - 1, k - 1, k, k + 1);
    });
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
}

// Mata dan kelopak mengikuti lengkungan pelipis. Pusat wajah berada di y = cy.
function portrait(put, M, cy, elder) {
    const P = (x, y, z) => V(x, cy + y, z);
    const add = (g, m) => put('Head', g, m);
    const skin = M.skin, hair = M.hair || M.dread;
    const skull = ball(0, cy, 0, 0.09, 0.114, 0.102, 40);
    const pos = skull.attributes.position;
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i) - cy, z = pos.getZ(i);
        if (z < 0) continue;
        const bump = (a, b, w, h) => Math.exp(-(((Math.abs(x) - a) / w) ** 2 + ((y - b) / h) ** 2));
        const dz = 0.012 * bump(0.046, -0.018, 0.023, 0.018) - 0.011 * bump(0.034, 0.009, 0.019, 0.012)
            + 0.007 * bump(0.03, 0.027, 0.025, 0.013) + 0.015 * bump(0, -0.05, 0.049, 0.028);
        pos.setZ(i, z + dz);
    }
    skull.computeVertexNormals();
    add(skull, M.face || skin);
    add(ball(0, cy - 0.053, 0.023, 0.071, 0.055, 0.073), skin);
    add(sweep([P(0, 0.022, 0.093), P(0, 0.001, 0.101), P(0, -0.025, 0.114)], 0.01, 0.014), skin);
    add(ball(0, cy - 0.027, 0.115, 0.015, 0.012, 0.013), skin);
    for (const s of [-1, 1]) {
        const pt = (x, y, z) => P(s * x, y, z);
        add(ball(s * 0.014, cy - 0.029, 0.106, 0.009, 0.007, 0.01), skin);
        add(ball(s * 0.011, cy - 0.033, 0.115, 0.004, 0.002, 0.002, 8), M.crease);
        add(ball(s * 0.089, cy - 0.012, -0.004, 0.012, 0.028, 0.018), skin);
        add(sweep([pt(0.009, 0.024, 0.103), pt(0.037, 0.03, 0.098), pt(0.063, 0.023, 0.076)], elder ? 0.007 : 0.005, 0.002), hair);
        if (elder && s < 0) continue;
        // Kelopak atas sedikit menutup iris.
        const lid = (y) => [pt(0.018, 0.008, 0.1), pt(0.034, y, 0.103), pt(0.053, 0.009, 0.088)];
        add(ball(s * 0.034, cy + 0.009, 0.094, 0.016, 0.007, 0.008), M.white);
        add(ball(s * 0.033, cy + 0.009, 0.102, 0.006, 0.006, 0.002, 12), M.iris);
        add(ball(s * 0.033, cy + 0.009, 0.104, 0.003, 0.003, 0.001, 10), M.crease);
        add(ball(s * 0.031, cy + 0.011, 0.105, 0.0015, 0.0015, 0.001, 8), M.white);
        add(sweep(lid(0.017), 0.004, 0.002), skin);
        add(sweep(lid(0.014), 0.0014, 0.001), M.crease);
        add(sweep(lid(0.001), 0.003, 0.001), skin);
        add(sweep([pt(0.02, -0.002, 0.1), pt(0.04, -0.006, 0.1), pt(0.058, 0, 0.085)], 0.001, 0.0002), M.crease);
    }
    // Janggut menutup rahang tanpa menutupi mulut.
    const length = elder ? 0.131 : 0.069;
    add(ball(0, cy - 0.092, 0.035, 0.078, length * 0.63, 0.067, 24), hair);
    const random = rng(elder ? 81 : 83);
    for (let i = -20; i <= 20; i++) {
        const u = i / 20, a = Math.abs(u);
        const y = -0.065 + 0.061 * a ** 3, x = u * 0.079;
        const z = 0.094 - 0.066 * a ** 2;
        const end = -0.063 - length * (1 - 0.34 * a * a) + random() * 0.014;
        add(sweep([P(x, y, z), P(x*1.04, (y+end)*0.5, z+0.013), P(x*0.94+0.006*sin(i), end, z+0.003)],
            0.012, 0.003, 6, 5), elder && i%9===1 ? M.silver : hair);
    }
    add(ball(0, cy-0.052, 0.103, 0.029, 0.005, 0.004), M.crease);
    add(ball(0, cy-0.056, 0.104, 0.021, 0.0035, 0.005), M.lip);
    for (const s of [-1, 1]) {
        add(sweep([P(s*0.002, -0.041, 0.111), P(s*0.022, -0.044, 0.108), P(s*0.046, -0.065, 0.09)], 0.008, 0.006), hair);
    }
}

// Lengan & kaki standar (lengan baju, tangan, celana, sepatu)
function limbs(S, M, o) {
    const { J, put } = S;
    for (const s of ['Left', 'Right']) {
        const x = s === 'Left' ? 1 : -1;
        put(s + 'Arm', seg(J[s + 'Arm'], J[s + 'ForeArm'], o.arm[0], o.arm[1], 0.95), M.sleeve);
        const shoulder = J[s + 'Arm'];
        if (o.bare) put(s + 'Arm', ball(shoulder.x, shoulder.y-0.028, shoulder.z, 0.082, 0.098, 0.077), M.skin);
        put(s + 'ForeArm', seg(J[s + 'ForeArm'], J[s + 'Hand'], o.fore[0], o.fore[1], 0.92), M.fore || M.sleeve);
        const wrist = J[s + 'Hand'];
        const grip = o.bare && s === 'Right';
        put(s + 'Hand', ball(wrist.x, wrist.y-0.052, 0, 0.043, 0.061, 0.029), M.skin);
        for (let i = 0; i<4; i++) {
            const fx = wrist.x+(i-1.5)*0.019, end = wrist.y-(grip ? 0.124 : 0.165-0.01*Math.abs(i-1));
            put(s + 'Hand', sweep([V(fx, wrist.y-0.081, 0), V(fx, end+0.013, 0.009), V(fx, end, grip?0.031:0.019)], 0.011, 0.008, 5), M.skin);
        }
        put(s + 'Hand', sweep([V(wrist.x-x*0.029, wrist.y-0.032, 0), V(wrist.x-x*0.042, wrist.y-0.069, 0.024),
            V(wrist.x-x*0.026, wrist.y-0.082, 0.034)], 0.017, 0.011, 6), M.skin);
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
        g.fillStyle = `rgba(0, 0, 0, ${0.03 + r() * 0.05})`; g.fillRect(0, i, 128, 1);
        g.fillStyle = `rgba(255, 255, 255, ${0.02 + r() * 0.04})`; g.fillRect(i, 0, 1, 128);
    }
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(0, 0, 0, ${r() * 0.05})`; g.fillRect(r() * 128, r() * 128, 20 + r() * 40, 1); } // kusut linen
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
    for (let x = 0; x < 64; x += 8) { g.fillStyle = 'rgba(150, 80, 80, 0.14)'; g.fillRect(x, 0, 1, 64); g.fillStyle = 'rgba(255, 240, 235, 0.18)'; g.fillRect(x + 4, 0, 1, 64); }
    const t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(10, 3);
    t.colorSpace = T.SRGBColorSpace;
    return t;
}
// Kulit wajah tua: dasar pucat kemerahan, pipi & hidung memerah, kerut dahi, kerut mata (u = 0, 25 = depan bola)
function faceTex() {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#dcae98'; g.fillRect(0, 0, 512, 256);
    const blush = (x, y, r, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(200, 95, 85, ${a})`); gr.addColorStop(1, 'rgba(200, 95, 85, 0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); };
    blush(128, 150, 34, 0.35); blush(98, 150, 30, 0.3); blush(158, 150, 30, 0.3);
    g.strokeStyle = 'rgba(110, 60, 45, 0.45)'; g.lineWidth = 1.6;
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
        shirt: phong(0xffffff, 0x221818, 10, { ...tr, map: stripeTex(), side: T.DoubleSide }),
        lapel: phong(0xffffff, 0x201916, 9, { ...tr, map: linenTex('#e0cbb3', 12), side: T.DoubleSide }),
        seam: phong(0x977962, 0x221e18, 8, tr),
        silver: phong(0xeee7dd, 0x423e38, 14, { ...tr, map: hairTex }),
        rim: phong(0xe3c999, 0xfff0c9, 65, tr),
        crease: phong(0x573630, 0x151010, 8, tr),
        pants: phong(0x1f2433, 0x222233, 12, tr),
        shoe: phong(0x3e2a1c, 0x553322, 40, tr),
        sole: phong(0x1c140e, 0x111111, 5, tr),
        hair: phong(0xffffff, 0x555555, 20, { ...tr, map: hairTex, side: T.DoubleSide }),
        patch: phong(0xc8ac78, 0xffffff, 120, tr),
        iris: phong(0x435968, 0xffffff, 120, tr),
        white: phong(0xe8e0d6, 0x666666, 60, tr),
        button: phong(0xf0e8e0, 0x888888, 60, tr),
        lip: phong(0x8a4a44, 0x221111, 10, tr),
    };
    // --- kemeja pink (badan dalam), dimasukkan ke celana ---
    const shirtP = [[0.93, 0.2], [1.02, 0.212], [1.12, 0.218], [1.22, 0.214], [1.32, 0.214], [1.42, 0.222], [1.48, 0.21], [1.53, 0.15], [1.565, 0.075]];
    put('Spine1', trunk(shirtP.filter(([y]) => y >= 1.12), 0.78), M.shirt);
    put('Hips', trunk(shirtP.filter(([y]) => y <= 1.12), 0.78), M.shirt);
    const shirtZ = (y) => { let r = 0.16; for (let i = 1; i < shirtP.length; i++) if (y <= shirtP[i][0]) { const [y0, r0] = shirtP[i - 1], [y1, r1] = shirtP[i]; r = r0 + (r1 - r0) * (y - y0) / (y1 - y0); break; } return r * 0.78; };
    for (let y = 1.0; y <= 1.46; y += 0.075) put(y > 1.1 ? 'Spine1' : 'Hips', ball(0.004, y, shirtZ(y) + 0.006, 0.007, 0.007, 0.004, 8), M.button); // kancing
    put('Spine1', boxG(0, 1.28, shirtZ(1.28) + 0.001, 0.022, 0.38, 0.004, 0.013), M.shirt);                        // plaket kancing
    for (const s of [-1, 1]) put('Spine1', boxG(s * 0.045, 1.555, 0.075, 0.06, 0.045, 0.012, -0.6, s * 0.25, s * 0.55), M.shirt); // kerah terbuka
    // --- celana: pinggang tinggi ---
    put('Hips', trunk([[0.82, 0.2], [0.9, 0.212], [0.96, 0.21]], 0.78), M.pants);
    // --- blazer terbuka: lathe dengan celah di depan (phiStart/phiLength), lebih lebar di bawah ---
    const openTrunk = (prof, sz, gap) => new T.LatheGeometry(prof.map(([y, r]) => new T.Vector2(r, y)), 32, gap, 2 * PI - 2 * gap).scale(1, 1, sz);
    put('Spine1', openTrunk([[1.08, 0.232], [1.2, 0.236], [1.32, 0.238], [1.42, 0.25], [1.47, 0.252], [1.51, 0.228], [1.545, 0.16], [1.57, 0.095]], 0.8, 0.42), M.blazer);
    const coat = openTrunk([[0.78, 0.262], [0.88, 0.256], [0.98, 0.244], [1.09, 0.234]], 0.8, 0.42);
    const hem = coat.attributes.position;
    for (let i = 0; i < hem.count; i++) {
        const x = hem.getX(i), y = hem.getY(i), z = hem.getZ(i);
        if (z < 0) continue;
        const flare = Math.sign(x) * 0.16 * (1.09 - y) * (z / 0.19);
        hem.setXYZ(i, x + flare, y, z - Math.abs(flare)*0.46);
    }
    coat.computeVertexNormals();
    put('Hips', coat, M.blazer);
    // Lapel bertakik, garis jahit, dan saku mengikuti kontur jas.
    for (const s of [-1, 1]) {
        const point = (x, y, z) => V(s*x, y, z);
        const lapel = [
            [point(0.05, 1.565, 0.079), point(0.098, 1.556, 0.077)],
            [point(0.07, 1.512, 0.142), point(0.149, 1.474, 0.151)],
            [point(0.075, 1.48, 0.167), point(0.118, 1.464, 0.166)],
            [point(0.086, 1.454, 0.189), point(0.162, 1.453, 0.157)],
            [point(0.091, 1.39, 0.192), point(0.14, 1.35, 0.165)],
            [point(0.094, 1.29, 0.182), point(0.109, 1.23, 0.173)],
            [point(0.093, 1.127, 0.177), point(0.098, 1.127, 0.175)],
        ];
        put('Spine1', ribbon(lapel), M.lapel);
        put('Spine1', sweep(lapel.map(([a]) => a), 0.0025, 0.0015), M.seam);
        put('Hips', sweep([point(0.096, 1.09, 0.171), point(0.124, 0.93, 0.171), point(0.153, 0.78, 0.172)], 0.002), M.seam);
        put('Hips', boxG(s*0.185, 0.919, 0.145, 0.092, 0.039, 0.008, 0, s*0.77), M.lapel);
        if (s>0) put('Spine1', boxG(0.172, 1.373, 0.136, 0.087, 0.013, 0.012, 0, 0.69, 0.07), M.lapel);
        put('Spine1', sweep([point(0.08, 1.516, 0.003), point(0.17, 1.501, 0.001), point(0.245, 1.475, -0.019)], 0.058, 0.077, 10, 16), M.blazer);
        put('Spine1', ribbon([
            [point(0.01, 1.56, 0.095), point(0.071, 1.554, 0.107)],
            [point(0.022, 1.52, 0.157), point(0.078, 1.514, 0.158)],
            [point(0.065, 1.463, 0.19), point(0.071, 1.469, 0.19)],
        ]), M.shirt);
    }
    put('Neck', seg(V(0, 1.54, -0.01), V(0, 1.65, -0.005), 0.06, 0.053), M.skin);
    portrait(put, M, 1.727, true);
    // Penutup mata emas kusam dengan bibir logam, ukiran dan tali.
    const patch = (g, m) => put('Head', g.rotateY(-0.33).translate(-0.035, 1.736, 0.098), m);
    patch(ball(0, 0, 0, 0.031, 0.026, 0.012, 24), M.patch);
    for (const radius of [0.03, 0.024]) {
        patch(new T.TorusGeometry(radius, 0.0017, 5, 28).scale(1, 0.85, 1).translate(0, 0, radius===0.03?0.004:0.008), M.rim);
    }
    for (let i = 0;i<6;i++) {
        const a = i*PI/3;
        patch(ball(0.027*sin(a), 0.023*cos(a), 0.006, 0.0017, 0.0017, 0.001, 8), M.rim);
    }
    put('Head', sweep([V(-0.06, 1.736, 0.088), V(-0.086, 1.743, 0.044), V(-0.094, 1.739, -0.01)], 0.002), M.rim);
    // Lapisan dalam rambut mengisi ruang di belakang untaian sampai ke kerah.
    put('Head', ball(0, 1.667, -0.081, 0.096, 0.121, 0.051, 20), M.silver);
    put('Head', ball(0, 1.627, -0.08, 0.104, 0.109, 0.058, 18), M.hair);
    for (const s of [-1, 1]) {
        for (let i = 0;i<8;i++) {
            const a = i*0.009;
            put('Head', sweep([V(s*(0.083-a*0.46), 1.776, 0.016-a),
                V(s*(0.098-a*0.35), 1.681, -0.048-a), V(s*(0.107-a*0.4), 1.609, -0.033-a),
                V(s*(0.116-a*0.37), 1.537+0.013*sin(i), -0.004-a)], 0.01, 0.002, 12), i%3===0?M.silver:M.hair);
        }
    }
    // Untaian putih disisir dari dahi ke tengkuk.
    put('Head', ball(0, 1.765, -0.035, 0.095, 0.087, 0.087, 28), M.hair);
    const r = rng(41);
    for (let i = -16;i<=16;i++) {
        const u = i/16, x = u*0.086, side = Math.abs(u);
        const points = [
            V(x*0.92, 1.784-0.045*side, 0.051-0.043*side**2),
            V(x, 1.812-0.051*side+0.003*sin(31*u), 0.074-0.05*side**2),
            V(x*1.07-0.012, 1.847-0.06*side**2+0.003*cos(i), 0.009),
            V(x*1.11, 1.792-0.058*side, -0.09+0.056*side**2),
            V(x*1.21, 1.64, -0.128+0.066*side**2),
            V(x*1.39+0.008*sin(i), 1.532+r()*0.056, -0.127+0.07*side**2),
        ];
        put('Head', sweep(points, 0.008, 0.003, 20), i%6===0 ? M.silver : M.hair);
    }
    // --- lengan blazer longgar, tangan, celana lurus, sepatu ---
    limbs(S, { skin: M.skin, sleeve: M.blazer, pants: M.pants, shoe: M.shoe, sole: M.sole },
        { arm: [0.072, 0.07], fore: [0.068, 0.062], thigh: [0.115, 0.098], calf: [0.094, 0.086], foot: [0.052, 0.04, 0.125] });
    for (const s of ['Left', 'Right']) put(s + 'Hand', cylG(J[s + 'Hand'].x, J[s + 'Hand'].y + 0.012, J[s + 'Hand'].z, 0.055, 0.055, 0.02, 12), M.shirt); // manset kemeja
    return finishRig(S);
}

// ---------------------------------------------------------------------
// HEIMDALL (film 1:46): kulit gelap, rambut gimbal sebahu, jenggot pendek, mata keemasan,
// rompi kulit merah kecokelatan, ikat pinggang, pelindung lengan, sepatu bot tinggi, pedang Hofund
// ---------------------------------------------------------------------
export function buildHeimdall(phong) {
    const P = { h: 1.92, sh: 0.215, hip: 0.105 };
    const S = skeleton(P), { J, put, bones } = S;
    const M = {
        skin: phong(0xa26c4b, 0x664433, 30),
        tunic: phong(0xffffff, 0x221a12, 12, { map: grainTex('#4a3324', 5, 0.18) }),
        leather: phong(0x2a1c12, 0x443322, 30),
        pants: phong(0x2b2621, 0x111111, 8),
        boot: phong(0x1b140e, 0x332211, 25),
        dread: phong(0xffffff, 0x222222, 10, { map: strandTex('#2a2018', 7, 0.85) }),
        gold: phong(0xc9a24a, 0xffe2a0, 90),
        steel: phong(0xd6dde4, 0xffffff, 140),
        iris: new T.MeshBasicMaterial({ color: 0xffb43a }),
        white: phong(0xe9e2d6, 0x666666, 60),
    };
    // Cahaya pantul tipis pada kulit dan tenunan untuk shot gelap di jembatan.
    M.skin.emissive.set(0x291811);
    M.tunic.emissive.set(0x26161a);
    M.dread.emissive.set(0x100e13);
    M.crease = phong(0x20141a, 0x191011, 9);
    M.lip = phong(0x794638, 0x341b18, 16, { emissive: 0x422322 });
    const edge = phong(0x865437, 0xa57956, 24, { emissive: 0x301e13 });
    const bronze = phong(0xb07843, 0xffe4ab, 55, { emissive: 0x3b2916 });
    const vest = phong(0xffffff, 0x613836, 24, {map:grainTex('#713f39', 91, 0.35), emissive:0x36191b, side:T.DoubleSide});
    const clasp = phong(0xefd080, 0xfff4dd, 65, {emissive:0x715122});
    M.steel.emissive.set(0x5c584d);
    M.gold.emissive.set(0x46311a);
    // Tunik tanpa lengan, lipatan diagonal dan sabuk kulit bertumpuk.
    put('Spine1', trunk([[1.07, 0.18], [1.22, 0.178], [1.39, 0.205], [1.51, 0.228], [1.563, 0.211],
        [1.611, 0.16], [1.638, 0.071]], 0.69), vest);
    put('Hips', trunk([[0.64, 0.239], [0.84, 0.213], [1.02, 0.181], [1.12, 0.187]], 0.72), M.tunic);
    for (let i = 0;i<13;i++) {
        const y = 1.155+i*0.032, radius = 0.182+i*0.004;
        const band = new T.TorusGeometry(radius, 0.006, 5, 32).rotateX(PI/2).scale(1, 1, 0.713);
        put('Spine1', band.rotateZ(-0.17).translate(0, y, 0), i%4===0?edge:M.tunic);
    }
    put('Hips', trunk([[0.977, 0.201], [1.11, 0.193]], 0.76), M.leather);
    for (const y of [0.986, 1.046, 1.107]) {
        put('Hips', new T.TorusGeometry(0.2, 0.008, 5, 32).rotateX(PI/2).scale(1, 1, 0.77).translate(0, y, 0), edge);
    }
    put('Hips', boxG(0, 1.045, 0.151, 0.091, 0.077, 0.019), bronze);
    put('Hips', boxG(0, 1.045, 0.162, 0.069, 0.056, 0.009), M.leather);
    put('Hips', boxG(0, 1.045, 0.169, 0.03, 0.03, 0.008, 0, 0, PI/4), clasp);
    for (const s of [-1, 1]) {
        for (let i = 1;i<=6;i++) {
            const a = s*i*0.29;
            put('Hips', ball(0.199*sin(a), 1.07, 0.156*cos(a), 0.007, 0.007, 0.007, 8), bronze);
        }
        // Bahu dan pinggiran selempang bersulam.
        const rows = [
            [V(0.092*s, 1.625, -0.093), V(0.179*s, 1.573, -0.091)],
            [V(0.085*s, 1.644, 0), V(0.181*s, 1.605, 0)],
            [V(0.073*s, 1.603, 0.101), V(0.173*s, 1.552, 0.111)],
            [V(0.029*s, 1.506, 0.161), V(0.111*s, 1.477, 0.148)],
            [V(-0.123*s, 1.272, 0.115), V(-0.064*s, 1.238, 0.138)],
            [V(-0.17*s, 1.136, 0.056), V(-0.14*s, 1.105, 0.097)],
        ];
        put('Spine1', ribbon(rows), vest);
        for (const k of [0, 1]) put('Spine1', sweep(rows.map(p => p[k]), 0.005, 0.004), edge);
        put('Spine1', ball(s*0.126, 1.559, 0.124, 0.02, 0.02, 0.009, 12), bronze);
        put('Spine1', ball(s*0.126, 1.559, 0.133, 0.009, 0.009, 0.004, 10), clasp);
    }
    put('Neck', seg(V(0, 1.594, -0.015), V(0, 1.727, 0.003), 0.078, 0.063), M.skin);
    portrait(put, M, 1.79, false);
    // Belahan rambut menyapu ke belakang. Panjang, kelengkungan dan ikatan tiap gimbal berbeda.
    put('Head', ball(0, 1.838, -0.038, 0.102, 0.079, 0.089, 24), M.dread);
    put('Head', new T.SphereGeometry(1, 32, 16, 0, 2*PI, 0, PI*0.56)
        .scale(0.096, 0.117, 0.109).rotateX(-0.58).translate(0, 1.793, -0.003), M.dread);
    const strand = phong(0x48342c, 0x665951, 22, {emissive:0x1c1410});
    const r = rng(17);
    for (let i = 0;i<32;i++) {
        const s = i%2===0?1:-1, a = (i>>1)/15, x = s*(0.009+a*0.087), dz = r()*0.034;
        const lock = [
            V(x*0.91, 1.831-a*0.04, 0.054-a*a*0.044),
            V(x, 1.851-a*0.048, 0.092-a*a*0.063),
            V(x*1.08, 1.909-a*a*0.103, 0.002-dz),
            V(x*1.13, 1.849-a*0.072, -0.115+0.078*a*a),
            V(x*1.16+s*dz, 1.72, -0.169+0.088*a),
            V(x*1.37+s*dz, 1.594, -0.21+0.129*a),
            V(x*1.55+s*(r()-0.5)*0.12, 1.39+r()*0.201, -0.184+0.1*a)
        ];
        put('Head', sweep(lock, 0.014, 0.007, 18), i%5===0?strand:M.dread);
        if (i%4===1) {
            const p = lock[4], q = lock[5];
            put('Head', sweep([p, p.clone().lerp(q, 0.11)], 0.012, 0.012, 2, 8), bronze);
        }
    }
    limbs(S, {skin:M.skin, sleeve:M.skin, fore:M.skin, pants:M.pants, lower:M.boot, shoe:M.boot},
        {bare:true, arm:[0.072, 0.054], fore:[0.058, 0.04], thigh:[0.094, 0.068], calf:[0.07, 0.054], foot:[0.052, 0.042, 0.125]});
    for (const side of ['Left', 'Right']) {
        const upper = side+'Arm', shoulder = J[upper];
        const bicep = shoulder.clone().lerp(J[side+'ForeArm'], 0.46);
        put(upper, ball(bicep.x, bicep.y, bicep.z+0.014, 0.069, 0.111, 0.068), M.skin);
        if (side==='Right') {
            for (const t of [0.25, 0.34]) {
                const start = shoulder.clone().lerp(J.RightForeArm, t);
                const end = shoulder.clone().lerp(J.RightForeArm, t+0.047);
                put(upper, sweep([start, end], 0.081, 0.08, 2, 16), M.leather);
            }
        }
        const arm = side+'ForeArm', elbow = J[arm], wrist = J[side+'Hand'];
        const at = t => elbow.clone().lerp(wrist, t);
        put(arm, sweep([at(0.36), at(0.95)], 0.065, 0.051, 3, 14), M.leather);
        for (const t of [0.37, 0.44, 0.76, 0.913]) {
            const radius = 0.077-t*0.023;
            put(arm, sweep([at(t), at(t+0.047)], radius, radius, 2, 14), t===0.44?edge:bronze);
        }
    }
    // Lekuk pipi dan lengan tetap terbaca saat cahaya datang dari belakang.
    for (const bone of Object.values(bones)) {
        for (const mesh of bone.children) {
            if (mesh.material !== M.skin) continue;
            const normal = mesh.geometry.attributes.normal;
            const colors = new Float32Array(normal.count * 3);
            for (let i = 0; i<normal.count; i++) {
                const light = 0.66 + 0.31*normal.getZ(i) + 0.22*normal.getY(i);
                colors.fill(light, i*3, i*3+3);
            }
            mesh.geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
        }
    }
    M.skin.vertexColors = true;
    // Pedang Hofund di tangan kanan (anak tulang tangan -> ikut setiap ayunan)
    const sword = new T.Group();
    for (const side of [-1, 1]) {
        // Alur tengah bilah, pinggiran tajam, dan sayap pelindung gagang.
        sword.add(new T.Mesh(boxG(0, 0.605, side*0.009, 0.009, 0.91, 0.002), bronze));
        sword.add(new T.Mesh(boxG(side*0.025, 0.598, 0, 0.005, 0.95, 0.014, 0, 0, side*0.004), clasp));
        sword.add(new T.Mesh(sweep([V(side*0.022, 0.145, 0), V(side*0.101, 0.166, 0), V(side*0.128, 0.25, 0)], 0.02, 0.003), clasp));
    }
    for (let i = 0;i<9;i++) sword.add(new T.Mesh(cylG(0, i*0.019-0.057, 0, 0.019, 0.019, 0.006), bronze));
    sword.add(new T.Mesh(new T.OctahedronGeometry(0.037).translate(0, 0.144, 0), clasp));
    const blade = new T.Shape([new T.Vector2(-0.028, 0), new T.Vector2(0.028, 0), new T.Vector2(0.024, 0.95), new T.Vector2(0, 1.06), new T.Vector2(-0.024, 0.95)]);
    sword.add(new T.Mesh(new T.ExtrudeGeometry(blade, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1 }).translate(0, 0.12, -0.004), M.steel));
    sword.add(new T.Mesh(cylG(0, 0.03, 0, 0.017, 0.017, 0.2, 8), M.leather));
    sword.add(new T.Mesh(new T.TorusGeometry(0.11, 0.014, 6, 16, PI).rotateZ(PI).translate(0, 0.2, 0), M.gold)); // pelindung tangan melengkung
    sword.add(new T.Mesh(boxG(0, 0.13, 0, 0.12, 0.03, 0.03), M.gold));
    sword.add(new T.Mesh(ball(0, -0.08, 0, 0.026), M.gold));
    sword.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    const wrist = J.RightHand, tip = J.RightHandEnd;
    sword.position.copy(tip.clone().lerp(wrist, 0.35).sub(wrist));
    sword.quaternion.setFromUnitVectors(V(0, 1, 0), tip.clone().sub(wrist).normalize());
    bones.RightHand.add(sword);
    S.root.userData.sword = sword;
    return finishRig(S);
}

// ---------------------------------------------------------------------
// KORG (film 1:46-1:48): manusia batu besar 2, 6 m, bongkah batu biru-abu bersudut (flat shading),
// mata biru muda, bahu dan lengan sangat besar
// ---------------------------------------------------------------------
export function buildKorg(phong) {
    const P = { h: 2.6, sh: 0.36, hip: 0.16 };
    const S = skeleton(P), { J, put } = S;
    // Retakan bercabang dan butiran mineral dipakai kembali pada setiap keping.
    const r = rng(29);
    const stone = grainTex('#a1a8b1', 51, 0.48);
    const ctx = stone.image.getContext('2d');
    for (let i = 0; i < 19; i++) {
        let x = 128*r(), y = 128*r();
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let j = 0; j < 7; j++) {
            x += r()*13-4;
            y += r()*12-3;
            ctx.lineTo(x, y);
            if (j===3) { ctx.lineTo(x-7, y+5); ctx.moveTo(x, y); }
        }
        ctx.strokeStyle = 'rgba(33, 39, 48, 0.62)';
        ctx.lineWidth = 0.4+r();
        ctx.stroke();
    }
    stone.repeat.set(1.6, 1.6);
    const rock = color => phong(color, 0x242c35, 12, {map:stone, bumpMap:stone, bumpScale:0.004, flatShading:true});
    const M = {
        core: rock(0x505e72), mid: rock(0x8595ab), light: rock(0xa0afc2),
        dark: phong(0x161a23, 0x0b0b0b, 5),
        iris: new T.MeshBasicMaterial({color:0x9fd4ec}),
        hide: phong(0xffffff, 0x341f18, 14, {map:grainTex('#493631', 31, 0.4), side:T.DoubleSide}),
        edge: phong(0x76513b, 0x473732, 22),
        iron: phong(0x393238, 0x635857, 44, {side:T.DoubleSide}),
        brass: phong(0xac926b, 0xf3dec0, 64),
    };
    // Deformasi konsisten pada koordinat yang sama agar sisi batu tetap rapat.
    function slab(bone, x, y, z, w, h, d, tilt = 0, mat = M.mid, detail = 0) {
        const g = new T.DodecahedronGeometry(1, detail);
        const pos = g.attributes.position, phase = r()*16;
        for (let i = 0;i<pos.count;i++) {
            const a = pos.getX(i), b = pos.getY(i), c = pos.getZ(i);
            const k = 1+0.105*sin(a*7+b*19+c*13+phase);
            pos.setXYZ(i, k*a, k*b, k*c);
        }
        g.computeVertexNormals();
        put(bone, g.scale(w, h, d).rotateZ(tilt).translate(x, y, z), mat);
    }
    // Muka terdiri dari rahang, tulang pipi, pelipis dan alis terpisah.
    // Bagian depan lebih menonjol supaya dagu tidak tenggelam ke dada.
    const face = (...args) => slab('Head', ...args);
    slab('Neck', 0, 2.206, 0.023, 0.152, 0.191, 0.15, 0, M.core, 1);
    face(0, 2.397, 0.087, 0.16, 0.188, 0.159, 0, M.mid, 1);
    face(0, 2.29, 0.149, 0.144, 0.093, 0.114, 0, M.core, 1);
    face(0, 2.236, 0.192, 0.111, 0.055, 0.08, 0, M.mid, 1);
    face(0, 2.449, 0.209, 0.105, 0.093, 0.048, 0, M.mid, 1);
    for (const s of [-1, 1]) {
        face(0.108*s, 2.386, 0.114, 0.069, 0.132, 0.102, 0.1*s, M.mid, 1);
        face(0.084*s, 2.337, 0.201, 0.074, 0.043, 0.056, 0.31*s, M.light, 1);
        face(0.114*s, 2.286, 0.168, 0.048, 0.072, 0.062, -0.32*s);
        face(0.061*s, 2.378, 0.234, 0.048, 0.024, 0.017, 0, M.dark);
        put('Head', ball(0.061*s, 2.378, 0.251, 0.015, 0.009, 0.008, 12), M.iris);
        put('Head', ball(0.061*s, 2.378, 0.259, 0.005, 0.006, 0.003, 10), M.dark);
        face(0.063*s, 2.413, 0.235, 0.082, 0.033, 0.045, 0.19*s, M.light, 1);
        face(0.044*s, 2.298, 0.231, 0.057, 0.03, 0.038, -0.18*s);
        for (let j = 0;j<4;j++) {
            const x = (0.016+0.033*j)*s;
            face(x, 2.54-0.013*j, 0.102+0.02*r(), 0.045, 0.059, 0.093, s*(0.5-r()), M.light);
        }
    }
    face(0, 2.354, 0.245, 0.037, 0.06, 0.048, 0, M.mid, 1);
    face(0, 2.323, 0.26, 0.045, 0.024, 0.036);
    put('Head', sweep([V(-0.078, 2.27, 0.244), V(0, 2.275, 0.272), V(0.078, 2.27, 0.244)], 0.006), M.dark);
    face(0, 2.257, 0.246, 0.076, 0.016, 0.032, 0, M.light);

    slab('Spine1', 0, 1.887, 0, 0.427, 0.41, 0.287, 0, M.core, 1);
    slab('Hips', 0, 1.415, 0, 0.331, 0.224, 0.237, 0, M.core, 1);
    for (const s of [-1, 1]) {
        slab('Spine1', s*0.19, 2.026, 0.153, 0.232, 0.151, 0.147, s*0.11, M.mid, 1);
        for (let j = 0;j<4;j++) {
            slab('Spine1', s*0.12, 1.912-j*0.106, 0.201-j*0.009, 0.148, 0.078, 0.073, s*0.14, j%2?M.mid:M.light);
            slab('Spine1', s*0.269, 1.924-j*0.104, 0.101, 0.095, 0.117, 0.11, s*0.19);
        }
        const side = s>0?'Left':'Right';
        const arm = side+'Arm', fore = side+'ForeArm', hand = side+'Hand';
        slab(arm, s*0.382, 2.066, -0.02, 0.218, 0.19, 0.214, 0, M.mid, 1);
        for (const [bone, end, radius] of [[arm, fore, 0.153], [fore, hand, 0.138],
            [side+'UpLeg', side+'Leg', 0.164], [side+'Leg', side+'Foot', 0.137]]) {
            const a = J[bone], b = J[end];
            put(bone, seg(a, b, radius*0.87, radius*0.7, 1, 8), M.core);
            for (let j = 0;j<4;j++) {
                const c = a.clone().lerp(b, (j+0.38)/4);
                const rad = radius*(1.07-j*0.075);
                slab(bone, c.x, c.y, c.z, rad, rad*0.98, rad, s*0.21, M.mid);
                for (let k = 0;k<3;k++) {
                    const angle = (k-1)*1.23+r()*0.4;
                    slab(bone, c.x+sin(angle)*rad*0.83, c.y, c.z+cos(angle)*rad*0.81,
                        rad*0.55, rad*0.61, rad*0.38, 0.7*r(), r()>0.5?M.mid:M.light);
                }
            }
        }
        const p = J[hand];
        slab(hand, p.x, p.y-0.079, p.z, 0.108, 0.127, 0.094);
        for (let i = 0;i<4;i++) slab(hand, p.x+(i-1.5)*0.043, p.y-0.135, p.z+0.067, 0.028, 0.074, 0.042, 0, M.light);
        slab(hand, p.x-s*0.088, p.y-0.09, p.z+0.067, 0.042, 0.075, 0.053, 0.47*s);
        const f = J[side+'Foot'];
        slab(side+'Foot', f.x, 0.089, f.z+0.087, 0.127, 0.091, 0.198);
    }
    slab('LeftArm', 0.4, 2.006, -0.024, 0.211, 0.192, 0.189, 0, M.core);
    // Bahu kanan berbatu, bahu kiri ditutup zirah bertingkat berpaku.
    for (let j = 0;j<8;j++) {
        const a = j*0.79;
        slab('RightArm', -0.42+sin(a)*0.103, 2.179+r()*0.047, cos(a)*0.109, 0.071, 0.098, 0.086, -0.28, M.light);
    }
    const pad = V(0.389, 2.053, -0.012);
    const shell = new T.SphereGeometry(1, 26, 13, 0, 2*PI, 0, 1.69).scale(0.268, 0.238, 0.266);
    put('LeftArm', shell.translate(...pad.toArray()), M.hide);
    put('LeftArm', new T.TorusGeometry(0.264, 0.011, 6, 32).rotateX(PI/2).translate(pad.x, pad.y-0.024, pad.z), M.edge);
    for (let row = 0;row<3;row++) {
        const v = 0.51+0.421*row, count = 7+row*4;
        for (let j = 0;j<count;j++) {
            const u = (j+row*0.5)*PI*2/count;
            const n = V(sin(v)*sin(u), cos(v), sin(v)*cos(u));
            const p = pad.clone().add(n.clone().multiply(V(0.269, 0.24, 0.267)));
            put('LeftArm', ball(p.x, p.y, p.z, 0.016, 0.016, 0.016, 8), M.brass);
        }
    }
    for (let i = 0;i<3;i++) {
        const x = 0.381+i*0.016, y = 1.962-i*0.092, radius = 0.214-i*0.014;
        put('LeftArm', cylG(x, y, -0.034, radius-0.023, radius, 0.126, 16, 0, 0, 0.11), M.iron);
        put('LeftArm', cylG(x, y-0.058, -0.034, radius, radius, 0.012, 16, 0, 0, 0.11), M.edge);
    }
    // Selempang kulit menyilang di dada dan terikat pada medali perunggu.
    for (const s of [-1, 1]) {
        const path = [V(0.234*s, 2.203, -0.098), V(0.239*s, 2.187, 0.169), V(0.214*s, 2.091, 0.318),
            V(0.122*s, 1.986, 0.325), V(0, 1.858, 0.302), V(-0.141*s, 1.709, 0.286), V(-0.212*s, 1.468, 0.226)];
        const rows = path.map(p => [p.clone().add(V(-0.047, 0.035*s, 0)), p.clone().add(V(0.047, -0.035*s, 0))]);
        put('Spine1', ribbon(rows), M.hide);
        for (const k of [0, 1]) put('Spine1', sweep(rows.map(row => row[k]), 0.006), M.edge);
    }
    put('Spine1', cylG(0, 1.858, 0.314, 0.097, 0.097, 0.031, 20, PI/2), M.iron);
    put('Spine1', new T.TorusGeometry(0.08, 0.009, 6, 24).translate(0, 1.858, 0.336), M.brass);
    put('Spine1', boxG(0, 1.858, 0.34, 0.059, 0.059, 0.012, 0, 0, PI/4), M.brass);
    put('Hips', trunk([[1.04, 0.389], [1.319, 0.366], [1.51, 0.34]], 0.78), M.iron);
    put('Hips', trunk([[1.371, 0.376], [1.503, 0.361]], 0.814), M.hide);
    put('Hips', boxG(0, 1.435, 0.312, 0.141, 0.105, 0.024), M.brass);
    put('Hips', boxG(0, 1.435, 0.326, 0.112, 0.078, 0.009), M.iron);
    for (let i = -6;i<=6;i++) {
        const a = i*0.225;
        put('Hips', ball(0.375*sin(a), 1.435, 0.304*cos(a)+(i===0?0.029:0), 0.011, 0.011, 0.011, 8), M.brass);
    }
    return finishRig(S);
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
