import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { seg, ease, PI } from '../core.js';

const { sin, cos } = Math;
const rigs = new WeakMap();

// Putar di sumbu ruang model (rig Blender dan Wolf3D berbeda orientasi).
// Simpan pose awal supaya seek mundur dan pause tidak mengakumulasi rotasi.
function joint(bone) {
    const rest = bone.quaternion.clone();
    const basis = bone.parent.getWorldQuaternion(new T.Quaternion());
    const inv = basis.clone().invert();
    const q = new T.Quaternion(),
        e = new T.Euler();
    return (x = 0, y = 0, z = 0) => {
        q.setFromEuler(e.set(x, y, z));
        bone.quaternion.copy(inv).multiply(q).multiply(basis).multiply(rest);
    };
}

function rig(model, kind, phong) {
    const thor = kind === 'thor',
        elder = kind === 'odin';
    const bones = [];
    model.traverse((o) => {
        if (o.isBone) bones.push(o);
    });
    const find = (re) => bones.find((b) => re.test(b.name));
    model.updateMatrixWorld(true);
    const skull = find(/Head_/);
    const spine = find(/Spine1_/);
    const sides = [1, -1].map((s) => {
        const prefix = thor ? (s > 0 ? 'Bip001-L-' : 'Bip001-R-') : s > 0 ? 'Left' : 'Right';
        const part = (name) => find(new RegExp('^' + prefix + name + '_', 'i'));
        const arm = part(thor ? 'UpperArm' : 'Arm');
        const elbow = part('Forearm');
        const direction = elbow.getWorldPosition(new T.Vector3()).sub(arm.getWorldPosition(new T.Vector3()));
        return {
            s,
            arm: joint(arm),
            elbow: joint(elbow),
            lower: -Math.atan2(direction.x, -direction.y),
            thigh: joint(part(thor ? 'Thigh' : 'UpLeg')),
            knee: joint(part(thor ? 'Calf' : 'Leg')),
            foot: joint(part('Foot')),
        };
    });
    const pose = { model, sides, spine: joint(spine), neck: joint(skull) };
    // Pasang aksesori dalam koordinat rest pose lalu ikat pada tulang.
    function bind(parent, object, x, y, z) {
        object.position.set(x, y, z);
        model.add(object);
        parent.attach(object);
        return object;
    }
    function oval(parent, mat, x, y, z, w, h, d, angle = 0) {
        const obj = new T.Mesh(new T.SphereGeometry(1, 12, 9), mat);
        obj.scale.set(w, h, d);
        obj.rotation.z = angle;
        obj.castShadow = obj.receiveShadow = true;
        return bind(parent, obj, x, y, z);
    }
    pose.focus = bind(
        skull,
        new T.Object3D(),
        0,
        thor ? 1.785 : elder ? 1.717 : 1.528,
        thor ? 0.207 : elder ? 0.02 : 0.042,
    );
    if (thor) {
        pose.eye = bind(skull, new T.Object3D(), 0.032, 1.786, 0.26);
        // Garis rambut lebih tinggi di dahi dan turun hingga tengkuk.
        const cap = new T.SphereGeometry(1, 80, 28);
        const pos = cap.attributes.position,
            colors = [];
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i),
                y = pos.getY(i),
                z = pos.getZ(i);
            const a = Math.atan2(x, z),
                v = (y + 1) / 2;
            const front = Math.max(0, cos(a));
            const grain = 0.5 + 0.5 * sin(92 * a + v * 12) * cos(137 * a - 2 * v);
            const edge = 1.748 + 0.046 * front ** 0.85 + 0.022 * cos(a) + 0.006 * grain;
            const height = edge + (1.91 - edge) * v;
            const r = Math.sqrt(1 - ((height - 1.793) / 0.117) ** 2) * (1 + 0.035 * grain);
            pos.setXYZ(i, 0.101 * sin(a) * r - 0.003 * v, height + 0.004 * grain, 0.147 + 0.121 * cos(a) * r);
            const c = 0.015 + 0.033 * grain + 0.011 * v;
            colors.push(c, c * 0.73, c * 0.54);
        }
        cap.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
        cap.computeVertexNormals();
        const hair = new T.Mesh(cap, phong(0xffffff, 0x110e0b, 16, { vertexColors: true, side: T.DoubleSide }));
        hair.castShadow = hair.receiveShadow = true;
        bind(skull, hair, 0, 0, 0);
        pose.wrists = [find(/-L-Hand_/), find(/-R-Hand_/)];
        model.traverse((o) => {
            if (!o.isMesh || !/CAPE/.test(o.material.name)) return;
            // Lipat bagian bawah jubah ke belakang saat lutut menyentuh tanah.
            const geo = o.geometry;
            if (!geo.morphAttributes.position) {
                const folded = geo.attributes.position.clone();
                for (let i = 0; i < folded.count; i++) {
                    const y = folded.getY(i),
                        d = Math.max(0, 0.8 - y);
                    folded.setY(i, y + d * 0.6);
                    folded.setZ(i, folded.getZ(i) - d * 0.85);
                }
                geo.morphAttributes.position = [folded];
            }
            o.updateMorphTargets();
            pose.cape = o;
        });
    }
    if (elder) {
        const hair = phong(0xded8cc, 0x393632, 12),
            coat = phong(0xc8b396, 0x191714, 8);
        oval(skull, hair, 0, 1.737, -0.113, 0.115, 0.117, 0.092);
        oval(skull, hair, 0, 1.572, 0.03, 0.073, 0.092, 0.046);
        for (const s of [-1, 1]) {
            oval(skull, hair, s * 0.086, 1.649, -0.076, 0.038, 0.141, 0.069, -s * 0.15);
            oval(skull, hair, s * 0.038, 1.619, 0.038, 0.044, 0.062, 0.028, -s * 0.39);
            oval(skull, hair, s * 0.026, 1.65, 0.069, 0.033, 0.012, 0.013, -s * 0.28);
            const side = s > 0 ? 'Left' : 'Right';
            oval(find(new RegExp(side + 'Arm_')), coat, s * 0.3, 1.477, -0.081, 0.181, 0.081, 0.084);
            oval(find(new RegExp(side + 'ForeArm_')), coat, s * 0.526, 1.477, -0.081, 0.152, 0.065, 0.07);
        }
        const hem = new T.Mesh(new T.CylinderGeometry(0.191, 0.262, 0.6, 20), coat);
        hem.scale.z = 0.715;
        hem.castShadow = hem.receiveShadow = true;
        bind(find(/Hips_/), hem, 0, 0.949, -0.044);
    }
    return pose;
}

function poseActor(
    person,
    t,
    { walk = 0, phase = 0, kneel = 0, leap = 0, land = 0, open = 0, look = 0, bow = 0, tilt = 0 } = {},
) {
    const r = rigs.get(person);
    if (!r) return;
    const breath = 0.012 * sin(t * 2.7);
    r.model.position.y = -0.445 * kneel - 0.14 * land - 0.032 * walk * Math.abs(sin(phase));
    r.spine(bow + breath, 0.08 * walk * sin(phase), tilt);
    r.neck(-bow * 0.36 + breath, look, 0.024 * sin(t * 1.6));
    if (r.cape) r.cape.morphTargetInfluences[0] = kneel;
    for (const { s, arm, elbow, lower, thigh, knee, foot } of r.sides) {
        const stride = s * sin(phase) * walk,
            lift = Math.max(0, s * cos(phase)) * walk;
        const rear = s < 0 ? kneel : 0,
            front = s > 0 ? kneel : 0;
        const upper =
            -0.38 * stride - 0.29 * lift - 1.44 * front - 0.12 * rear - 0.58 * land - (s > 0 ? 0.52 : 0.1) * leap;
        const shin = 0.09 * walk + 0.67 * lift + 1.48 * front + 1.48 * rear + 1.1 * land + 0.9 * leap;
        thigh(upper, 0, s * 0.1 * land);
        knee(shin);
        foot(-upper - shin + 1.32 * rear + 0.21 * lift);
        arm(
            0.36 * stride - 0.24 * kneel - 0.18 * open,
            0,
            lower + s * (0.136 + 0.97 * leap + 0.73 * open + 0.13 * land),
        );
        elbow(-0.09 - 0.16 * walk - 0.33 * kneel - 0.33 * open);
    }
}

export function createCast(scene, origins, phong) {
    const { throne, field, asgard } = origins;
    function actor(name, h, origin, x = 0, z = 0, angle = 0) {
        const p = new T.Group();
        p.name = name;
        p.userData.h = h;
        p.position.copy(origin);
        p.position.x += x;
        p.position.z += z;
        p.rotation.y = angle;
        scene.add(p);
        return p;
    }
    const hela = actor('Hela', 1.78, throne);
    const thorChained = actor('Thor • takhta', 1.9, throne, 2.5, 2, PI);
    const thorField = actor('Thor • padang', 1.9, field);
    const odin = actor('Odin', 1.85, field, 0, 14, PI);
    const loki = actor('Loki', 1.85, asgard, 4, -14, -0.58);
    const falling = actor('Thor • terjun', 1.9, asgard, 1.25, -3.9);
    const thorAsgard = actor('Thor • kota', 1.9, asgard, 30, -52);
    const soldiers = Array.from({ length: 24 }, (_, i) =>
        actor('Prajurit ' + i, 1.8, asgard, ((i % 6) - 2.5) * 5 + (i % 2), 5 + Math.floor(i / 6) * 9),
    );
    const loader = new GLTFLoader().setPath('assets/');
    const odinMaterials = new Set();
    function attachModel(person, model, kind) {
        model.traverse((o) => {
            if (!o.isMesh) return;
            o.receiveShadow = o.castShadow = true;
            if (o.isSkinnedMesh) o.frustumCulled = false;
        });
        if (kind === 'soldier' || kind === 'loki') {
            rigs.set(person, { spear: model.getObjectByName('Spear'), head: model.getObjectByName('Head') });
        } else {
            rigs.set(person, rig(model, kind, phong));
        }
        if (person === odin)
            model.traverse((o) => {
                if (o.isMesh) odinMaterials.add(o.material);
            });
        person.add(model);
        person.userData.model = true;
    }
    async function load(kind, people) {
        const { scene: source } = await loader.loadAsync(kind + '.glb');
        source.traverse((o) => {
            if (!o.isMesh) return;
            const old = o.material;
            const shiny = /Helmet|Thor_M$/.test(old.name) || old.vertexColors;
            const m = phong(old.color, shiny ? 0xddeeff : 0x221c19, shiny ? 54 : 15, {
                map: old.map,
                vertexColors: old.vertexColors,
                side: old.side,
                alphaTest: old.alphaTest,
            });
            m.name = old.name;
            o.material = m;
        });
        for (const p of people) attachModel(p, clone(source), kind);
    }
    const ready = Promise.all([
        load('thor', [thorChained, thorField, thorAsgard, falling]),
        load('hela', [hela]),
        load('odin', [odin]),
        load('loki', [loki]),
        load('soldier', soldiers),
    ]);

    function head(p) {
        const target = rigs.get(p)?.focus;
        return target
            ? target.getWorldPosition(new T.Vector3())
            : p.localToWorld(new T.Vector3(0, p.userData.h * 0.92, 0));
    }
    function eye(p) {
        return rigs.get(p).eye.getWorldPosition(new T.Vector3());
    }
    // Mata rantai menempel pada pergelangan, ujung lainnya di lantai.
    const links = new T.InstancedMesh(new T.TorusGeometry(0.038, 0.009, 5, 12), phong(0x6b6356, 0xccccbb, 45), 48);
    links.castShadow = links.receiveShadow = true;
    scene.add(links);
    const link = new T.Object3D();
    function chains(t, visible) {
        const release = ease(seg(t, 102.6, 103.16));
        links.visible = visible && release < 1;
        if (!links.visible) return;
        rigs.get(thorChained).wrists.forEach((bone, k) => {
            const a = bone.getWorldPosition(new T.Vector3());
            const b = new T.Vector3(k === 0 ? 0.54 : 4.46, 0.048, 2.37);
            a.lerp(b, release * 0.6);
            for (let i = 0; i < 24; i++) {
                const f = i / 23;
                link.position.lerpVectors(a, b, f);
                link.position.y = Math.max(0.049, link.position.y - 0.26 * sin(PI * f));
                link.rotation.set(((i % 2) * PI) / 2, 0, k === 0 ? 0.61 : -0.61);
                link.scale.set(1.35, 0.86, 1);
                link.updateMatrix();
                links.setMatrixAt(k * 24 + i, link.matrix);
            }
        });
        links.instanceMatrix.needsUpdate = true;
    }
    let lastFade = 1;
    function update(t, loc, switches) {
        hela.visible = thorChained.visible = loc === 'throne';
        thorField.visible = loc === 'field';
        loki.visible = loc === 'asgard';
        thorAsgard.visible = t >= 123.7;
        const jump = seg(t, 0, 2.3),
            leap = sin(PI * jump);
        const land = sin(PI * seg(t, 2.22, 2.81));
        hela.position.set(0, 10 * (1 - jump * jump) + 1.22 * leap, -15 + 12 * jump);
        hela.rotation.y = 0.45 * ease(jump);
        poseActor(hela, t, {
            leap,
            land,
            bow: land * 0.38 + 0.07,
            look: 0.09 * sin(t * 1.1),
            open: 0.23 * seg(t, 93, 96),
        });
        const power = ease(seg(t, 99.8, 102.6));
        poseActor(thorChained, t, { kneel: 1, open: 0.72 + power * 0.28, bow: 0.19 - 0.34 * power, look: 0.14 });
        chains(t, hela.visible);
        const progress = seg(t, switches.toField, 31);
        thorField.position.z = field.z - 15 + 17 * progress;
        const kneel = ease(seg(t, 86.2, 87.2));
        poseActor(thorField, t, {
            walk: 1 - ease(seg(t, 30.58, 31)),
            phase: progress * 24 * PI,
            kneel,
            bow: 0.045 + 0.35 * kneel + 0.08 * sin(t * 0.77),
            look: 0.08 * sin(t * 0.87),
        });
        const depart = ease(seg(t, 80.4, 86.2));
        odin.position.z = field.z + 14 + 10 * depart;
        odin.rotation.y = PI * (1 - ease(seg(t, 79.53, 80.65)));
        poseActor(odin, t, {
            walk: Math.min(1, depart * 9, (1 - depart) * 9),
            phase: depart * 16 * PI,
            bow: 0.087 + 0.054 * sin(t * 1.1),
            look: 0.12 * sin(t * 0.9),
            open: 0.23 * sin(PI * seg(t, 44, 48)),
        });
        const fade = 1 - seg(t, 82, 86);
        odin.visible = loc === 'field' && fade > 0;
        if (fade !== lastFade) {
            for (const m of odinMaterials) {
                if (m.transparent !== fade < 1) {
                    m.transparent = fade < 1;
                    m.depthWrite = fade === 1;
                    m.needsUpdate = true;
                }
                m.opacity = fade;
            }
            odin.traverse((o) => {
                if (o.isMesh) o.castShadow = fade > 0.5;
            });
            lastFade = fade;
        }
        falling.visible = t >= 109.1 && t < 112.8;
        const drop = seg(t, 109.1, 110.3),
            launch = seg(t, 111.88, 112.8);
        falling.position.y = 8.1 * (1 - drop) ** 1.63 + launch * launch * 21;
        falling.position.x = asgard.x + 0.46 + 0.79 * drop;
        falling.position.z = asgard.z + 1.85 - 5.75 * drop;
        poseActor(falling, t, {
            kneel: ease(seg(t, 110.12, 110.39)) * (1 - launch),
            open: 0.76,
            bow: 0.36,
            leap: 1 - drop,
        });
        const rise = ease(seg(t, 124.4, 126.65));
        poseActor(thorAsgard, t, { kneel: 1 - rise, bow: 0.53 - 0.65 * rise, open: 0.36 + 0.55 * rise });
        const commander = rigs.get(loki);
        commander.head.rotation.x = -0.58 * ease(seg(t, 114.2, 116.6));
        commander.spear.rotation.z = 0.23;
        soldiers.forEach((s, i) => {
            s.visible = loc === 'asgard';
            if (!s.visible) return;
            const cycle = t * 3.6 + i * 4.1;
            s.rotation.y = (i % 2 ? -1 : 1) * 1.37 + 0.3 * sin(cycle);
            s.rotation.x = 0.12 + 0.09 * cos(cycle);
            rigs.get(s).spear.rotation.x = 0.63 * sin(cycle) - 0.84;
        });
    }
    return { ready, hela, thorChained, thorField, odin, loki, thorAsgard, head, eye, update };
}
