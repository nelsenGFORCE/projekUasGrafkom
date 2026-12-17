import * as THREE from 'three';
import { V3, lerp, seg, ease, PI, scene, camera } from './core.js';
import { THRONE, FIELD, ASGARD, SWITCH, END, colliders, head, hela, thorChained, thorField, odin, loki, thorAsgard } from './world.js';

// =====================================================================
// CAMERA (Orang A): collision kamera + timeline shot (pengganti semua hard cut)
// Hanya memakai KONTRAK world.js (lihat export di bawah world.js), tidak mengubah isinya.
// Export camera.js (dipakai main.js): direct, curTarget, camHelper, shotName, isBlocked, resetShot
// =====================================================================

// =====================================================================
// COLLISION KAMERA (Meet 10, Method 2: shadow bounding box / prediktif)
// Hitbox bayangan digeser dulu; kalau menabrak, gerakan dibatalkan.
// Tambahan: dicoba per sumbu supaya kamera "meluncur" di permukaan dinding.
// =====================================================================
const camSize = new V3(1, 1, 1);
const camBB = new THREE.Box3();
const shadowBB = new THREE.Box3();
export const camHelper = new THREE.Box3Helper(camBB, 0x00ff00);
camHelper.visible = false;
scene.add(camHelper);

const hits = (bb) => colliders.some((c) => bb.intersectsBox(c));

// Satu langkah kecil: cek shadow BB, kalau nabrak coba per sumbu (slide)
function stepCamera(delta) {
    shadowBB.setFromCenterAndSize(camera.position.clone().add(delta), camSize);
    if (!hits(shadowBB)) {
        camera.position.add(delta);
        return false;
    }
    for (const ax of ['x', 'y', 'z']) {
        const step = new V3();
        step[ax] = delta[ax];
        shadowBB.setFromCenterAndSize(camera.position.clone().add(step), camSize);
        if (!hits(shadowBB)) camera.position.add(step);
    }
    return true; // blocked
}

// Gerakan dipecah per 0.5 unit supaya tidak "tunneling" (loncat menembus dinding
// saat target sudah jauh di balik dinding)
function moveCamera(desired) {
    const delta = desired.clone().sub(camera.position);
    const n = Math.max(1, Math.ceil(delta.length() / 0.5));
    delta.divideScalar(n);
    let hit = false;
    for (let i = 0; i < n; i++) hit = stepCamera(delta) || hit;
    return hit;
}

// =====================================================================
// TIMELINE KAMERA (pengganti semua hard cut, 1 take tanpa potong)
// Setiap shot mengembalikan {pos, target, fov, roll}.
// blend = durasi transisi halus dari posisi kamera sebelumnya (0 = langsung,
// hanya dipakai saat layar putih oleh kilat petir).
// =====================================================================
const val = (v) => (typeof v === 'function' ? v() : v);

// Keyframe dengan transisi ease selama `dur` detik setelah tiap key
function track(t, keys, dur) {
    let i = 0;
    while (i + 1 < keys.length && keys[i + 1][0] <= t) i++;
    const cur = val(keys[i][1]);
    if (i === 0) return cur;
    const prev = val(keys[i - 1][1]);
    const p = ease(seg(t, keys[i][0], keys[i][0] + dur));
    return typeof cur === 'number' ? lerp(prev, cur, p) : prev.clone().lerp(cur, p);
}

const orbitPos = (center, r, h, a) => center.clone().add(new V3(Math.sin(a) * r, h, Math.cos(a) * r));
const at = (o, x, y, z) => o.clone().add(new V3(x, y, z));

const thorH = () => head(thorChained);
const helaH = () => head(hela);
const fThorH = () => head(thorField);
const odinH = () => head(odin);
const fieldMid = () => at(FIELD, 0, 0, 8);
const s19Path = new THREE.CatmullRomCurve3([at(ASGARD, 0, 1.5, -8), at(ASGARD, -10, 14, -25), at(ASGARD, 25, 10, -95)]);

const shots = [
    // --- A. Ruang takhta ---
    { name: 'Pitch: Hela melompat dari balkon', from: 0, to: 2.3,
        fn: () => ({ pos: at(THRONE, 0, 6, 12), target: helaH(), fov: 55 }) },
    { name: 'Zoom in/out ke Hela', from: 2.3, to: 8.1, blend: 0.8,
        fn: (t) => ({ pos: track(t, [[2.3, at(THRONE, 0, 2.2, 1)], [3.2, at(THRONE, 3, 4, 10)], [5.2, at(THRONE, -1, 2, 0.5)]], 1), target: helaH(), fov: 55 }) },
    { name: 'Yaw: pan Hela <-> Thor', from: 8.1, to: 15.9, blend: 1,
        fn: (t) => ({ pos: at(THRONE, -4, 2.2, 6), target: track(t, [[8.1, helaH], [8.1, thorH], [9.8, helaH], [11.9, thorH], [12.7, helaH], [15.1, thorH]], 0.7), fov: 55 }) },
    { name: 'Zoom ekstrem ke mata Thor', from: 15.9, to: SWITCH.toField,
        fn: (t, p) => ({ pos: at(THRONE, -4, 2.2, 6).lerp(thorH().add(new V3(-0.3, 0, -1.2)), ease(p)), target: thorH(), fov: lerp(55, 12, ease(p)) }) },

    // --- B. Padang rumput (white-out di 17.65) ---
    { name: 'Wide: Thor berjalan', from: SWITCH.toField, to: 22.5,
        fn: () => ({ pos: at(FIELD, 0, 2.5, 12), target: fThorH(), fov: 50 }) },
    { name: 'ORBIT 180 mengelilingi Thor', from: 22.5, to: 25,
        fn: (t, p) => {
            const e = ease(p);
            const pos = orbitPos(thorField.position, lerp(10, 3.5, e), lerp(2.5, 2, e), lerp(0, PI, e));
            pos.x += e; // posisi akhir over-the-shoulder
            return { pos, target: fThorH().lerp(odinH(), e * e), fov: 50 };
        } },
    { name: 'OTS: Thor -> Odin', from: 25, to: 31,
        fn: () => ({ pos: at(thorField.position, 1, 2, -3.5), target: odinH(), fov: 50 }) },
    { name: 'Yaw: dialog Thor <-> Odin', from: 31, to: 52.6, blend: 2,
        fn: (t) => ({ pos: at(FIELD, 6, 1.9, 8), target: track(t, [[31, odinH], [31, fThorH], [35.6, odinH], [40.2, fThorH], [44, odinH], [49.6, fThorH]], 0.8), fov: 45 }) },
    { name: 'Orbit setengah lingkaran (OTS bolak-balik)', from: 52.6, to: 67.9, blend: 1.5,
        fn: (t) => ({ pos: orbitPos(fieldMid(), 9, 2, track(t, [[52.6, PI * 0.5], [52.6, PI * 0.92], [58.9, PI * 0.08], [61.3, PI * 0.92]], 1.6)),
            target: track(t, [[52.6, fThorH], [52.6, odinH], [58.9, fThorH], [61.3, odinH]], 1.6), fov: 45 }) },
    { name: 'Orbit kecil di sekitar Thor', from: 67.9, to: 78.9, blend: 1.2,
        fn: (t) => ({ pos: orbitPos(thorField.position, 4, 1.9, track(t, [[67.9, PI * 0.92], [67.9, PI * 0.15], [70.3, PI * 0.85], [73.9, PI * 0.15]], 1.2)),
            target: track(t, [[67.9, odinH], [67.9, fThorH], [70.3, odinH], [73.9, fThorH]], 1.2), fov: 45 }) },
    { name: 'Roll (dutch angle): Odin pergi & memudar', from: 78.9, to: 86.2,
        fn: (t) => ({ pos: orbitPos(thorField.position, 4, 2, lerp(PI * 0.15, PI * 0.9, ease(seg(t, 78.9, 80.4)))), target: odinH(), fov: 45, roll: 0.15 * ease(seg(t, 80, 84)) }) },
    { name: 'Zoom out / crane naik', from: 86.2, to: SWITCH.toThrone, blend: 0.6,
        fn: (t, p) => ({ pos: at(thorField.position, 0, lerp(2, 35, ease(p)), lerp(-3, -25, ease(p))), target: fThorH(), fov: 45, roll: 0 }) },

    // --- C. Kembali ke ruang takhta (white-out di 92) ---
    { name: 'Arc: Hela, tangan, mata Thor', from: SWITCH.toThrone, to: 102.6,
        fn: (t, p) => ({ pos: orbitPos(at(THRONE, 1.25, 0, -0.5), 5, 1.8, lerp(PI * 0.35, PI * 0.75, ease(p))),
            target: track(t, [[SWITCH.toThrone, thorH], [93.9, helaH], [97.2, () => at(thorChained.position, -0.6, 1, -0.3)], [99.1, helaH], [100.2, thorH]], 0.9),
            fov: track(t, [[SWITCH.toThrone, 50], [100.2, 20], [101.4, 45]], 1) }) },
    { name: 'Roll + shake: ledakan petir', from: 102.6, to: SWITCH.toAsgard,
        fn: (t, p) => {
            const pos = orbitPos(at(THRONE, 1.25, 0, -0.5), lerp(5, 9, ease(p)), 1.8 + p * 2, PI * 0.75);
            pos.add(new V3((Math.random() - 0.5) * 0.4 * p, (Math.random() - 0.5) * 0.4 * p, 0));
            return { pos, target: thorH(), fov: 45, roll: Math.sin(t * 25) * 0.1 * p };
        } },

    // --- D. Asgard (white-out di 104.8) ---
    { name: 'Yaw: terbang menembus pertempuran', from: SWITCH.toAsgard, to: 109.1,
        fn: (t, p) => {
            const pos = at(ASGARD, Math.sin(p * PI) * 6, 3 + 9 * ease(seg(t, 107.8, 109.1)), lerp(40, 5, p));
            return { pos, target: pos.clone().add(new V3(Math.sin(p * 2 * PI) * 8, -1, -10)), fov: 55, roll: 0 };
        } },
    { name: 'Pitch + roll: jatuh bersama petir', from: 109.1, to: 110.3,
        fn: (t, p) => {
            const pos = at(ASGARD, 0, lerp(12, 1.5, ease(p)), 5 - p * 5);
            return { pos, target: pos.clone().add(new V3(0, -5, -2)), fov: 55, roll: 0.6 * p };
        } },
    { name: 'COLLISION: kamera tertahan tanah', from: 110.3, to: 113.3, collide: true,
        fn: (t, p) => {
            const pos = at(ASGARD, 0, lerp(1.5, -3, p), lerp(0, -8, p));
            return { pos, target: at(ASGARD, 0, 0.5, lerp(-5, -14, p)), fov: 55, roll: 0.6 * (1 - ease(p)) };
        } },
    { name: 'Pitch: Loki -> langit', from: 113.3, to: 118.1, collide: true, blend: 1,
        fn: (t) => ({ pos: at(ASGARD, 0, 1.5, -8), target: head(loki).lerp(at(ASGARD, 0, 60, -60), ease(seg(t, 115.7, 118.1))), fov: 55, roll: 0 }) },
    { name: 'COLLISION: dinding istana (meluncur)', from: 118.1, to: 123.7, collide: true, blend: 1,
        fn: (t, p) => {
            const pos = s19Path.getPoint(ease(p));
            return { pos, target: camera.position.clone().add(new V3(10, -1, -6)), fov: 60 };
        } },
    { name: 'Zoom in: Thor dengan kekuatan petir', from: 123.7, to: END + 0.1, collide: true, blend: 2,
        fn: () => ({ pos: at(thorAsgard.position, -1, 2, 5), target: head(thorAsgard), fov: 35 }) },
];

let shotIdx = -1, curRoll = 0, startFov = 55, startRoll = 0, blocked = false;
const startPos = new V3(), startTarget = new V3();
export const curTarget = new V3(); // titik yang sedang dilihat kamera (dipakai world.js & free cam)

export const shotName = () => (shots[shotIdx] ? shots[shotIdx].name : '-');
export const isBlocked = () => blocked;
export function resetShot() { shotIdx = -1; } // dipanggil saat seek/restart

export function direct(t) {
    const i = shots.findIndex((s) => t >= s.from && t < s.to);
    if (i < 0) return;
    const s = shots[i];
    if (i !== shotIdx) {
        shotIdx = i;
        startPos.copy(camera.position);
        startTarget.copy(curTarget);
        startFov = camera.fov;
        startRoll = curRoll;
    }
    const d = s.fn(t, seg(t, s.from, s.to));
    const b = s.blend ? ease(seg(t, s.from, s.from + s.blend)) : 1;
    const pos = startPos.clone().lerp(d.pos, b);
    const target = startTarget.clone().lerp(d.target, b);
    if (s.collide) blocked = moveCamera(pos);
    else { camera.position.copy(pos); blocked = false; }
    curTarget.copy(target);
    camera.fov = lerp(startFov, d.fov ?? 55, b);
    camera.updateProjectionMatrix();
    camera.lookAt(target);
    curRoll = lerp(startRoll, d.roll ?? 0, b);
    camera.rotateZ(curRoll); // roll
    camBB.setFromCenterAndSize(camera.position, camSize);
    camHelper.material.color.set(blocked ? 'red' : 'lime');
}
