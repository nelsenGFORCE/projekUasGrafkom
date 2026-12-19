import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// =====================================================================
// SET LINGKUNGAN PROSEDURAL (murni three.js, tanpa file model):
// - buildBalcony: balkon istana Asgard (film 0:00-0:17 dan 1:32-1:44)
// - buildAsgardCity: menara istana, kota, gerbang emas, lantai Bifrost pelangi (1:44-2:08)
// Semua tekstur digambar di <canvas>; geometri statis digabung per material (sedikit draw call).
// =====================================================================

const { PI, sin, cos } = Math;

// Acak tetap (hasil sama tiap dibuka)
function rng(seed) {
    let s = seed >>> 0;
    return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// Value noise 2D halus (untuk tinggi pegunungan)
function makeNoise2(seed) {
    const r = rng(seed), P = new Float32Array(256 * 256);
    for (let i = 0; i < P.length; i++) P[i] = r();
    const at = (x, y) => P[((y & 255) << 8) | (x & 255)];
    const sm = (t) => t * t * (3 - 2 * t);
    return (x, y) => {
        const xi = Math.floor(x), yi = Math.floor(y), u = sm(x - xi), v = sm(y - yi);
        return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
    };
}

function canvasTex(w, h, draw, srgb = true) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = T.SRGBColorSpace;
    return t;
}
const rep = (tex, x, y) => { const t = tex.clone(); t.repeat.set(x, y); t.needsUpdate = true; return t; };

// Penggabung geometri: satu Mesh per material
function batcher(parent) {
    const lists = new Map();
    const add = (g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
        g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
        if (!lists.has(m)) lists.set(m, []);
        lists.get(m).push(g.index ? g.toNonIndexed() : g);
        return g;
    };
    const box = (m, x, y, z, w, h, d, rx, ry, rz) => add(new T.BoxGeometry(w, h, d), m, x, y, z, rx, ry, rz);
    const cyl = (m, x, y, z, rt, rb, h, n = 12, rx, ry, rz) => add(new T.CylinderGeometry(rt, rb, h, n), m, x, y, z, rx, ry, rz);
    const finish = (shadow = true) => {
        for (const [m, list] of lists) {
            const clean = list.map((g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); g.clearGroups(); return g; });
            const mesh = new T.Mesh(mergeGeometries(clean), m);
            mesh.castShadow = shadow && !m.isMeshBasicMaterial;
            mesh.receiveShadow = !m.isMeshBasicMaterial;
            parent.add(mesh);
        }
        lists.clear();
    };
    return { add, box, cyl, finish };
}

// ---------------------------------------------------------------------
// TEKSTUR KANVAS
// ---------------------------------------------------------------------
// Kisi filigri emas pagar (film 0:00: lengkung saling mengait). Latar transparan -> alphaTest
function filigreeTex() {
    return canvasTex(256, 256, (g, w) => {
        const stroke = (fn, dark = '#3b2a12', light = '#e3bf6a') => {
            g.lineCap = g.lineJoin = 'round';
            g.strokeStyle = dark; g.lineWidth = 13; g.beginPath(); fn(); g.stroke();
            g.strokeStyle = light; g.lineWidth = 7; g.beginPath(); fn(); g.stroke();
        };
        const c = w / 2;
        stroke(() => g.rect(6, 6, w - 12, w - 12));                       // bingkai
        stroke(() => { g.moveTo(c + 44, c); g.arc(c, c, 44, 0, 2 * PI); }); // cincin tengah
        stroke(() => { g.moveTo(c + 16, c); g.arc(c, c, 16, 0, 2 * PI); });
        for (let k = 0; k < 4; k++) {                                       // gulungan S dari tiap sudut
            const a = k * PI / 2 + PI / 4, cx = c + cos(a) * 92, cy = c + sin(a) * 92;
            stroke(() => { g.moveTo(cx + 30, cy); g.arc(cx, cy, 30, 0, 2 * PI); });
            stroke(() => { g.moveTo(c + cos(a) * 44, c + sin(a) * 44); g.quadraticCurveTo(c + cos(a + 0.6) * 80, c + sin(a + 0.6) * 80, cx - cos(a) * 30, cy - sin(a) * 30); });
            stroke(() => { g.moveTo(c + cos(a + PI / 4) * 44, c + sin(a + PI / 4) * 44); g.lineTo(c + cos(a + PI / 4) * 122, c + sin(a + PI / 4) * 122); });
        }
    });
}

// Relief dinding istana: panel berukir perunggu gelap dengan list emas (film 0:02 latar Hela)
function reliefTex() {
    return canvasTex(512, 512, (g, w) => {
        const r = rng(7);
        g.fillStyle = '#3d2f22'; g.fillRect(0, 0, w, w);
        for (let i = 0; i < 1400; i++) { // butir batu
            g.fillStyle = `rgba(${r() < 0.5 ? '255,220,170' : '0,0,0'},${0.04 + r() * 0.05})`;
            g.fillRect(r() * w, r() * w, 2 + r() * 6, 2 + r() * 6);
        }
        const line = (col, lw, fn) => { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); fn(); g.stroke(); };
        for (const [x0, y0] of [[0, 0], [256, 0], [0, 256], [256, 256]]) {
            // panel lengkung runcing + roset + jalinan
            const arch = () => { g.moveTo(x0 + 40, y0 + 236); g.lineTo(x0 + 40, y0 + 110); g.quadraticCurveTo(x0 + 40, y0 + 40, x0 + 128, y0 + 22); g.quadraticCurveTo(x0 + 216, y0 + 40, x0 + 216, y0 + 110); g.lineTo(x0 + 216, y0 + 236); g.closePath(); };
            line('#1b140d', 14, arch); line('#a8854a', 5, arch);
            const ros = () => { for (let k = 0; k < 8; k++) { const a = k * PI / 4; g.moveTo(x0 + 128, y0 + 112); g.lineTo(x0 + 128 + cos(a) * 46, y0 + 112 + sin(a) * 46); } g.moveTo(x0 + 174, y0 + 112); g.arc(x0 + 128, y0 + 112, 46, 0, 2 * PI); g.moveTo(x0 + 148, y0 + 112); g.arc(x0 + 128, y0 + 112, 20, 0, 2 * PI); };
            line('#1b140d', 9, ros); line('#c9a35a', 3.5, ros);
            const knot = () => { for (let y = y0 + 170; y < y0 + 230; y += 16) { g.moveTo(x0 + 60, y); g.bezierCurveTo(x0 + 100, y - 14, x0 + 156, y + 14, x0 + 196, y); } };
            line('#1b140d', 7, knot); line('#8f7040', 3, knot);
            line('#d2ad62', 4, () => { g.moveTo(x0 + 2, y0); g.lineTo(x0 + 2, y0 + 256); g.moveTo(x0, y0 + 2); g.lineTo(x0 + 256, y0 + 2); });
        }
    });
}

// Sirip miring istana (film 0:00 kanan): perunggu dengan rusuk emas vertikal & ukiran chevron
function finTex() {
    return canvasTex(256, 1024, (g, w, h) => {
        const grad = g.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, '#5a4529'); grad.addColorStop(0.5, '#8a6d40'); grad.addColorStop(1, '#5a4529');
        g.fillStyle = grad; g.fillRect(0, 0, w, h);
        for (const x of [18, 70, 128, 186, 238]) {
            g.fillStyle = '#2a1e10'; g.fillRect(x - 6, 0, 12, h);
            g.fillStyle = '#e0bc68'; g.fillRect(x - 3, 0, 5, h);
        }
        g.strokeStyle = 'rgba(40,28,14,0.35)'; g.lineWidth = 3;
        for (let y = 60; y < h; y += 160) { g.beginPath(); g.moveTo(24, y + 26); g.lineTo(128, y); g.lineTo(232, y + 26); g.stroke(); }
    });
}

// Lantai teras: lempeng batu besar + garis inlay emas
function slabTex() {
    return canvasTex(512, 512, (g, w) => {
        const r = rng(3);
        for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
            const v = 150 + r() * 30;
            g.fillStyle = `rgb(${v},${v * 0.9},${v * 0.76})`; g.fillRect(i * 128, j * 128, 128, 128);
            for (let k = 0; k < 120; k++) { g.fillStyle = `rgba(60,45,30,${r() * 0.08})`; g.fillRect(i * 128 + r() * 128, j * 128 + r() * 128, 3 + r() * 10, 2 + r() * 4); }
        }
        g.strokeStyle = '#4a3a2a'; g.lineWidth = 3;
        for (let k = 0; k <= 4; k++) { g.beginPath(); g.moveTo(k * 128, 0); g.lineTo(k * 128, w); g.moveTo(0, k * 128); g.lineTo(w, k * 128); g.stroke(); }
        g.strokeStyle = '#c9a256'; g.lineWidth = 3;
        g.strokeRect(20, 20, w - 40, w - 40);
        g.beginPath(); g.moveTo(256, 20); g.lineTo(492, 256); g.lineTo(256, 492); g.lineTo(20, 256); g.closePath(); g.stroke();
    });
}

// Serat rambut/jenggot & garis bercahaya Bifrost dipakai juga oleh modul lain
export function strandTex(seed = 5) {
    return canvasTex(128, 256, (g, w, h) => {
        const r = rng(seed);
        g.fillStyle = '#d0d0d0'; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 260; i++) {
            const v = 150 + r() * 105, x = r() * w;
            g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 1 + r() * 2;
            g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + (r() - 0.5) * 20, h / 3, x + (r() - 0.5) * 20, h * 2 / 3, x + (r() - 0.5) * 12, h); g.stroke();
        }
    });
}

// Lantai Bifrost (film 2:04): kaca gelap dengan guratan cahaya pelangi memanjang
function bifrostTex() {
    return canvasTex(1024, 256, (g, w, h) => {
        const r = rng(11);
        g.fillStyle = '#0b1220'; g.fillRect(0, 0, w, h);
        const hues = [190, 150, 300, 220, 45, 330, 170];
        for (let i = 0; i < 230; i++) {
            const y = r() * h, x = r() * w, len = 80 + r() * 500, hue = hues[i % hues.length] + (r() - 0.5) * 30;
            const grad = g.createLinearGradient(x, 0, x + len, 0);
            grad.addColorStop(0, `hsla(${hue},100%,60%,0)`);
            grad.addColorStop(0.5, `hsla(${hue},100%,${55 + r() * 25}%,${0.35 + r() * 0.6})`);
            grad.addColorStop(1, `hsla(${hue},100%,60%,0)`);
            g.fillStyle = grad;
            for (const dx of [0, -w]) g.fillRect(x + dx, y, len, 1 + r() * 3);
        }
    });
}

// ---------------------------------------------------------------------
// MENARA ASGARD: batang beralur emas, cincin balkon, mahkota kolom, kubah + puncak
// (dipakai di luar balkon dan di kota Asgard)
// ---------------------------------------------------------------------
function tower(B, M, x, z, r, top, base = -80) {
    const h = top - base;
    B.cyl(M.stone, x, base + h / 2, z, r * 0.92, r * 1.05, h, 16);
    for (let i = 0; i < 12; i++) { // rusuk emas vertikal
        const a = i * PI / 6;
        B.box(M.gold, x + sin(a) * r * 0.97, base + h / 2, z + cos(a) * r * 0.97, r * 0.09, h, r * 0.09, 0, a);
    }
    const tiers = [top - r * 5.5, top - r * 3.2];
    for (const y of tiers) { // balkon bercincin + list emas
        B.cyl(M.stone, x, y, z, r * 1.35, r * 1.15, r * 0.35, 20);
        B.add(new T.TorusGeometry(r * 1.32, r * 0.05, 6, 28), M.gold, x, y + r * 0.2, z, PI / 2);
        for (let i = 0; i < 16; i++) { const a = i * PI / 8; B.cyl(M.stone, x + sin(a) * r * 1.25, y + r * 0.4, z + cos(a) * r * 1.25, r * 0.035, r * 0.035, r * 0.45, 5); }
        for (let i = 0; i < 6; i++) { const a = i * PI / 3 + 0.3; B.box(M.window, x + sin(a) * r * 0.93, y - r * 0.9, z + cos(a) * r * 0.93, r * 0.22, r * 0.7, r * 0.12, 0, a); }
    }
    // mahkota kolom (tempietto) + entablatur + kubah + puncak
    B.cyl(M.stone, x, top, z, r * 1.05, r * 1.05, r * 0.3, 20);
    for (let i = 0; i < 12; i++) { const a = i * PI / 6; B.cyl(M.stone, x + sin(a) * r * 0.85, top + r * 0.75, z + cos(a) * r * 0.85, r * 0.07, r * 0.08, r * 1.2, 6); }
    B.cyl(M.dark, x, top + r * 0.75, z, r * 0.6, r * 0.6, r * 1.2, 12);
    B.cyl(M.gold, x, top + r * 1.45, z, r * 1.08, r * 1.0, r * 0.22, 20);
    B.add(new T.SphereGeometry(r * 0.95, 20, 8, 0, 2 * PI, 0, PI / 2), M.gold, x, top + r * 1.55, z);
    B.cyl(M.gold, x, top + r * 3.0, z, 0.02, r * 0.18, r * 2.2, 8);
}

// ---------------------------------------------------------------------
// BALKON ISTANA. Koordinat lokal: pagar di z = 0 sepanjang X (atas pagar = railTop),
// teras ke +Z, jurang ke -Z. Kembalikan Group (disembunyikan di luar lokasi balkon).
// ---------------------------------------------------------------------
export function buildBalcony(origin, phong, railTop) {
    const set = new T.Group();
    set.position.copy(origin);
    const B = batcher(set);
    const relief = reliefTex();
    const M = {
        stone: phong(0xb3a184, 0x443a2a, 18),
        floor: phong(0xffffff, 0x554433, 40, { map: rep(slabTex(), 11, 2), bumpMap: rep(slabTex(), 11, 2), bumpScale: 0.6 }),
        wall: phong(0xffffff, 0x6a5232, 30, { map: rep(relief, 11, 6.5), bumpMap: rep(relief, 11, 6.5), bumpScale: 2 }),
        cliff: phong(0x9a8a72, 0x221a10, 10, { map: rep(relief, 11, 10), bumpMap: rep(relief, 11, 10), bumpScale: 2 }),
        gold: phong(0xc59b4c, 0xffe2a0, 80),
        dark: phong(0x2a2018, 0x222222, 10),
        window: new T.MeshBasicMaterial({ color: 0xffb860 }),
        glass: new T.MeshBasicMaterial({ color: 0x3a2a1a }),
        filigree: phong(0xd2a957, 0xffe4a8, 90, { map: rep(filigreeTex(), 44 / 0.62, 1), alphaTest: 0.5, side: T.DoubleSide }),
        fin: phong(0xffffff, 0xffd890, 55, { map: finTex(), bumpMap: finTex(), bumpScale: 1.5 }),
    };
    M.fin.map.repeat.set(1 / 2.6, 1 / 17); M.fin.bumpMap.repeat.copy(M.fin.map.repeat);

    // --- Lantai teras + tepi luar balkon (cornice & konsol, terlihat dari shot lebar 1:44) ---
    B.box(M.floor, 0, -0.2, 3.1, 44, 0.4, 6.8);
    B.box(M.stone, 0, -0.45, -0.38, 44, 0.5, 0.55);
    B.box(M.gold, 0, -0.2, -0.66, 44, 0.05, 0.04);
    for (let x = -21; x <= 21; x += 1.5) B.box(M.stone, x, -1.05, -0.3, 0.35, 0.9, 0.45, -0.25);
    B.box(M.cliff, 0, -40.7, 1.2, 44, 80, 2); // dinding istana turun ke jurang

    // --- Pagar: kaki, panel filigri emas, list + papan atas membulat (Thor bersandar di atasnya) ---
    B.box(M.stone, 0, 0.075, 0, 44, 0.15, 0.56);
    B.box(M.gold, 0, 0.16, -0.27, 44, 0.03, 0.03);
    const panH = railTop - 0.22 - 0.15;
    for (const dz of [-0.06, 0.06]) B.add(new T.PlaneGeometry(44, panH), M.filigree, 0, 0.15 + panH / 2, dz);
    B.box(M.stone, 0, railTop - 0.16, 0, 44, 0.12, 0.56);
    B.add(new T.CylinderGeometry(0.3, 0.3, 44, 20).scale(1, 1, 0.25), M.stone, 0, railTop - 0.075, 0, 0, 0, PI / 2);
    B.box(M.gold, 0, railTop - 0.2, -0.285, 44, 0.025, 0.02);
    B.box(M.gold, 0, railTop - 0.2, 0.285, 44, 0.025, 0.02);
    for (const s of [-1, 1]) for (let k = 0; k < 6; k++) { // tiang pagar (celah di tengah untuk Thor)
        const x = s * (2.6 + k * 3.6);
        B.box(M.stone, x, 0.55, 0, 0.62, 1.1, 0.7);
        B.box(M.stone, x, 1.13, 0, 0.78, 0.08, 0.86);
        B.box(M.gold, x, 1.05, 0, 0.66, 0.04, 0.74);
        for (const fz of [-0.355, 0.355]) B.box(M.gold, x, 0.6, fz, 0.36, 0.6, 0.015);
    }

    // --- Fasad istana di belakang teras (z = 6): dinding relief, kolom beralur, pintu bertirai merah,
    // jendela roset bertrasiran emas (film 0:02 kiri Hela) ---
    B.box(M.wall, 0, 12, 6.6, 44, 26, 1.2);
    const columns = [-12.2, -8.6, -5.3, -0.7, 3.6, 7.9, 12.2];
    for (const x of columns) {
        B.cyl(M.stone, x, 4.9, 5.6, 0.4, 0.46, 9.4, 20);
        for (let i = 0; i < 14; i++) { const a = i * PI / 7; B.cyl(M.gold, x + sin(a) * 0.43, 4.9, 5.6 + cos(a) * 0.43, 0.025, 0.03, 9.0, 5); }
        for (const [y, r] of [[0.12, 0.62], [0.35, 0.55], [9.5, 0.55], [9.75, 0.66]]) B.cyl(r === 0.55 ? M.gold : M.stone, x, y, 5.6, r, r, 0.25, 20);
    }
    B.box(M.stone, 0, 10.4, 5.7, 44, 0.9, 1.4);              // entablatur
    for (const y of [10.0, 10.8]) B.box(M.gold, 0, y, 4.99, 44, 0.08, 0.06);
    // pintu: kusen emas berlapis
    B.box(M.glass, -3, 3.6, 5.95, 3.4, 7.2, 0.1);
    for (const [x, y, w, h] of [[-3, 7.35, 4.0, 0.35], [-4.85, 3.6, 0.3, 7.4], [-1.15, 3.6, 0.3, 7.4]]) B.box(M.gold, x, y, 5.85, w, h, 0.25);
    // jendela roset di antara kolom (x 1,45) + jendela tinggi
    for (const x of [1.45, 5.75]) {
        B.box(M.glass, x, 4.6, 5.95, 2.4, 5.6, 0.1);
        B.add(new T.TorusGeometry(1.0, 0.06, 6, 40), M.gold, x, 5.6, 5.85);
        B.add(new T.TorusGeometry(0.62, 0.05, 6, 32), M.gold, x, 5.6, 5.85);
        B.add(new T.TorusGeometry(0.2, 0.05, 6, 20), M.gold, x, 5.6, 5.85);
        for (let k = 0; k < 8; k++) {
            const a = k * PI / 4;
            B.box(M.gold, x + cos(a) * 0.61, 5.6 + sin(a) * 0.61, 5.85, 0.06, 0.8, 0.06, 0, 0, a + PI / 2);
            B.add(new T.TorusGeometry(0.16, 0.035, 5, 16), M.gold, x + cos(a + PI / 8) * 0.8, 5.6 + sin(a + PI / 8) * 0.8, 5.85);
        }
        B.add(new T.TorusGeometry(1.2, 0.08, 6, 24, PI), M.gold, x, 6.2, 5.85);
        for (const dx of [-0.6, 0, 0.6]) B.box(M.gold, x + dx, 3.2, 5.85, 0.06, 2.8, 0.06);
        for (const dx of [-1.2, 1.2]) B.box(M.gold, x + dx, 4.2, 5.85, 0.12, 4.2, 0.12);
    }
    // tingkat atas: jendela lengkung bercahaya hangat + mahkota puncak emas
    for (let x = -20; x <= 20; x += 2.5) {
        B.box(M.window, x, 14.6, 5.98, 0.8, 2.6, 0.05);
        B.add(new T.CircleGeometry(0.4, 12, 0, PI), M.window, x, 15.9, 5.98, 0, PI);
        B.add(new T.TorusGeometry(0.48, 0.06, 5, 12, PI), M.gold, x, 15.9, 5.9);
        for (const dx of [-0.48, 0.48]) B.box(M.gold, x + dx, 14.6, 5.9, 0.08, 2.6, 0.1);
    }
    B.box(M.stone, 0, 24.6, 6.2, 45, 1.0, 2.0);
    for (let x = -21; x <= 21; x += 1.75) B.add(new T.ConeGeometry(0.35, 2.4, 8), M.gold, x, 26.3, 6.0);
    // menara sudut fasad (siluet shot lebar dari luar)
    for (const s of [-1, 1]) tower(B, M, s * 24.5, 4.5, 3.6, 34, -80);

    // --- Sirip miring raksasa (film 0:00 kanan): lempeng meruncing, condong ke luar balkon ---
    const finShape = new T.Shape();
    finShape.moveTo(-1.3, 0); finShape.lineTo(1.3, 0); finShape.lineTo(0.55, 15); finShape.lineTo(0, 17); finShape.lineTo(-0.55, 15); finShape.closePath();
    const finGeo = () => new T.ExtrudeGeometry(finShape, { depth: 0.35, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1 });
    for (const [x, ry] of [[9.6, -0.12], [14.3, -0.06], [18.8, 0], [-9.6, 0.12], [-14.3, 0.06], [-18.8, 0]]) {
        const g = finGeo();
        g.rotateX(-0.24).rotateY(ry).translate(x, 0, 4.2);
        B.add(g, M.fin);
        B.box(M.gold, x, 0.3, 4.55, 3.0, 0.6, 0.9);
    }

    // --- Tirai beludru merah berlipat di pintu (vertex color: lipatan gelap, punggung lipatan terang) ---
    const drape = new T.PlaneGeometry(3.6, 7.1, 90, 6);
    const p = drape.attributes.position, col = [];
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i);
        const fold = sin(x * 9 + sin(y * 0.4) * 0.6), z = 0.09 * fold + 0.03 * sin(x * 23);
        p.setZ(i, z);
        const k = 0.45 + 0.55 * (0.5 + 0.5 * fold);
        col.push(k, k, k);
    }
    drape.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    drape.computeVertexNormals();
    const curtain = new T.Mesh(drape, phong(0x7d0d14, 0x5a1a1a, 12, { vertexColors: true, side: T.DoubleSide }));
    curtain.position.set(-3, 3.6, 5.8);
    curtain.rotation.y = PI;
    curtain.receiveShadow = true;
    set.add(curtain);
    B.add(new T.CylinderGeometry(0.06, 0.06, 4.2, 8), M.gold, -3, 7.15, 5.7, 0, 0, PI / 2);

    // --- Menara-menara istana di luar pagar (film 0:00 kiri), naik dari jurang ---
    for (const [x, z, r, top] of [[27, -15, 3.2, 20], [36, -31, 3.8, 34], [47, -13, 2.4, 14], [58, -48, 4.4, 44], [22, -46, 2.8, 26],
        [-22, -24, 3.0, 24], [-36, -16, 2.4, 10], [-52, -46, 3.8, 36], [80, -70, 5, 52], [-85, -75, 5, 46]]) tower(B, M, x, z, r, top);
    // jembatan lengkung penghubung antar menara
    for (const [x1, z1, x2, z2, y] of [[27, -15, 36, -31, 4], [36, -31, 58, -48, 12], [-22, -24, -52, -46, 2]]) {
        const len = Math.hypot(x2 - x1, z2 - z1), ang = Math.atan2(x2 - x1, z2 - z1);
        B.box(M.stone, (x1 + x2) / 2, y, (z1 + z2) / 2, 2.2, 1.0, len, 0, ang);
        B.add(new T.TorusGeometry(len / 2, 0.5, 6, 24, PI), M.stone, (x1 + x2) / 2, y - 0.5, (z1 + z2) / 2, PI, ang + PI / 2);
    }
    B.finish();

    // --- Pegunungan bersalju (heightfield + vertex color salju), lantai jurang ---
    const noise = makeNoise2(21);
    const ridge = (x, z) => { let v = 0, a = 1, f = 1 / 90; for (let o = 0; o < 5; o++) { v += a * (1 - Math.abs(noise(x * f, z * f) * 2 - 1)); a *= 0.5; f *= 2.1; } return v; };
    // [x, z pusat, putaran, lebar, kedalaman, tinggi]: mengelilingi balkon kecuali sisi istana (+Z)
    for (const [xc, zc, ry, len, depth, amp] of [[0, -330, 0, 1100, 220, 230], [0, -560, 0, 1400, 260, 330],
        [540, -120, PI / 2, 900, 220, 210], [-520, -120, -PI / 2, 900, 220, 210]]) {
        const base = -70;
        const geo = new T.PlaneGeometry(len, depth, Math.round(len / 6), 40);
        geo.rotateX(-PI / 2);
        const pos = geo.attributes.position, c = [];
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i), z = pos.getZ(i);
            const edge = Math.min(1, (depth / 2 - z) / (depth * 0.35)) * Math.min(1, (z + depth / 2) / (depth * 0.25)) * Math.min(1, (len / 2 - Math.abs(x)) / 120);
            const y = base + amp * Math.pow(ridge(x + xc * 3, z + zc) / 1.9, 1.5) * Math.max(0, edge);
            pos.setY(i, y);
            const snow = T.MathUtils.smoothstep(y + 18 * noise(x / 12, z / 12), base + amp * 0.5, base + amp * 0.62);
            const rock = 0.26 + 0.08 * noise(x / 20, z / 20);
            c.push(lerp3(rock, 0.92, snow), lerp3(rock * 1.03, 0.94, snow), lerp3(rock * 1.12, 0.98, snow));
        }
        geo.setAttribute('color', new T.Float32BufferAttribute(c, 3));
        geo.computeVertexNormals();
        const m = new T.Mesh(geo, phong(0xffffff, 0x111111, 8, { vertexColors: true, flatShading: true }));
        m.position.set(xc, 0, zc);
        m.rotation.y = ry;
        set.add(m);
    }
    const floor = new T.Mesh(new T.PlaneGeometry(3000, 3000), phong(0x2c332e, 0x000000, 1));
    floor.rotation.x = -PI / 2;
    floor.position.y = -78;
    set.add(floor);
    return set;
}
const lerp3 = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------------
// KOTA ASGARD (film 1:44-2:08). Jembatan di sumbu X, gerbang emas di x = -62, kota & istana di x = -150.
// parent: Group yang posisinya = ASGARD
// ---------------------------------------------------------------------
export function buildAsgardCity(parent, phong) {
    const B = batcher(parent);
    const M = {
        stone: phong(0x5d5a66, 0x333344, 20),
        gold: phong(0xc49a4a, 0xffe2a0, 85),
        dark: phong(0x23222a, 0x222222, 10),
        window: new T.MeshBasicMaterial({ color: 0xffb860 }),
    };
    // Istana utama: gugus menara emas meruncing seperti pipa organ (ikon Asgard), tertinggi di tengah
    const PX = -150;
    for (let i = 0; i < 26; i++) {
        const ring = i === 0 ? 0 : i < 9 ? 1 : 2, a = i * 2.39;
        const rr = [0, 7, 14][ring], h = [118, 88, 60][ring] - (i % 4) * 7;
        const x = PX + cos(a) * rr, z = sin(a) * rr, r = [5.5, 3.4, 2.6][ring];
        B.add(new T.CylinderGeometry(r * 0.18, r, h, 12), M.gold, x, h / 2, z);
        for (let k = 0; k < 8; k++) { const b = k * PI / 4; B.box(M.dark, x + sin(b) * r * 0.62, h * 0.35, z + cos(b) * r * 0.62, r * 0.1, h * 0.6, r * 0.1, 0, b, 0); }
        for (const y of [h * 0.25, h * 0.5]) B.add(new T.TorusGeometry(r * (1 - y / h * 0.82) + 0.3, 0.35, 6, 20), M.gold, x, y, z, PI / 2);
    }
    B.cyl(M.stone, PX, 6, 0, 26, 30, 12, 32);
    // Kota: menara bermahkota tersebar di dataran (silinder lama diganti)
    const r = rng(9);
    for (let i = 0; i < 46; i++) {
        const ang = i * 2.4, rad = 34 + (i % 12) * 5.5 + r() * 4;
        const x = PX + cos(ang) * rad, z = sin(ang) * rad;
        if (x > -95 && Math.abs(z) < 14) continue; // jangan menutup ujung jembatan
        tower(B, M, x, z, 1.6 + r() * 2.2, 10 + r() * 38, -2);
    }
    for (let i = 0; i < 160; i++) { // blok bangunan rendah
        const x = PX + (r() - 0.5) * 150, z = (r() - 0.5) * 150;
        if (Math.hypot(x - PX, z) < 30 || (x > -95 && Math.abs(z) < 14)) continue;
        const w = 3 + r() * 6, h = 2 + r() * 9;
        B.box(M.stone, x, h / 2, z, w, h, w * (0.6 + r() * 0.8), 0, r() * PI);
        B.box(M.gold, x, h + 0.2, z, w * 0.7, 0.4, w * 0.5, 0, r() * PI);
    }
    // Gerbang emas di ujung jembatan (latar 2:06): dua menara gerbang + tiga lengkung sabit raksasa
    for (const z of [-11, 11]) {
        B.cyl(M.gold, -62, 16, z, 1.6, 2.6, 32, 12);
        B.add(new T.ConeGeometry(1.6, 6, 12), M.gold, -62, 35, z);
        for (const y of [6, 14, 22]) B.add(new T.TorusGeometry(2.4, 0.3, 6, 20), M.gold, -62, y, z, PI / 2);
    }
    for (const [x, rad, tube, rise] of [[-62, 11, 0.9, 30], [-56, 9.5, 0.6, 26], [-68, 10, 0.6, 27]]) {
        const arc = new T.TorusGeometry(rad, tube, 8, 40, PI * 0.82);
        B.add(arc, M.gold, x, rise - rad, 0, 0, PI / 2, PI * 0.09);
    }
    for (let x = -60; x <= 230; x += 24) for (const z of [-11.5, 11.5]) { // tiang pengapit jembatan bermahkota
        B.cyl(M.gold, x, 2.5, z, 0.35, 0.7, 7, 8);
        B.add(new T.TorusGeometry(1.3, 0.12, 5, 16, PI * 0.9), M.gold, x, 6.0, z + (z > 0 ? -0.9 : 0.9), 0, PI / 2, z > 0 ? 0.6 : -0.6);
    }
    B.finish();
}

// Material lantai Bifrost (dipakai lantai jembatan di world.js)
export function bifrostMaterial(phong) {
    const tex = bifrostTex();
    tex.repeat.set(12, 1);
    return phong(0xffffff, 0xaaccff, 90, { map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.55 });
}
