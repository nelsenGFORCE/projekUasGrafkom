import * as THREE from 'three';
import { buildSets } from './assets/scenery.js';
import { createCast } from './assets/actors.js';
import { V3, lerp, seg, ease, PI, scene } from './core.js';

// =====================================================================
// WORLD (Orang B): lighting, set, karakter, model GLTF, petir, gerak karakter.
// Tidak pernah meng-import camera.js. Yang boleh dipakai file lain hanya
// daftar KONTRAK di paling bawah file ini (lihat PEMBAGIAN_TUGAS.md).
// =====================================================================

// --- Konstanta cerita (bagian dari kontrak, satu-satunya sumber) ---
// Lokasi set (dipisah jauh supaya tidak saling terlihat)
const THRONE = new V3(0, 0, 0); // ruang takhta Hela
const FIELD = new V3(300, 0, 0); // padang rumput (penglihatan Odin)
const ASGARD = new V3(0, 0, -400); // kota Asgard + medan perang
// Detik pindah lokasi (white-out kilat petir) dan durasi cutscene
const SWITCH = { toField: 17.7, toThrone: 92, toAsgard: 104.8 };
const END = 128;

const origins = { throne: THRONE, field: FIELD, asgard: ASGARD };
function locationAt(t) {
    if (t < SWITCH.toField) return 'throne';
    if (t < SWITCH.toThrone) return 'field';
    if (t < SWITCH.toAsgard) return 'throne';
    return 'asgard';
}

const lighting = { ambientOn: true, diffuseOn: true, specularOn: true };
const specularColors = new Map();
function phong(color, specular = 0x222222, shininess = 30, extra = {}) {
    const m = new THREE.MeshPhongMaterial({ color, specular, shininess, ...extra });
    specularColors.set(m, m.specular.clone());
    return m;
}
function toggleSpecular() {
    lighting.specularOn = !lighting.specularOn;
    for (const [mat, color] of specularColors) {
        if (lighting.specularOn) mat.specular.copy(color);
        else mat.specular.set(0);
    }
}

const glowMap = document.createElement('canvas');
glowMap.width = glowMap.height = 128;
const ctx = glowMap.getContext('2d');
const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
for (const [r, a] of [
    [0, 1],
    [0.12, 0.8],
    [0.31, 0.33],
    [0.66, 0.075],
    [1, 0],
])
    gradient.addColorStop(r, 'rgba(255,255,255,' + a + ')');
ctx.fillStyle = gradient;
ctx.fillRect(0, 0, 128, 128);
const haloMap = new THREE.CanvasTexture(glowMap);

const updateSets = buildSets(scene, origins, phong, haloMap);
const cast = createCast(scene, origins, phong);
const { hela, thorChained, thorField, odin, loki, thorAsgard, head } = cast;
// Tunggu GLB sebelum main.js memulai waktu, termasuk saat cache kosong.
await cast.ready;

// Batas fisik tetap sama meskipun geometri dekorasi digabung di scenery.js.
const colliders = [],
    colliderHelpers = [];
function collider(origin, x, y, z, w, h, d, debug = true) {
    const center = new V3(x, y, z).add(origin);
    const box = new THREE.Box3().setFromCenterAndSize(center, new V3(w, h, d));
    colliders.push(box);
    if (debug) {
        const helper = new THREE.Box3Helper(box, 0x0066ff);
        helper.visible = false;
        colliderHelpers.push(helper);
        scene.add(helper);
    }
}
for (let z = -15; z <= 9; z += 8) for (const x of [-9, 9]) collider(THRONE, x, 8, z, 2, 16, 2);
collider(THRONE, 0, 9.5, -16, 14, 1, 5);
collider(ASGARD, 0, -2.3, 0, 500, 5.4, 500, false);
collider(ASGARD, 0, 15, -65, 80, 30, 10);
for (const x of [-30, -10, 10, 30]) collider(ASGARD, x, 30, -80, 6, 60, 6);

// Gunakan ulang lampu yang sama antar lokasi supaya jumlah shader tetap.
const moods = {
    throne: {
        bg: 0x817671,
        sky: 0x33333d,
        fog: [12, 60],
        ambient: [0xffd1aa, 0.55],
        hemi: [0xc8defc, 0xab7452, 0.73],
        sun: [0xffe1bf, 1.84],
        direction: new V3(-13, 18, 14),
        radius: 17,
    },
    field: {
        bg: 0xa2a6a1,
        sky: 0x535b66,
        fog: [19, 91],
        ambient: [0xf0f2ff, 1.21],
        hemi: [0xe2edff, 0xbaab80, 0.83],
        sun: [0xfff1d6, 1.35],
        direction: new V3(-15, 21, -9),
        radius: 23,
    },
    asgard: {
        bg: 0x68738a,
        sky: 0x222942,
        fog: [11, 125],
        ambient: [0xbacbff, 0.64],
        hemi: [0xc4d5ff, 0x8e779b, 0.79],
        sun: [0xd4e2ff, 1.95],
        direction: new V3(14, 28, 19),
        radius: 30,
    },
};
const ambient = new THREE.AmbientLight();
const hemi = new THREE.HemisphereLight();
const sun = new THREE.DirectionalLight();
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.00012;
sun.shadow.normalBias = 0.019;
const fill = new THREE.DirectionalLight(0xfff1df);
const flashLight = new THREE.PointLight(0xaacfff, 0, 84, 1.5);
const eyeLight = new THREE.PointLight(0x46b7ff, 0, 1.9, 1.75);
const thorBoltLight = new THREE.PointLight(0x70b9ff, 0, 12);
const keyLight = new THREE.PointLight(0xffead4, 0, 9);
keyLight.position.set(1.4, 2.75, -0.85);
scene.add(keyLight);
const fires = [-1, 1].map((s) => {
    const fire = new THREE.PointLight(0xff8638, 0, 14);
    fire.position.set(s * 7.36, 2.14, 1);
    return fire;
});
scene.add(ambient, hemi, sun, sun.target, fill, fill.target, flashLight, eyeLight, thorBoltLight, ...fires);
scene.background = new THREE.Color();
scene.fog = new THREE.Fog();
const white = new THREE.Color(0xffffff);
let lastLocation;
function illuminate(loc, t, f) {
    const m = moods[loc];
    if (loc !== lastLocation) {
        const r = m.radius;
        Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.1, far: 140 });
        sun.shadow.camera.updateProjectionMatrix();
        lastLocation = loc;
    }
    sun.target.position.copy(origins[loc]);
    if (loc === 'field') sun.target.position.z = 5;
    if (loc === 'asgard') {
        const approach = ease(seg(t, 116, 124));
        sun.target.position.add(new V3(30 * approach, 0, lerp(13, -52, approach)));
    }
    sun.position.copy(sun.target.position).addScaledVector(m.direction, 2);
    fill.target.position.copy(sun.target.position);
    fill.position.copy(fill.target.position).add(new V3(5, 3, -7));
    fill.intensity = loc === 'throne' ? 1.32 : 0.56;
    fill.color.set(loc === 'throne' ? 0xaac6ff : 0xffebe0);
    ambient.color.set(m.ambient[0]);
    ambient.intensity = m.ambient[1] + f * 4;
    hemi.color.set(m.hemi[0]);
    hemi.groundColor.set(m.hemi[1]);
    hemi.intensity = m.hemi[2];
    sun.color.set(m.sun[0]);
    sun.intensity = m.sun[1];
    fires.forEach((fire, i) => (fire.intensity = loc === 'throne' ? 24 + 4 * sin(t * 9 + i) + 3 * sin(t * 17) : 0));
    keyLight.intensity = loc === 'throne' ? 16 : 0;
    ambient.visible = lighting.ambientOn;
    sun.visible = hemi.visible = fill.visible = lighting.diffuseOn;
    scene.background.set(m.bg).lerp(white, f);
    scene.fog.color.copy(scene.background);
    [scene.fog.near, scene.fog.far] = m.fog;
    updateSets(loc, t, m, f);
}

// Inti putih, lingkar cahaya biru dan cabang petir memakai geometri berulang.
const { sin, cos } = Math;
const flashPeaks = [SWITCH.toField - 0.05, SWITCH.toThrone, 102.7, SWITCH.toAsgard, 108.7, 109.6, 119, 121.2, 123.5];
const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false };
function glow(size, color) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ ...additive, map: haloMap, color }));
    sprite.scale.set(size, size, 1);
    scene.add(sprite);
    return sprite;
}
const eyeGlow = glow(0.37, 0x239aff);
const pupil = glow(0.073, 0xeeffff);
const aura = glow(4.3, 0x2468ef);

// Potongan silinder instanced. Matriks dan variasi titik dihitung dari waktu,
// sehingga kilat tetap diam saat pause dan dapat diputar ulang lewat seek.
const segments = 32;
function arc(count) {
    const core = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(1, 1, 1, 5, 1, true),
        new THREE.MeshBasicMaterial({ ...additive, color: 0xe5faff }),
        count * segments,
    );
    const halo = new THREE.InstancedMesh(
        core.geometry,
        new THREE.MeshBasicMaterial({ ...additive, color: 0x327bff }),
        count * segments,
    );
    for (const mesh of [core, halo]) {
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        scene.add(mesh);
    }
    const part = new THREE.Object3D(),
        a = new V3(),
        b = new V3(),
        delta = new V3(),
        up = new V3(0, 1, 0);
    function draw(index, start, end, radius, wobble, seed) {
        a.copy(start);
        for (let i = 0; i < segments; i++) {
            const p = (i + 1) / segments,
                j = seed + i * 37;
            b.copy(start).lerp(end, p);
            const k = sin(PI * p) * wobble;
            b.x += k * (sin(j * 31.4) + 0.5 * cos(j * 0.23));
            b.z += k * (sin(j * 6.97) + 0.44 * cos(j * 1.31));
            b.y += k * 0.47 * cos(j * 72.3);
            delta.subVectors(b, a);
            part.position.lerpVectors(a, b, 0.5);
            part.scale.set(radius, delta.length() + radius, radius);
            part.quaternion.setFromUnitVectors(up, delta.normalize());
            part.updateMatrix();
            core.setMatrixAt(index * segments + i, part.matrix);
            part.scale.x = part.scale.z = radius * 4;
            part.updateMatrix();
            halo.setMatrixAt(index * segments + i, part.matrix);
            a.copy(b);
        }
    }
    function show(amount) {
        core.visible = halo.visible = amount > 0;
        core.material.opacity = amount;
        halo.material.opacity = amount * 0.24;
        if (amount > 0) core.instanceMatrix.needsUpdate = halo.instanceMatrix.needsUpdate = true;
    }
    return { draw, show };
}
const storm = arc(4),
    sparks = arc(9);

// Debu saat pendaratan dan butiran cahaya saat Odin memudar.
function particles(count, size, color) {
    const geometry = new THREE.BufferGeometry();
    const vertices = new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3);
    geometry.setAttribute('position', vertices);
    const cloud = new THREE.Points(geometry, new THREE.PointsMaterial({ ...additive, map: haloMap, color, size }));
    cloud.frustumCulled = false;
    scene.add(cloud);
    return (origin, p, spread, height) => {
        cloud.visible = p > 0 && p < 1;
        if (!cloud.visible) return;
        cloud.position.copy(origin);
        cloud.material.opacity = sin(p * PI) * 0.82;
        for (let i = 0; i < count; i++) {
            const a = i * 2.4;
            const r = 0.14 + spread * p * (0.6 + 0.4 * sin(i * 53));
            vertices.setXYZ(i, r * cos(a), height * (0.5 + 0.48 * cos(i * 28)) * (0.64 + p), r * sin(a));
        }
        vertices.needsUpdate = true;
    };
}
const dust = particles(155, 0.85, 0x96adc9);
const motes = particles(340, 0.107, 0xffdc9c);
const impactPoint = ASGARD.clone().add(new V3(1.25, 0, -3.9));
// Layar putih penuh hanya untuk menyamarkan perpindahan set.
const whiteout = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
        uniforms: { amount: { value: 0 } },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }',
        fragmentShader: 'uniform float amount; void main(){gl_FragColor=vec4(1.,1.,1.,amount);}',
    }),
);
whiteout.frustumCulled = false;
whiteout.renderOrder = 1000;
scene.add(whiteout);

function lightning(t, loc, camTarget) {
    let f = 0,
        peak = 0;
    for (const p of flashPeaks) {
        const v = Math.max(0, 1 - Math.abs(t - p) / 0.35);
        if (v > f) {
            f = v;
            peak = p;
        }
    }
    const transition = Math.min(...Object.values(SWITCH).map((p) => Math.abs(t - p)));
    const wipe = 1 - ease(seg(transition, 0.065, 0.32));
    whiteout.visible = wipe > 0;
    whiteout.material.uniforms.amount.value = wipe;
    const final = thorAsgard.visible,
        hero = final ? thorAsgard : thorChained;
    const power = final ? 1 : loc === 'throne' ? ease(seg(t, 100.2, 100.8)) : 0;
    const pulse = 0.86 + 0.09 * sin(t * 45) + 0.05 * sin(t * 73);
    const eye = cast.eye(hero);
    eyeGlow.position.copy(eye);
    pupil.position.copy(eye);
    eyeLight.position.copy(eye).add(new V3(0, 0, final ? 0.065 : -0.065));
    eyeLight.intensity = 0.084 * power * pulse;
    pupil.material.opacity = eyeGlow.material.opacity = power;
    const charge = final ? 1 : power * ease(seg(t, 101.8, 102.7));
    const center = head(hero);
    center.y -= 0.42;
    thorBoltLight.position.copy(center).add(new V3(0.56, 0.56, final ? 0.66 : -0.66));
    thorBoltLight.intensity = charge * pulse * 9;
    aura.position.copy(center);
    aura.material.opacity = charge * pulse * 0.48;
    const seed = Math.floor(t * 14);
    if (charge > 0) {
        for (let i = 0; i < 9; i++) {
            const a = i * 2.4 + t * 0.67,
                r = 0.94 + 0.35 * sin(t * 5 + i);
            const end = hero.position.clone().add(new V3(r * cos(a), i % 3 === 0 ? 0.05 : 1.53 + sin(a), r * sin(a)));
            const start = center.clone().add(new V3(0.24 * cos(a), 0.21 * cos(i), 0.24 * sin(a)));
            sparks.draw(i, start, end, 0.007, 0.102, seed + i * 67);
        }
    }
    sparks.show(charge * pulse);
    const impact = sin(PI * seg(t, 109.9, 111.55));
    const strength = Math.max(f, impact) * (1 - wipe);
    if (strength > 0) {
        const hit = camTarget.clone();
        if (loc === 'throne') {
            hit.copy(center);
            if (t < SWITCH.toField) hit.z += 2;
        } else if (loc === 'asgard' && t < 114) hit.copy(impactPoint);
        else if (loc === 'asgard') hit.add(new V3(13, 0, -10));
        else hit.copy(odin.position);
        const top = hit.clone().add(new V3(sin(peak) * 14, 49, -8));
        storm.draw(0, top, hit, 0.075, 1.29, seed);
        for (let i = 1; i < 4; i++)
            storm.draw(
                i,
                top.clone().lerp(hit, 0.19 * i),
                hit.clone().add(new V3(8 * sin(i * 4), 0, 7 * cos(i))),
                0.022,
                0.84,
                seed + i,
            );
        flashLight.position.copy(hit);
        flashLight.position.y += 4;
    }
    storm.show(strength);
    flashLight.intensity = strength * 405;
    return Math.max(f, impact * 0.45);
}

function updateWorld(t, camTarget) {
    const loc = locationAt(t);
    cast.update(t, loc, SWITCH);
    dust(impactPoint, seg(t, 110.3, 112.94), 6.2, 1.08);
    motes(odin.position, seg(t, 82, 86.2), 1.47, 2.07);
    const flash = lightning(t, loc, camTarget);
    illuminate(loc, t, flash);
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
