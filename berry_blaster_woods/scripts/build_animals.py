#!/usr/bin/env python3
"""Build dedicated sculpted UV-unwrapped .glb models for all 19 remaining forest animals in Berry Blaster Woods."""
import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector

OUT_DIR = "/workspace/assets/models"
os.makedirs(OUT_DIR, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_vcol_material(name: str, roughness: float = 0.66, metalness: float = 0.0):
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
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_animal_mats():
    return (
        make_vcol_material("AnimalFur", roughness=0.66),
        make_vcol_material("AnimalBelly", roughness=0.72),
        make_vcol_material("AnimalAccent", roughness=0.54),
    )


def finalize_mesh(obj, base_rgb, ao_dark=0.72, top_bright=1.10, smooth=True, color_fn=None):
    """Apply rotation/scale, add box-projected UVs, bake vertical AO + optional per-vertex color_fn into Col."""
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
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            v = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (v.x * 0.5 + 0.5, v.y * 0.5 + 0.5)
            elif ax >= ay:
                loop[uv_layer].uv = (v.y * 0.5 + 0.5, v.z * 0.5 + 0.5)
            else:
                loop[uv_layer].uv = (v.x * 0.5 + 0.5, v.z * 0.5 + 0.5)
            h = (v.z - z_min) / z_span
            shade = ao_dark + (top_bright - ao_dark) * (0.65 * h + 0.35 * (n.z * 0.5 + 0.5))
            rgb = color_fn(loop.vert, n) if color_fn else base_rgb
            loop[col_layer] = (
                min(1.0, max(0.0, rgb[0] * shade)),
                min(1.0, max(0.0, rgb[1] * shade)),
                min(1.0, max(0.0, rgb[2] * shade)),
                1.0,
            )

    bm.to_mesh(mesh)
    bm.free()
    obj.select_set(False)


def ground_scene_to_zero():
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


def export_glb(filename: str):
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


def add_sphere(name, loc, scale, segs=16, rings=12, rot=(0, 0, 0), deform_fn=None):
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
    obj.rotation_euler = rot
    return obj


def add_cyl(name, loc, r_bot, r_top, height, segs=12, rings=5, rot=(0, 0, 0), deform_fn=None):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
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


def add_tube_to_bm(bm, points, radii, segs=10):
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
            if isinstance(rad, (tuple, list)):
                offset = side * (math.cos(a) * rad[0]) + up * (math.sin(a) * rad[1])
            else:
                offset = (side * math.cos(a) + up * math.sin(a)) * rad
            ring.append(bm.verts.new(p + offset))
        rings.append(ring)
    for j in range(len(rings) - 1):
        for s in range(segs):
            ns = (s + 1) % segs
            bm.faces.new((rings[j][s], rings[j][ns], rings[j + 1][ns], rings[j + 1][s]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])


def make_tube_obj(name, origin, points, radii, segs=10):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    add_tube_to_bm(bm, points, radii, segs=segs)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj.location = origin
    return obj


def add_quad_legs(fur_mat, accent_mat, leg_x, leg_yf, leg_yb, leg_h, leg_r,
                  sock_ratio=0.0, hoof=False, paw_fwd=1.5, haunch_mult=1.35):
    for name, sx, sy in [("LegFL", -1, leg_yf), ("LegFR", 1, leg_yf),
                         ("LegBL", -1, leg_yb), ("LegBR", 1, leg_yb)]:
        is_back = sy > 0

        def leg_def(v, t, a):
            if t > 0.60:
                b = 1.0 + (t - 0.60) * (haunch_mult if is_back else haunch_mult * 0.72)
                v.co.x *= b
                v.co.y *= b * 1.15
            if is_back:
                v.co.y += math.sin(t * math.pi) * 0.045
            if hoof and t < 0.16:
                hf = 1.0 + (0.16 - t) * 2.0
                v.co.x *= hf
                if v.co.y < 0:
                    v.co.y *= hf * 1.3
            elif not hoof and t < 0.22:
                if v.co.y < 0:
                    v.co.y *= paw_fwd
                v.co.x *= 1.18

        leg = add_cyl(name, (sx * leg_x, sy, leg_h * 0.5),
                      leg_r * 0.88, leg_r * 1.15, leg_h, 12, 7, deform_fn=leg_def)

        if sock_ratio > 0:
            def sock_col(v, n, sr=sock_ratio, lh=leg_h):
                t = (v.co.z + lh * 0.5) / max(0.01, lh)
                return (0.28, 0.24, 0.22) if t < sr else (0.90, 0.90, 0.90)
            finalize_mesh(leg, (0.90, 0.90, 0.90), ao_dark=0.68, top_bright=1.06, color_fn=sock_col)
        else:
            finalize_mesh(leg, (0.88, 0.88, 0.88), ao_dark=0.64, top_bright=1.06)
        leg.data.materials.append(fur_mat)


# ==============================================================================
# 1. FOX (animal_fox.glb) - Slender agile vulpine, long pointed snout, big ears, huge bushy tail
# ==============================================================================
def build_fox():
    reset_scene()
    fur_mat, belly_mat, accent_mat = make_animal_mats()

    # Sleek slender fox torso
    def torso_def(v):
        ny = v.co.y / 0.66
        v.co.x *= 1.0 + 0.14 * max(0.0, -ny) - 0.10 * math.exp(-ny * ny * 5.0)
        if v.co.z < 0:
            v.co.z *= 0.85
    body = add_sphere("Body", (0, 0, 0.68), (0.33, 0.66, 0.31), 20, 14, deform_fn=torso_def)
    finalize_mesh(body, (0.95, 0.95, 0.95))
    body.data.materials.append(fur_mat)

    belly = add_sphere("Belly", (0, -0.18, 0.59), (0.25, 0.50, 0.22), 14, 10)
    finalize_mesh(belly, (1.0, 0.98, 0.95))
    belly.data.materials.append(belly_mat)

    neck = add_cyl("Neck", (0, -0.50, 0.85), 0.19, 0.16, 0.34, 12, 4, rot=(0.55, 0, 0))
    finalize_mesh(neck, (0.95, 0.95, 0.95))
    neck.data.materials.append(fur_mat)

    # Triangular fox head with fluffy cheek fur
    def head_def(v):
        nz = v.co.z / 0.27
        ny = v.co.y / 0.30
        if nz < 0.08 and ny > -0.25:
            v.co.x *= 1.24  # Fluffy vulpine cheek ruff
        if nz > 0.30:
            v.co.x *= 0.82
    head = add_sphere("Head", (0, -0.68, 1.02), (0.29, 0.30, 0.27), 18, 14, deform_fn=head_def)
    finalize_mesh(head, (0.96, 0.96, 0.96))
    head.data.materials.append(fur_mat)

    # Long pointed fox muzzle
    def snout_def(v):
        if v.co.y < 0:
            t = min(1.0, -v.co.y / 0.30)
            v.co.x *= max(0.24, 1.0 - t * 0.72)
            v.co.z *= max(0.30, 1.0 - t * 0.62)
    snout = add_sphere("Snout", (0, -0.96, 0.96), (0.14, 0.30, 0.11), 14, 10, deform_fn=snout_def)
    finalize_mesh(snout, (1.0, 0.97, 0.93))
    snout.data.materials.append(belly_mat)

    nose = add_sphere("Nose", (0, -1.24, 0.98), (0.052, 0.048, 0.044), 10, 8)
    finalize_mesh(nose, (0.20, 0.16, 0.16))
    nose.data.materials.append(accent_mat)

    # Large tall triangular fox ears with dark tips
    for side, sgn in [("EarL", -1), ("EarR", 1)]:
        def ear_def(v):
            if v.co.z > 0:
                t = min(1.0, v.co.z / 0.30)
                v.co.x *= max(0.14, 1.0 - t * 0.82)
                v.co.y *= max(0.25, 1.0 - t * 0.65)
            if v.co.y < 0:
                v.co.y *= 0.55
        ear = add_sphere(side, (sgn * 0.19, -0.64, 1.32), (0.11, 0.065, 0.30), 12, 10,
                         rot=(-0.10, sgn * 0.22, 0), deform_fn=ear_def)
        finalize_mesh(ear, (0.96, 0.94, 0.92),
                      color_fn=lambda v, n: (0.25, 0.20, 0.18) if v.co.z > 0.14 else (0.96, 0.94, 0.92))
        ear.data.materials.append(fur_mat)

    # Luxurious huge bushy fox tail with white tip
    tail_pts = [(0, 0.0, 0.0), (0, 0.26, 0.08), (0, 0.56, 0.16), (0, 0.84, 0.18), (0, 1.04, 0.14)]
    tail_rads = [0.09, 0.19, 0.24, 0.18, 0.04]
    tail = make_tube_obj("Tail", (0, 0.60, 0.72), tail_pts, tail_rads, segs=12)
    finalize_mesh(tail, (0.96, 0.96, 0.96),
                  color_fn=lambda v, n: (1.0, 0.99, 0.96) if v.co.y > 0.76 else (0.96, 0.94, 0.92))
    tail.data.materials.append(fur_mat)

    # Slender legs with dark fox "socks"
    add_quad_legs(fur_mat, accent_mat, 0.21, -0.40, 0.42, 0.58, 0.068, sock_ratio=0.38, haunch_mult=1.35)
    export_glb("animal_fox.glb")


# ==============================================================================
# 2. RABBIT (animal_rabbit.glb) - Plump crouching bunny, huge upright ears, cotton puff tail, big hind feet
# ==============================================================================
def build_rabbit():
    reset_scene()
    fur_mat, belly_mat, accent_mat = make_animal_mats()

    # Pear-shaped plump bunny torso (larger rounded haunches, perched chest)
    def body_def(v):
        ny = v.co.y / 0.48
        if ny > 0:
            v.co.x *= 1.0 + 0.20 * ny
            v.co.z *= 1.0 + 0.12 * ny
        else:
            v.co.x *= 1.0 - 0.16 * (-ny)
    body = add_sphere("Body", (0, 0.04, 0.52), (0.36, 0.48, 0.39), 20, 14, rot=(-0.22, 0, 0), deform_fn=body_def)
    finalize_mesh(body, (0.96, 0.96, 0.96))
    body.data.materials.append(fur_mat)

    belly = add_sphere("Belly", (0, -0.14, 0.46), (0.28, 0.34, 0.30), 14, 10)
    finalize_mesh(belly, (1.0, 1.0, 1.0))
    belly.data.materials.append(belly_mat)

    # Cute round bunny head with soft chubby cheeks
    def head_def(v):
        if v.co.z < 0.05 and v.co.y < 0.1:
            v.co.x *= 1.16
    head = add_sphere("Head", (0, -0.34, 0.88), (0.30, 0.30, 0.28), 18, 14, deform_fn=head_def)
    finalize_mesh(head, (0.98, 0.98, 0.98))
    head.data.materials.append(fur_mat)

    snout = add_sphere("Snout", (0, -0.60, 0.82), (0.14, 0.11, 0.10), 12, 8)
    finalize_mesh(snout, (1.0, 1.0, 1.0))
    snout.data.materials.append(belly_mat)

    nose = add_sphere("Nose", (0, -0.70, 0.85), (0.055, 0.04, 0.04), 10, 8)
    finalize_mesh(nose, (1.0, 0.82, 0.86))
    nose.data.materials.append(accent_mat)

    # Very long iconic upright rabbit ears (one slightly perkier than the other!)
    for side, sgn, tilt_x in [("EarL", -1, -0.08), ("EarR", 1, -0.22)]:
        def ear_def(v):
            nz = v.co.z / 0.46
            if nz > 0:
                v.co.x *= max(0.32, 1.0 - nz * 0.55)
            if v.co.y < 0:
                v.co.y *= 0.48
        ear = add_sphere(side, (sgn * 0.14, -0.28, 1.44), (0.095, 0.058, 0.46), 12, 12,
                         rot=(tilt_x, sgn * 0.14, 0), deform_fn=ear_def)
        finalize_mesh(ear, (0.97, 0.97, 0.97))
        ear.data.materials.append(fur_mat)

        # Pink inner ear strip
        inner = add_sphere(f"HeadAccent_Inner{side}", (sgn * 0.14, -0.32, 1.42), (0.055, 0.025, 0.34), 10, 8,
                           rot=(tilt_x, sgn * 0.14, 0))
        finalize_mesh(inner, (1.0, 0.88, 0.90))
        inner.data.materials.append(accent_mat)

    # Big fluffy cotton-ball tail!
    tail = add_sphere("Tail", (0, 0.54, 0.48), (0.19, 0.20, 0.19), 14, 10)
    finalize_mesh(tail, (1.0, 1.0, 1.0))
    tail.data.materials.append(belly_mat)

    # Short petite front paws + big long hopping hind feet!
    for name, sgn in [("LegFL", -1), ("LegFR", 1)]:
        leg = add_cyl(name, (sgn * 0.17, -0.26, 0.18), 0.068, 0.078, 0.34, 10, 5)
        finalize_mesh(leg, (0.94, 0.94, 0.94))
        leg.data.materials.append(fur_mat)

    for name, sgn in [("LegBL", -1), ("LegBR", 1)]:
        def hind_def(v, t, a):
            if t > 0.45:
                v.co.x *= 1.45
                v.co.y *= 1.65
            if t < 0.25:
                if v.co.y < 0:
                    v.co.y *= 2.8  # Long rabbit hind foot!
                v.co.x *= 1.2
        leg = add_cyl(name, (sgn * 0.26, 0.20, 0.20), 0.08, 0.10, 0.38, 12, 6, deform_fn=hind_def)
        finalize_mesh(leg, (0.94, 0.94, 0.94))
        leg.data.materials.append(fur_mat)

    export_glb("animal_rabbit.glb")


# ==============================================================================
# 3. SQUIRREL (animal_squirrel.glb) - Nimble upright body, giant S-curved curled fluffy tail!
# ==============================================================================
def build_squirrel():
    reset_scene()
    fur_mat, belly_mat, accent_mat = make_animal_mats()

    # Upright-leaning agile squirrel torso
    body = add_sphere("Body", (0, 0.02, 0.56), (0.30, 0.40, 0.42), 18, 14, rot=(-0.38, 0, 0))
    finalize_mesh(body, (0.95, 0.95, 0.95))
    body.data.materials.append(fur_mat)

    belly = add_sphere("Belly", (0, -0.14, 0.52), (0.23, 0.26, 0.34), 14, 10, rot=(-0.35, 0, 0))
    finalize_mesh(belly, (1.0, 0.98, 0.94))
    belly.data.materials.append(belly_mat)

    head = add_sphere("Head", (0, -0.26, 0.96), (0.27, 0.28, 0.25), 18, 12)
    finalize_mesh(head, (0.96, 0.96, 0.96))
    head.data.materials.append(fur_mat)

    def snout_def(v):
        if v.co.y < 0:
            t = min(1.0, -v.co.y / 0.15)
            v.co.x *= max(0.35, 1.0 - t * 0.55)
    snout = add_sphere("Snout", (0, -0.50, 0.91), (0.11, 0.15, 0.09), 12, 8, deform_fn=snout_def)
    finalize_mesh(snout, (1.0, 0.96, 0.92))
    snout.data.materials.append(belly_mat)

    nose = add_sphere("Nose", (0, -0.64, 0.93), (0.045, 0.038, 0.036), 10, 8)
    finalize_mesh(nose, (0.20, 0.14, 0.12))
    nose.data.materials.append(accent_mat)

    # Perky rounded squirrel ears
    for side, sgn in [("EarL", -1), ("EarR", 1)]:
        ear = add_sphere(side, (sgn * 0.16, -0.22, 1.22), (0.08, 0.055, 0.16), 10, 8, rot=(-0.08, sgn * 0.18, 0))
        finalize_mesh(ear, (0.96, 0.92, 0.90))
        ear.data.materials.append(fur_mat)

    # HUGE signature S-curved fluffy curled squirrel tail arching high over the back!
    tail_pts = [
        (0, 0.00, 0.00),
        (0, 0.26, 0.12),
        (0, 0.44, 0.42),
        (0, 0.42, 0.78),
        (0, 0.22, 1.04),
        (0, 0.04, 1.08),
        (0, 0.14, 0.90),
    ]
    tail_rads = [0.09, 0.17, 0.24, 0.27, 0.24, 0.18, 0.10]
    tail = make_tube_obj("Tail", (0, 0.34, 0.42), tail_pts, tail_rads, segs=14)
    finalize_mesh(tail, (0.98, 0.95, 0.92), ao_dark=0.72, top_bright=1.14)
    tail.data.materials.append(fur_mat)

    add_quad_legs(fur_mat, accent_mat, 0.19, -0.22, 0.20, 0.36, 0.068, paw_fwd=1.7, haunch_mult=1.5)
    export_glb("animal_squirrel.glb")


# ==============================================================================
# 4. DEER (animal_deer.glb) - Slender graceful stag, long slim neck & legs, branching antlers!
# ==============================================================================
def build_deer():
    reset_scene()
    fur_mat, belly_mat, accent_mat = make_animal_mats()

    # Graceful slender deer torso
    def torso_def(v):
        ny = v.co.y / 0.72
        if ny < 0:
            v.co.x *= 1.0 + 0.08 * (-ny)
        else:
            v.co.z += 0.04 * ny
    body = add_sphere("Body", (0, 0, 1.04), (0.34, 0.72, 0.32), 20, 14, deform_fn=torso_def)
    finalize_mesh(body, (0.95, 0.95, 0.95))
    body.data.materials.append(fur_mat)

    belly = add_sphere("Belly", (0, -0.05, 0.94), (0.26, 0.56, 0.22), 14, 10)
    finalize_mesh(belly, (1.0, 0.98, 0.94))
    belly.data.materials.append(belly_mat)

    # Tall graceful slender deer neck
    neck = add_cyl("Neck", (0, -0.58, 1.38), 0.18, 0.13, 0.58, 14, 5, rot=(0.42, 0, 0))
    finalize_mesh(neck, (0.95, 0.95, 0.95))
    neck.data.materials.append(fur_mat)

    # Delicate elongated deer head & tapered snout
    head = add_sphere("Head", (0, -0.78, 1.66), (0.21, 0.26, 0.22), 18, 12)
    finalize_mesh(head, (0.96, 0.96, 0.96))
    head.data.materials.append(fur_mat)

    def snout_def(v):
        if v.co.y < 0:
            t = min(1.0, -v.co.y / 0.26)
            v.co.x *= max(0.40, 1.0 - t * 0.55)
            v.co.z *= max(0.45, 1.0 - t * 0.45)
    snout = add_sphere("Snout", (0, -1.04, 1.59), (0.12, 0.26, 0.11), 14, 10, deform_fn=snout_def)
    finalize_mesh(snout, (1.0, 0.97, 0.93))
    snout.data.materials.append(belly_mat)

    nose = add_sphere("Nose", (0, -1.28, 1.60), (0.055, 0.045, 0.045), 10, 8)
    finalize_mesh(nose, (0.16, 0.13, 0.12))
    nose.data.materials.append(accent_mat)

    # Large leaf-shaped deer ears
    for side, sgn in [("EarL", -1), ("EarR", 1)]:
        def ear_def(v):
            if v.co.z > 0:
                t = min(1.0, v.co.z / 0.22)
                v.co.x *= max(0.20, 1.0 - t * 0.72)
            if v.co.y < 0:
                v.co.y *= 0.52
        ear = add_sphere(side, (sgn * 0.21, -0.68, 1.80), (0.085, 0.05, 0.22), 12, 10,
                         rot=(0.15, sgn * 0.65, -sgn * 0.15), deform_fn=ear_def)
        finalize_mesh(ear, (0.95, 0.93, 0.90))
        ear.data.materials.append(fur_mat)

    # Graceful curved branching stag antlers!
    for side, sgn in [("AntlerL", -1), ("AntlerR", 1)]:
        mesh = bpy.data.meshes.new(side)
        obj = bpy.data.objects.new(side, mesh)
        bpy.context.collection.objects.link(obj)
        bm = bmesh.new()
        # Main sweeping beam curving out, back, then forward & up
        add_tube_to_bm(bm, [
            (0.0, 0.0, 0.0),
            (sgn * 0.16, 0.04, 0.18),
            (sgn * 0.34, 0.06, 0.40),
            (sgn * 0.42, -0.02, 0.64),
            (sgn * 0.36, -0.14, 0.84),
        ], [0.036, 0.030, 0.026, 0.020, 0.008], segs=8)
        # Brow tine (forward)
        add_tube_to_bm(bm, [
            (sgn * 0.10, 0.02, 0.12),
            (sgn * 0.15, -0.14, 0.22),
            (sgn * 0.16, -0.24, 0.34),
        ], [0.024, 0.017, 0.007], segs=7)
        # Mid tine (up & forward)
        add_tube_to_bm(bm, [
            (sgn * 0.30, 0.05, 0.36),
            (sgn * 0.34, -0.08, 0.56),
            (sgn * 0.32, -0.14, 0.72),
        ], [0.022, 0.015, 0.007], segs=7)
        # Rear crown tine
        add_tube_to_bm(bm, [
            (sgn * 0.39, 0.01, 0.56),
            (sgn * 0.50, 0.04, 0.74),
        ], [0.018, 0.007], segs=7)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
        obj.location = (sgn * 0.09, -0.76, 1.84)
        finalize_mesh(obj, (1.0, 0.96, 0.90))
        obj.data.materials.append(accent_mat)

    # White-tailed deer perky bob tail
    tail = add_sphere("Tail", (0, 0.74, 1.12), (0.09, 0.18, 0.12), 10, 8, rot=(0.55, 0, 0))
    finalize_mesh(tail, (1.0, 1.0, 1.0))
    tail.data.materials.append(belly_mat)

    # Long slender hooved deer legs
    add_quad_legs(fur_mat, accent_mat, 0.22, -0.44, 0.46, 0.92, 0.056, sock_ratio=0.14, hoof=True, haunch_mult=1.55)
    export_glb("animal_deer.glb")


# ==============================================================================
# 5. RACCOON (animal_raccoon.glb) - Plump arched body, bandit eye mask, ringed bushy tail!
# ==============================================================================
def build_raccoon():
    reset_scene()
    fur_mat, belly_mat, accent_mat = make_animal_mats()

    # Plump arched-back raccoon torso
    def torso_def(v):
        ny = v.co.y / 0.58
        v.co.z += 0.08 * (1.0 - ny * ny)  # Hunched raccoon back
        if ny > 0:
            v.co.x *= 1.0 + 0.14 * ny
    body = add_sphere("Body", (0, 0, 0.56), (0.40, 0.58, 0.38), 20, 14, deform_fn=torso_def)
    finalize_mesh(body, (0.94, 0.94, 0.94))
    body.data.materials.append(fur_mat)

    belly = add_sphere("Belly", (0, -0.08, 0.46), (0.31, 0.44, 0.26), 14, 10)
    finalize_mesh(belly, (1.0, 1.0, 1.0))
    belly.data.materials.append(belly_mat)

    # Broad triangular raccoon head
    def head_def(v):
        if v.co.z < 0.08 and v.co.y > -0.2:
            v.co.x *= 1.24  # Wide fluffy raccoon cheeks
    head = add_sphere("Head", (0, -0.56, 0.84), (0.32, 0.30, 0.28), 18, 12, deform_fn=head_def)
    finalize_mesh(head, (0.96, 0.96, 0.96))
    head.data.materials.append(fur_mat)

    # Sculpted dark bandit eye mask curving smoothly around the face!
    mask = add_sphere("HeadAccent_Mask", (0, -0.74, 0.88), (0.31, 0.12, 0.11), 16, 10)
    finalize_mesh(mask, (0.92, 0.92, 0.92))
    mask.data.materials.append(accent_mat)

    # Pointed raccoon snout
    def snout_def(v):
        if v.co.y < 0:
            t = min(1.0, -v.co.y / 0.22)
            v.co.x *= max(0.32, 1.0 - t * 0.62)
            v.co.z *= max(0.38, 1.0 - t * 0.55)
    snout = add_sphere("Snout", (0, -0.82, 0.78), (0.14, 0.22, 0.11), 14, 10, deform_fn=snout_def)
    finalize_mesh(snout, (1.0, 1.0, 1.0))
    snout.data.materials.append(belly_mat)

    nose = add_sphere("Nose", (0, -1.03, 0.80), (0.052, 0.045, 0.042), 10, 8)
    finalize_mesh(nose, (0.20, 0.20, 0.22))
    nose.data.materials.append(accent_mat)

    # Rounded upright raccoon ears
    for side, sgn in [("EarL", -1), ("EarR", 1)]:
        ear = add_sphere(side, (sgn * 0.20, -0.52, 1.12), (0.095, 0.06, 0.14), 10, 8, rot=(-0.08, sgn * 0.26, 0))
        finalize_mesh(ear, (0.96, 0.96, 0.96))
        ear.data.materials.append(fur_mat)

    # Signature bushy RINGED raccoon tail (dark/light stripes baked into vertex colors!)
    tail_pts = [(0, 0.0, 0.0), (0, 0.24, 0.02), (0, 0.52, 0.08), (0, 0.78, 0.12), (0, 0.96, 0.10)]
    tail_rads = [0.10, 0.17, 0.19, 0.16, 0.05]
    tail = make_tube_obj("Tail", (0, 0.54, 0.52), tail_pts, tail_rads, segs=12)

    def ring_col(v, n):
        band = int(v.co.y / 0.15) % 2
        return (0.24, 0.25, 0.28) if band == 1 else (0.96, 0.96, 0.96)
    finalize_mesh(tail, (0.95, 0.95, 0.95), color_fn=ring_col)
    tail.data.materials.append(fur_mat)

    add_quad_legs(fur_mat, accent_mat, 0.25, -0.34, 0.36, 0.44, 0.085, sock_ratio=0.35, paw_fwd=1.65)
    export_glb("animal_raccoon.glb")


# ==============================================================================
# 6. BEAR (animal_bear.glb) - Broad chunky shoulders, big round head, thick sturdy legs, short bob tail
# ==============================================================================
def build_bear():
    reset_scene()
    fur_mat, belly_mat, accent_mat = make_animal_mats()

    # Massive chunky bear torso with rounded shoulder hump
    def torso_def(v):
        ny = v.co.y / 0.74
        nz = v.co.z / 0.54
        if ny < 0 and nz > 0:
            v.co.z += 0.12 * math.exp(-((ny + 0.45) ** 2) / 0.24) * nz
        v.co.x *= 1.0 + 0.12 * max(0.0, -ny)
    body = add_sphere("Body", (0, 0, 0.80), (0.56, 0.74, 0.54), 22, 16, deform_fn=torso_def)
    finalize_mesh(body, (0.94, 0.94, 0.94))
    body.data.materials.append(fur_mat)

    belly = add_sphere("Belly", (0, -0.14, 0.68), (0.43, 0.56, 0.38), 14, 10)
    finalize_mesh(belly, (1.0, 0.97, 0.93))
    belly.data.materials.append(belly_mat)

    neck = add_cyl("Neck", (0, -0.56, 1.04), 0.34, 0.28, 0.34, 14, 4, rot=(0.65, 0, 0))
    finalize_mesh(neck, (0.92, 0.92, 0.92))
    neck.data.materials.append(fur_mat)

    # Big round friendly bear head
    head = add_sphere("Head", (0, -0.76, 1.18), (0.42, 0.41, 0.39), 18, 14)
    finalize_mesh(head, (0.96, 0.96, 0.96))
    head.data.materials.append(fur_mat)

    # Broad sturdy bear muzzle
    snout = add_sphere("Snout", (0, -1.12, 1.10), (0.21, 0.22, 0.17), 14, 10)
    finalize_mesh(snout, (1.0, 0.96, 0.90))
    snout.data.materials.append(belly_mat)

    nose = add_sphere("Nose", (0, -1.32, 1.15), (0.095, 0.065, 0.068), 12, 8)
    finalize_mesh(nose, (0.18, 0.13, 0.12))
    nose.data.materials.append(accent_mat)

    # Small round cupped bear ears
    for side, sgn in [("EarL", -1), ("EarR", 1)]:
        ear = add_sphere(side, (sgn * 0.28, -0.70, 1.50), (0.13, 0.075, 0.13), 12, 10, rot=(-0.10, sgn * 0.35, 0))
        finalize_mesh(ear, (0.94, 0.92, 0.90))
        ear.data.materials.append(fur_mat)

    # Short round stubby bear tail
    tail = add_sphere("Tail", (0, 0.74, 0.80), (0.14, 0.14, 0.14), 10, 8)
    finalize_mesh(tail, (0.94, 0.94, 0.94))
    tail.data.materials.append(fur_mat)

    # Thick pillar bear legs
    add_quad_legs(fur_mat, accent_mat, 0.34, -0.42, 0.44, 0.62, 0.145, paw_fwd=1.45, haunch_mult=1.25)
    export_glb("animal_bear.glb")


# ==============================================================================
# 7. OWL (animal_owl.glb) - Plump round barrel body, big head, facial disc, feathered ear tufts, hooked beak!
# ==============================================================================
def build_owl():
    reset_scene()
    fur_mat, belly_mat, accent_mat = make_animal_mats()

    # Upright plump egg-shaped owl body
    def body_def(v):
        if v.co.z < 0:
            v.co.x *= 0.92
            v.co.y *= 0.94
    body = add_sphere("Body", (0, 0, 0.74), (0.40, 0.38, 0.48), 20, 14, deform_fn=body_def)
    finalize_mesh(body, (0.94, 0.94, 0.94))
    body.data.materials.append(fur_mat)

    belly = add_sphere("Belly", (0, -0.18, 0.68), (0.31, 0.26, 0.38), 14, 10)
    finalize_mesh(belly, (1.0, 0.98, 0.94))
    belly.data.materials.append(belly_mat)

    # Big round owl head
    head = add_sphere("Head", (0, -0.06, 1.24), (0.35, 0.32, 0.30), 18, 14)
    finalize_mesh(head, (0.96, 0.96, 0.96))
    head.data.materials.append(fur_mat)

    # Light feathered facial disc on front of owl head
    disc = add_sphere("HeadAccent_Disc", (0, -0.26, 1.23), (0.30, 0.13, 0.23), 14, 10)
    finalize_mesh(disc, (1.0, 0.98, 0.94))
    disc.data.materials.append(belly_mat)

    # Sharp downward-curved owl beak
    def beak_def(v):
        if v.co.y < 0:
            t = min(1.0, -v.co.y / 0.18)
            v.co.x *= max(0.18, 1.0 - t * 0.80)
            v.co.z *= max(0.22, 1.0 - t * 0.72)
            v.co.z -= (t ** 1.6) * 0.08
    beak = add_sphere("Snout", (0, -0.40, 1.18), (0.095, 0.18, 0.095), 12, 8, deform_fn=beak_def)
    finalize_mesh(beak, (1.0, 0.96, 0.86))
    beak.data.materials.append(accent_mat)

    # Prominent feathered owl ear tufts ("horns")
    for side, sgn in [("EarL", -1), ("EarR", 1)]:
        def tuft_def(v):
            if v.co.z > 0:
                t = min(1.0, v.co.z / 0.24)
                v.co.x *= max(0.15, 1.0 - t * 0.82)
                v.co.y *= max(0.25, 1.0 - t * 0.65)
        ear = add_sphere(side, (sgn * 0.24, -0.06, 1.54), (0.09, 0.065, 0.24), 10, 8,
                         rot=(-0.10, sgn * 0.45, 0), deform_fn=tuft_def)
        finalize_mesh(ear, (0.90, 0.88, 0.86))
        ear.data.materials.append(fur_mat)

    # Folded sculpted owl wings hugging sides
    for name, sgn in [("WingL", -1), ("WingR", 1)]:
        def wing_def(v):
            if v.co.z < 0:
                t = min(1.0, -v.co.z / 0.40)
                v.co.y *= max(0.35, 1.0 - t * 0.50)
        w = add_sphere(name, (sgn * 0.41, 0.04, 0.72), (0.12, 0.30, 0.40), 12, 10,
                       rot=(0.18, sgn * 0.16, 0), deform_fn=wing_def)
        finalize_mesh(w, (0.86, 0.86, 0.86))
        w.data.materials.append(fur_mat)

    # Short fanned tail feathers
    tail = add_sphere("Tail", (0, 0.38, 0.46), (0.24, 0.26, 0.07), 12, 6, rot=(-0.55, 0, 0))
    finalize_mesh(tail, (0.86, 0.86, 0.86))
    tail.data.materials.append(fur_mat)

    # Clawed golden owl legs
    for name, sgn in [("LegFL", -1), ("LegFR", 1)]:
        def claw_def(v, t, a):
            if t < 0.22:
                if v.co.y < 0:
                    v.co.y *= 2.3
                v.co.x *= 1.5
        leg = add_cyl(name, (sgn * 0.16, 0.0, 0.18), 0.055, 0.075, 0.36, 10, 5, deform_fn=claw_def)
        finalize_mesh(leg, (1.0, 0.94, 0.82))
        leg.data.materials.append(accent_mat)

    export_glb("animal_owl.glb")


# ==============================================================================
# 8. BADGER (animal_badger.glb) - Low-slung wide digging body, wedge snout, bold white face stripe!
# ==============================================================================
def build_badger():
    reset_scene()
    fur_mat, belly_mat, accent_mat = make_animal_mats()

    # Wide, low-slung, flat-backed badger body
    def body_def(v):
        if v.co.z > 0.1:
            v.co.z *= 0.86
        if v.co.y > 0:
            v.co.x *= 1.0 + 0.14 * (v.co.y / 0.66)
    body = add_sphere("Body", (0, 0.02, 0.44), (0.46, 0.66, 0.31), 20, 14, deform_fn=body_def)
    finalize_mesh(body, (0.94, 0.94, 0.94))
    body.data.materials.append(fur_mat)

    # Dark lower underbelly / flanks
    belly = add_sphere("Belly", (0, -0.04, 0.34), (0.38, 0.54, 0.20), 14, 10)
    finalize_mesh(belly, (0.92, 0.92, 0.92))
    belly.data.materials.append(accent_mat)

    # Wedge-shaped badger head tapering into snout
    head = add_sphere("Head", (0, -0.64, 0.56), (0.30, 0.34, 0.25), 18, 12)
    finalize_mesh(head, (0.98, 0.98, 0.98))
    head.data.materials.append(belly_mat)  # White badger face base!

    # Twin bold dark badger eye-stripes on left & right of white center blaze!
    for side, sgn in [("HeadAccent_StripeL", -1), ("HeadAccent_StripeR", 1)]:
        st = add_sphere(side, (sgn * 0.17, -0.70, 0.60), (0.11, 0.28, 0.13), 12, 8)
        finalize_mesh(st, (0.92, 0.92, 0.92))
        st.data.materials.append(accent_mat)

    # Bold white center dorsal stripe running over crown & back
    dorsal = add_sphere("BackStripe", (0, -0.10, 0.72), (0.10, 0.54, 0.07), 12, 8)
    finalize_mesh(dorsal, (1.0, 1.0, 1.0))
    dorsal.data.materials.append(belly_mat)

    # Long tapered badger snout
    def snout_def(v):
        if v.co.y < 0:
            t = min(1.0, -v.co.y / 0.24)
            v.co.x *= max(0.35, 1.0 - t * 0.58)
            v.co.z *= max(0.42, 1.0 - t * 0.48)
    snout = add_sphere("Snout", (0, -0.94, 0.51), (0.15, 0.24, 0.12), 14, 10, deform_fn=snout_def)
    finalize_mesh(snout, (1.0, 1.0, 1.0))
    snout.data.materials.append(belly_mat)

    nose = add_sphere("Nose", (0, -1.16, 0.53), (0.06, 0.05, 0.048), 10, 8)
    finalize_mesh(nose, (0.18, 0.18, 0.20))
    nose.data.materials.append(accent_mat)

    # Low rounded badger ears
    for side, sgn in [("EarL", -1), ("EarR", 1)]:
        ear = add_sphere(side, (sgn * 0.23, -0.56, 0.77), (0.085, 0.05, 0.095), 10, 8, rot=(0, sgn * 0.35, 0))
        finalize_mesh(ear, (0.95, 0.95, 0.95))
        ear.data.materials.append(accent_mat)

    # Short flat badger tail
    tail = add_sphere("Tail", (0, 0.70, 0.42), (0.13, 0.20, 0.08), 10, 8, rot=(-0.25, 0, 0))
    finalize_mesh(tail, (0.92, 0.92, 0.92))
    tail.data.materials.append(fur_mat)

    # Short powerful digging legs (dark!)
    add_quad_legs(accent_mat, accent_mat, 0.30, -0.38, 0.40, 0.30, 0.105, paw_fwd=1.8, haunch_mult=1.2)
    export_glb("animal_badger.glb")


# ==============================================================================
# 9. HEDGEHOG (animal_hedgehog.glb) - Cute round dome body covered in sculpted spiky quills + pointed snout!
# ==============================================================================
def build_hedgehog():
    reset_scene()
    fur_mat, belly_mat, accent_mat = make_animal_mats()

    # Round teardrop hedgehog core body
    body = add_sphere("Body", (0, 0.04, 0.40), (0.40, 0.48, 0.36), 18, 12)
    finalize_mesh(body, (0.94, 0.94, 0.94))
    body.data.materials.append(fur_mat)

    belly = add_sphere("Belly", (0, -0.06, 0.30), (0.34, 0.38, 0.22), 14, 10)
    finalize_mesh(belly, (1.0, 0.97, 0.92))
    belly.data.materials.append(belly_mat)

    # Dense sculpted spiky quill mantle covering back & sides!
    q_mesh = bpy.data.meshes.new("Quills")
    q_obj = bpy.data.objects.new("Quills", q_mesh)
    bpy.context.collection.objects.link(q_obj)
    bm = bmesh.new()
    # 5 rows of radiating short pointed hedgehog spines
    rows = [
        (-0.22, 5, 0.34, 0.62, 0.22),
        (-0.04, 7, 0.40, 0.66, 0.24),
        (0.14, 7, 0.40, 0.64, 0.25),
        (0.32, 6, 0.34, 0.56, 0.24),
        (0.46, 4, 0.24, 0.44, 0.22),
    ]
    for y_pos, count, rx, z_top, length in rows:
        for i in range(count):
            ang = ((i / max(1, count - 1)) - 0.5) * math.pi * 0.95
            bx = math.sin(ang) * rx
            bz = 0.40 + math.cos(ang) * (z_top - 0.40)
            # Spine points outward, upward, and backward (+Y)
            dx = math.sin(ang) * length * 0.72
            dy = length * 0.78
            dz = math.cos(ang) * length * 0.65
            add_tube_to_bm(bm, [
                (bx, y_pos, bz),
                (bx + dx * 0.5, y_pos + dy * 0.5, bz + dz * 0.5),
                (bx + dx, y_pos + dy, bz + dz),
            ], [0.058, 0.036, 0.008], segs=6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(q_mesh)
    bm.free()
    finalize_mesh(q_obj, (0.96, 0.94, 0.90), ao_dark=0.65, top_bright=1.15)
    q_obj.data.materials.append(accent_mat)

    # Cute pale face poking out of the front of the quill hood
    head = add_sphere("Head", (0, -0.40, 0.46), (0.26, 0.24, 0.23), 16, 12)
    finalize_mesh(head, (1.0, 0.97, 0.92))
    head.data.materials.append(belly_mat)

    def snout_def(v):
        if v.co.y < 0:
            t = min(1.0, -v.co.y / 0.20)
            v.co.x *= max(0.22, 1.0 - t * 0.72)
            v.co.z *= max(0.28, 1.0 - t * 0.65)
    snout = add_sphere("Snout", (0, -0.62, 0.42), (0.12, 0.20, 0.10), 12, 8, deform_fn=snout_def)
    finalize_mesh(snout, (1.0, 0.96, 0.90))
    snout.data.materials.append(belly_mat)

    nose = add_sphere("Nose", (0, -0.81, 0.43), (0.048, 0.042, 0.042), 10, 8)
    finalize_mesh(nose, (0.18, 0.14, 0.14))
    nose.data.materials.append(accent_mat)

    for side, sgn in [("EarL", -1), ("EarR", 1)]:
        ear = add_sphere(side, (sgn * 0.21, -0.34, 0.64), (0.075, 0.045, 0.09), 10, 8, rot=(0, sgn * 0.35, 0))
        finalize_mesh(ear, (0.98, 0.94, 0.90))
        ear.data.materials.append(belly_mat)

    tail = add_sphere("Tail", (0, 0.52, 0.28), (0.06, 0.08, 0.06), 8, 6)
    finalize_mesh(tail, (0.94, 0.92, 0.90))
    tail.data.materials.append(fur_mat)

    add_quad_legs(belly_mat, accent_mat, 0.22, -0.22, 0.22, 0.22, 0.068, paw_fwd=1.5, haunch_mult=1.1)
    export_glb("animal_hedgehog.glb")


# ==============================================================================
# 10. CHIPMUNK (animal_chipmunk.glb) - Petite nimble body, chubby stuffed cheeks, back racing stripes!
# ==============================================================================
def build_chipmunk():
    reset_scene()
    fur_mat, belly_mat, accent_mat = make_animal_mats()

    body = add_sphere("Body", (0, 0, 0.46), (0.28, 0.44, 0.31), 18, 12, rot=(-0.20, 0, 0))
    finalize_mesh(body, (0.96, 0.96, 0.96))
    body.data.materials.append(fur_mat)

    belly = add_sphere("Belly", (0, -0.08, 0.38), (0.22, 0.34, 0.22), 14, 10)
    finalize_mesh(belly, (1.0, 0.98, 0.94))
    belly.data.materials.append(belly_mat)

    # Signature chipmunk racing stripes along the back (3 dark + 2 cream!)
    for idx, x_off in enumerate([-0.14, 0.0, 0.14]):
        st = add_sphere(f"BackStripe_{idx}", (x_off, 0.04, 0.72 - abs(x_off) * 0.4), (0.042, 0.36, 0.045), 10, 6)
        finalize_mesh(st, (0.92, 0.92, 0.92))
        st.data.materials.append(accent_mat)

    # Cute head with BIG CHUBBY STUFFED ACORN CHEEKS!
    def head_def(v):
        if v.co.z < 0.08 and v.co.y < 0.05:
            v.co.x *= 1.32  # Plump stuffed chipmunk cheeks!
    head = add_sphere("Head", (0, -0.38, 0.76), (0.25, 0.26, 0.23), 18, 12, deform_fn=head_def)
    finalize_mesh(head, (0.96, 0.96, 0.96))
    head.data.materials.append(fur_mat)

    snout = add_sphere("Snout", (0, -0.60, 0.72), (0.11, 0.13, 0.085), 12, 8)
    finalize_mesh(snout, (1.0, 0.98, 0.94))
    snout.data.materials.append(belly_mat)

    nose = add_sphere("Nose", (0, -0.72, 0.74), (0.042, 0.036, 0.034), 10, 8)
    finalize_mesh(nose, (0.22, 0.14, 0.12))
    nose.data.materials.append(accent_mat)

    for side, sgn in [("EarL", -1), ("EarR", 1)]:
        ear = add_sphere(side, (sgn * 0.15, -0.34, 1.00), (0.072, 0.048, 0.13), 10, 8, rot=(-0.08, sgn * 0.20, 0))
        finalize_mesh(ear, (0.96, 0.94, 0.92))
        ear.data.materials.append(fur_mat)

    # Perky upright medium fluffy chipmunk tail (straighter than squirrel's curled plume)
    tail_pts = [(0, 0.0, 0.0), (0, 0.18, 0.16), (0, 0.28, 0.42), (0, 0.34, 0.66)]
    tail_rads = [0.06, 0.10, 0.12, 0.06]
    tail = make_tube_obj("Tail", (0, 0.40, 0.44), tail_pts, tail_rads, segs=10)
    finalize_mesh(tail, (0.96, 0.94, 0.92))
    tail.data.materials.append(fur_mat)

    add_quad_legs(fur_mat, accent_mat, 0.18, -0.24, 0.24, 0.30, 0.058, paw_fwd=1.6, haunch_mult=1.35)
    export_glb("animal_chipmunk.glb")


# ==============================================================================
# 11. BEAVER (animal_beaver.glb) - Plump pear body, buck front teeth, wide flat paddle tail!
# ==============================================================================
def build_beaver():
    reset_scene()
    fur_mat, belly_mat, accent_mat = make_animal_mats()

    # Plump semi-aquatic pear-shaped beaver body
    def body_def(v):
        ny = v.co.y / 0.58
        if ny > 0:
            v.co.x *= 1.0 + 0.18 * ny
            v.co.z *= 1.0 + 0.08 * ny
    body = add_sphere("Body", (0, 0.02, 0.50), (0.44, 0.58, 0.40), 20, 14, deform_fn=body_def)
    finalize_mesh(body, (0.94, 0.94, 0.94))
    body.data.materials.append(fur_mat)

    belly = add_sphere("Belly", (0, -0.10, 0.42), (0.34, 0.44, 0.28), 14, 10)
    finalize_mesh(belly, (1.0, 0.97, 0.93))
    belly.data.materials.append(belly_mat)

    # Broad chunky beaver head with plump cheeks
    def head_def(v):
        if v.co.z < 0.05:
            v.co.x *= 1.18
    head = add_sphere("Head", (0, -0.54, 0.74), (0.33, 0.32, 0.29), 18, 12, deform_fn=head_def)
    finalize_mesh(head, (0.96, 0.96, 0.96))
    head.data.materials.append(fur_mat)

    snout = add_sphere("Snout", (0, -0.82, 0.68), (0.19, 0.17, 0.13), 14, 10)
    finalize_mesh(snout, (1.0, 0.96, 0.92))
    snout.data.materials.append(belly_mat)

    nose = add_sphere("Nose", (0, -0.97, 0.72), (0.075, 0.05, 0.052), 10, 8)
    finalize_mesh(nose, (0.18, 0.14, 0.12))
    nose.data.materials.append(accent_mat)

    # Signature twin buck front teeth!
    for sgn, nm in [(-1, "HeadAccent_ToothL"), (1, "HeadAccent_ToothR")]:
        tooth = add_cyl(nm, (sgn * 0.042, -0.93, 0.57), 0.026, 0.030, 0.12, 8, 2, rot=(0.12, 0, 0))
        finalize_mesh(tooth, (1.0, 0.98, 0.92), ao_dark=0.92, top_bright=1.08)
        tooth.data.materials.append(belly_mat)

    # Small rounded beaver ears
    for side, sgn in [("EarL", -1), ("EarR", 1)]:
        ear = add_sphere(side, (sgn * 0.24, -0.46, 0.98), (0.075, 0.048, 0.085), 10, 8, rot=(0, sgn * 0.32, 0))
        finalize_mesh(ear, (0.94, 0.92, 0.90))
        ear.data.materials.append(fur_mat)

    # Signature WIDE, FLAT, PADDLE-SHAPED BEAVER TAIL!
    def paddle_def(v):
        ny = v.co.y / 0.44
        if ny < -0.5:
            v.co.x *= 0.65
        elif ny > 0.5:
            v.co.x *= max(0.45, 1.0 - (ny - 0.5) * 0.9)
    tail = add_sphere("Tail", (0, 0.90, 0.32), (0.28, 0.44, 0.055), 16, 8, rot=(-0.18, 0, 0), deform_fn=paddle_def)
    finalize_mesh(tail, (0.88, 0.86, 0.84), ao_dark=0.68, top_bright=1.08)
    tail.data.materials.append(accent_mat)

    # Short sturdy legs with wide webbed hind feet
    add_quad_legs(fur_mat, accent_mat, 0.27, -0.32, 0.34, 0.34, 0.095, paw_fwd=1.9, haunch_mult=1.35)
    export_glb("animal_beaver.glb")


# ==============================================================================
# 12. SKUNK (animal_skunk.glb) - Low-slung mustelid, bold white V-stripes, giant upright plumed tail!
# ==============================================================================
def build_skunk():
    reset_scene()
    fur_mat, belly_mat, accent_mat = make_animal_mats()

    # Sleek pear-shaped skunk torso
    def body_def(v):
        ny = v.co.y / 0.54
        if ny > 0:
            v.co.x *= 1.0 + 0.22 * ny
        else:
            v.co.x *= 1.0 - 0.14 * (-ny)
    body = add_sphere("Body", (0, 0.02, 0.46), (0.34, 0.54, 0.32), 20, 14, deform_fn=body_def)
    finalize_mesh(body, (0.94, 0.94, 0.94))
    body.data.materials.append(fur_mat)

    # Bold double white V-stripe along the skunk's back
    for sgn, nm in [(-1, "BackStripeL"), (1, "BackStripeR")]:
        st = add_sphere(nm, (sgn * 0.11, 0.06, 0.72), (0.075, 0.48, 0.06), 12, 8, rot=(0, 0, sgn * 0.14))
        finalize_mesh(st, (1.0, 1.0, 1.0))
        st.data.materials.append(accent_mat)

    # Small triangular skunk head + white forehead blaze
    head = add_sphere("Head", (0, -0.52, 0.66), (0.25, 0.27, 0.23), 16, 12)
    finalize_mesh(head, (0.95, 0.95, 0.95))
    head.data.materials.append(fur_mat)

    blaze = add_sphere("HeadAccent_Blaze", (0, -0.60, 0.80), (0.065, 0.22, 0.06), 10, 6, rot=(0.35, 0, 0))
    finalize_mesh(blaze, (1.0, 1.0, 1.0))
    blaze.data.materials.append(accent_mat)

    def snout_def(v):
        if v.co.y < 0:
            t = min(1.0, -v.co.y / 0.19)
            v.co.x *= max(0.30, 1.0 - t * 0.62)
            v.co.z *= max(0.36, 1.0 - t * 0.52)
    snout = add_sphere("Snout", (0, -0.76, 0.61), (0.11, 0.19, 0.095), 12, 8, deform_fn=snout_def)
    finalize_mesh(snout, (0.94, 0.94, 0.94))
    snout.data.materials.append(fur_mat)

    nose = add_sphere("Nose", (0, -0.94, 0.63), (0.045, 0.038, 0.038), 10, 8)
    finalize_mesh(nose, (0.18, 0.16, 0.18))
    nose.data.materials.append(fur_mat)

    for side, sgn in [("EarL", -1), ("EarR", 1)]:
        ear = add_sphere(side, (sgn * 0.17, -0.46, 0.86), (0.072, 0.045, 0.085), 10, 8, rot=(0, sgn * 0.30, 0))
        finalize_mesh(ear, (0.95, 0.95, 0.95))
        ear.data.materials.append(fur_mat)

    # HUGE dramatic upright plumed skunk tail arcing high with bold white crest!
    tail_pts = [
        (0, 0.00, 0.00),
        (0, 0.20, 0.20),
        (0, 0.32, 0.54),
        (0, 0.28, 0.88),
        (0, 0.12, 1.10),
        (0, -0.02, 1.04),
    ]
    tail_rads = [0.09, 0.18, 0.25, 0.26, 0.21, 0.10]
    tail = make_tube_obj("Tail", (0, 0.48, 0.52), tail_pts, tail_rads, segs=14)
    finalize_mesh(tail, (0.96, 0.96, 0.96))
    tail.data.materials.append(fur_mat)

    # White plume crest riding along the top/outer curve of the skunk tail
    plume_pts = [
        (0, 0.16, 0.28),
        (0, 0.26, 0.62),
        (0, 0.20, 0.96),
        (0, 0.04, 1.18),
    ]
    plume_rads = [0.10, 0.15, 0.16, 0.09]
    plume = make_tube_obj("TailPlume", (0, 0.48, 0.58), plume_pts, plume_rads, segs=10)
    finalize_mesh(plume, (1.0, 1.0, 1.0))
    plume.data.materials.append(accent_mat)

    add_quad_legs(fur_mat, accent_mat, 0.22, -0.32, 0.34, 0.32, 0.078, paw_fwd=1.55, haunch_mult=1.25)
    export_glb("animal_skunk.glb")


# ==============================================================================
# 13. PORCUPINE (animal_porcupine.glb) - Stocky body, dramatic long sweeping fanned quills!
# ==============================================================================
def build_porcupine():
    reset_scene()
    fur_mat, belly_mat, accent_mat = make_animal_mats()

    # Stocky chunky porcupine body
    body = add_sphere("Body", (0, 0.02, 0.54), (0.45, 0.58, 0.42), 20, 14)
    finalize_mesh(body, (0.92, 0.92, 0.92))
    body.data.materials.append(fur_mat)

    belly = add_sphere("Belly", (0, -0.08, 0.42), (0.35, 0.44, 0.26), 14, 10)
    finalize_mesh(belly, (1.0, 0.96, 0.92))
    belly.data.materials.append(belly_mat)

    # Long dramatic fanned-out banded porcupine quills sweeping back & up!
    q_mesh = bpy.data.meshes.new("Quills")
    q_obj = bpy.data.objects.new("Quills", q_mesh)
    bpy.context.collection.objects.link(q_obj)
    bm = bmesh.new()
    quill_rows = [
        (-0.22, 6, 0.34, 0.86, 0.42),
        (0.02, 8, 0.42, 0.92, 0.52),
        (0.24, 8, 0.42, 0.88, 0.56),
        (0.44, 6, 0.34, 0.78, 0.50),
    ]
    for y_pos, count, rx, z_top, length in quill_rows:
        for i in range(count):
            ang = ((i / max(1, count - 1)) - 0.5) * math.pi * 0.92
            bx = math.sin(ang) * rx
            bz = 0.54 + math.cos(ang) * (z_top - 0.54)
            dx = math.sin(ang) * length * 0.65
            dy = length * 0.88
            dz = math.cos(ang) * length * 0.58
            add_tube_to_bm(bm, [
                (bx, y_pos, bz),
                (bx + dx * 0.55, y_pos + dy * 0.55, bz + dz * 0.55),
                (bx + dx, y_pos + dy, bz + dz),
            ], [0.044, 0.026, 0.006], segs=6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(q_mesh)
    bm.free()
    finalize_mesh(q_obj, (1.0, 0.98, 0.94), ao_dark=0.58, top_bright=1.15)
    q_obj.data.materials.append(accent_mat)

    # Blunt rounded porcupine head & nose
    head = add_sphere("Head", (0, -0.56, 0.68), (0.31, 0.30, 0.28), 16, 12)
    finalize_mesh(head, (0.94, 0.94, 0.94))
    head.data.materials.append(fur_mat)

    snout = add_sphere("Snout", (0, -0.82, 0.63), (0.17, 0.16, 0.14), 12, 8)
    finalize_mesh(snout, (1.0, 0.96, 0.92))
    snout.data.materials.append(belly_mat)

    nose = add_sphere("Nose", (0, -0.96, 0.65), (0.07, 0.052, 0.055), 10, 8)
    finalize_mesh(nose, (0.18, 0.15, 0.14))
    nose.data.materials.append(fur_mat)

    for side, sgn in [("EarL", -1), ("EarR", 1)]:
        ear = add_sphere(side, (sgn * 0.22, -0.50, 0.90), (0.075, 0.045, 0.08), 10, 8, rot=(0, sgn * 0.35, 0))
        finalize_mesh(ear, (0.92, 0.92, 0.92))
        ear.data.materials.append(fur_mat)

    # Thick quill-studded tail
    tail = add_sphere("Tail", (0, 0.70, 0.42), (0.16, 0.28, 0.14), 12, 8, rot=(-0.22, 0, 0))
    finalize_mesh(tail, (0.92, 0.92, 0.92))
    tail.data.materials.append(fur_mat)

    add_quad_legs(fur_mat, accent_mat, 0.28, -0.34, 0.36, 0.36, 0.10, paw_fwd=1.55)
    export_glb("animal_porcupine.glb")


# ==============================================================================
# 14. WOLF (animal_wolf.glb) - Tall athletic lupine, fluffy neck ruff, long strong muzzle, drooping tail!
# ==============================================================================
def build_wolf():
    reset_scene()
    fur_mat, belly_mat, accent_mat = make_animal_mats()

    # Lean athletic wolf torso (deep chest, tucked waist)
    def torso_def(v):
        ny = v.co.y / 0.74
        nz = v.co.z / 0.36
        if ny < 0:
            v.co.x *= 1.0 + 0.16 * (-ny)
            if nz < 0:
                v.co.z -= 0.06 * (-ny) * (-nz)
        else:
            v.co.x *= 1.0 - 0.12 * ny
            if nz < 0:
                v.co.z += 0.08 * ny * (-nz)
    body = add_sphere("Body", (0, 0, 0.84), (0.37, 0.74, 0.36), 20, 14, deform_fn=torso_def)
    finalize_mesh(body, (0.94, 0.94, 0.94))
    body.data.materials.append(fur_mat)

    belly = add_sphere("Belly", (0, -0.14, 0.72), (0.28, 0.56, 0.24), 14, 10)
    finalize_mesh(belly, (1.0, 1.0, 1.0))
    belly.data.materials.append(belly_mat)

    # Fluffy wolf neck ruff / mane!
    neck = add_sphere("Neck", (0, -0.58, 1.02), (0.32, 0.30, 0.32), 16, 12)
    finalize_mesh(neck, (0.98, 0.98, 0.98))
    neck.data.materials.append(belly_mat)

    # Strong angular wolf head
    head = add_sphere("Head", (0, -0.78, 1.18), (0.30, 0.33, 0.29), 18, 14)
    finalize_mesh(head, (0.95, 0.95, 0.95))
    head.data.materials.append(fur_mat)

    # Long powerful wolf snout
    def snout_def(v):
        if v.co.y < 0:
            t = min(1.0, -v.co.y / 0.32)
            v.co.x *= max(0.42, 1.0 - t * 0.50)
            v.co.z *= max(0.46, 1.0 - t * 0.44)
    snout = add_sphere("Snout", (0, -1.08, 1.12), (0.16, 0.32, 0.14), 14, 10, deform_fn=snout_def)
    finalize_mesh(snout, (1.0, 1.0, 1.0))
    snout.data.materials.append(belly_mat)

    nose = add_sphere("Nose", (0, -1.38, 1.15), (0.068, 0.055, 0.055), 10, 8)
    finalize_mesh(nose, (0.16, 0.16, 0.18))
    nose.data.materials.append(accent_mat)

    # Tall pointed wolf ears
    for side, sgn in [("EarL", -1), ("EarR", 1)]:
        def ear_def(v):
            if v.co.z > 0:
                t = min(1.0, v.co.z / 0.26)
                v.co.x *= max(0.18, 1.0 - t * 0.78)
                v.co.y *= max(0.28, 1.0 - t * 0.62)
            if v.co.y < 0:
                v.co.y *= 0.55
        ear = add_sphere(side, (sgn * 0.19, -0.72, 1.48), (0.105, 0.065, 0.26), 12, 10,
                         rot=(-0.08, sgn * 0.18, 0), deform_fn=ear_def)
        finalize_mesh(ear, (0.94, 0.94, 0.94))
        ear.data.materials.append(fur_mat)

    # Long thick straight-drooping wolf tail with dark tip
    tail_pts = [(0, 0.0, 0.0), (0, 0.24, -0.06), (0, 0.50, -0.18), (0, 0.72, -0.24)]
    tail_rads = [0.09, 0.14, 0.15, 0.06]
    tail = make_tube_obj("Tail", (0, 0.68, 0.84), tail_pts, tail_rads, segs=10)
    finalize_mesh(tail, (0.94, 0.94, 0.94),
                  color_fn=lambda v, n: (0.36, 0.38, 0.42) if v.co.y > 0.52 else (0.94, 0.94, 0.94))
    tail.data.materials.append(fur_mat)

    # Long athletic wolf legs
    add_quad_legs(fur_mat, accent_mat, 0.23, -0.46, 0.48, 0.74, 0.076, paw_fwd=1.5, haunch_mult=1.45)
    export_glb("animal_wolf.glb")


# ==============================================================================
# 15. LYNX (animal_lynx.glb) - Lithe feline, fluffy cheek ruffs, tall tufted ears, short bobtail!
# ==============================================================================
def build_lynx():
    reset_scene()
    fur_mat, belly_mat, accent_mat = make_animal_mats()

    # Lithe muscular feline body (higher hind quarters for leaping!)
    def torso_def(v):
        ny = v.co.y / 0.64
        if ny > 0:
            v.co.z += 0.07 * ny
        v.co.x *= 1.0 - 0.10 * math.exp(-ny * ny * 5.0)
    body = add_sphere("Body", (0, 0, 0.78), (0.33, 0.64, 0.32), 20, 14, deform_fn=torso_def)
    finalize_mesh(body, (0.95, 0.95, 0.95))
    body.data.materials.append(fur_mat)

    belly = add_sphere("Belly", (0, -0.10, 0.68), (0.25, 0.48, 0.22), 14, 10)
    finalize_mesh(belly, (1.0, 0.98, 0.94))
    belly.data.materials.append(belly_mat)

    neck = add_cyl("Neck", (0, -0.48, 0.94), 0.18, 0.16, 0.30, 12, 4, rot=(0.48, 0, 0))
    finalize_mesh(neck, (0.95, 0.95, 0.95))
    neck.data.materials.append(fur_mat)

    # Rounded feline head + signature wide fluffy cheek ruffs!
    head = add_sphere("Head", (0, -0.66, 1.08), (0.29, 0.29, 0.27), 18, 14)
    finalize_mesh(head, (0.96, 0.96, 0.96))
    head.data.materials.append(fur_mat)

    for side, sgn in [("HeadAccent_RuffL", -1), ("HeadAccent_RuffR", 1)]:
        ruff = add_sphere(side, (sgn * 0.27, -0.64, 0.99), (0.14, 0.11, 0.15), 10, 8, rot=(0, sgn * 0.28, 0))
        finalize_mesh(ruff, (1.0, 0.98, 0.94))
        ruff.data.materials.append(belly_mat)

    # Short compact cat muzzle
    snout = add_sphere("Snout", (0, -0.92, 1.03), (0.14, 0.14, 0.11), 12, 8)
    finalize_mesh(snout, (1.0, 0.98, 0.94))
    snout.data.materials.append(belly_mat)

    nose = add_sphere("Nose", (0, -1.05, 1.06), (0.052, 0.038, 0.038), 10, 8)
    finalize_mesh(nose, (0.85, 0.50, 0.52))
    nose.data.materials.append(accent_mat)

    # Tall pointed lynx ears + iconic long dark ear tufts!
    for side, sgn in [("EarL", -1), ("EarR", 1)]:
        def ear_def(v):
            if v.co.z > 0:
                t = min(1.0, v.co.z / 0.24)
                v.co.x *= max(0.18, 1.0 - t * 0.78)
                v.co.y *= max(0.28, 1.0 - t * 0.62)
        ear = add_sphere(side, (sgn * 0.18, -0.62, 1.38), (0.10, 0.06, 0.24), 12, 10,
                         rot=(-0.06, sgn * 0.16, 0), deform_fn=ear_def)
        finalize_mesh(ear, (0.95, 0.94, 0.92))
        ear.data.materials.append(fur_mat)

        tuft = add_cyl(f"HeadAccent_Tuft{side[-1]}", (sgn * 0.21, -0.61, 1.66), 0.032, 0.006, 0.18, 8, 3,
                       rot=(0, sgn * 0.14, 0))
        finalize_mesh(tuft, (0.26, 0.22, 0.20))
        tuft.data.materials.append(accent_mat)

    # Signature short dark-tipped lynx bobtail!
    tail = add_sphere("Tail", (0, 0.66, 0.84), (0.10, 0.18, 0.10), 10, 8, rot=(0.25, 0, 0))
    finalize_mesh(tail, (0.94, 0.92, 0.90),
                  color_fn=lambda v, n: (0.24, 0.20, 0.18) if v.co.y > 0.06 else (0.95, 0.94, 0.92))
    tail.data.materials.append(fur_mat)

    # Long powerful feline legs (big snowshoe paws!)
    add_quad_legs(fur_mat, accent_mat, 0.22, -0.40, 0.42, 0.70, 0.078, paw_fwd=1.65, haunch_mult=1.55)
    export_glb("animal_lynx.glb")


# ==============================================================================
# 16. BOAR (animal_boar.glb) - Barrel chest, bristly spine crest, flat pig snout, curved ivory tusks!
# ==============================================================================
def build_boar():
    reset_scene()
    fur_mat, belly_mat, accent_mat = make_animal_mats()

    # Heavy barrel-chested wild boar torso sloping toward rump
    def torso_def(v):
        ny = v.co.y / 0.66
        nz = v.co.z / 0.44
        if ny < 0:
            v.co.x *= 1.0 + 0.16 * (-ny)
            if nz > 0:
                v.co.z += 0.10 * (-ny) * nz
        else:
            v.co.x *= 1.0 - 0.16 * ny
            if nz > 0:
                v.co.z -= 0.08 * ny * nz
    body = add_sphere("Body", (0, 0, 0.66), (0.46, 0.66, 0.44), 20, 14, deform_fn=torso_def)
    finalize_mesh(body, (0.94, 0.94, 0.94))
    body.data.materials.append(fur_mat)

    # Bristly wild boar mane / spine crest ridge!
    crest = add_sphere("SpineCrest", (0, -0.14, 1.12), (0.09, 0.56, 0.14), 12, 8, rot=(-0.18, 0, 0))
    finalize_mesh(crest, (0.58, 0.52, 0.48))
    crest.data.materials.append(fur_mat)

    # Heavy wedge-shaped boar head
    head = add_sphere("Head", (0, -0.66, 0.80), (0.34, 0.36, 0.32), 18, 12)
    finalize_mesh(head, (0.95, 0.95, 0.95))
    head.data.materials.append(fur_mat)

    # Tapered pig snout + flat oval snout disc!
    snout = add_cyl("Snout", (0, -1.02, 0.72), 0.13, 0.18, 0.32, 14, 5, rot=(math.pi / 2 + 0.12, 0, 0))
    finalize_mesh(snout, (1.0, 0.94, 0.90))
    snout.data.materials.append(belly_mat)

    nose = add_cyl("Nose", (0, -1.19, 0.70), 0.13, 0.13, 0.05, 14, 2, rot=(math.pi / 2, 0, 0))
    finalize_mesh(nose, (0.88, 0.76, 0.72))
    nose.data.materials.append(belly_mat)

    # Twin curved upward ivory tusks!
    for side, sgn in [("HeadAccent_TuskL", -1), ("HeadAccent_TuskR", 1)]:
        tusk = make_tube_obj(side, (sgn * 0.14, -0.96, 0.65), [
            (0.0, 0.0, 0.0),
            (sgn * 0.10, -0.06, 0.06),
            (sgn * 0.14, -0.08, 0.22),
            (sgn * 0.10, -0.05, 0.34),
        ], [0.042, 0.034, 0.022, 0.006], segs=8)
        finalize_mesh(tusk, (1.0, 0.98, 0.94))
        tusk.data.materials.append(accent_mat)

    # Pointed boar ears
    for side, sgn in [("EarL", -1), ("EarR", 1)]:
        ear = add_sphere(side, (sgn * 0.24, -0.56, 1.08), (0.09, 0.055, 0.18), 10, 8, rot=(0.12, sgn * 0.45, 0))
        finalize_mesh(ear, (0.94, 0.92, 0.90))
        ear.data.materials.append(fur_mat)

    # Short tufted boar tail
    tail = make_tube_obj("Tail", (0, 0.64, 0.66), [(0, 0, 0), (0, 0.16, -0.06), (0, 0.24, -0.20)], [0.045, 0.035, 0.05], segs=8)
    finalize_mesh(tail, (0.86, 0.84, 0.82))
    tail.data.materials.append(fur_mat)

    add_quad_legs(fur_mat, accent_mat, 0.28, -0.40, 0.42, 0.48, 0.092, sock_ratio=0.18, hoof=True)
    export_glb("animal_boar.glb")


# ==============================================================================
# 17. TURKEY (animal_turkey.glb) - Plump round body, red wattle/snood, GIANT fanned tail feathers!
# ==============================================================================
def build_turkey():
    reset_scene()
    fur_mat, belly_mat, accent_mat = make_animal_mats()

    # Plump rounded turkey body
    body = add_sphere("Body", (0, 0.0, 0.68), (0.44, 0.50, 0.42), 20, 14)
    finalize_mesh(body, (0.94, 0.94, 0.94))
    body.data.materials.append(fur_mat)

    belly = add_sphere("Belly", (0, -0.22, 0.64), (0.35, 0.34, 0.32), 14, 10)
    finalize_mesh(belly, (1.0, 0.96, 0.90))
    belly.data.materials.append(belly_mat)

    # Upright curved turkey neck
    neck = add_cyl("Neck", (0, -0.34, 1.06), 0.14, 0.11, 0.42, 12, 5, rot=(0.18, 0, 0))
    finalize_mesh(neck, (0.96, 0.92, 0.90))
    neck.data.materials.append(accent_mat)

    # Small turkey head + bright red wattle & snood!
    head = add_sphere("Head", (0, -0.38, 1.32), (0.20, 0.21, 0.19), 16, 12)
    finalize_mesh(head, (0.98, 0.94, 0.92))
    head.data.materials.append(accent_mat)

    def beak_def(v):
        if v.co.y < 0:
            t = min(1.0, -v.co.y / 0.18)
            v.co.x *= max(0.20, 1.0 - t * 0.78)
            v.co.z *= max(0.24, 1.0 - t * 0.72)
    beak = add_sphere("Snout", (0, -0.58, 1.29), (0.08, 0.18, 0.075), 12, 8, deform_fn=beak_def)
    finalize_mesh(beak, (1.0, 0.92, 0.72))
    beak.data.materials.append(belly_mat)

    wattle = add_sphere("HeadAccent_Wattle", (0, -0.50, 1.13), (0.075, 0.085, 0.14), 10, 8)
    finalize_mesh(wattle, (1.0, 0.92, 0.92))
    wattle.data.materials.append(accent_mat)

    # GIANT spectacular fanned turkey tail (9 scalloped radial feathers in one Tail mesh!)
    t_mesh = bpy.data.meshes.new("Tail")
    t_obj = bpy.data.objects.new("Tail", t_mesh)
    bpy.context.collection.objects.link(t_obj)
    bm = bmesh.new()
    num_feathers = 9
    for i in range(num_feathers):
        ang = ((i / (num_feathers - 1)) - 0.5) * math.pi * 0.88
        fx = math.sin(ang) * 0.78
        fz = math.cos(ang) * 0.78
        add_tube_to_bm(bm, [
            (0.0, 0.0, 0.0),
            (fx * 0.45, 0.08, fz * 0.45),
            (fx * 0.85, 0.12, fz * 0.85),
            (fx, 0.13, fz),
        ], [(0.05, 0.04), (0.11, 0.04), (0.13, 0.035), (0.06, 0.02)], segs=8)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(t_mesh)
    bm.free()
    t_obj.location = (0, 0.46, 0.72)
    finalize_mesh(t_obj, (0.96, 0.94, 0.90),
                  color_fn=lambda v, n: (1.0, 0.96, 0.88) if math.hypot(v.co.x, v.co.z) > 0.62 else (0.86, 0.82, 0.78))
    t_obj.data.materials.append(fur_mat)

    # Folded wings
    for name, sgn in [("WingL", -1), ("WingR", 1)]:
        w = add_sphere(name, (sgn * 0.44, 0.02, 0.68), (0.12, 0.36, 0.28), 12, 8, rot=(-0.15, sgn * 0.18, 0))
        finalize_mesh(w, (0.88, 0.88, 0.88))
        w.data.materials.append(fur_mat)

    # Sturdy bird legs
    for name, sgn in [("LegFL", -1), ("LegFR", 1)]:
        def foot_def(v, t, a):
            if t < 0.20:
                if v.co.y < 0:
                    v.co.y *= 2.4
                v.co.x *= 1.6
        leg = add_cyl(name, (sgn * 0.17, 0.0, 0.22), 0.048, 0.062, 0.44, 10, 5, deform_fn=foot_def)
        finalize_mesh(leg, (1.0, 0.92, 0.78))
        leg.data.materials.append(belly_mat)

    export_glb("animal_turkey.glb")


# ==============================================================================
# 18. DUCK (animal_duck.glb) - Boat-shaped waterfowl body, wide flat bill, webbed orange paddle feet!
# ==============================================================================
def build_duck():
    reset_scene()
    fur_mat, belly_mat, accent_mat = make_animal_mats()

    # Sleek boat-shaped horizontal duck body (cream/grey feathers)
    def body_def(v):
        ny = v.co.y / 0.54
        if ny > 0.2:
            v.co.z += (ny - 0.2) * 0.14  # Upturned duck rear!
            v.co.x *= max(0.45, 1.0 - (ny - 0.2) * 0.5)
    body = add_sphere("Body", (0, 0.02, 0.52), (0.36, 0.54, 0.31), 20, 14, deform_fn=body_def)
    finalize_mesh(body, (0.98, 0.98, 0.96))
    body.data.materials.append(belly_mat)

    # Smooth curved duck neck (mallard green!)
    neck = add_cyl("Neck", (0, -0.34, 0.86), 0.14, 0.12, 0.38, 14, 5, rot=(0.22, 0, 0))
    finalize_mesh(neck, (0.96, 0.96, 0.96))
    neck.data.materials.append(fur_mat)

    # Rounded mallard duck head (emerald green!)
    head = add_sphere("Head", (0, -0.38, 1.12), (0.24, 0.25, 0.23), 18, 12)
    finalize_mesh(head, (0.98, 0.98, 0.98))
    head.data.materials.append(fur_mat)

    # Signature WIDE, FLAT, ROUNDED ORANGE DUCK BILL!
    def bill_def(v):
        if v.co.y < 0:
            t = min(1.0, -v.co.y / 0.26)
            v.co.x *= 1.0 + 0.12 * math.sin(t * math.pi)
            v.co.z *= max(0.35, 1.0 - t * 0.55)
    bill = add_sphere("Snout", (0, -0.64, 1.07), (0.145, 0.26, 0.068), 14, 8, deform_fn=bill_def)
    finalize_mesh(bill, (1.0, 0.96, 0.88))
    bill.data.materials.append(accent_mat)

    # Folded side wings
    for name, sgn in [("WingL", -1), ("WingR", 1)]:
        w = add_sphere(name, (sgn * 0.36, 0.06, 0.54), (0.10, 0.38, 0.22), 12, 8, rot=(-0.10, sgn * 0.16, 0))
        finalize_mesh(w, (0.92, 0.92, 0.90))
        w.data.materials.append(belly_mat)

    # Perky upturned duck tail
    tail = add_sphere("Tail", (0, 0.58, 0.64), (0.14, 0.20, 0.07), 10, 6, rot=(0.55, 0, 0))
    finalize_mesh(tail, (0.94, 0.94, 0.94))
    tail.data.materials.append(fur_mat)

    # Short orange legs with WIDE WEBBED PADDLE FEET!
    for name, sgn in [("LegFL", -1), ("LegFR", 1)]:
        def web_def(v, t, a):
            if t < 0.24:
                if v.co.y < 0:
                    v.co.y *= 3.0  # Big webbed paddle forward!
                v.co.x *= 2.1
        leg = add_cyl(name, (sgn * 0.16, 0.02, 0.16), 0.052, 0.062, 0.32, 12, 5, deform_fn=web_def)
        finalize_mesh(leg, (1.0, 0.95, 0.86))
        leg.data.materials.append(accent_mat)

    export_glb("animal_duck.glb")


# ==============================================================================
# 19. FROG (animal_frog.glb) - Squat crouching amphibian, big bulging eyes on top, folded leaping hind legs!
# ==============================================================================
def build_frog():
    reset_scene()
    fur_mat, belly_mat, accent_mat = make_animal_mats()

    # Low squat crouching frog torso
    def body_def(v):
        if v.co.z < 0:
            v.co.z *= 0.72
    body = add_sphere("Body", (0, 0.06, 0.36), (0.42, 0.48, 0.29), 20, 14, rot=(-0.28, 0, 0), deform_fn=body_def)
    finalize_mesh(body, (0.96, 0.96, 0.96))
    body.data.materials.append(fur_mat)

    belly = add_sphere("Belly", (0, -0.06, 0.28), (0.35, 0.38, 0.20), 14, 10, rot=(-0.22, 0, 0))
    finalize_mesh(belly, (1.0, 1.0, 0.96))
    belly.data.materials.append(belly_mat)

    # Wide flat smiling frog head
    head = add_sphere("Head", (0, -0.32, 0.56), (0.38, 0.32, 0.22), 18, 12)
    finalize_mesh(head, (0.96, 0.96, 0.96))
    head.data.materials.append(fur_mat)

    # Wide flat frog snout/jaw
    snout = add_sphere("Snout", (0, -0.56, 0.51), (0.28, 0.16, 0.10), 14, 8)
    finalize_mesh(snout, (0.98, 0.98, 0.96))
    snout.data.materials.append(fur_mat)

    # Signature BIG BULGING FROG EYES perched high on top of the head!
    for side, sgn in [("EarL", -1), ("EarR", 1)]:
        eye = add_sphere(side, (sgn * 0.22, -0.30, 0.79), (0.135, 0.135, 0.135), 14, 10)
        finalize_mesh(eye, (0.98, 0.98, 0.98))
        eye.data.materials.append(fur_mat)

    # Splayed front frog arms with wide toe pads
    for name, sgn in [("LegFL", -1), ("LegFR", 1)]:
        def arm_def(v, t, a):
            if t < 0.25:
                v.co.x *= 1.7
                if v.co.y < 0:
                    v.co.y *= 1.9
        leg = add_cyl(name, (sgn * 0.30, -0.26, 0.18), 0.062, 0.075, 0.34, 10, 5, rot=(0, -sgn * 0.25, 0), deform_fn=arm_def)
        finalize_mesh(leg, (0.95, 0.95, 0.95))
        leg.data.materials.append(fur_mat)

    # Big folded muscular leaping hind frog legs with wide webbed feet!
    for name, sgn in [("LegBL", -1), ("LegBR", 1)]:
        def leap_def(v, t, a):
            if t > 0.40:
                v.co.x *= 1.55
                v.co.y *= 1.85
            if t < 0.24:
                if v.co.y < 0:
                    v.co.y *= 2.8
                v.co.x *= 1.8
        leg = add_cyl(name, (sgn * 0.40, 0.22, 0.22), 0.075, 0.11, 0.40, 12, 6, rot=(0.25, sgn * 0.20, 0), deform_fn=leap_def)
        finalize_mesh(leg, (0.95, 0.95, 0.95))
        leg.data.materials.append(fur_mat)

    export_glb("animal_frog.glb")


ALL_BUILDERS = {
    "fox": build_fox,
    "rabbit": build_rabbit,
    "squirrel": build_squirrel,
    "deer": build_deer,
    "raccoon": build_raccoon,
    "bear": build_bear,
    "owl": build_owl,
    "badger": build_badger,
    "hedgehog": build_hedgehog,
    "chipmunk": build_chipmunk,
    "beaver": build_beaver,
    "skunk": build_skunk,
    "porcupine": build_porcupine,
    "wolf": build_wolf,
    "lynx": build_lynx,
    "boar": build_boar,
    "turkey": build_turkey,
    "duck": build_duck,
    "frog": build_frog,
}


if __name__ == "__main__":
    # Optional filter: pass animal names after --
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    targets = args if args else list(ALL_BUILDERS.keys())
    for name in targets:
        if name in ALL_BUILDERS:
            ALL_BUILDERS[name]()
        else:
            print(f"Unknown animal: {name}")
