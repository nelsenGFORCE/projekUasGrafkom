"""Sesuaikan 3 karakter dengan referensi film lalu ekspor GLB.
usage: blender -b --factory-startup --python build_chars.py -- <models_dir> <out_dir> <preview_dir> [thor|hela|odin|loki ...]
"""
import bpy, bmesh, sys, os, math
import numpy as np
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:]
MD, OUT, PREV = argv[0], argv[1], argv[2]
WHICH = argv[3:] or ['thor', 'hela', 'odin']
os.makedirs(OUT, exist_ok=True); os.makedirs(PREV, exist_ok=True)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def imp(name):
    bpy.ops.import_scene.gltf(filepath=os.path.join(MD, name, 'scene.gltf'))
    for o in list(bpy.context.scene.objects):  # sisa primitive tak berguna
        if o.name.startswith('Icosphere') and o.type == 'MESH' and not o.data.materials:
            bpy.data.objects.remove(o)


def roots():
    return [o for o in bpy.context.scene.objects if o.parent is None]


def world_box():
    dg = bpy.context.evaluated_depsgraph_get()
    pts = []
    for o in bpy.context.scene.objects:
        if o.type != 'MESH' or o.hide_render: continue
        ev = o.evaluated_get(dg); m = ev.to_mesh()
        pts += [o.matrix_world @ v.co for v in m.vertices]
        ev.to_mesh_clear()
    a = np.array([tuple(p) for p in pts])
    return Vector(a.min(0)), Vector(a.max(0))


def normalize(height, rotz_deg):
    """Putar supaya menghadap -Y Blender (= +Z di three.js), skala ke tinggi, kaki di z=0, tengah di XY=0."""
    root = bpy.data.objects.new('CharRoot', None)
    bpy.context.scene.collection.objects.link(root)
    for o in roots():
        if o is root: continue
        mw = o.matrix_world.copy(); o.parent = root; o.matrix_world = mw
    root.rotation_euler.z = math.radians(rotz_deg)
    bpy.context.view_layer.update()
    mn, mx = world_box()
    s = height / (mx.z - mn.z)
    root.scale = (s, s, s)
    bpy.context.view_layer.update()
    mn, mx = world_box()
    root.location -= Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, mn.z))
    bpy.context.view_layer.update()
    # Ratakan hierarki & bake transform: three.js butuh armature tanpa rantai skala/rotasi
    objs = [o for o in bpy.context.scene.objects if o.type in ('MESH', 'ARMATURE')]
    arm = next(o for o in objs if o.type == 'ARMATURE')
    # 1) pose sekarang -> rest pose (supaya transform_apply tidak menggeser tulang)
    for o in objs:
        if o.type != 'MESH': continue
        for md in list(o.modifiers):
            if md.type == 'ARMATURE':
                bpy.context.view_layer.objects.active = o
                bpy.ops.object.modifier_apply(modifier=md.name)
                o.modifiers.new('Armature', 'ARMATURE').object = arm
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='POSE')
    bpy.ops.pose.select_all(action='SELECT')
    bpy.ops.pose.armature_apply(selected=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    for o in objs:
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    for o in list(bpy.context.scene.objects):
        if o.type == 'EMPTY': bpy.data.objects.remove(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    arm = next(o for o in objs if o.type == 'ARMATURE')
    for o in objs:
        if o.type == 'MESH':
            o.parent = arm
            for md in o.modifiers:
                if md.type == 'ARMATURE': md.object = arm
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            ev = o.evaluated_get(dg); m = ev.to_mesh()
            a = np.array([tuple(o.matrix_world @ v.co) for v in m.vertices]); ev.to_mesh_clear()
            print('  BOX', o.name, len(a), a.min(0).round(2), a.max(0).round(2))


def delete_parts(obj, pred):
    """Hapus loose part (koordinat world, sebelum skinning) yang memenuhi pred(min,max)."""
    # posisi setelah skinning (armature tidak mengubah urutan vertex)
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg); em = ev.to_mesh()
    wpos = [obj.matrix_world @ v.co for v in em.vertices]
    ev.to_mesh_clear()
    bm = bmesh.new(); bm.from_mesh(obj.data); bm.verts.ensure_lookup_table()
    seen, kill = set(), []
    for v in bm.verts:
        if v.index in seen: continue
        stack, comp = [v], []; seen.add(v.index)
        while stack:
            x = stack.pop(); comp.append(x)
            for e in x.link_edges:
                y = e.other_vert(x)
                if y.index not in seen: seen.add(y.index); stack.append(y)
        ps = np.array([tuple(wpos[c.index]) for c in comp])
        if pred(Vector(ps.min(0)), Vector(ps.max(0))): kill += comp
    bmesh.ops.delete(bm, geom=kill, context='VERTS')
    bm.to_mesh(obj.data); bm.free()
    return len(kill)


def img_of(mat):
    for n in mat.node_tree.nodes:
        if n.type == 'BSDF_PRINCIPLED':
            l = n.inputs['Base Color'].links
            if l and l[0].from_node.type == 'TEX_IMAGE': return l[0].from_node.image
    return None


def edit_image(img, fn, tag):
    w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
    px = fn(px)
    new = bpy.data.images.new(img.name + '_' + tag, w, h, alpha=True)
    new.pixels = px.ravel()
    path = os.path.join(PREV, img.name + '_' + tag + '.png')
    new.filepath_raw = path; new.file_format = 'PNG'; new.save()
    for m in bpy.data.materials:  # gambar glTF ter-pack, jadi ganti langsung di node
        if m.node_tree:
            for n in m.node_tree.nodes:
                if n.type == 'TEX_IMAGE' and n.image == img: n.image = new


def hsv(px):
    r, g, b = px[..., 0], px[..., 1], px[..., 2]
    mx = np.maximum(np.maximum(r, g), b); mn = np.minimum(np.minimum(r, g), b)
    d = mx - mn + 1e-6
    hue = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    sat = d / (mx + 1e-6)
    return hue, sat, mx


def uv_mask(obj, img, face_pred):
    """Mask piksel tekstur yang ditutupi UV face yang memenuhi face_pred(center_world_z_normalized)."""
    w, h = img.size
    mask = np.zeros((h, w), bool)
    me = obj.data; uv = me.uv_layers.active.data
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg); em = ev.to_mesh()
    wp = [obj.matrix_world @ v.co for v in em.vertices]  # posisi setelah skinning
    ev.to_mesh_clear()
    zs = [p.z for p in wp]
    zmin, zmax = min(zs), max(zs)
    for p in me.polygons:
        cz = (sum(zs[i] for i in p.vertices) / len(p.vertices) - zmin) / (zmax - zmin)
        cx = sum(abs(wp[i].x) for i in p.vertices) / len(p.vertices) / (zmax - zmin)
        if not face_pred(cz, cx): continue
        pts = [Vector((uv[li].uv.x * w, uv[li].uv.y * h)) for li in p.loop_indices]
        for k in range(1, len(pts) - 1):
            a, b, c = pts[0], pts[k], pts[k + 1]
            x0, x1 = int(max(0, min(a.x, b.x, c.x))), int(min(w - 1, max(a.x, b.x, c.x)) + 1)
            y0, y1 = int(max(0, min(a.y, b.y, c.y))), int(min(h - 1, max(a.y, b.y, c.y)) + 1)
            if x1 <= x0 or y1 <= y0: continue
            X, Y = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
            den = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y)
            if abs(den) < 1e-9: continue
            l1 = ((b.y - c.y) * (X - c.x) + (c.x - b.x) * (Y - c.y)) / den
            l2 = ((c.y - a.y) * (X - c.x) + (a.x - c.x) * (Y - c.y)) / den
            inside = (l1 >= -0.02) & (l2 >= -0.02) & (1 - l1 - l2 >= -0.02)
            mask[y0:y1, x0:x1] |= inside
    return mask  # baris 0 = bawah (sama dengan urutan img.pixels)


def tint(px, mask, rgb, strength=1.0):
    lum = px[..., :3] @ np.array([0.299, 0.587, 0.114], np.float32)
    ref = np.median(lum[mask]) if mask.any() else 0.5
    out = px.copy()
    newc = np.clip(np.array(rgb, np.float32)[None, None, :] * (lum / (ref + 1e-6))[..., None], 0, 1)
    out[..., :3] = np.where(mask[..., None], px[..., :3] * (1 - strength) + newc * strength, px[..., :3])
    return out


def render(name, views=(('front', (0, -1, 0.05)), ('side', (1, 0, 0.05)), ('face', None))):
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.color_type = 'TEXTURE'
    sc.render.resolution_x, sc.render.resolution_y = 500, 700
    mn, mx = world_box()
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam)
    cam.data.type = 'ORTHO'; sc.camera = cam
    for vn, d in views:
        if d is None:  # close-up kepala
            c = Vector((0, 0, mx.z - 0.12)); cam.data.ortho_scale = 0.45; d = (0.35, -1, 0.05)
        else:
            c = (mn + mx) / 2; cam.data.ortho_scale = (mx.z - mn.z) * 1.08
        cam.location = c + Vector(d).normalized() * 6
        cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(PREV, f'{name}_{vn}.png')
        bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)


def export(name, image_format='JPEG'):
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + '.glb'), export_format='GLB',
                              export_yup=True, export_skins=True, export_animations=False,
                              export_image_format=image_format, export_jpeg_quality=85)
    print('EXPORTED', name, os.path.getsize(os.path.join(OUT, name + '.glb')))


# =====================================================================


def add_eyepatch(face):
    """Tidak dipakai lagi (Thor baru memakai penutup mata setelah adegan ini). Disimpan kalau dibutuhkan."""
    # Penutup mata kanan (hilang di Ragnarok), ikut tulang kepala
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(MD, 'eye_patch_free', 'scene.gltf'))
    added = [o for o in bpy.context.scene.objects if o not in before]
    patch = next(o for o in added if o.name.startswith('LP_Eyepatch') and o.type == 'MESH')
    mw = patch.matrix_world.copy()
    patch.parent = None; patch.matrix_world = mw
    patch.data.transform(patch.matrix_world); patch.matrix_world = Matrix.Identity(4)  # bake transform ke vertex
    for o in added:  # buang mannequin & empty bawaan file eyepatch
        if o is not patch: bpy.data.objects.remove(o)
    for m in patch.data.materials:  # tekstur 2K-4K terlalu besar untuk patch sekecil ini
        for n in m.node_tree.nodes:
            if n.type == 'TEX_IMAGE' and n.image and n.image.size[0] > 256: n.image.scale(256, 256)
    S, HZ = PATCH_SCALE, PATCH_HEAD
    head_m = Vector((0.015, 0.0, 1.70))
    Sm = Matrix.Diagonal((S, S * PATCH_WIDTH, S, 1))  # kepala Thor lebih sempit dari mannequin
    T = Matrix.Translation(Vector(HZ)) @ Matrix.Rotation(math.pi, 4, 'Z') @ Sm @ Matrix.Translation(-head_m)
    patch.data.transform(T)  # sekarang di posisi world (setelah skinning) yang diinginkan
    # Balikkan deformasi tulang kepala: vertex berbobot 1 ke tulang kepala akan dideformasi
    # world = arm.mw @ pb.matrix @ bone.matrix_local^-1 @ arm.mw^-1 @ face.mw @ local
    arm = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
    pb = arm.pose.bones['Bip001-Head_07']
    M = (face.matrix_world.inverted() @ arm.matrix_world @ pb.bone.matrix_local
         @ pb.matrix.inverted() @ arm.matrix_world.inverted())
    patch.data.transform(M); patch.data.update()
    patch.matrix_world = face.matrix_world.copy()
    vg = patch.vertex_groups.new(name='Bip001-Head_07')
    vg.add(list(range(len(patch.data.vertices))), 1.0, 'REPLACE')
    bpy.ops.object.select_all(action='DESELECT')
    patch.select_set(True); face.select_set(True); bpy.context.view_layer.objects.active = face
    bpy.ops.object.join()


def add_bruise(face):
    """Lebam gelap di mata kanan Thor (0:16, 1:41 di film). UV wajah dicerminkan (kedua mata memakai piksel
    yang sama), jadi lebam dibuat sebagai lapisan poligon tipis di atas mata kanan dengan tekstur ber-alpha."""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = face.evaluated_get(dg); em = ev.to_mesh()
    wp = [face.matrix_world @ v.co for v in em.vertices]
    ev.to_mesh_clear()
    E, R = Vector((0.079, -0.033, 1.889)), 0.05  # pusat mata kanan (tulang ch_thor_Bn_R_eye), model asli: depan = +X
    bm = bmesh.new(); bm.from_mesh(face.data); bm.verts.ensure_lookup_table()
    def near(f):
        c = sum((wp[v.index] for v in f.verts), Vector()) / len(f.verts)
        return (c - E).length < R and c.x > E.x - 0.005
    sel = [f for f in bm.faces if near(f)]
    dup = bmesh.ops.duplicate(bm, geom=sel)
    new = [g for g in dup['geom'] if isinstance(g, bmesh.types.BMFace)]
    src = {nv: ov for ov, nv in dup['vert_map'].items() if ov.index < len(wp)}  # vertex baru -> vertex asli
    bm.normal_update()
    sc = face.matrix_world.to_scale().x
    for v in {v for f in new for v in f.verts}: v.co += v.normal * (0.0012 / sc)
    img = bpy.data.images.new('thor_bruise', 64, 64, alpha=True)
    yy, xx = np.mgrid[0:64, 0:64] / 63.0 - 0.5
    r = np.sqrt(xx ** 2 + yy ** 2) / 0.5
    px = np.zeros((64, 64, 4), np.float32)
    px[..., 0], px[..., 1], px[..., 2] = 0.22 + 0.2 * r, 0.06 + 0.1 * r, 0.10 + 0.08 * r  # ungu-merah gelap, memudar ke tepi
    px[..., 3] = 0.85 * np.clip(1 - r / 0.8, 0, 1) ** 0.7  # memudar ke 0 sebelum tepi tambalan: tanpa garis keras
    img.pixels = px.ravel(); img.pack()
    mat = bpy.data.materials.new('Thor_Bruise'); mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    tex = mat.node_tree.nodes.new('ShaderNodeTexImage'); tex.image = img
    mat.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    mat.node_tree.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
    try: mat.blend_method = 'BLEND'
    except Exception: pass
    face.data.materials.append(mat)
    mi = len(face.data.materials) - 1
    uv = bm.loops.layers.uv.active
    # UV dari posisi ter-skinning vertex asli (ruang yang sama dengan E), jadi pusat lebam tepat di mata kanan
    for f in new:
        f.material_index = mi
        for l in f.loops:
            w = wp[src[l.vert].index] if l.vert in src else E
            l[uv].uv = tuple(min(0.99, max(0.01, 0.5 + d / (2 * R))) for d in (w.y - E.y, w.z - E.z))
    bm.to_mesh(face.data); bm.free()
    print('bruise faces', len(new))


def build_thor():
    reset(); imp('thortexturedrigged')
    ob = {o.name: o for o in bpy.context.scene.objects}
    face, body, cape = ob['Object_127'], ob['Object_128'], ob['Object_131']
    # Ragnarok: rambut pendek (pakai rambut cepak di mesh wajah), tanpa helm, tanpa palu (Mjolnir sudah hancur)
    for n in ('Object_129', 'Object_130'): bpy.data.objects.remove(ob[n])
    # helm + pelindung pipi + sayap: semua bagian badan yang seluruhnya di area kepala
    print('helmet verts', delete_parts(body, lambda a, b: a.z > 1.55 and b.z > 1.78))
    print('hammer verts', delete_parts(cape, lambda a, b: a.y > 0.40))
    # Kulit lebih cerah (Chris Hemsworth)
    def lighten(px):
        hue, sat, val = hsv(px)
        skin = (hue > 5) & (hue < 38) & (sat > 0.18) & (sat < 0.85) & (val > 0.08)
        out = px.copy()
        fair = 1 - (1 - px[..., :3]) * 0.55
        fair = fair * np.array([1.0, 0.9, 0.8], np.float32)
        out[..., :3] = np.where(skin[..., None], fair, px[..., :3])
        return out
    # Rambut cokelat di tekstur wajah (hue ~27) jangan ikut dicerahkan; kulit hue < 22. Transisi lembut supaya tanpa garis.
    fimg = img_of(face.data.materials[0])
    def keep_hair(px):
        h = px.shape[0]
        w = np.clip((24.5 - hsv(px)[0]) / 3, 0, 1)  # 1 = kulit, 0 = rambut
        w = sum(np.roll(np.roll(w, dy, 0), dx, 1) for dy in (-1, 0, 1) for dx in (-1, 0, 1)) / 9
        out = px * (1 - w[..., None]) + lighten(px) * w[..., None]
        # bercak hitam di pulau rambut (dulu tertutup helm) -> warna rambut; baris 0 = bawah gambar
        top = np.zeros(w.shape, bool); top[int(h * 0.65):] = True
        dark = top & (px[..., :3].max(-1) < 0.15)
        hair = top & (w < 0.1) & ~dark
        out[..., :3] = np.where(dark[..., None], np.median(px[..., :3][hair], 0), out[..., :3])
        return out
    edit_image(fimg, keep_hair, 'fair')
    edit_image(img_of(body.data.materials[0]), lighten, 'fair')
    add_bruise(face)  # di adegan ini mata kanan Thor masih luka/lebam, belum pakai penutup mata
    normalize(1.9, -90)
    render('thor'); export('thor', 'AUTO')  # AUTO: tekstur lebam tetap PNG ber-alpha


def build_hela():
    reset(); imp('hela_textured_rigged')
    # tanpa senjata (di klip ini Hela tidak memegang senjata besar)
    for o in list(bpy.context.scene.objects):
        if o.name.startswith(('Sword_mesh', 'Spear_Mesh', 'Halbred_Mesh')): bpy.data.objects.remove(o)
    normalize(1.78, HELA_ROT)
    render('hela'); export('hela')


def build_odin():
    reset(); imp('old_man')
    body = next(o for o in bpy.context.scene.objects if o.type == 'MESH')
    img = img_of(body.data.materials[0])
    # cz = tinggi relatif (0 kaki .. 1 kepala), cx = jarak dari sumbu tengah relatif tinggi
    coat = uv_mask(body, img, lambda cz, cx: 0.30 <= cz <= 0.86 and cx < ARM_X)
    sleeve = uv_mask(body, img, lambda cz, cx: 0.70 <= cz <= 0.86 and cx >= ARM_X)
    legs = uv_mask(body, img, lambda cz, cx: 0.05 <= cz < 0.30)
    shoes = uv_mask(body, img, lambda cz, cx: cz < 0.05)
    def recolor(px):
        hue, sat, val = hsv(px)
        cloth = sat < 0.28  # kaos abu-abu & celana krem, bukan kulit
        px = tint(px, coat & cloth, (0.80, 0.73, 0.60))     # mantel krem panjang (sampai lutut)
        px = tint(px, sleeve & (sat < 0.20), (0.80, 0.73, 0.60))
        px = tint(px, legs, (0.13, 0.15, 0.21))             # celana gelap
        px = tint(px, shoes, (0.22, 0.15, 0.10))            # sepatu cokelat
        return px
    edit_image(img, recolor, 'odin')
    normalize(1.85, 0)
    render('odin'); export('odin')


def build_loki():
    reset(); imp('loki')
    # tanpa piala & pedang bawaan model
    for o in list(bpy.context.scene.objects):
        if o.type == 'MESH' and any(m and ('glass' in m.name or 'wp01' in m.name) for m in o.data.materials):
            bpy.data.objects.remove(o)
    normalize(1.88, LOKI_ROT)
    render('loki'); export('loki')


LOKI_ROT = 0
PATCH_SCALE = 1.12
PATCH_WIDTH = 0.85
PATCH_HEAD = (-0.005, 0.0, 1.902)
HELA_ROT = 0
ARM_X = 0.14  # lebih dari ~14% tinggi badan dari sumbu tengah = lengan (T-pose)
for n in WHICH:
    {'thor': build_thor, 'hela': build_hela, 'odin': build_odin, 'loki': build_loki}[n]()
