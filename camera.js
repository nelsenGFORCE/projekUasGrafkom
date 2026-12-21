import * as THREE from 'three';
import { V3, lerp, seg, ease, PI, scene, camera } from './core.js';
import { BALCONY, FIELD, ASGARD, SWITCH, END, colliders, head, eye, mark, hela, thorRail, thorField, odin, loki, korg, heimdall, thorAsgard } from './world.js';

// =====================================================================
// CAMERA: collision kamera + timeline shot
// =====================================================================

// =====================================================================
// COLLISION KAMERA (Meet 10, Method 2: shadow bounding box / prediktif)
// =====================================================================
const camSize = new V3(1, 1, 1);
const camBB = new THREE.Box3();
const shadowBB = new THREE.Box3();
export const camHelper = new THREE.Box3Helper(camBB, 0x00ff00);
camHelper.visible = false;
scene.add(camHelper);

const hits = (bb) => colliders.some((c) => bb.intersectsBox(c));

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
    return true;
}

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
// =====================================================================
const val = (v) => (typeof v === 'function' ? v() : v);

function track(t, keys, dur) {
    let i = 0;
    while (i + 1 < keys.length && keys[i + 1][0] <= t) i++;
    const cur = val(keys[i][1]);
    if (i === 0) return cur;
    const prev = val(keys[i - 1][1]);
    const p = ease(seg(t, keys[i][0], keys[i][0] + dur));
    return typeof cur === 'number' ? lerp(prev, cur, p) : prev.clone().lerp(cur, p);
}

const yawPitch = (d) => [Math.atan2(d.x, d.z), Math.asin(THREE.MathUtils.clamp(d.y, -1, 1))];
function lookLerp(pos, fromT, toT, p, sense = 0) {
    const a = fromT.clone().sub(pos), b = toT.clone().sub(pos);
    const [ya, pa] = yawPitch(a.clone().normalize()), [yb, pb] = yawPitch(b.clone().normalize());
    let dy = ((yb - ya + 3 * PI) % (2 * PI)) - PI;
    if (sense && Math.abs(dy) > PI / 2 && Math.sign(dy) !== sense) dy += 2 * PI * sense;
    else if (!sense && dy < -PI * 0.9) dy += 2 * PI;
    const y = ya + dy * p, pt = lerp(pa, pb, p);
    return pos.clone().add(new V3(Math.sin(y) * Math.cos(pt), Math.sin(pt), Math.cos(y) * Math.cos(pt)).multiplyScalar(lerp(a.length(), b.length(), p)));
}
function trackLook(t, keys, dur, pos, sense = 0) {
    let i = 0;
    while (i + 1 < keys.length && keys[i + 1][0] <= t) i++;
    const cur = val(keys[i][1]);
    if (i === 0) return cur;
    return lookLerp(pos, val(keys[i - 1][1]), cur, ease(seg(t, keys[i][0], keys[i][0] + dur)), sense);
}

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

// --- Balkon: Thor melengkung di atas pagar ---
const B = BALCONY;
const helaH = () => head(hela);
const railH = () => head(thorRail);
const helaClose = (side = 0.35) => helaH().add(new V3(side * 0.7, -0.24, -0.8));
const faceFrom = (d) => railH().add(new V3(-0.15 * d, 1.1 * d, -0.75 * d));
const odinFar = (d) => () => ({ pos: at(odin.position, 0.2, 1.45, d), target: at(odin.position, 0, 1.15, 0), fov: 35 });

// --- Padang: Thor (setelah berbalik) menghadap -Z ke Odin; posisi relatif FIELD ---
const F = FIELD;
const fThorH = () => head(thorField);
const odinH = () => head(odin);
const TMCU = () => at(F, 0.15, 1.45, -1.5);
const TMCU_T = () => fThorH().add(new V3(0, -0.12, 0));
const OCU = () => at(F, 0.25, 1.3, -1.3);
const OTS_T = () => at(F, 0.75, 1.55, 2.2);
const OTS_STAND = () => at(F, 0.9, 1.9, 3.0);
const OTS_O = () => at(odin.position, 0.42, 1.85, -0.85);
const WIDE = () => at(F, 0.9, 1.6, 3.5);
const ODIN_BACK = () => local(odin, 0.9, 1.7, -2.6);
const ODIN_TURN = () => local(odin, -2.6, 1.35, 3.6);
const odinMid = () => odinH().add(new V3(-0.3, -0.32, 0));
const odinTight = () => odinH().add(new V3(-0.15, -0.2, 0));
const dialog = [
    [31.0, TMCU, TMCU_T, 40], [35.6, OCU, odinMid, 14], [40.2, TMCU, TMCU_T, 40], [44.0, OCU, odinTight, 10],
    [49.6, TMCU, TMCU_T, 40], [52.6, OTS_T, () => odinH().add(new V3(0, -0.45, 0)), 22], [58.8, OTS_O, () => fThorH().add(new V3(-0.45, -0.35, 0)), 24], [61.2, OTS_T, () => odinH().add(new V3(0, -0.45, 0)), 22],
    [68.0, TMCU, TMCU_T, 40], [70.2, WIDE, () => at(odin.position, 0, 1.2, 0), 40], [74.0, TMCU, TMCU_T, 40],
    [79.0, ODIN_TURN, () => odinH().add(new V3(0, -0.3, 0)), 12], [80.0, ODIN_TURN, () => odinH().add(new V3(0, -0.3, 0)), 12], [85.6, ODIN_BACK, () => odinH().add(new V3(0, -0.3, 0)), 24],
];
const dialogKeys = (k) => dialog.map((d) => [d[0] - 0.3, d[k]]);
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
        fn: (t, p) => ({ pos: faceFrom(lerp(0.8, 0.55, ease(p))), target: railH(), fov: 35, roll: PI }) },

    // --- B. Padang rumput / vision (white-out di 17,6) ---
    { name: 'Dolly in: Thor berdiri di padang', from: SWITCH.toField, to: 24.2,
        fn: (t, p) => ({ pos: at(F, 0.3, 1.5, lerp(5.5, 4.8, p)), target: at(F, 0, 1.1, 0), fov: 38 }) },
    { name: 'OTS: Thor berbalik ke Odin', from: 24.2, to: 30.7, blend: 0.8,
        fn: () => ({ pos: OTS_STAND(), target: odinH().lerp(fThorH(), 0.3), fov: 35 }) },
    { name: 'Yaw + zoom: dialog Thor <-> Odin (whip pan)', from: 30.7, to: 85.9, blend: 0.6,
        fn: (t) => { const arc = {}; const pos = trackArc(t, dialogKeys(1), 0.6, F, arc); return { pos, target: trackLook(t, dialogKeys(2), 0.6, pos, arc.sense), fov: track(t, dialogKeys(3), 0.6) }; } },
    { name: 'ORBIT + crane mundur: Thor sendirian', from: 85.9, to: SWITCH.toBalcony, blend: 1.2,
        fn: (t, p) => ({ pos: orbitPos(F, lerp(3, 12, ease(p)), lerp(1.5, 3.5, ease(p)), PI + 0.9 * ease(p)), target: at(F, 0, 0.9, 0), fov: lerp(40, 35, p) }) },

    // --- C. Kembali ke balkon (white-out di 92) ---
    { name: 'Zoom in: Thor membuka mata', from: SWITCH.toBalcony, to: 94.0,
        fn: (t, p) => ({ pos: faceFrom(lerp(0.6, 0.5, p)), target: railH(), fov: 35, roll: PI }) },
    { name: 'Close-up Hela', from: 94.0, to: 97.2, blend: 0.4,
        fn: (t, p) => ({ pos: helaClose(0.3), target: helaH().add(new V3(0, -0.05, -0.1)), fov: lerp(34, 30, p) }) },
    { name: 'Dolly: tangan Thor memercikkan petir', from: 97.2, to: 99.2, blend: 0.4,
        fn: (t, p) => { const h = mark(thorRail, 'rhand'); return { pos: h.clone().add(new V3(lerp(0.5, 0.3, p), 0.45, -0.6)), target: h, fov: 40 }; } },
    { name: 'OTS: Hela dari balik kepala Thor', from: 99.2, to: 100.2, blend: 0.35,
        fn: () => ({ pos: at(B, 0.2, 1.2, -0.9), target: helaH(), fov: 35 }) },
    { name: 'Zoom in: mata kiri Thor menyala', from: 100.2, to: 101.4, blend: 0.35,
        fn: (t, p) => ({ pos: eye(thorRail).add(new V3(-0.06, lerp(0.38, 0.3, p), lerp(0.14, 0.1, p))), target: eye(thorRail), fov: 35 }) },
    { name: 'Shake + roll: Hela terpental (dari bawah kepala Thor)', from: 101.4, to: 102.2, blend: 0.3,
        fn: (t, p) => ({ pos: railH().add(new V3(-0.45, 0.0, -0.45)).add(shake(1, 0.04)), target: helaH(), fov: 40, roll: Math.sin(t * 25) * 0.06 }) },
    { name: 'Pitch: langit badai', from: 102.2, to: 103.4,
        fn: (t, p) => ({ pos: at(B, 1.5, 1.6, -1.5), target: at(B, 5, lerp(40, 60, p), -40), fov: 55, roll: 0.05 * p }) },
    { name: 'Top-down: petir di tangan Thor', from: 103.4, to: 104.0,
        fn: (t, p) => ({ pos: at(B, 0.2, lerp(5.5, 6.5, p), 0.1).add(shake(1, 0.08)), target: at(B, 0, 1, 0), fov: 50 }) },
    { name: 'Wide + shake: petir menghantam istana', from: 104.0, to: SWITCH.toAsgard,
        fn: (t, p) => ({ pos: at(B, 14, 7, -28).add(shake(1, 0.4)), target: at(B, 0, 4, 2), fov: 45, roll: Math.sin(t * 30) * 0.03 }) },

    // --- D. Asgard (white-out di 104,8): Jembatan Pelangi sumbu X, gerbang emas di x = -62 ---
    { name: 'Yaw: siluet pasukan monster Hela (low angle)', from: SWITCH.toAsgard, to: 106.2,
        fn: (t, p) => ({ pos: at(ASGARD, -7, 0.5, 5), target: at(ASGARD, lerp(3, 20, p), 1.8, -1), fov: 45 }) },
    { name: 'Tracking handheld: Heimdall bertarung di jembatan', from: 106.2, to: 107.8, blend: 0.4,
        fn: (t, p) => ({ pos: local(heimdall, 1.5, 1.55, lerp(1.3, 1.6, p)).add(shake(1, 0.06)), target: head(heimdall).add(new V3(0.3, -0.25, 0)), fov: 45, roll: Math.sin(t * 9) * 0.03 }) },
    { name: 'Pitch: Korg menengadah (low angle)', from: 107.8, to: 108.8,
        fn: (t, p) => ({ pos: local(korg, 0.3, 1.55, 2.7), target: head(korg).add(new V3(0, lerp(-0.45, -0.25, p), 0)), fov: 32 }) },
    { name: 'Pitch up: petir menghantam gerbang', from: 108.8, to: 109.6,
        fn: (t, p) => ({ pos: at(ASGARD, -20, 1.2, 10), target: at(ASGARD, -40, 3, 0).lerp(at(ASGARD, -62, 30, 0), ease(p)), fov: 55 }) },
    { name: 'Whip pan (yaw cepat)', from: 109.6, to: 110.8,
        fn: (t, p) => { const a = lerp(-2.0, 1.0, ease(p)); const pos = at(ASGARD, -10, 3, 12); return { pos, target: pos.clone().add(new V3(Math.sin(a) * 10, 0, -Math.cos(a) * 10)), fov: 60 }; } },
    { name: 'Roll pelan: tampak atas kota berasap', from: 110.8, to: 113.4,
        fn: (t, p) => ({ pos: at(ASGARD, -110, 150 - 15 * p, 20), target: at(ASGARD, -125, 0, 0), fov: 45, roll: 0.25 * p }) },
    { name: 'Zoom in: Loki tersenyum', from: 113.4, to: 115.8,
        fn: (t, p) => ({ pos: local(loki, 0.1, 1.7, lerp(3.4, 2.7, ease(p))), target: head(loki).add(new V3(0, -0.2, 0)), fov: lerp(17, 14, ease(p)) }) },
    { name: 'Pitch + zoom: Thor di dalam petir di langit', from: 115.8, to: 117.8, blend: 0.8,
        fn: (t, p) => ({ pos: at(ASGARD, -50, 2, 10), target: thorAsgard.position.clone(), fov: lerp(30, 24, p) }) },
    { name: 'Wide statis tampak samping: pasukan menyerbu, Thor menukik dengan petir', from: 117.8, to: 124.2,
        fn: (t, p) => ({ pos: at(ASGARD, -41, 2.2, lerp(-19, -18, p)), target: at(ASGARD, -43, 4.2, 0), fov: 42 }) },
    { name: 'COLLISION: guncangan pendaratan, kamera jatuh tertahan lantai jembatan', from: 124.2, to: 126.0, collide: true,
        fn: (t, p) => ({ pos: local(thorAsgard, 1.8, lerp(2.5, -1.0, ease(p)), 3.8).add(shake(1 - p, 0.3)), target: thorAsgard.position.clone().add(new V3(0, 0.9, 0)), fov: 45, roll: Math.sin(t * 20) * 0.05 * (1 - p) }) },
    { name: 'Zoom in + pitch: Thor bangkit, mata menyala', from: 126.0, to: END + 0.1, blend: 0.6,
        fn: (t, p) => ({ pos: local(thorAsgard, -0.2, lerp(0.9, 1.25, ease(p)), lerp(2.6, 1.6, ease(p))), target: head(thorAsgard), fov: lerp(38, 30, ease(p)) }) },
];

let shotIdx = -1, curRoll = 0, startFov = 55, startRoll = 0, blocked = false;
const startPos = new V3(), startTarget = new V3();
export const curTarget = new V3();

export const shotName = () => (shots[shotIdx] ? shots[shotIdx].name : '-');
export const isBlocked = () => blocked;
export function resetShot() { shotIdx = -1; }

export function direct(t) {
    const i = shots.findIndex((s) => t >= s.from && t < s.to);
    if (i < 0) return;
    const s = shots[i];
    let cut = false;
    if (i !== shotIdx) {
        cut = shotIdx >= 0 && !s.blend;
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
    if (s.collide && !cut) blocked = moveCamera(pos);
    else { camera.position.copy(pos); blocked = false; }
    curTarget.copy(target);
    camera.fov = lerp(startFov, d.fov ?? 55, b);
    camera.updateProjectionMatrix();
    camera.lookAt(target);
    curRoll = lerp(startRoll, d.roll ?? 0, b);
    camera.rotateZ(curRoll);
    camBB.setFromCenterAndSize(camera.position, camSize);
    camHelper.material.color.set(blocked ? 'red' : 'lime');
}
