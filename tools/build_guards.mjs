// Jalankan dengan Node 22+ dan three@0.180.0. Semua ukuran dalam meter.
// Bentuk dan palet mengacu pada screenshots 1m45.4s dan 1m54.2s.
import * as T from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { writeFile } from 'node:fs/promises';

// GLTFExporter memakai FileReader browser untuk buffer biner.
globalThis.FileReader ??= class {
    async readAsArrayBuffer(blob) {
        this.result = await blob.arrayBuffer();
        this.onloadend();
    }
};

async function build(loki) {
    const root = new T.Group();
    const steel = loki ? 0x263841 : 0x495466,
        trim = loki ? 0xeac887 : 0xada185;
    const cloth = loki ? 0x105347 : 0x25233a,
        black = 0x151720;
    const material = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.5 });
    const pieces = [];
    function part(geo, color, x, y, z, sx = 1, sy = 1, sz = 1, rz = 0) {
        geo.scale(sx, sy, sz).rotateZ(rz).translate(x, y, z);
        const g = geo.index ? geo.toNonIndexed() : geo;
        const c = new T.Color(color);
        const colors = new Float32Array(g.attributes.position.count * 3);
        for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
        g.setAttribute('color', new T.BufferAttribute(colors, 3));
        pieces.push(g);
    }
    function finish(name, x = 0, y = 0, z = 0) {
        const mesh = new T.Mesh(mergeGeometries(pieces).translate(-x, -y, -z), material);
        mesh.position.set(x, y, z);
        mesh.name = name;
        root.add(mesh);
        pieces.length = 0;
    }
    const oval = (...args) => part(new T.SphereGeometry(1, 8, 5), ...args);
    const plate = (top, bottom, h, color, x, y, z, depth = 1, angle = 0) =>
        part(new T.CylinderGeometry(top, bottom, h, 8), color, x, y, z, 1, 1, depth, angle);
    const strip = (...args) => part(new T.BoxGeometry(), ...args);
    for (const s of [-1, 1]) {
        const z = s * 0.085;
        plate(0.096, 0.069, 0.48, black, 0.114 * s, 0.715, z, 0.93, s * 0.079);
        plate(0.082, 0.055, 0.41, steel, 0.14 * s, 0.275, z, 0.98);
        plate(0.09, 0.095, 0.05, trim, 0.14 * s, 0.45, z);
        oval(steel, 0.14 * s, 0.48, z + 0.055, 0.086, 0.095, 0.052);
        strip(black, 0.14 * s, 0.062, z + 0.038, 0.14, 0.124, 0.25);
    }
    plate(0.166, 0.262, 0.4, cloth, 0, 0.862, 0, 0.69);
    plate(0.185, 0.2, 0.104, black, 0, 1.04, 0, 0.74);
    plate(0.19, 0.19, 0.024, trim, 0, 1.08, 0, 0.75);
    plate(0.263, 0.177, 0.394, steel, 0, 1.293, 0, 0.68);
    plate(0.086, 0.095, 0.19, black, 0, 1.53, 0);
    for (const s of [-1, 1]) {
        for (let i = 0; i < 3; i++)
            strip(i === 2 ? trim : black, s * 0.094, 1.21 + i * 0.09, 0.143, 0.219, 0.019, 0.022, s * 0.46);
        for (let i = 0; i < 3; i++)
            plate(
                0.079,
                0.119,
                0.067,
                i === 0 ? trim : steel,
                s * (0.244 - i * 0.015),
                1.396 + i * 0.049,
                0,
                1,
                s * -0.28,
            );
    }
    if (loki) {
        plate(0.246, 0.41, 1.32, cloth, 0, 0.816, -0.204, 0.28);
        strip(trim, 0, 1.11, 0.145, 0.09, 0.09, 0.033, Math.PI / 4);
    }
    finish('Armor');
    for (const s of [-1, 1]) {
        plate(0.085, 0.059, 0.299, black, s * 0.295, 1.283, 0, 0.97, s * 0.29);
        plate(0.084, 0.053, 0.274, steel, s * 0.337, 1.025, 0.04);
        plate(0.068, 0.068, 0.033, trim, s * 0.337, 0.919, 0.04);
        oval(black, s * 0.337, 0.854, 0.079, 0.062, 0.086, 0.077);
        if (s === -1) {
            plate(0.015, 0.015, 2.13, trim, -0.337, 1.096, 0.12);
            part(new T.OctahedronGeometry(), trim, -0.337, 2.27, 0.12, 0.069, 0.234, 0.041);
            if (loki) oval(0x96eaff, -0.337, 2.24, 0.156, 0.027, 0.054, 0.022);
        } else if (!loki) {
            for (const [r, z, color] of [
                [0.34, 0.16, trim],
                [0.312, 0.18, steel],
                [0.115, 0.205, trim],
            ]) {
                part(new T.CylinderGeometry(r, r, 0.032, 12).rotateX(Math.PI / 2), color, 0.34, 1.042, z);
            }
        }
        finish(s === -1 ? 'Spear' : 'Guard', s * 0.26, 1.41, 0);
    }
    if (loki) {
        oval(black, 0, 1.671, -0.068, 0.134, 0.184, 0.122);
        oval(0xd7a884, 0, 1.679, 0.009, 0.107, 0.145, 0.116);
        for (const s of [-1, 1]) {
            oval(black, s * 0.104, 1.58, -0.034, 0.037, 0.143, 0.07, s * 0.22);
            strip(black, 0.042 * s, 1.694, 0.116, 0.041, 0.009, 0.009, s * 0.13);
            strip(trim, 0.052 * s, 1.757, 0.111, 0.133, 0.038, 0.027, s * 0.34);
            strip(trim, 0.099 * s, 1.695, 0.07, 0.024, 0.154, 0.05, -s * 0.14);
            const curve = new T.CatmullRomCurve3(
                [
                    [0.065, 1.758, 0.087],
                    [0.119, 1.854, 0.169],
                    [0.176, 2.007, 0.152],
                    [0.188, 2.112, 0.05],
                ].map(([x, y, z]) => new T.Vector3(s * x, y, z)),
            );
            for (let i = 0; i < 12; i++) {
                const a = curve.getPoint(i / 12),
                    b = curve.getPoint((i + 1) / 12),
                    mid = a.clone().lerp(b, 0.5);
                const horn = new T.CylinderGeometry(
                    (0.037 * (11 - i)) / 12,
                    (0.037 * (12 - i)) / 12,
                    a.distanceTo(b) * 1.07,
                    8,
                );
                horn.applyQuaternion(
                    new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), b.sub(a).normalize()),
                );
                part(horn, trim, ...mid.toArray());
            }
        }
        oval(0xc69472, 0, 1.668, 0.12, 0.014, 0.029, 0.019);
        strip(0x663734, 0, 1.623, 0.116, 0.058, 0.009, 0.009);
    } else {
        oval(steel, 0, 1.69, 0, 0.137, 0.154, 0.137);
        strip(black, 0, 1.69, 0.117, 0.19, 0.04, 0.036);
        strip(0x8bd8ef, 0, 1.69, 0.138, 0.149, 0.008, 0.007);
        strip(trim, 0, 1.704, 0.142, 0.026, 0.183, 0.02);
        part(new T.TorusGeometry(0.098, 0.016, 5, 12, Math.PI * 1.67).rotateZ(2.09), trim, 0, 1.888, 0);
    }
    finish('Head', 0, 1.56, 0);
    const glb = await new GLTFExporter().parseAsync(root, { binary: true });
    await writeFile(new URL('../assets/' + (loki ? 'loki' : 'soldier') + '.glb', import.meta.url), new Uint8Array(glb));
}
await build(true);
await build(false);
