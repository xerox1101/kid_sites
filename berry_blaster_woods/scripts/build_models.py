#!/usr/bin/env python3
"""Build all sculpted UV-unwrapped .glb models for Berry Blaster Woods in headless Blender."""
import math
import os
import shutil
import bpy
import bmesh
from mathutils import Vector

OUT_DIR = "/workspace/assets/models"
os.makedirs(OUT_DIR, exist_ok=True)

# Copy bark texture to /tmp so Blender packs it cleanly
BARK_SRC = "/workspace/assets/textures/tree_bark.png"
BARK_TMP = "/tmp/tree_bark_pack.png"
if os.path.exists(BARK_SRC):
    shutil.copyfile(BARK_SRC, BARK_TMP)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_vcol_material(name: str, roughness: float = 0.65, metalness: float = 0.0,
                       emissive_hex=None, emissive_strength: float = 0.0,
                       transmission: float = 0.0, alpha: float = 1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    vcol = nt.nodes.new("ShaderNodeVertexColor")
    vcol.layer_name = "Col"
    nt.links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metalness
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND"
    if emissive_hex is not None and emissive_strength > 0:
        r, g, b = emissive_hex
        bsdf.inputs["Emission Color"].default_value = (r, g, b, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emissive_strength
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_bark_material(name: str = "BarkMat"):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.85
    if os.path.exists(BARK_TMP):
        img = bpy.data.images.load(BARK_TMP, check_existing=True)
        img.pack()
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (0.36, 0.22, 0.12, 1.0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def finalize_mesh(obj, base_rgb, ao_dark=0.72, top_bright=1.12, smooth=True, uv_project=True):
    """Apply transforms, add UV map, bake vertical gradient + radial AO into Col vertex color."""
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    mesh = obj.data
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True

    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    col_layer = bm.loops.layers.color.verify()

    zs = [v.co.z for v in bm.verts]
    z_min = min(zs) if zs else 0.0
    z_max = max(zs) if zs else 1.0
    z_span = max(z_max - z_min, 1e-4)

    for face in bm.faces:
        n = face.normal
        # Box-projected UVs
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            v = loop.vert.co
            if uv_project:
                if az >= ax and az >= ay:
                    loop[uv_layer].uv = (v.x * 0.5 + 0.5, v.y * 0.5 + 0.5)
                elif ax >= ay:
                    loop[uv_layer].uv = (v.y * 0.5 + 0.5, v.z * 0.5 + 0.5)
                else:
                    loop[uv_layer].uv = (v.x * 0.5 + 0.5, v.z * 0.5 + 0.5)
            h = (v.z - z_min) / z_span
            # Gentle vertical AO + normal lighting cue baked into COLOR_0
            shade = ao_dark + (top_bright - ao_dark) * (0.65 * h + 0.35 * (n.z * 0.5 + 0.5))
            r = min(1.0, max(0.0, base_rgb[0] * shade))
            g = min(1.0, max(0.0, base_rgb[1] * shade))
            b = min(1.0, max(0.0, base_rgb[2] * shade))
            loop[col_layer] = (r, g, b, 1.0)

    bm.to_mesh(mesh)
    bm.free()
    obj.select_set(False)


def ground_scene_to_zero():
    """Shift all root objects so overall min_z == 0."""
    objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not objs:
        return
    min_z = float("inf")
    for o in objs:
        for corner in o.bound_box:
            w = o.matrix_world @ Vector(corner)
            if w.z < min_z:
                min_z = w.z
    if abs(min_z) > 1e-5 and min_z != float("inf"):
        for o in bpy.context.scene.objects:
            if o.parent is None:
                o.location.z -= min_z


def export_glb(filename: str, ground=True):
    if ground:
        ground_scene_to_zero()
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_lights=False,
        export_cameras=False,
        export_vertex_color="ACTIVE",
        export_image_format="WEBP",
        export_image_quality=85,
        export_yup=True,
    )
    print(f"Exported {path} ({os.path.getsize(path) // 1024} KB)")


def add_sculpted_sphere(name, loc, scale, segs=16, rings=12, deform_fn=None):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    for v in bm.verts:
        v.co.x *= scale[0]
        v.co.y *= scale[1]
        v.co.z *= scale[2]
        if deform_fn:
            deform_fn(v)
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc
    return obj


def add_sculpted_cyl(name, loc, r_bot, r_top, height, segs=14, rings=4, rot=(0, 0, 0), deform_fn=None):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    # Build ring-by-ring cylinder with caps for organic sculpting
    ring_verts = []
    for j in range(rings + 1):
        t = j / rings
        r = r_bot + (r_top - r_bot) * t
        z = (t - 0.5) * height
        rv = []
        for i in range(segs):
            a = 2 * math.pi * i / segs
            v = bm.verts.new((math.cos(a) * r, math.sin(a) * r, z))
            if deform_fn:
                deform_fn(v, t, a)
            rv.append(v)
        ring_verts.append(rv)
    for j in range(rings):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((ring_verts[j][i], ring_verts[j][ni], ring_verts[j + 1][ni], ring_verts[j + 1][i]))
    bm.faces.new(list(reversed(ring_verts[0])))
    bm.faces.new(ring_verts[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc
    obj.rotation_euler = rot
    return obj


# ==============================================================================
# 1. BERRY BLASTER VIEWMODEL (blaster.glb)
# ==============================================================================
def build_blaster():
    reset_scene()
    body_mat = make_vcol_material("BlasterBody", roughness=0.35, metalness=0.1)
    metal_mat = make_vcol_material("BlasterBrass", roughness=0.28, metalness=0.65)
    glass_mat = make_vcol_material("HopperGlass", roughness=0.12, metalness=0.05, alpha=0.38)
    berry_mat = make_vcol_material("HopperBerry", roughness=0.4, metalness=0.0)

    # Main chunky rounded receiver (facing -Y in Blender -> -Z forward in Three.js)
    def body_deform(v):
        if v.co.y < 0:
            v.co.x *= 0.88
            v.co.z *= 0.92
    body = add_sculpted_sphere("BlasterBody", (0, 0, 0), (0.11, 0.28, 0.105), 18, 12, body_deform)
    finalize_mesh(body, (0.14, 0.72, 0.68))  # Vibrant mint-teal
    body.data.materials.append(body_mat)

    # Brass wide flared paintball barrel pointing along -Y
    def barrel_deform(v, t, a):
        if t > 0.78:
            flare = 1.0 + (t - 0.78) * 1.4
            v.co.x *= flare
            v.co.y *= flare
    barrel = add_sculpted_cyl("BlasterBarrel", (0, -0.34, 0.01), 0.055, 0.062, 0.34, 16, 6,
                              rot=(math.pi / 2, 0, 0), deform_fn=barrel_deform)
    finalize_mesh(barrel, (0.95, 0.72, 0.22))  # Warm gold brass
    barrel.data.materials.append(metal_mat)

    # Chunky coral-orange accent stripe collar
    collar = add_sculpted_cyl("BlasterCollar", (0, -0.20, 0.01), 0.072, 0.072, 0.08, 16, 3,
                              rot=(math.pi / 2, 0, 0))
    finalize_mesh(collar, (0.96, 0.44, 0.18))
    collar.data.materials.append(body_mat)

    # Handle grip underneath
    grip = add_sculpted_cyl("BlasterGrip", (0, 0.12, -0.14), 0.044, 0.052, 0.20, 12, 3,
                            rot=(-0.28, 0, 0))
    finalize_mesh(grip, (0.96, 0.44, 0.18))
    grip.data.materials.append(body_mat)

    # Clear berry hopper dome on top
    hopper = add_sculpted_sphere("BerryHopper", (0, -0.02, 0.155), (0.095, 0.11, 0.085), 16, 10)
    finalize_mesh(hopper, (0.85, 0.96, 1.0))
    hopper.data.materials.append(glass_mat)

    # Little berries visible inside hopper
    berry_offsets = [(-0.03, -0.04, 0.13), (0.032, -0.03, 0.135), (0.0, 0.02, 0.14),
                     (-0.025, 0.01, 0.17), (0.025, -0.01, 0.17)]
    for i, pos in enumerate(berry_offsets):
        b = add_sculpted_sphere(f"HopperBerry_{i}", pos, (0.028, 0.028, 0.034), 10, 8)
        finalize_mesh(b, (0.92, 0.14, 0.22))
        b.data.materials.append(berry_mat)

    export_glb("blaster.glb", ground=False)


# ==============================================================================
# 2. PINE TREE (tree_pine.glb)
# ==============================================================================
def build_pine_tree():
    reset_scene()
    bark_mat = make_bark_material("PineBark")
    leaf_mat = make_vcol_material("PineLeaves", roughness=0.78)

    # Flared trunk
    def trunk_deform(v, t, a):
        if t < 0.25:
            flare = 1.0 + (0.25 - t) * 2.2 * (0.7 + 0.3 * math.sin(a * 5))
            v.co.x *= flare
            v.co.y *= flare
    trunk = add_sculpted_cyl("Trunk", (0, 0, 1.6), 0.38, 0.16, 3.2, 12, 6, deform_fn=trunk_deform)
    finalize_mesh(trunk, (0.45, 0.28, 0.16))
    trunk.data.materials.append(bark_mat)

    # 4 tiered scalloped pine foliage cones
    tiers = [
        (2.4, 2.0, 0.35, 2.2, (0.14, 0.52, 0.22)),
        (3.8, 1.65, 0.25, 2.0, (0.18, 0.58, 0.25)),
        (5.1, 1.25, 0.15, 1.8, (0.22, 0.64, 0.28)),
        (6.2, 0.80, 0.02, 1.4, (0.28, 0.70, 0.30)),
    ]
    for idx, (z, rb, rt, h, col) in enumerate(tiers):
        def pine_deform(v, t, a):
            if t < 0.35:
                scallop = 1.0 + 0.14 * math.sin(a * 7 + idx)
                v.co.x *= scallop
                v.co.y *= scallop
                v.co.z -= 0.15 * (0.35 - t) * abs(math.sin(a * 3.5))
        tier = add_sculpted_cyl(f"Foliage_{idx}", (0, 0, z), rb, rt, h, 14, 4, deform_fn=pine_deform)
        finalize_mesh(tier, col, ao_dark=0.65, top_bright=1.18)
        tier.data.materials.append(leaf_mat)

    export_glb("tree_pine.glb", ground=True)


# ==============================================================================
# 3. OAK TREE (tree_oak.glb)
# ==============================================================================
def build_oak_tree():
    reset_scene()
    bark_mat = make_bark_material("OakBark")
    leaf_mat = make_vcol_material("OakLeaves", roughness=0.75)

    def trunk_deform(v, t, a):
        if t < 0.28:
            flare = 1.0 + (0.28 - t) * 2.4 * (0.75 + 0.25 * math.cos(a * 4))
            v.co.x *= flare
            v.co.y *= flare
        v.co.x += 0.12 * math.sin(t * math.pi)
    trunk = add_sculpted_cyl("OakTrunk", (0, 0, 1.7), 0.46, 0.28, 3.4, 12, 6, deform_fn=trunk_deform)
    finalize_mesh(trunk, (0.45, 0.28, 0.16))
    trunk.data.materials.append(bark_mat)

    # Billowy cartoon leaf canopy puffs
    puffs = [
        ((0.0, 0.0, 4.3), (1.75, 1.75, 1.35), (0.24, 0.64, 0.22)),
        ((1.15, 0.55, 3.7), (1.15, 1.15, 0.95), (0.28, 0.68, 0.24)),
        ((-1.1, 0.45, 3.85), (1.20, 1.15, 0.95), (0.20, 0.60, 0.20)),
        ((0.25, -1.15, 3.75), (1.15, 1.10, 0.92), (0.26, 0.66, 0.22)),
        ((-0.35, 1.15, 3.9), (1.10, 1.10, 0.90), (0.30, 0.72, 0.26)),
        ((0.0, 0.0, 5.25), (1.15, 1.15, 0.88), (0.34, 0.76, 0.28)),
    ]
    for i, (pos, sc, col) in enumerate(puffs):
        def puff_deform(v):
            wob = 1.0 + 0.07 * math.sin(v.co.x * 3.1 + i) * math.cos(v.co.y * 3.1)
            v.co.x *= wob
            v.co.y *= wob
        p = add_sculpted_sphere(f"Canopy_{i}", pos, sc, 14, 10, puff_deform)
        finalize_mesh(p, col, ao_dark=0.68, top_bright=1.18)
        p.data.materials.append(leaf_mat)

    export_glb("tree_oak.glb", ground=True)


# ==============================================================================
# 4. FALLEN LOG COVER (log_cover.glb)
# ==============================================================================
def build_log_cover():
    reset_scene()
    bark_mat = make_bark_material("LogBark")
    moss_mat = make_vcol_material("LogMoss", roughness=0.82)
    cap_mat = make_vcol_material("LogShroom", roughness=0.55)

    # Horizontal log along X axis (~4.2m long, 1.15m tall for waist/chest cover)
    def log_deform(v, t, a):
        bump = 1.0 + 0.06 * math.sin(a * 6 + t * 5)
        v.co.x *= bump
        v.co.y *= bump
    log = add_sculpted_cyl("FallenLog", (0, 0, 0.56), 0.58, 0.50, 4.2, 16, 8,
                           rot=(0, math.pi / 2, 0), deform_fn=log_deform)
    finalize_mesh(log, (0.48, 0.30, 0.18))
    log.data.materials.append(bark_mat)

    # Moss cushions along the top
    for i, (x, sx, sy) in enumerate([(-1.0, 0.75, 0.42), (0.35, 0.85, 0.46), (1.35, 0.55, 0.38)]):
        m = add_sculpted_sphere(f"Moss_{i}", (x, 0.05, 1.08), (sx, sy, 0.14), 12, 8)
        finalize_mesh(m, (0.28, 0.70, 0.24))
        m.data.materials.append(moss_mat)

    # Cute little decorative shelf mushrooms on the side
    for i, (x, y, z, r) in enumerate([(-0.6, 0.52, 0.62, 0.18), (-0.35, 0.55, 0.48, 0.13), (0.9, -0.52, 0.58, 0.16)]):
        s = add_sculpted_sphere(f"ShelfShroom_{i}", (x, y, z), (r, r * 0.85, r * 0.35), 10, 6)
        finalize_mesh(s, (0.96, 0.84, 0.56))
        s.data.materials.append(cap_mat)

    export_glb("log_cover.glb", ground=True)


# ==============================================================================
# 5. GLOWING BOUNCE MUSHROOM (bounce_mushroom.glb)
# ==============================================================================
def build_bounce_mushroom():
    reset_scene()
    stem_mat = make_vcol_material("ShroomStem", roughness=0.55)
    cap_mat = make_vcol_material("ShroomCap", roughness=0.35, emissive_hex=(0.95, 0.22, 0.32), emissive_strength=0.35)
    spot_mat = make_vcol_material("ShroomSpots", roughness=0.3, emissive_hex=(1.0, 0.96, 0.72), emissive_strength=1.45)

    # Chunky bulbous springy stem
    def stem_deform(v, t, a):
        bulge = 1.0 + 0.22 * math.sin(t * math.pi)
        v.co.x *= bulge
        v.co.y *= bulge
    stem = add_sculpted_cyl("Stem", (0, 0, 0.52), 0.52, 0.38, 1.04, 16, 6, deform_fn=stem_deform)
    finalize_mesh(stem, (0.98, 0.92, 0.78))
    stem.data.materials.append(stem_mat)

    # Wide bouncy dome cap
    def cap_deform(v):
        if v.co.z < 0:
            v.co.z *= 0.22
    cap = add_sculpted_sphere("Cap", (0, 0, 1.05), (1.38, 1.38, 0.68), 20, 12, cap_deform)
    finalize_mesh(cap, (0.95, 0.16, 0.28), ao_dark=0.75, top_bright=1.12)
    cap.data.materials.append(cap_mat)

    # Glowing cream spots around cap
    spot_coords = [
        (0.0, 0.0, 1.71, 0.26),
        (0.68, 0.35, 1.54, 0.22),
        (-0.62, 0.45, 1.53, 0.20),
        (0.25, -0.78, 1.50, 0.22),
        (-0.55, -0.58, 1.52, 0.19),
        (0.85, -0.25, 1.44, 0.18),
        (-0.88, -0.05, 1.44, 0.18),
    ]
    for i, (x, y, z, r) in enumerate(spot_coords):
        sp = add_sculpted_sphere(f"Spot_{i}", (x, y, z), (r, r, r * 0.42), 10, 6)
        finalize_mesh(sp, (1.0, 0.97, 0.80))
        sp.data.materials.append(spot_mat)

    export_glb("bounce_mushroom.glb", ground=True)


# ==============================================================================
# 6. BERRY BUSH (berry_bush.glb)
# ==============================================================================
def build_berry_bush():
    reset_scene()
    leaf_mat = make_vcol_material("BushLeaves", roughness=0.72)
    berry_mat = make_vcol_material("BushBerries", roughness=0.32, emissive_hex=(0.9, 0.15, 0.2), emissive_strength=0.18)

    # Lush rounded bush clumps
    clumps = [
        ((0.0, 0.0, 0.58), (0.95, 0.95, 0.65), (0.16, 0.58, 0.22)),
        ((0.55, 0.32, 0.46), (0.62, 0.62, 0.50), (0.20, 0.64, 0.24)),
        ((-0.55, 0.28, 0.48), (0.64, 0.60, 0.52), (0.14, 0.54, 0.20)),
        ((0.15, -0.58, 0.46), (0.65, 0.62, 0.50), (0.18, 0.62, 0.22)),
        ((-0.38, -0.45, 0.44), (0.58, 0.58, 0.46), (0.22, 0.66, 0.26)),
        ((0.0, 0.0, 0.92), (0.62, 0.62, 0.44), (0.24, 0.70, 0.26)),
    ]
    for i, (pos, sc, col) in enumerate(clumps):
        c = add_sculpted_sphere(f"BushClump_{i}", pos, sc, 12, 8)
        finalize_mesh(c, col, ao_dark=0.68, top_bright=1.18)
        c.data.materials.append(leaf_mat)

    # 12 plump berries sticking out all around the bush
    for i in range(12):
        a = 2 * math.pi * i / 12.0
        elev = 0.55 + 0.35 * (i % 3) * 0.5
        rad = 0.88 if (i % 3) == 0 else (0.76 if (i % 3) == 1 else 0.55)
        x = math.cos(a) * rad
        y = math.sin(a) * rad
        b = add_sculpted_sphere(f"Berry_{i}", (x, y, elev), (0.11, 0.11, 0.13), 10, 8)
        finalize_mesh(b, (0.98, 0.15, 0.24))
        b.data.materials.append(berry_mat)

    export_glb("berry_bush.glb", ground=True)


# ==============================================================================
# 7. STRAWBERRY AMMO PROJECTILE (berry_ammo.glb)
# ==============================================================================
def build_berry_ammo():
    reset_scene()
    berry_mat = make_vcol_material("AmmoBerry", roughness=0.32)
    leaf_mat = make_vcol_material("AmmoLeaf", roughness=0.65)

    # Plump heart-tapered strawberry
    def berry_deform(v):
        if v.co.z < 0:
            taper = max(0.25, 1.0 + v.co.z * 0.55)
            v.co.x *= taper
            v.co.y *= taper
    berry = add_sculpted_sphere("BerryBody", (0, 0, 0), (0.18, 0.18, 0.22), 14, 10, berry_deform)
    finalize_mesh(berry, (0.98, 0.16, 0.24))
    berry.data.materials.append(berry_mat)

    # Star calyx leaf crown on top
    for i in range(5):
        a = 2 * math.pi * i / 5.0
        lf = add_sculpted_sphere(f"Leaf_{i}", (math.cos(a) * 0.08, math.sin(a) * 0.08, 0.20),
                                 (0.09, 0.04, 0.025), 8, 6)
        lf.rotation_euler = (0, 0.25, a)
        finalize_mesh(lf, (0.20, 0.76, 0.24))
        lf.data.materials.append(leaf_mat)

    export_glb("berry_ammo.glb", ground=False)


# ==============================================================================
# 7B. MOSSY FOREST BOULDER (boulder.glb)
# ==============================================================================
def build_boulder():
    reset_scene()
    rock_mat = make_vcol_material("BoulderRock", roughness=0.86)
    moss_mat = make_vcol_material("BoulderMoss", roughness=0.82)

    def rock_deform(v):
        # Faceted organic granite boulder silhouette
        n1 = math.sin(v.co.x * 2.4 + v.co.y * 1.9) * 0.14
        n2 = math.cos(v.co.y * 2.7 - v.co.z * 2.2) * 0.11
        n3 = math.sin(v.co.z * 3.1 + v.co.x * 2.1) * 0.08
        f = 1.0 + n1 + n2 + n3
        v.co.x *= f
        v.co.y *= f
        if v.co.z < 0:
            v.co.z *= 0.62
        else:
            v.co.z *= f * 0.94

    rock = add_sculpted_sphere("BoulderMain", (0, 0, 0.95), (1.45, 1.25, 1.18), 16, 12, rock_deform)
    finalize_mesh(rock, (0.50, 0.52, 0.54), ao_dark=0.62, top_bright=1.14, smooth=False)
    rock.data.materials.append(rock_mat)

    # Secondary side rock shelf
    side = add_sculpted_sphere("BoulderSide", (0.95, 0.42, 0.48), (0.72, 0.68, 0.58), 12, 8, rock_deform)
    finalize_mesh(side, (0.46, 0.48, 0.50), ao_dark=0.60, top_bright=1.10, smooth=False)
    side.data.materials.append(rock_mat)

    # Moss cap draping over top
    moss = add_sculpted_sphere("BoulderMossCap", (-0.12, 0.06, 1.92), (0.96, 0.82, 0.22), 12, 8)
    finalize_mesh(moss, (0.28, 0.68, 0.24), ao_dark=0.72, top_bright=1.16)
    moss.data.materials.append(moss_mat)

    export_glb("boulder.glb", ground=True)


# ==============================================================================
# 7C. GLOWING FOREST POWER-UP CRYSTAL / POD (powerup.glb)
# ==============================================================================
def build_powerup():
    reset_scene()
    core_mat = make_vcol_material("PowerupCore", roughness=0.22, metalness=0.15,
                                  emissive_hex=(1.0, 0.85, 0.3), emissive_strength=0.65)
    ring_mat = make_vcol_material("PowerupRing", roughness=0.25, metalness=0.7,
                                  emissive_hex=(1.0, 0.95, 0.7), emissive_strength=0.35)

    # Faceted star-berry crystal core
    def crystal_deform(v):
        ang = math.atan2(v.co.y, v.co.x)
        rib = 1.0 + 0.16 * math.cos(ang * 6.0)
        taper = max(0.28, 1.0 - abs(v.co.z) * 0.55)
        v.co.x *= rib * taper
        v.co.y *= rib * taper

    core = add_sculpted_sphere("PowerupCore", (0, 0, 0.85), (0.44, 0.44, 0.56), 14, 10, crystal_deform)
    finalize_mesh(core, (1.0, 0.96, 0.88), ao_dark=0.82, top_bright=1.18, smooth=False)
    core.data.materials.append(core_mat)

    # Orbiting golden brass halo ring
    def halo_deform(v, t, a):
        v.co.x *= 1.0 + 0.04 * math.sin(a * 8)
        v.co.y *= 1.0 + 0.04 * math.sin(a * 8)

    halo = add_sculpted_cyl("PowerupHalo", (0, 0, 0.85), 0.68, 0.68, 0.07, 20, 2,
                            rot=(0.35, 0.25, 0), deform_fn=halo_deform)
    # Hollow-ish stylized ring band
    finalize_mesh(halo, (1.0, 0.86, 0.34), ao_dark=0.85, top_bright=1.15)
    halo.data.materials.append(ring_mat)

    # Leaf crown on top
    for i in range(4):
        a = i * math.pi * 0.5 + 0.4
        lf = add_sculpted_sphere(f"CrownLeaf_{i}", (math.cos(a) * 0.22, math.sin(a) * 0.22, 1.38),
                                 (0.18, 0.08, 0.05), 8, 6)
        lf.rotation_euler = (0, 0.35, a)
        finalize_mesh(lf, (0.35, 0.88, 0.38))
        lf.data.materials.append(ring_mat)

    export_glb("powerup.glb", ground=True)


# ==============================================================================
# 8. SCULPTED SEMI-REALISTIC CARTOONY ANIMAL ARCHETYPES (5 distinct .glb rigs!)
#    Named parts: Body, Neck, Head, Snout, Nose, Tail, EarL, EarR,
#                 LegFL, LegFR, LegBL, LegBR (or WingL, WingR)
#    Note: Blender -Y becomes Three.js +Z (forward)!
#    So animals face -Y in Blender -> +Z in Three.js!
# ==============================================================================
def build_animal_archetype(filename, spec):
    reset_scene()
    fur_mat = make_vcol_material("AnimalFur", roughness=0.66)
    belly_mat = make_vcol_material("AnimalBelly", roughness=0.72)
    accent_mat = make_vcol_material("AnimalAccent", roughness=0.52)

    body_sc = spec["body_scale"]
    body_z = spec["body_z"]
    is_biped = spec.get("biped", False)

    # 1. Sculpted organic torso (broader chest, tapered waist, rounded haunches)
    def torso_deform(v):
        # y < 0 is front (chest), y > 0 is rear (haunches)
        ny = v.co.y / max(0.01, body_sc[1])
        chest = 1.0 + 0.14 * max(0.0, -ny)
        haunch = 1.0 + 0.10 * max(0.0, ny)
        waist = 1.0 - 0.08 * math.exp(-ny * ny * 5.0)
        v.co.x *= chest * haunch * waist
        if v.co.z < 0:
            v.co.z *= 0.88
        # Slight spine ridge
        if v.co.z > body_sc[2] * 0.4:
            v.co.x *= 0.90

    body = add_sculpted_sphere("Body", (0, 0, body_z), body_sc, 20, 14, torso_deform)
    finalize_mesh(body, (0.94, 0.94, 0.94), ao_dark=0.72, top_bright=1.10)
    body.data.materials.append(fur_mat)

    # 2. Soft sculpted chest & belly patch
    belly = add_sculpted_sphere("Belly", (0, -body_sc[1] * 0.22, body_z - body_sc[2] * 0.16),
                                (body_sc[0] * 0.78, body_sc[1] * 0.80, body_sc[2] * 0.74), 14, 10)
    finalize_mesh(belly, (1.0, 0.98, 0.94), ao_dark=0.84, top_bright=1.06)
    belly.data.materials.append(belly_mat)

    # 3. Sculpted neck bridging chest to head
    head_pos = spec["head_pos"]
    head_sc = spec["head_scale"]
    neck_pos = (0, head_pos[1] * 0.58, (body_z + head_pos[2]) * 0.5 + 0.02)
    neck_r = min(head_sc[0], body_sc[0]) * 0.62
    neck_h = max(0.20, math.hypot(head_pos[1] * 0.45, head_pos[2] - body_z) * 0.85)
    neck = add_sculpted_cyl("Neck", neck_pos, neck_r * 1.15, neck_r * 0.88, neck_h, 14, 4,
                            rot=(0.45 if not is_biped else 0.12, 0, 0))
    finalize_mesh(neck, (0.92, 0.92, 0.92), ao_dark=0.74, top_bright=1.06)
    neck.data.materials.append(fur_mat)

    # 4. Sculpted Head (with cheek fullness, tapered brow & cranium)
    def head_deform(v):
        ny = v.co.y / max(0.01, head_sc[1])
        nz = v.co.z / max(0.01, head_sc[2])
        # Fuller cheeks on lower-front sides
        if nz < 0.1 and ny < 0.2:
            v.co.x *= 1.12
        # Slightly narrower crown
        if nz > 0.35:
            v.co.x *= 0.90
            v.co.y *= 0.94

    head = add_sculpted_sphere("Head", head_pos, head_sc, 18, 14, head_deform)
    finalize_mesh(head, (0.96, 0.96, 0.96), ao_dark=0.76, top_bright=1.08)
    head.data.materials.append(fur_mat)

    # 5. Sculpted Snout / Beak with tapered bridge
    snout_sc = spec["snout_scale"]
    snout_pos = (head_pos[0], head_pos[1] - head_sc[1] * 0.82, head_pos[2] - head_sc[2] * 0.14)
    def snout_deform(v):
        # Taper towards the tip (-Y)
        if v.co.y < 0:
            t = min(1.0, abs(v.co.y) / max(0.01, snout_sc[1]))
            taper = 1.0 - t * (0.48 if is_biped else 0.28)
            v.co.x *= taper
            v.co.z *= taper
    snout = add_sculpted_sphere("Snout", snout_pos, snout_sc, 14, 10, snout_deform)
    finalize_mesh(snout, (0.98, 0.95, 0.90), ao_dark=0.80, top_bright=1.08)
    snout.data.materials.append(belly_mat if not is_biped else accent_mat)

    # 6. Nose tip (glossy dark button nose for mammals)
    if not is_biped:
        nose = add_sculpted_sphere(
            "Nose",
            (snout_pos[0], snout_pos[1] - snout_sc[1] * 0.88, snout_pos[2] + snout_sc[2] * 0.22),
            (snout_sc[0] * 0.44, snout_sc[1] * 0.34, snout_sc[2] * 0.36),
            12, 8
        )
        finalize_mesh(nose, (0.16, 0.12, 0.12))
        nose.data.materials.append(accent_mat)

    # 7. Articulated Ears (pointed or rounded with concave front hollow)
    ear_sc = spec["ear_scale"]
    ear_x = head_sc[0] * spec.get("ear_x_mult", 0.60)
    ear_z = head_pos[2] + head_sc[2] * spec.get("ear_z_mult", 0.80)
    ear_y = head_pos[1] + head_sc[1] * 0.08
    ear_pointed = spec.get("ear_pointed", False)
    for side, sgn in [("EarL", -1), ("EarR", 1)]:
        def ear_deform(v):
            if ear_pointed and v.co.z > 0:
                t = min(1.0, v.co.z / max(0.01, ear_sc[2]))
                v.co.x *= max(0.18, 1.0 - t * 0.72)
                v.co.y *= max(0.30, 1.0 - t * 0.55)
            # Subtle inner-ear scoop on front (-Y)
            if v.co.y < 0:
                v.co.y *= 0.65
        ear = add_sculpted_sphere(side, (sgn * ear_x, ear_y, ear_z), ear_sc, 12, 10, ear_deform)
        ear.rotation_euler = (-0.12, sgn * spec.get("ear_tilt", 0.24), 0)
        finalize_mesh(ear, (0.94, 0.90, 0.90), ao_dark=0.72, top_bright=1.10)
        ear.data.materials.append(fur_mat)

    # 8. Sculpted Tail (tapered or bushy, curved gently upward)
    tail_sc = spec["tail_scale"]
    tail_pos = (0, body_sc[1] * 0.84 + tail_sc[1] * 0.42, body_z + spec.get("tail_z_off", 0.10))
    def tail_deform(v):
        ny = v.co.y / max(0.01, tail_sc[1])
        # Taper tip and gentle upward curve
        if ny > 0.2:
            t = min(1.0, (ny - 0.2) / 0.8)
            v.co.x *= max(0.35, 1.0 - t * 0.52)
            v.co.z *= max(0.35, 1.0 - t * 0.45)
        v.co.z += ny * ny * tail_sc[2] * 0.35
    tail = add_sculpted_sphere("Tail", tail_pos, tail_sc, 14, 10, tail_deform)
    tail.rotation_euler = (spec.get("tail_pitch", 0.45), 0, 0)
    finalize_mesh(tail, (0.95, 0.93, 0.92), ao_dark=0.72, top_bright=1.12)
    tail.data.materials.append(fur_mat)

    # 9. Sculpted Limbs with upper thigh/shoulder taper + distinct paws/feet
    leg_h = spec["leg_h"]
    leg_r = spec["leg_r"]
    leg_x = body_sc[0] * 0.58
    leg_y = body_sc[1] * 0.52
    if is_biped:
        for name, sgn in [("LegFL", -1), ("LegFR", 1)]:
            def bird_leg_deform(v, t, a):
                if t < 0.2:
                    # Webbed/clawed foot pad extending forward (-Y)
                    if v.co.y < 0:
                        v.co.y *= 2.4
                    v.co.x *= 1.45
            leg = add_sculpted_cyl(name, (sgn * leg_x * 0.78, 0, leg_h * 0.5),
                                   leg_r * 1.1, leg_r * 1.25, leg_h, 12, 5, deform_fn=bird_leg_deform)
            finalize_mesh(leg, (0.94, 0.72, 0.24))
            leg.data.materials.append(accent_mat)
        for name, sgn in [("WingL", -1), ("WingR", 1)]:
            def wing_deform(v):
                if v.co.y > 0:
                    v.co.z *= 0.72
            wing = add_sculpted_sphere(name, (sgn * (body_sc[0] * 0.94), 0.04, body_z + 0.02),
                                       (0.15, body_sc[1] * 0.78, body_sc[2] * 0.68), 12, 10, wing_deform)
            wing.rotation_euler = (-0.15, sgn * 0.22, 0)
            finalize_mesh(wing, (0.88, 0.88, 0.88), ao_dark=0.70, top_bright=1.10)
            wing.data.materials.append(fur_mat)
    else:
        for name, sx, sy in [("LegFL", -1, -1), ("LegFR", 1, -1), ("LegBL", -1, 1), ("LegBR", 1, 1)]:
            is_back = sy > 0
            def quad_leg_deform(v, t, a):
                # Wider muscular haunch/shoulder at top (t > 0.65)
                if t > 0.62:
                    bulge = 1.0 + (t - 0.62) * (1.25 if is_back else 0.85)
                    v.co.x *= bulge
                    v.co.y *= bulge * 1.15
                # Slight paw pad forward (-Y) at bottom (t < 0.22)
                if t < 0.22:
                    if v.co.y < 0:
                        v.co.y *= 1.55
                    v.co.x *= 1.18
            leg = add_sculpted_cyl(name, (sx * leg_x, sy * leg_y, leg_h * 0.5),
                                   leg_r * 0.95, leg_r * 1.25, leg_h, 12, 6, deform_fn=quad_leg_deform)
            finalize_mesh(leg, (0.88, 0.88, 0.88), ao_dark=0.70, top_bright=1.06)
            leg.data.materials.append(fur_mat)

    export_glb(filename, ground=True)



# ==============================================================================
# 9. DEDICATED SCULPTED MOOSE ARCHETYPE (animal_moose.glb)
#    Unmistakable moose silhouette:
#    - Tall humped shoulders sloping down toward the rump
#    - Long, slender-yet-sturdy legs with dark cloven hooves
#    - Long, broad, overhanging bulbous snout/muzzle
#    - Distinct hanging throat dewlap ("bell")
#    - Large leaf-shaped ears angled outward behind the antlers
#    - Wide, flat, cupped palmate antlers with forward & upward tines
#    Note: -Y is forward in Blender -> +Z forward in Three.js!
# ==============================================================================
def _add_branch_tube(bm, points, radii, segs=10):
    """Add a smooth tapered curved tube along 3D points into an existing bmesh."""
    rings = []
    n = len(points)
    for idx, (pt, rad) in enumerate(zip(points, radii)):
        p = Vector(pt)
        if idx == 0:
            tangent = (Vector(points[1]) - p).normalized()
        elif idx == n - 1:
            tangent = (p - Vector(points[idx - 1])).normalized()
        else:
            tangent = (Vector(points[idx + 1]) - Vector(points[idx - 1])).normalized()

        ref = Vector((0, 0, 1)) if abs(tangent.z) < 0.92 else Vector((1, 0, 0))
        side = tangent.cross(ref).normalized()
        up = side.cross(tangent).normalized()

        ring = []
        for s in range(segs):
            a = 2.0 * math.pi * s / segs
            offset = (side * math.cos(a) + up * math.sin(a)) * rad
            ring.append(bm.verts.new(p + offset))
        rings.append(ring)

    for j in range(len(rings) - 1):
        for s in range(segs):
            ns = (s + 1) % segs
            bm.faces.new((rings[j][s], rings[j][ns], rings[j + 1][ns], rings[j + 1][s]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])


def _build_moose_antler(name: str, sgn: int, origin):
    """Sculpt a wide, cupped palmate moose antler with brow & crown tines."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()

    # 1. Main antler pedicle + beam sweeping outward, slightly back, then fanning up
    beam_pts = [
        (0.0, 0.0, 0.0),
        (sgn * 0.14, 0.01, 0.07),
        (sgn * 0.30, 0.04, 0.15),
        (sgn * 0.44, 0.05, 0.24),
    ]
    beam_rads = [0.058, 0.052, 0.056, 0.068]
    _add_branch_tube(bm, beam_pts, beam_rads, segs=10)

    # 2. Broad, flat, cupped palmate paddle (sculpted grid slab)
    # Local coordinates: u along width (outward), v along front-to-back chord
    u_steps = 8
    v_steps = 6
    top_grid = []
    bot_grid = []
    for iu in range(u_steps + 1):
        u = iu / u_steps  # 0 (inner near beam) -> 1 (outer tip of paddle)
        row_t = []
        row_b = []
        # Paddle widens rapidly then curves gently upward
        chord = 0.22 + 0.34 * math.sin(u * math.pi * 0.85) + 0.10 * u
        thickness = 0.046 * (1.0 - 0.35 * u)
        for iv in range(v_steps + 1):
            v = (iv / v_steps) - 0.5  # -0.5 (front) .. +0.5 (back)
            # Round off corners of the palm
            edge_round = math.sqrt(max(0.15, 1.0 - (2.0 * v) ** 2 * 0.55))
            x = sgn * (0.28 + u * 0.58 * edge_round)
            y = 0.04 + v * chord - 0.08 * math.sin(u * math.pi)  # cupped forward
            # Upward dish curl toward outer & rear edges
            z_mid = 0.16 + u * 0.30 + (u * u) * 0.10 + (v * v) * 0.10 + v * 0.08
            # Normal-ish thickness offset
            t_off = thickness * (0.65 + 0.35 * math.cos(v * math.pi))
            row_t.append(bm.verts.new((x, y, z_mid + t_off)))
            row_b.append(bm.verts.new((x, y, z_mid - t_off)))
        top_grid.append(row_t)
        bot_grid.append(row_b)

    # Top and bottom faces of the palmate paddle
    for iu in range(u_steps):
        for iv in range(v_steps):
            if sgn > 0:
                bm.faces.new((top_grid[iu][iv], top_grid[iu + 1][iv], top_grid[iu + 1][iv + 1], top_grid[iu][iv + 1]))
                bm.faces.new((bot_grid[iu][iv], bot_grid[iu][iv + 1], bot_grid[iu + 1][iv + 1], bot_grid[iu + 1][iv]))
            else:
                bm.faces.new((top_grid[iu][iv], top_grid[iu][iv + 1], top_grid[iu + 1][iv + 1], top_grid[iu + 1][iv]))
                bm.faces.new((bot_grid[iu][iv], bot_grid[iu + 1][iv], bot_grid[iu + 1][iv + 1], bot_grid[iu][iv + 1]))

    # Stitch perimeter edges of the palmate paddle
    for iu in range(u_steps):
        bm.faces.new((top_grid[iu][0], bot_grid[iu][0], bot_grid[iu + 1][0], top_grid[iu + 1][0]))
        bm.faces.new((top_grid[iu][v_steps], top_grid[iu + 1][v_steps], bot_grid[iu + 1][v_steps], bot_grid[iu][v_steps]))
    for iv in range(v_steps):
        bm.faces.new((top_grid[0][iv], top_grid[0][iv + 1], bot_grid[0][iv + 1], bot_grid[0][iv]))
        bm.faces.new((top_grid[u_steps][iv], bot_grid[u_steps][iv], bot_grid[u_steps][iv + 1], top_grid[u_steps][iv + 1]))

    # 3. Sculpted forward-pointing brow tines + upward/outward crown tines along the palm edge!
    tine_specs = [
        # Forward-curving brow tines (characteristic of moose!)
        [(sgn * 0.34, -0.06, 0.21), (sgn * 0.42, -0.22, 0.29), (sgn * 0.46, -0.34, 0.40)],
        [(sgn * 0.48, -0.14, 0.26), (sgn * 0.58, -0.28, 0.38), (sgn * 0.62, -0.36, 0.52)],
        # Outer palm crown tines sweeping outward and up
        [(sgn * 0.68, -0.12, 0.36), (sgn * 0.84, -0.18, 0.52), (sgn * 0.90, -0.16, 0.70)],
        [(sgn * 0.78, -0.01, 0.44), (sgn * 0.95, -0.02, 0.62), (sgn * 1.00, 0.02, 0.82)],
        [(sgn * 0.76, 0.12, 0.48), (sgn * 0.90, 0.16, 0.66), (sgn * 0.92, 0.20, 0.84)],
        [(sgn * 0.62, 0.21, 0.44), (sgn * 0.72, 0.28, 0.60), (sgn * 0.72, 0.32, 0.74)],
    ]
    for pts in tine_specs:
        _add_branch_tube(bm, pts, [0.044, 0.030, 0.010], segs=8)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj.location = origin
    return obj


def build_moose_archetype():
    reset_scene()
    fur_mat = make_vcol_material("AnimalFur", roughness=0.68)
    belly_mat = make_vcol_material("AnimalBelly", roughness=0.72)
    accent_mat = make_vcol_material("AnimalAccent", roughness=0.58)

    # 1. Tall, humped-shoulder Moose Torso (deep chest, prominent shoulder hump, sloped rump!)
    body_sc = (0.46, 0.82, 0.44)
    body_z = 1.24

    def moose_torso_deform(v):
        ny = v.co.y / body_sc[1]  # -1 = front chest, +1 = rear rump
        nz = v.co.z / body_sc[2]
        # Prominent tall shoulder hump over front legs (around ny = -0.45)
        hump = math.exp(-((ny + 0.42) ** 2) / 0.22)
        if nz > 0.0:
            v.co.z += hump * 0.26 * (nz ** 0.7)
            # Slope back down toward the rump (+Y)
            if ny > -0.1:
                v.co.z -= (ny + 0.1) * 0.14 * nz
        # Deeper barrel chest in front, leaner tucked flank in back
        if ny < 0.0:
            v.co.x *= 1.0 + 0.10 * (-ny)
            if nz < 0.0:
                v.co.z -= 0.08 * (-ny) * (-nz)
        else:
            v.co.x *= 1.0 - 0.10 * ny
            if nz < 0.0:
                v.co.z += 0.10 * ny * (-nz)
        # Slight ridge along spine
        if nz > 0.45:
            v.co.x *= 0.84

    body = add_sculpted_sphere("Body", (0, 0, body_z), body_sc, 22, 16, moose_torso_deform)
    finalize_mesh(body, (0.94, 0.94, 0.94), ao_dark=0.70, top_bright=1.10)
    body.data.materials.append(fur_mat)

    # 2. Chest / Underbelly patch
    belly = add_sculpted_sphere("Belly", (0, -0.14, body_z - 0.14), (0.34, 0.62, 0.30), 14, 10)
    finalize_mesh(belly, (1.0, 0.96, 0.90), ao_dark=0.80, top_bright=1.04)
    belly.data.materials.append(belly_mat)

    # 3. Muscular forward-reaching Neck bridging humped shoulders to head
    def neck_deform(v, t, a):
        # Slightly compressed side-to-side, deeper vertically like a real moose neck
        v.co.x *= 0.84
        v.co.y *= 1.14
    neck = add_sculpted_cyl("Neck", (0, -0.76, 1.44), 0.28, 0.20, 0.56, 14, 5,
                            rot=(1.02, 0, 0), deform_fn=neck_deform)
    finalize_mesh(neck, (0.92, 0.92, 0.92), ao_dark=0.70, top_bright=1.06)
    neck.data.materials.append(fur_mat)

    # 4. Elongated Moose Head (narrower brow, longer skull — NOT a round bear head!)
    head_pos = (0.0, -1.08, 1.56)
    head_sc = (0.26, 0.34, 0.27)

    def moose_head_deform(v):
        ny = v.co.y / head_sc[1]
        nz = v.co.z / head_sc[2]
        # Taper crown gently toward the forehead/antler ridge
        if nz > 0.25:
            v.co.x *= 0.90
        # Slight jaw fullness below
        if nz < -0.15 and ny > -0.2:
            v.co.x *= 1.08

    head = add_sculpted_sphere("Head", head_pos, head_sc, 18, 14, moose_head_deform)
    finalize_mesh(head, (0.96, 0.96, 0.96), ao_dark=0.74, top_bright=1.08)
    head.data.materials.append(fur_mat)

    # 5. Long, Broad, Overhanging Bulbous Moose Snout / Muzzle!
    snout_pos = (0.0, -1.48, 1.45)
    snout_sc = (0.21, 0.38, 0.20)

    def moose_snout_deform(v):
        ny = v.co.y / snout_sc[1]  # -1 = front tip, +1 = bridge near eyes
        nz = v.co.z / snout_sc[2]
        # Roman-nose arch along the bridge, then broad bulbous overhanging upper lip at the front!
        if ny < 0.0:
            t = min(1.0, -ny)
            # Broaden slightly toward the bulbous nose tip
            v.co.x *= 1.0 + 0.16 * math.sin(t * math.pi * 0.85)
            # Classic moose overhanging drooping upper lip
            v.co.z -= (t ** 1.6) * 0.11
            if nz < 0.0:
                v.co.z -= (t ** 1.4) * 0.06 * (-nz)
        else:
            # Slightly narrower bridge where snout meets the eyes
            v.co.x *= 1.0 - 0.14 * ny
            v.co.z += 0.05 * ny

    snout = add_sculpted_sphere("Snout", snout_pos, snout_sc, 18, 12, moose_snout_deform)
    finalize_mesh(snout, (0.98, 0.94, 0.88), ao_dark=0.76, top_bright=1.06)
    snout.data.materials.append(belly_mat)

    # 6. Broad Dark Muzzle Pad / Nostrils at the overhanging tip
    nose = add_sculpted_sphere("Nose", (0.0, -1.80, 1.35), (0.16, 0.08, 0.10), 12, 8)
    finalize_mesh(nose, (0.18, 0.14, 0.14), ao_dark=0.65, top_bright=1.0)
    nose.data.materials.append(fur_mat)

    # 7. Distinct Hanging Dewlap ("Bell") under the throat / chin!
    def dewlap_deform(v):
        nz = v.co.z / 0.25  # -1 = hanging bottom tip, +1 = throat attachment
        # Teardrop/bell silhouette: narrower at top, softly rounded & fuller near bottom
        if nz < 0.0:
            v.co.x *= 0.85 + 0.28 * (-nz)
            v.co.y *= 1.0 + 0.22 * (-nz)
        else:
            v.co.x *= 0.85
    dewlap = add_sculpted_sphere("Dewlap", (0.0, -0.96, 1.18), (0.085, 0.125, 0.25), 14, 10, dewlap_deform)
    dewlap.rotation_euler = (-0.18, 0.0, 0.0)
    finalize_mesh(dewlap, (0.86, 0.84, 0.82), ao_dark=0.62, top_bright=1.02)
    dewlap.data.materials.append(fur_mat)

    # 8. Large Leaf-Shaped Moose Ears positioned behind/below the antlers
    for side, sgn in [("EarL", -1), ("EarR", 1)]:
        def moose_ear_deform(v):
            nz = v.co.z / 0.22
            if nz > 0.0:
                t = min(1.0, nz)
                v.co.x *= max(0.22, 1.0 - t * 0.72)
                v.co.y *= max(0.32, 1.0 - t * 0.50)
            if v.co.y < 0.0:
                v.co.y *= 0.55
        ear = add_sculpted_sphere(side, (sgn * 0.26, -0.93, 1.69), (0.095, 0.065, 0.22), 12, 10, moose_ear_deform)
        ear.rotation_euler = (0.22, sgn * 0.72, -sgn * 0.20)
        finalize_mesh(ear, (0.94, 0.90, 0.88), ao_dark=0.70, top_bright=1.10)
        ear.data.materials.append(fur_mat)

    # 9. Wide Sculpted Palmate Antlers (with flat cupped paddles + brow & crown tines!)
    for side, sgn in [("AntlerL", -1), ("AntlerR", 1)]:
        antler = _build_moose_antler(side, sgn, (sgn * 0.12, -1.04, 1.76))
        finalize_mesh(antler, (1.0, 0.98, 0.94), ao_dark=0.76, top_bright=1.12)
        antler.data.materials.append(accent_mat)

    # 10. Short Stubby Moose Tail
    tail = add_sculpted_sphere("Tail", (0.0, 0.82, 1.20), (0.09, 0.14, 0.09), 10, 8)
    tail.rotation_euler = (-0.45, 0, 0)
    finalize_mesh(tail, (0.90, 0.90, 0.90), ao_dark=0.70, top_bright=1.08)
    tail.data.materials.append(fur_mat)

    # 11. Long, Tall Moose Legs with muscular upper shoulders/thighs, slender shanks, and hooves!
    leg_h = 1.04
    leg_r = 0.082
    leg_x = 0.30
    leg_y_front = -0.48
    leg_y_back = 0.50
    for name, sx, sy in [("LegFL", -1, leg_y_front), ("LegFR", 1, leg_y_front),
                         ("LegBL", -1, leg_y_back), ("LegBR", 1, leg_y_back)]:
        is_back = sy > 0

        def moose_leg_deform(v, t, a):
            # Muscular upper shoulder / haunch (t > 0.65)
            if t > 0.65:
                bulge = 1.0 + (t - 0.65) * (1.75 if is_back else 1.45)
                v.co.x *= bulge
                v.co.y *= bulge * 1.18
            # Slight knee/hock joint bump around t = 0.42
            knee = math.exp(-((t - 0.42) ** 2) / 0.008)
            v.co.x *= 1.0 + 0.14 * knee
            v.co.y *= 1.0 + 0.18 * knee
            # Slight backward angle on hind hock
            if is_back:
                v.co.y += math.sin(t * math.pi) * 0.06
            # Flared cloven hoof at bottom (t < 0.14)
            if t < 0.14:
                hoof = 1.0 + (0.14 - t) * 2.2
                v.co.x *= hoof
                if v.co.y < 0:
                    v.co.y *= hoof * 1.35

        leg = add_sculpted_cyl(name, (sx * leg_x, sy, leg_h * 0.5),
                               leg_r * 0.88, leg_r * 1.15, leg_h, 12, 8, deform_fn=moose_leg_deform)
        finalize_mesh(leg, (0.88, 0.86, 0.84), ao_dark=0.52, top_bright=1.06)
        leg.data.materials.append(fur_mat)

    export_glb("animal_moose.glb", ground=True)


if __name__ == "__main__":
    import sys
    only_moose = "--only-moose" in sys.argv
    if only_moose:
        build_moose_archetype()
        sys.exit(0)
    build_blaster()
    build_pine_tree()
    build_oak_tree()
    build_log_cover()
    build_bounce_mushroom()
    build_berry_bush()
    build_berry_ammo()
    build_boulder()
    build_powerup()

    # 6 richly sculpted animal archetypes covering all 20 forest animals
    build_animal_archetype("animal_fox.glb", {
        "body_scale": (0.40, 0.68, 0.38), "body_z": 0.66,
        "head_pos": (0, -0.62, 1.00), "head_scale": (0.35, 0.38, 0.33),
        "snout_scale": (0.16, 0.26, 0.13),
        "ear_scale": (0.12, 0.07, 0.28), "ear_tilt": 0.24, "ear_pointed": True,
        "tail_scale": (0.22, 0.50, 0.22), "tail_pitch": 0.38, "tail_z_off": 0.16,
        "leg_h": 0.56, "leg_r": 0.092,
    })
    build_animal_archetype("animal_bunny.glb", {
        "body_scale": (0.38, 0.48, 0.42), "body_z": 0.54,
        "head_pos": (0, -0.36, 0.94), "head_scale": (0.34, 0.34, 0.33),
        "snout_scale": (0.14, 0.13, 0.11),
        "ear_scale": (0.11, 0.065, 0.42), "ear_tilt": 0.16, "ear_z_mult": 0.96, "ear_pointed": True,
        "tail_scale": (0.19, 0.19, 0.19), "tail_pitch": 0.0, "tail_z_off": -0.04,
        "leg_h": 0.38, "leg_r": 0.098,
    })
    build_animal_archetype("animal_bear.glb", {
        "body_scale": (0.58, 0.72, 0.54), "body_z": 0.80,
        "head_pos": (0, -0.60, 1.22), "head_scale": (0.44, 0.44, 0.42),
        "snout_scale": (0.22, 0.23, 0.18),
        "ear_scale": (0.14, 0.08, 0.14), "ear_tilt": 0.36, "ear_z_mult": 0.82, "ear_pointed": False,
        "tail_scale": (0.15, 0.15, 0.15), "tail_pitch": 0.0, "tail_z_off": 0.0,
        "leg_h": 0.60, "leg_r": 0.145,
    })
    build_animal_archetype("animal_bird.glb", {
        "body_scale": (0.42, 0.48, 0.50), "body_z": 0.74,
        "head_pos": (0, -0.24, 1.22), "head_scale": (0.33, 0.33, 0.32),
        "snout_scale": (0.12, 0.26, 0.11),
        "ear_scale": (0.09, 0.06, 0.16), "ear_tilt": 0.42, "ear_z_mult": 0.76, "ear_pointed": True,
        "tail_scale": (0.26, 0.34, 0.10), "tail_pitch": 0.52, "tail_z_off": -0.08,
        "leg_h": 0.46, "leg_r": 0.068, "biped": True,
    })
    build_animal_archetype("animal_frog.glb", {
        "body_scale": (0.46, 0.52, 0.34), "body_z": 0.42,
        "head_pos": (0, -0.28, 0.66), "head_scale": (0.40, 0.36, 0.28),
        "snout_scale": (0.22, 0.15, 0.10),
        "ear_scale": (0.14, 0.14, 0.14), "ear_tilt": 0.08, "ear_z_mult": 0.84, "ear_x_mult": 0.58,
        "tail_scale": (0.08, 0.08, 0.08), "tail_pitch": 0.0, "tail_z_off": -0.1,
        "leg_h": 0.32, "leg_r": 0.11,
    })
    build_moose_archetype()
