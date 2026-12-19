import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const { PI, sin, cos } = Math;
const random = T.MathUtils.seededRandom;
const basic = (color) => new T.MeshBasicMaterial({ color });

// Noise periodik dengan beberapa skala. Dipakai bersama untuk awan, lantai dan rumput.
export function noiseTexture() {
    const size = 512;
    const values = new Float32Array(size * size);
    for (let n = 4; n <= size; n *= 2) {
        const grid = Float32Array.from({ length: n * n }, () => random() - 0.5);
        const sample = (x, y) => grid[(y % n) * n + (x % n)];
        const smooth = (t) => t * t * (3 - 2 * t);
        for (let i = 0; i < values.length; i++) {
            const x = ((i % size) * n) / size,
                y = (Math.floor(i / size) * n) / size;
            const a = Math.floor(x),
                b = Math.floor(y),
                u = smooth(x - a),
                v = smooth(y - b);
            values[i] +=
                ((1 - v) * ((1 - u) * sample(a, b) + u * sample(a + 1, b)) +
                    v * ((1 - u) * sample(a, b + 1) + u * sample(a + 1, b + 1))) *
                (4 / n) ** 0.75;
        }
    }
    const bytes = new Uint8Array(values.length * 4);
    values.forEach((v, i) => {
        const c = T.MathUtils.clamp(128 + v * 160, 0, 255);
        bytes.set([c, c, c, 255], i * 4);
    });
    const tex = new T.DataTexture(bytes, size, size);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.magFilter = T.LinearFilter;
    tex.minFilter = T.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
}

export function skyDome(noise) {
    const material = new T.ShaderMaterial({
        side: T.BackSide,
        depthWrite: false,
        uniforms: {
            clouds: { value: noise },
            time: { value: 0 },
            flash: { value: 0 },
            horizon: { value: new T.Color() },
            zenith: { value: new T.Color() },
        },
        vertexShader: `
            varying vec3 dir;
            void main(){
                dir = position;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
            }`,
        fragmentShader: `
            varying vec3 dir;
            uniform sampler2D clouds;
            uniform vec3 horizon, zenith;
            uniform float time, flash;
            void main(){
                vec3 d = normalize(dir);
                vec2 uv = d.xz * .19 / max(.08, d.y+.17) + vec2(time*.0014,0.);
                float n = texture2D(clouds,uv).r * .70 + texture2D(clouds,uv*3.2).r * .23
                        + texture2D(clouds,uv*9.).r * .07;
                float light = pow(max(dot(d,normalize(vec3(-.65,.35,.8))),0.),8.);
                vec3 sky = mix(horizon,zenith,smoothstep(-.04,.52,d.y));
                sky *= .32 + 1.24*smoothstep(.24,.74,n) + light*(.35+n);
                gl_FragColor = vec4(mix(horizon,sky,smoothstep(-.03,.12,d.y))+vec3(flash),1.);
                #include <colorspace_fragment>
            }`,
    });
    const dome = new T.Mesh(new T.SphereGeometry(470, 40, 24), material);
    dome.renderOrder = -10;
    return dome;
}

// Satu draw call per material per set. Hanya dekorasi statis masuk batch.
function architecture(parent) {
    const batches = new Map();
    function add(g, m, x, y, z, rz = 0, ry = 0) {
        if (!batches.has(m)) batches.set(m, []);
        g.rotateZ(rz).rotateY(ry).translate(x, y, z);
        batches.get(m).push(g.index ? g.toNonIndexed() : g);
    }
    const box = (m, x, y, z, w, h, d, rz, ry) => add(new T.BoxGeometry(w, h, d), m, x, y, z, rz, ry);
    const column = (m, x, y, z, top, base, h, n = 12) => add(new T.CylinderGeometry(top, base, h, n), m, x, y, z);
    function finish() {
        for (const [m, list] of batches) {
            const mesh = new T.Mesh(mergeGeometries(list), m);
            mesh.castShadow = !m.isMeshBasicMaterial;
            mesh.receiveShadow = true;
            parent.add(mesh);
        }
    }
    return { add, box, column, finish };
}

function pavement(parent, noise, phong, city) {
    const map = noise.clone();
    map.repeat.set(24, 24);
    map.needsUpdate = true;
    const floor = new T.Mesh(
        new T.PlaneGeometry(500, 500),
        phong(city ? 0x445062 : 0x635545, 0x4f4944, 38, { map, bumpMap: map, bumpScale: 0.07 }),
    );
    floor.rotation.x = -PI / 2;
    floor.receiveShadow = true;
    parent.add(floor);
}

function palace(parent, noise, phong, haloMap) {
    const { add, box, column, finish } = architecture(parent);
    const stone = phong(0x645746),
        dark = phong(0x292429),
        gold = phong(0xaa844f, 0xffdb98, 45);
    const silk = phong(0x54101b, 0x41231b, 14, { side: T.DoubleSide });
    const lit = basic(0xffbd65);
    const flames = [];
    pavement(parent, noise, phong, false);
    // Dinding belakang, balkon, pilar beralur dan ambang berlapis.
    box(dark, 0, 10, -20, 42, 22, 0.8);
    box(stone, 0, 17.9, 0, 35, 0.8, 40);
    box(dark, 0, 9, 19, 32, 18, 1);
    for (let x = -12; x <= 12; x += 3) {
        box(stone, x, 8, 18.1, 2.82, 16, 0.52);
        box(gold, x, 8, 17.78, 0.13, 16, 0.13);
        for (let y = 2; y <= 14; y += 4)
            for (const s of [-1, 1]) {
                box(gold, x + s * 0.55, y + 1, 17.74, 0.066, 2.24, 0.12, -s * 0.51);
                box(gold, x + s * 0.55, y - 1, 17.74, 0.066, 2.24, 0.12, s * 0.51);
            }
    }
    box(stone, 0, 9.5, -16, 14, 1, 5);
    for (const y of [9.1, 9.86]) box(gold, 0, y, -13.49, 14.2, 0.1, 0.22);
    for (const s of [-1, 1]) box(gold, s * 3.9, 10.92, -13.49, 6.22, 0.1, 0.22);
    for (let i = -13; i <= 13; i++) if (Math.abs(i) > 1) column(stone, i * 0.5, 10.45, -13.55, 0.07, 0.13, 0.9, 8);
    for (const s of [-1, 1]) {
        for (let z = -15; z <= 9; z += 8) {
            const x = s * 9;
            column(stone, x, 8, z, 0.74, 0.89, 16, 24);
            for (let i = 0; i < 16; i++) {
                const a = (i * PI) / 8;
                column(gold, x + 0.813 * sin(a), 8, z + 0.813 * cos(a), 0.035, 0.071, 13, 5);
            }
            for (const y of [0.25, 0.67, 1.02, 14.98, 15.33, 15.75])
                column(y === 0.67 || y === 15.33 ? gold : dark, x, y, z, 1, 1, 0.31, 16);
            box(stone, s * 10.3, 15, z + 4, 2.3, 3, 9);
            box(gold, s * 10.3, 13.42, z + 4, 2.4, 0.16, 9);
            box(dark, s * 10.3, 1.5, z + 4, 2, 3, 9);
            for (const dz of [2, 4, 6]) box(gold, s * 10.8, 8, z + dz, 0.12, 11, 0.12);
        }
        for (const z of [-6, 1, 8]) {
            const x = s * 7.36;
            column(dark, x, 0.72, z, 0.24, 0.44, 1.44);
            column(gold, x, 1.52, z, 0.54, 0.21, 0.31);
            const light = new T.Sprite(
                new T.SpriteMaterial({
                    map: haloMap,
                    transparent: true,
                    color: 0xff7923,
                    depthWrite: false,
                    blending: T.AdditiveBlending,
                }),
            );
            light.position.set(x, 1.89, z);
            parent.add(light);
            flames.push(light);
            for (let i = 0; i < 9; i++) {
                const a = i * 2.4;
                column(lit, x + 0.23 * sin(a), 1.72, z + 0.23 * cos(a), 0.01, 0.11, 0.32 + random() * 0.62, 6);
            }
        }
        // Vitrase berlipat, dengan pinggiran emas pada kedua sisi.
        const drape = new T.PlaneGeometry(12, 19, 120, 8);
        const pos = drape.attributes.position;
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i),
                y = pos.getY(i);
            pos.setXYZ(i, x + s * cos(y * 0.24) * 0.58, y, 0.19 * sin(8 * x) + 0.09 * cos(4 * x));
        }
        drape.computeVertexNormals();
        add(drape, silk, s * 8.1, 9.5, -18.9);
        for (const x of [1.6, 2, 2.15, 2.5]) box(gold, x * s, 0.008, 5, 0.038, 0.01, 18);
    }
    for (const r of [2.8, 3, 3.45, 3.5]) add(new T.RingGeometry(r, r + 0.047, 80).rotateX(-PI / 2), gold, 0, 0.017, 0);
    for (let i = 0; i < 32; i++) {
        const a = (i * PI) / 16;
        box(gold, 3.24 * sin(a), 0.017, 3.24 * cos(a), 0.084, 0.015, 0.29, 0, a);
    }
    // Tangga, singgasana dan ornamen matahari.
    for (let i = 0; i < 5; i++) {
        box(stone, 0, 0.1 + 0.2 * i, -6 - i * 0.17, 6 - i * 0.42, 0.2, 4 - i * 0.34);
        box(gold, 0, 0.18 + 0.2 * i, -4 - i * 0.34, 6 - i * 0.42, 0.038, 0.04);
    }
    box(dark, 0, 1.45, -6.34, 2, 0.9, 1.7);
    box(silk, 0, 2.55, -6.92, 1.62, 3, 0.4);
    for (let i = -5; i <= 5; i++) {
        column(gold, i * 0.159, 1.43, -5.47, 0.052, 0.078, 0.87, 8);
        column(gold, i * 0.155, 3.94, -6.67, 0.012, 0.081, 1.53 - 0.14 * Math.abs(i), 8);
    }
    box(gold, 0, 1.87, -5.475, 2, 0.09, 0.095);
    for (const s of [-1, 1]) {
        box(gold, 0.88 * s, 1.88, -6.21, 0.22, 0.75, 1.69);
        box(gold, 0.84 * s, 2.94, -6.83, 0.17, 3.8, 0.38);
    }
    for (const r of [1.68, 1.87, 2.2]) add(new T.TorusGeometry(r, 0.046, 6, 64), gold, 0, 4.1, -7.43);
    for (let i = -15; i <= 15; i++) {
        const a = i * 0.095;
        box(gold, 2.28 * sin(a), 4.1 + 2.28 * cos(a), -7.41, 0.095, i % 3 === 0 ? 1.74 : 1.05, 0.12, -a);
    }
    finish();
    return flames;
}

export function meadow(parent, noise, phong) {
    const map = noise.clone();
    const data = noise.image.data.slice();
    for (let i = 0; i < data.length; i += 4) {
        const grey = 90 + data[i] * 0.55;
        data[i] = data[i + 1] = data[i + 2] = grey;
    }
    map.source = new T.Source({ ...noise.image, data });
    map.repeat.set(15, 15);
    map.needsUpdate = true;
    // bukit landai ke +Z; ke -Z (di belakang Odin) padang rata lalu jatuh jadi tebing ke laut
    const height = (x, z) =>
        Math.min(1, Math.max(0, z < 0 ? 0 : (Math.abs(x) - 2) * 0.12, (z - 25) * 0.07)) *
        (0.68 * sin(0.19 * x + 0.13 * z) + 0.37 * cos(0.29 * z) + 1.1) -
        (z < -40 ? Math.min(30, (-40 - z) * 2.5) : 0);
    const g = new T.PlaneGeometry(300, 300, 128, 128).rotateX(-PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)) - 0.035);
    g.computeVertexNormals();
    // Ratakan kontras tekstur tanah agar bayangan rumput tetap terbaca.
    const land = new T.Mesh(g, phong(0x889452, 0x050604, 4, { map }));
    land.receiveShadow = true;
    parent.add(land);

    // Rumpun berbentuk bilah bersilang. Angin menggeser ujungnya di GPU.
    const blades = [],
        colors = [];
    for (let i = 0; i < 44700; i++) {
        const x = (random() - 0.5) * (i < 27200 ? 19 : 69),
            z = (random() - 0.5) * 62 + 5;
        const y = height(x, z) - 0.035;
        const a = random() * PI,
            h = (0.12 + random() * 0.18) * Math.min(1, 0.45 + Math.abs(x) * 0.46);
        const c = new T.Color().setHSL(0.163 + random() * 0.052, 0.19 + random() * 0.24, 0.28 + random() * 0.22);
        for (let j = 0; j < 3; j++) {
            const dx = 0.018 * sin(a + 2 * j),
                dz = 0.018 * cos(a + 2 * j);
            blades.push(x - dx, y, z - dz, x + dx, y, z + dz, x + dx * 4 + 0.04, y + h, z + dz * 4);
            colors.push(c.r * 0.45, c.g * 0.45, c.b * 0.45, c.r * 0.45, c.g * 0.45, c.b * 0.45, c.r, c.g, c.b);
        }
    }
    const grass = new T.BufferGeometry();
    grass.setAttribute('position', new T.Float32BufferAttribute(blades, 3));
    grass.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    grass.computeVertexNormals();
    const wind = { value: 0 };
    const material = phong(0xffffff, 0x0a0a07, 5, { side: T.DoubleSide, vertexColors: true });
    material.onBeforeCompile = (shader) => {
        shader.uniforms.wind = wind;
        shader.vertexShader =
            'uniform float wind;\n' +
            shader.vertexShader.replace(
                '#include <begin_vertex>',
                `
          #include <begin_vertex>
          if(gl_VertexID % 3 == 2) transformed.x += .067*sin(position.x*.8+position.z*.55+wind*2.1);
        `,
            );
    };
    const clumps = new T.Mesh(grass, material);
    clumps.receiveShadow = true;
    parent.add(clumps);
    return wind;
}

function city(parent, noise, phong) {
    const { add, box, column, finish } = architecture(parent);
    const gold = phong(0xb28a4a, 0xffd996, 62),
        stone = phong(0x464357),
        metal = phong(0x202835, 0x7a8fa4, 43);
    const windowLight = basic(0xffcc86),
        blue = basic(0x6893ac);
    pavement(parent, noise, phong, true);
    box(stone, 0, 15, -65, 80, 30, 10);
    for (let i = 0; i < 49; i++) {
        const x = i * 1.65 - 40;
        const h = 33 + Math.cos(x * 0.15) * 3;
        column(stone, x, h / 2, -62, 1.27, 1.9, h, 8);
        column(gold, x, h + 0.8, -62, 0.06, 1.39, 1.8, 8);
    }
    for (let x = -40; x <= 40; x += 4) {
        box(metal, x, 15, -59.95, 3.58, 30, 0.1);
        for (const s of [-1, 1]) {
            box(gold, x + s * 1.73, 15, -59.82, 0.125, 30, 0.16);
            for (const y of [3, 13, 23]) {
                box(gold, x + s * 0.78, y, -59.82, 0.112, 5.31, 0.15, s * 0.31);
                box(gold, x + s * 0.78, y + 5, -59.82, 0.112, 5.31, 0.15, -s * 0.31);
            }
        }
        for (let i = 0; i < 6; i++) {
            const y = 5 * i + 1;
            add(new T.TorusGeometry(0.36, 0.04, 5, 16), gold, x, y, -59.83);
            box(windowLight, x, y, -59.84, 0.073, 1.31, 0.12);
        }
    }
    function tower(x, z, h, r) {
        column(stone, x, h * 0.4, z, r * 0.86, r, h * 0.8, 8);
        column(gold, x, h * 0.875, z, r * 0.27, r * 0.94, h * 0.16, 8);
        column(metal, x, h * 0.98, z, 0.04, r * 0.4, h * 0.17, 8);
        for (let i = 0; i < 8; i++) {
            const a = (i * PI) / 4;
            const dx = sin(a),
                dz = cos(a);
            column(gold, x + r * 0.89 * dx, h * 0.425, z + r * 0.89 * dz, 0.08, r * 0.118, h * 0.85, 5);
            box(windowLight, x + r * 0.919 * dx, h * 0.674, z + r * 0.919 * dz, 0.13, h * 0.094, 0.14);
        }
    }
    for (const x of [-30, -10, 10, 30]) tower(x, -80, 60, 4.1);
    for (let i = -8; i <= 8; i++) tower(i * 5, -95 + random() * 9, 90 - Math.abs(i) * 6 + random() * 12, 4.2);
    for (const s of [-1, 1]) {
        // Punggung pegunungan di balik kota.
        for (let i = 0; i < 32; i++) {
            const x = s * (82 + random() * 52),
                z = -156 + random() * 229;
            add(new T.IcosahedronGeometry(1, 1).scale(25, 18 + random() * 62, 26), stone, x, -8, z, random() * 0.7);
        }
        for (let i = 0; i < 42; i++)
            tower(s * (45 + random() * 85), -138 + random() * 201, 8 + random() ** 2 * 34, 2 + random() * 4);
        for (let i = 0; i < 13; i++) {
            const z = 42 - i * 8,
                x = s * 17;
            box(metal, x, 0.36, z, 1.4, 0.72, 8);
            box(gold, x, 0.76, z, 1.48, 0.1, 8);
            column(metal, x, 2.48, z, 0.34, 1.03, 5, 6);
            column(gold, x, 6, z, 0.025, 0.52, 4, 6);
            box(blue, x - 0.81 * s, 2.1, z, 0.15, 2.81, 0.18);
        }
        for (const x of [0.6, 1.3, 4.7, 5, 9.2, 12, 12.2, 16])
            box(x === 5 || x === 12 ? blue : gold, s * x, 0.005, -8, 0.071, 0.01, 102);
    }
    for (let i = 0; i < 25; i++) box(metal, 0, 0.003, 42 - i * 4, 34, 0.005, 0.036);
    for (let i = 0; i < 240; i++) {
        const x = (random() - 0.5) * 31,
            z = 36 - random() * 88;
        if (Math.abs(x) < 1.4) continue;
        const r = 0.08 + random() ** 3 * 0.52;
        add(new T.DodecahedronGeometry(r).scale(1, 0.65, 1), stone, x, 0, z, random() * PI);
    }
    finish();
}

export function buildSets(scene, origins, phong, haloMap) {
    random(2077);
    const noise = noiseTexture(),
        sky = skyDome(noise);
    scene.add(sky);
    const sets = {};
    for (const [name, origin] of Object.entries(origins)) {
        const set = new T.Group();
        set.name = name;
        set.position.copy(origin);
        sets[name] = set;
        scene.add(set);
    }
    const flames = palace(sets.throne, noise, phong, haloMap);
    const wind = meadow(sets.field, noise, phong);
    city(sets.asgard, noise, phong);
    return function updateSets(loc, t, mood, flash) {
        for (const name in sets) sets[name].visible = name === loc;
        if (loc === 'throne')
            flames.forEach((o, i) => o.scale.setScalar(3.8 + 0.32 * sin(14 * t + i) + 0.2 * sin(28 * t)));
        sky.position.copy(origins[loc]);
        const u = sky.material.uniforms;
        u.horizon.value.set(mood.bg);
        u.zenith.value.set(mood.sky);
        u.time.value = wind.value = t;
        u.flash.value = flash;
    };
}
