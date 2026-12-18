import * as THREE from 'three';
import { V3, lerp, seg, ease, PI, scene, camera } from './core.js';
import { BALCONY, FIELD, ASGARD, SWITCH, END, colliders, head, eye, mark, hela, thorRail, thorField, odin, loki, thorAsgard } from './world.js';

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

// Arah pandang diinterpolasi lewat yaw/pitch (bukan titik target), supaya pan antara dua orang di kiri-kanan
// kamera berputar mulus, tidak membalik saat garis target lewat dekat kamera.
const yawPitch = (d) => [Math.atan2(d.x, d.z), Math.asin(THREE.MathUtils.clamp(d.y, -1, 1))];
function lookLerp(pos, fromT, toT, p, sense = 0) {
    const a = fromT.clone().sub(pos), b = toT.clone().sub(pos);
    const [ya, pa] = yawPitch(a.clone().normalize()), [yb, pb] = yawPitch(b.clone().normalize());
    let dy = ((yb - ya + 3 * PI) % (2 * PI)) - PI;
    if (sense && Math.abs(dy) > PI / 2 && Math.sign(dy) !== sense) dy += 2 * PI * sense; // ikut arah lengkung kamera
    else if (!sense && dy < -PI * 0.9) dy += 2 * PI; // putaran ~180 derajat: selalu ke arah yang sama
    const y = ya + dy * p, pt = lerp(pa, pb, p);
    return pos.clone().add(new V3(Math.sin(y) * Math.cos(pt), Math.sin(pt), Math.cos(y) * Math.cos(pt)).multiplyScalar(lerp(a.length(), b.length(), p)));
}
// track() untuk target: transisi berupa putaran arah pandang dari posisi kamera pos
function trackLook(t, keys, dur, pos, sense = 0) {
    let i = 0;
    while (i + 1 < keys.length && keys[i + 1][0] <= t) i++;
    const cur = val(keys[i][1]);
    if (i === 0) return cur;
    return lookLerp(pos, val(keys[i - 1][1]), cur, ease(seg(t, keys[i][0], keys[i][0] + dur)), sense);
}

// track() untuk posisi: bergerak melengkung mengelilingi center (koordinat silinder), tidak memotong lurus di atas kepala
function trackArc(t, keys, dur, center, out = {}) {
    let i = 0;
    while (i + 1 < keys.length && keys[i + 1][0] <= t) i++;
    const cur = val(keys[i][1]);
    if (i === 0) return cur;
    const a = val(keys[i - 1][1]).sub(center), b = cur.clone().sub(center), p = ease(seg(t, keys[i][0], keys[i][0] + dur));
    const aa = Math.atan2(a.x, a.z), ab = Math.atan2(b.x, b.z);
    const da = ((ab - aa + 3 * PI) % (2 * PI)) - PI;
    out.sense = Math.sign(da);
    const ra = Math.hypot(a.x, a.z), rb = Math.hypot(b.x, b.z), ang = aa + da * p, r = lerp(ra, rb, p);
    return center.clone().add(new V3(Math.sin(ang) * r, lerp(a.y, b.y, p), Math.cos(ang) * r));
}

const orbitPos = (center, r, h, a) => center.clone().add(new V3(Math.sin(a) * r, h, Math.cos(a) * r));
const at = (o, x, y, z) => o.clone().add(new V3(x, y, z));
// Semua posisi di balkon/padang dihitung dari karakter & penanda tulang (world.js), jadi framing ikut
// kalau Orang B memindah karakter. Pergantian shot = detik potongan di film (sinkron dengan audio asli).

// --- Balkon: Thor melengkung ke belakang di atas pagar (kepala menggantung ke -Z, wajah ke atas),
// Hela berdiri di lantai teras membungkuk di atasnya, menghadap -Z ---
const B = BALCONY;
const helaH = () => head(hela);
const railH = () => head(thorRail);
// Close-up Hela di atas Thor: kamera di luar pagar (melayang di atas jurang) setinggi kepala Thor,
// sedikit di bawah wajah Hela; kepala Thor di latar depan bawah (seperti film 0:06)
const helaClose = (side = 0.35) => at(B, side, 1.05, -0.95);
// Wajah Thor dari atas, dari arah dadanya: puncak kepala di atas layar, papan pagar di latar (film 0:16);
// sedikit dari sisi kanannya (Hela di sisi kirinya)
const faceFrom = (d) => railH().add(new V3(-0.2 * d, d, 0.3 * d));
// Kilasan vision: Odin sendirian di padang, makin dekat tiap kilasan
const odinFar = (d) => () => ({ pos: at(odin.position, 0.2, 1.45, d), target: at(odin.position, 0, 1.15, 0), fov: 35 });

// --- Padang: Thor (setelah berbalik) menghadap -Z ke Odin; posisi relatif FIELD ---
const F = FIELD;
const fThorH = () => head(thorField);
const odinH = () => head(odin);
const TMCU = () => at(F, 0.15, 1.45, -1.5);      // Thor berlutut, medium close-up dari depan
const TMCU_T = () => fThorH().add(new V3(0, -0.12, 0));
const OCU = () => at(F, 0.25, 1.3, -1.3);        // dari tempat yang sama: whip pan ke Odin (sedikit dari bawah)
const OTS_T = () => at(F, 0.55, 1.55, 1.1);      // dari balik bahu Thor (berlutut) ke Odin
const OTS_STAND = () => at(F, 0.7, 1.95, 1.6);  // sama, saat Thor masih berdiri (0:24-0:31)
const OTS_O = () => at(odin.position, 0.5, 2.0, -1.0); // dari balik bahu Odin ke Thor (high angle)
const WIDE = () => at(F, 0.9, 1.6, 3.5);         // lebar dari belakang Thor: Odin berjalan pergi
const ODIN_BACK = () => at(odin.position, 0.4, 1.75, 1.3);
const ODIN_TURN = () => at(odin.position, -1.6, 1.65, -1.0);
// [detik potongan film, posisi, target, fov]; kamera mulai bergerak 0,3 s sebelum potongan
const dialog = [
    [31.0, TMCU, TMCU_T, 40], [35.6, OCU, odinH, 20], [40.2, TMCU, TMCU_T, 40], [44.0, OCU, odinH, 11],
    [49.6, TMCU, TMCU_T, 40], [52.6, OTS_T, odinH, 35], [58.8, OTS_O, fThorH, 32], [61.2, OTS_T, odinH, 35],
    [68.0, TMCU, TMCU_T, 40], [70.2, WIDE, () => at(odin.position, 0, 1.2, 0), 40], [74.0, TMCU, TMCU_T, 40],
    [79.0, ODIN_BACK, odinH, 35], [80.0, ODIN_TURN, odinH, 24], [85.6, ODIN_BACK, odinH, 35],
];
const dialogKeys = (k) => dialog.map((d) => [d[0] - 0.3, d[k]]);
const s19Path = new THREE.CatmullRomCurve3([at(ASGARD, 0, 1.5, -8), at(ASGARD, -10, 14, -25), at(ASGARD, 25, 10, -95)]);
const shake = (p, a) => new V3((Math.random() - 0.5) * a * p, (Math.random() - 0.5) * a * p, 0);

const UP = new V3(0, 1, 0);
const local = (o, x, y, z) => new V3(x, y, z).applyAxisAngle(UP, o.rotation.y).add(o.position);

const shots = [
    // --- A. Balkon istana (0:00-0:17,6) ---
    { name: 'Pitch: Hela menerjang Thor ke pagar', from: 0, to: 2.4,
        fn: () => ({ pos: at(B, -4.5, 1.9, -0.9), target: helaH().lerp(railH(), 0.5), fov: 45 }) },
    { name: 'Zoom in: Hela dari bawah', from: 2.4, to: 3.2, blend: 0.5,
        fn: (t, p) => ({ pos: at(B, 0.5, 1.0, -1.1), target: helaH(), fov: lerp(40, 34, p) }) },
    { name: 'Pitch: dari atas (top-down)', from: 3.2, to: 5.2, blend: 0.6,
        fn: (t, p) => ({ pos: at(B, 0.2, lerp(6.2, 5.4, p), -0.9), target: at(B, 0, 1.2, -0.1), fov: 45 }) },
    { name: 'Dolly: Hela mencekik Thor', from: 5.2, to: 9.0, blend: 0.6,
        fn: (t, p) => ({ pos: track(t, [[5.2, () => helaClose(0.35)], [8.2, () => helaClose(-0.4)]], 0.4), target: helaH().add(new V3(0, -0.05, -0.1)), fov: lerp(38, 32, p) }) },
    { name: 'Vision: Odin di padang (jauh)', from: 9.0, to: 9.8, fn: odinFar(22) },
    { name: 'Close-up Hela', from: 9.8, to: 12.0, fn: (t, p) => ({ pos: helaClose(0.3), target: helaH().add(new V3(0, -0.05, -0.1)), fov: lerp(34, 30, p) }) },
    { name: 'Vision: Odin di padang', from: 12.0, to: 12.6, fn: odinFar(10) },
    { name: 'Close-up Hela', from: 12.6, to: 15.0, fn: (t, p) => ({ pos: helaClose(0.3), target: helaH().add(new V3(0, -0.05, -0.1)), fov: lerp(32, 28, p) }) },
    { name: 'Vision: Odin di padang (dekat)', from: 15.0, to: 15.8, fn: odinFar(5.5) },
    { name: 'Zoom in: wajah Thor terpejam', from: 15.8, to: SWITCH.toField,
        fn: (t, p) => ({ pos: faceFrom(lerp(0.8, 0.55, ease(p))), target: railH(), fov: 35 }) },

    // --- B. Padang rumput / vision (white-out di 17,6) ---
    { name: 'Dolly in: Thor berdiri di padang', from: SWITCH.toField, to: 24.2,
        fn: (t, p) => ({ pos: at(F, 0.3, 1.5, lerp(5.5, 4.8, p)), target: at(F, 0, 1.1, 0), fov: 38 }) },
    { name: 'OTS: Thor berbalik ke Odin', from: 24.2, to: 30.7, blend: 0.8,
        fn: () => ({ pos: OTS_STAND(), target: odinH(), fov: 35 }) },
    { name: 'Yaw + zoom: dialog Thor <-> Odin (whip pan)', from: 30.7, to: 85.9, blend: 0.6,
        fn: (t) => { const arc = {}; const pos = trackArc(t, dialogKeys(1), 0.6, F, arc); return { pos, target: trackLook(t, dialogKeys(2), 0.6, pos, arc.sense), fov: track(t, dialogKeys(3), 0.6) }; } },
    { name: 'ORBIT + crane mundur: Thor sendirian', from: 85.9, to: SWITCH.toBalcony, blend: 1.2,
        fn: (t, p) => ({ pos: orbitPos(F, lerp(3, 28, ease(p)), lerp(1.5, 7, ease(p)), PI + 0.9 * ease(p)), target: at(F, 0, 0.9, 0), fov: lerp(40, 35, p) }) },

    // --- C. Kembali ke balkon (white-out di 92) ---
    { name: 'Zoom in: Thor membuka mata', from: SWITCH.toBalcony, to: 94.0,
        fn: (t, p) => ({ pos: faceFrom(lerp(0.6, 0.5, p)), target: railH(), fov: 35 }) },
    { name: 'Close-up Hela', from: 94.0, to: 97.2, blend: 0.4,
        fn: (t, p) => ({ pos: helaClose(0.3), target: helaH().add(new V3(0, -0.05, -0.1)), fov: lerp(34, 30, p) }) },
    { name: 'Dolly: tangan Thor memercikkan petir', from: 97.2, to: 99.2, blend: 0.4,
        fn: (t, p) => { const h = mark(thorRail, 'rhand'); return { pos: h.clone().add(new V3(lerp(0.5, 0.3, p), 0.45, -0.6)), target: h, fov: 40 }; } },
    { name: 'OTS: Hela dari balik kepala Thor', from: 99.2, to: 100.2, blend: 0.35,
        fn: () => ({ pos: at(B, 0.2, 1.2, -0.9), target: helaH(), fov: 35 }) },
    { name: 'Zoom in: mata kiri Thor menyala', from: 100.2, to: 101.4, blend: 0.35,
        fn: (t, p) => ({ pos: eye(thorRail).add(new V3(-0.06, lerp(0.38, 0.3, p), lerp(0.14, 0.1, p))), target: eye(thorRail), fov: 35 }) },
    { name: 'Shake: Hela terlempar petir', from: 101.4, to: 102.4, blend: 0.3,
        fn: (t, p) => ({ pos: at(B, 1.5, 1.4, -1.5).add(shake(1, 0.15)), target: helaH(), fov: 50, roll: Math.sin(t * 25) * 0.05 }) },
    { name: 'Pitch + roll: petir dari langit', from: 102.4, to: SWITCH.toAsgard, blend: 0.4,
        fn: (t, p) => ({ pos: at(B, 1.5, 1.6, -1.5).add(shake(p, 0.4)), target: railH().lerp(at(B, 0, 60, -40), ease(seg(t, 102.4, 103.4))), fov: 55, roll: Math.sin(t * 25) * 0.1 * p }) },

    // --- D. Asgard (white-out di 104,8) ---
    { name: 'Yaw: terbang menembus pertempuran', from: SWITCH.toAsgard, to: 109.1,
        fn: (t, p) => {
            const pos = at(ASGARD, Math.sin(p * PI) * 6, 3 + 9 * ease(seg(t, 107.8, 109.1)), lerp(40, 5, p));
            return { pos, target: pos.clone().add(new V3(Math.sin(p * 2 * PI) * 8, -1, -10)), fov: 55, roll: 0 };
        } },
    { name: 'Pitch + roll: jatuh bersama petir', from: 109.1, to: 110.3, blend: 0.4,
        fn: (t, p) => {
            const pos = at(ASGARD, 0, lerp(12, 1.5, ease(p)), 5 - p * 5);
            return { pos, target: pos.clone().add(new V3(0, -5, -2)), fov: 55, roll: 0.6 * p };
        } },
    { name: 'COLLISION: kamera tertahan tanah', from: 110.3, to: 113.2, collide: true, blend: 0.4,
        fn: (t, p) => {
            const pos = at(ASGARD, 0, lerp(1.5, -3, p), lerp(0, -8, p));
            return { pos, target: at(ASGARD, 0, 0.5, lerp(-5, -14, p)), fov: 55, roll: 0.6 * (1 - ease(p)) };
        } },
    { name: 'Pitch: Loki -> Thor terbang di langit', from: 113.2, to: 118.0, collide: true, blend: 1,
        fn: (t) => ({ pos: at(ASGARD, 0, 1.5, -8), target: head(loki).lerp(head(thorAsgard), ease(seg(t, 115.6, 117.2))), fov: 55, roll: 0 }) },
    { name: 'COLLISION: dinding istana (meluncur)', from: 118.0, to: 123.6, collide: true, blend: 1,
        fn: (t, p) => {
            const pos = s19Path.getPoint(ease(p));
            return { pos, target: camera.position.clone().add(new V3(10, -1, -6)), fov: 60 };
        } },
    { name: 'Zoom in: Thor dengan kekuatan petir', from: 123.6, to: END + 0.1, collide: true, blend: 2,
        fn: (t, p) => ({ pos: local(thorAsgard, -0.6, 1.9, lerp(5, 2.2, ease(p))), target: head(thorAsgard), fov: lerp(40, 30, ease(p)) }) },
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
    const target = b < 1 ? lookLerp(pos, startTarget, d.target, b) : d.target;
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
