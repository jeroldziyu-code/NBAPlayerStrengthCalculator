"""Headless Blender 5.2 3D Asset Builder for NBA PSI v6.0 Interactive 3D Arena.

Run via:
  D:\\Blander\\blender.exe -b --factory-startup --python scripts/build_blender_3d_assets.py

Generates three compact, PBR-shaded glTF 2.0 binary (.glb) models into app/assets/models/:
  1. pro_basketball.glb  — Pebbled leather NBA basketball with recessed matte-black seam grooves
  2. nba_hoop.glb        — Arena stanchion, tempered glass backboard, red shooter's square,
                           breakaway orange rim, and sculpted 3D mesh net
  3. larry_trophy.glb    — Sculptural gleaming gold Championship Trophy (curved tapering ribbon
                           pedestal + tilted polished gold basketball crown)
"""

from __future__ import annotations

import math
from pathlib import Path

import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "app" / "assets" / "models"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_pbr_mat(
    name: str,
    color: tuple[float, float, float, float],
    metallic: float = 0.0,
    roughness: float = 0.5,
    alpha: float = 1.0,
    emission: tuple[float, float, float] | None = None,
    emission_strength: float = 0.0,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND" if hasattr(mat, "blend_method") else "HASHED"
    if emission is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def export_glb(filepath: Path) -> None:
    bpy.ops.export_scene.gltf(
        filepath=str(filepath),
        export_format="GLB",
        use_selection=False,
        export_materials="EXPORT",
        export_normals=True,
        export_texcoords=True,
        export_yup=True,
    )
    size_kb = filepath.stat().st_size / 1024.0
    print(f"[blender-v6] Exported {filepath.name} ({size_kb:.1f} KB)")


def build_pro_basketball() -> None:
    """Sculpt a true 3D NBA basketball (radius 0.125 m scaled nicely for WebGL) with recessed black seams."""
    clear_scene()
    leather = make_pbr_mat("NBA_Leather", (0.76, 0.24, 0.04, 1.0), metallic=0.04, roughness=0.46)
    seam_mat = make_pbr_mat("NBA_Seam", (0.03, 0.03, 0.035, 1.0), metallic=0.05, roughness=0.72)

    radius = 0.5
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=20, radius=radius, location=(0, 0, 0))
    ball = bpy.context.active_object
    ball.name = "ProBasketball"
    ball.data.materials.append(leather)
    ball.data.materials.append(seam_mat)

    bm = bmesh.new()
    bm.from_mesh(ball.data)
    bm.faces.ensure_lookup_table()
    # Carve subtle recessed black rubber channels along classic equatorial + meridian + curved side seams
    for f in bm.faces:
        c = f.calc_center_median().normalized()
        on_eq = abs(c.z) < 0.055
        on_mer = abs(c.x) < 0.055
        # Classic curved side rib seams
        rib = abs(abs(c.y) - (0.56 + 0.26 * (c.z * c.z - c.x * c.x))) < 0.055
        if on_eq or on_mer or rib:
            f.material_index = 1
    for v in bm.verts:
        n = v.co.normalized()
        on_eq = abs(n.z) < 0.042
        on_mer = abs(n.x) < 0.042
        rib = abs(abs(n.y) - (0.56 + 0.26 * (n.z * n.z - n.x * n.x))) < 0.042
        if on_eq or on_mer or rib:
            v.co *= 0.975
    bm.to_mesh(ball.data)
    bm.free()

    for poly in ball.data.polygons:
        poly.use_smooth = True

    export_glb(OUT_DIR / "pro_basketball.glb")


def build_nba_hoop() -> None:
    """Build a pro NBA arena basketball hoop & stanchion centered with rim at (0, 0, 3.05) facing +X.

    Coordinate convention (Blender Z-up -> glTF Y-up on export):
      - Rim center at X=0, Y=0, Z=3.05
      - Backboard at X=-0.38, Z=3.32
      - Stanchion base behind baseline at X=-2.25, Z=0
    """
    clear_scene()
    stanchion_dark = make_pbr_mat("Stanchion_Navy", (0.04, 0.08, 0.17, 1.0), metallic=0.35, roughness=0.42)
    pad_blue = make_pbr_mat("Pad_Blue", (0.09, 0.22, 0.50, 1.0), metallic=0.05, roughness=0.58)
    steel_chrome = make_pbr_mat("Steel_Chrome", (0.76, 0.80, 0.86, 1.0), metallic=0.85, roughness=0.22)
    glass_mat = make_pbr_mat("Backboard_Glass", (0.86, 0.94, 1.0, 1.0), metallic=0.08, roughness=0.10, alpha=0.28)
    frame_white = make_pbr_mat("Backboard_Frame", (0.95, 0.97, 1.0, 1.0), metallic=0.15, roughness=0.25, emission=(0.95, 0.97, 1.0), emission_strength=0.12)
    shooter_red = make_pbr_mat("Shooter_Red", (0.86, 0.08, 0.14, 1.0), metallic=0.08, roughness=0.30, emission=(0.88, 0.10, 0.16), emission_strength=0.25)
    rim_orange = make_pbr_mat("Rim_Orange", (0.95, 0.28, 0.03, 1.0), metallic=0.55, roughness=0.28)
    net_white = make_pbr_mat("Net_Cord", (0.96, 0.96, 0.94, 1.0), metallic=0.0, roughness=0.68)

    def add_box(name: str, loc: tuple, scale: tuple, mat: bpy.types.Material, rot: tuple = (0, 0, 0)):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
        obj = bpy.context.active_object
        obj.name = name
        obj.scale = scale
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        obj.data.materials.append(mat)
        return obj

    # 1. Padded Base & Vertical Support Column behind baseline
    add_box("Base_Block", (-2.35, 0.0, 0.45), (1.15, 0.86, 0.90), stanchion_dark)
    add_box("Base_Pad", (-1.75, 0.0, 1.15), (0.34, 0.56, 2.25), pad_blue)
    # Angled Boom Arm reaching forward to backboard
    add_box("Boom_Arm", (-1.12, 0.0, 2.86), (1.58, 0.24, 0.24), stanchion_dark, rot=(0.0, -0.36, 0.0))
    add_box("Back_Mount", (-0.48, 0.0, 3.22), (0.16, 0.56, 0.56), steel_chrome)

    # 2. Tempered Glass Backboard (1.83m wide x 1.07m tall) + Crisp Outer Frame + Red Shooter Square
    bx = -0.38
    bz = 3.38
    add_box("Backboard_Glass", (bx, 0.0, bz), (0.04, 1.80, 1.04), glass_mat)
    # Outer white aluminum trim rails
    add_box("Frame_Top", (bx, 0.0, bz + 0.53), (0.06, 1.88, 0.05), frame_white)
    add_box("Frame_Bot", (bx, 0.0, bz - 0.53), (0.06, 1.88, 0.05), pad_blue)
    add_box("Frame_L", (bx, -0.915, bz), (0.06, 0.05, 1.08), frame_white)
    add_box("Frame_R", (bx, 0.915, bz), (0.06, 0.05, 1.08), frame_white)
    # Inner Red Shooter's Square (0.61m x 0.46m)
    sx = bx + 0.025
    add_box("Sq_Top", (sx, 0.0, 3.50), (0.015, 0.62, 0.032), shooter_red)
    add_box("Sq_Bot", (sx, 0.0, 3.06), (0.015, 0.62, 0.032), shooter_red)
    add_box("Sq_L", (sx, -0.295, 3.28), (0.015, 0.032, 0.46), shooter_red)
    add_box("Sq_R", (sx, 0.295, 3.28), (0.015, 0.032, 0.46), shooter_red)

    # 2b. Authentic NBA Red LED 24-Second Shot Clock perched above the tempered glass backboard!
    clock_housing = make_pbr_mat("ShotClock_Housing", (0.03, 0.04, 0.07, 1.0), metallic=0.45, roughness=0.35)
    clock_led = make_pbr_mat("ShotClock_LED", (1.0, 0.14, 0.08, 1.0), metallic=0.0, roughness=0.2, emission=(1.0, 0.16, 0.08), emission_strength=3.2)
    add_box("ShotClock_Pole", (bx - 0.04, 0.0, bz + 0.66), (0.08, 0.10, 0.24), stanchion_dark)
    add_box("ShotClock_Box", (bx - 0.02, 0.0, bz + 0.90), (0.22, 0.56, 0.34), clock_housing)
    add_box("ShotClock_Glow", (bx + 0.095, 0.0, bz + 0.90), (0.015, 0.44, 0.22), clock_led)

    # 3. Rim Bracket + Breakaway Orange Torus Rim (radius 0.24m centered at X=0, Y=0, Z=3.05)
    add_box("Rim_Bracket", (-0.28, 0.0, 3.03), (0.18, 0.16, 0.11), rim_orange)
    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.24,
        minor_radius=0.020,
        major_segments=32,
        minor_segments=12,
        location=(0.0, 0.0, 3.05),
    )
    rim = bpy.context.active_object
    rim.name = "Rim_Torus"
    rim.data.materials.append(rim_orange)
    for poly in rim.data.polygons:
        poly.use_smooth = True

    # 4. Sculpted 3D Crisscross Braided Net (12 pairs of tapered white cords!)
    net_mesh = bpy.data.meshes.new("Net_Mesh")
    bm = bmesh.new()
    n_loops = 12
    top_r = 0.232
    mid_r = 0.165
    bot_r = 0.135
    z_top = 3.03
    z_mid = 2.81
    z_bot = 2.60

    def add_cord(p1: Vector, p2: Vector, rad: float = 0.0085):
        vec = p2 - p1
        length = vec.length
        if length < 1e-4:
            return
        mid = (p1 + p2) * 0.5
        rot = vec.to_track_quat("Z", "Y").to_matrix().to_4x4()
        mat = Matrix.Translation(mid) @ rot
        bmesh.ops.create_cone(
            bm,
            cap_ends=False,
            cap_tris=False,
            segments=5,
            radius1=rad,
            radius2=rad,
            depth=length,
            matrix=mat,
        )

    for i in range(n_loops):
        a0 = (i / n_loops) * math.tau
        a_next = ((i + 0.5) / n_loops) * math.tau
        a_prev = ((i - 0.5) / n_loops) * math.tau
        a_bot = ((i + 1) / n_loops) * math.tau
        p_top = Vector((math.cos(a0) * top_r, math.sin(a0) * top_r, z_top))
        p_mid_r = Vector((math.cos(a_next) * mid_r, math.sin(a_next) * mid_r, z_mid))
        p_mid_l = Vector((math.cos(a_prev) * mid_r, math.sin(a_prev) * mid_r, z_mid))
        p_bot = Vector((math.cos(a0) * bot_r, math.sin(a0) * bot_r, z_bot))
        p_bot_n = Vector((math.cos(a_bot) * bot_r, math.sin(a_bot) * bot_r, z_bot))
        add_cord(p_top, p_mid_r)
        add_cord(p_top, p_mid_l)
        add_cord(p_mid_r, p_bot)
        add_cord(p_mid_r, p_bot_n)

    bm.to_mesh(net_mesh)
    bm.free()
    net_obj = bpy.data.objects.new("Hoop_Net", net_mesh)
    bpy.context.collection.objects.link(net_obj)
    net_obj.data.materials.append(net_white)

    export_glb(OUT_DIR / "nba_hoop.glb")


def build_larry_trophy() -> None:
    """Sculpt a gleaming metallic 3D Championship Trophy (Larry O'Brien inspired)."""
    clear_scene()
    gold_polished = make_pbr_mat("Trophy_Gold", (0.98, 0.78, 0.24, 1.0), metallic=0.96, roughness=0.14)
    gold_satin = make_pbr_mat("Trophy_Gold_Satin", (0.88, 0.66, 0.18, 1.0), metallic=0.88, roughness=0.28)
    obsidian_base = make_pbr_mat("Trophy_Obsidian", (0.04, 0.05, 0.08, 1.0), metallic=0.25, roughness=0.18)
    seam_dark = make_pbr_mat("Trophy_Seam", (0.52, 0.36, 0.08, 1.0), metallic=0.92, roughness=0.35)

    # Two-tier sculpted dark obsidian & gold-trimmed base discs
    bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=0.62, depth=0.14, location=(0, 0, 0.07))
    b1 = bpy.context.active_object
    b1.name = "Base_Lower"
    b1.data.materials.append(obsidian_base)

    bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=0.52, depth=0.14, location=(0, 0, 0.21))
    b2 = bpy.context.active_object
    b2.name = "Base_Upper"
    b2.data.materials.append(gold_satin)

    # Sweeping curved fluted net-column pedestal rising gracefully to hold the ball
    col_mesh = bpy.data.meshes.new("Trophy_Column")
    bm = bmesh.new()
    rings = 18
    segs = 28
    ring_verts = []
    for r in range(rings):
        t = r / (rings - 1)
        z = 0.26 + t * 1.15
        # Graceful hourglass-to-flare silhouette with slight forward lean!
        rad = 0.36 * (1 - t) ** 1.3 + 0.14 + 0.22 * (t ** 2.4)
        lean_x = 0.14 * (t ** 1.8)
        v_ring = []
        for s in range(segs):
            ang = (s / segs) * math.tau
            flute = 1.0 + 0.045 * math.cos(ang * 8) * (0.3 + 0.7 * t)
            x = lean_x + math.cos(ang) * rad * flute
            y = math.sin(ang) * rad * flute
            v_ring.append(bm.verts.new((x, y, z)))
        ring_verts.append(v_ring)
    for r in range(rings - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((ring_verts[r][s], ring_verts[r][sn], ring_verts[r + 1][sn], ring_verts[r + 1][s]))
    bm.to_mesh(col_mesh)
    bm.free()
    col_obj = bpy.data.objects.new("Trophy_Column", col_mesh)
    bpy.context.collection.objects.link(col_obj)
    col_obj.data.materials.append(gold_satin)
    for poly in col_obj.data.polygons:
        poly.use_smooth = True

    # Golden Crown Rim Collar at top of column
    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.36,
        minor_radius=0.032,
        major_segments=36,
        minor_segments=12,
        location=(0.14, 0.0, 1.42),
        rotation=(0.0, 0.18, 0.0),
    )
    collar = bpy.context.active_object
    collar.name = "Trophy_Collar"
    collar.data.materials.append(gold_polished)
    for poly in collar.data.polygons:
        poly.use_smooth = True

    # Polished Gold Regulation Basketball perched on the tilted rim!
    bpy.ops.mesh.primitive_uv_sphere_add(segments=36, ring_count=22, radius=0.40, location=(0.24, 0.0, 1.78))
    gball = bpy.context.active_object
    gball.name = "Trophy_Gold_Ball"
    gball.data.materials.append(gold_polished)
    gball.data.materials.append(seam_dark)
    bm2 = bmesh.new()
    bm2.from_mesh(gball.data)
    bm2.faces.ensure_lookup_table()
    for f in bm2.faces:
        c = f.calc_center_median().normalized()
        if abs(c.z) < 0.05 or abs(c.x) < 0.05 or abs(abs(c.y) - (0.56 + 0.24 * (c.z * c.z - c.x * c.x))) < 0.05:
            f.material_index = 1
    bm2.to_mesh(gball.data)
    bm2.free()
    for poly in gball.data.polygons:
        poly.use_smooth = True

    export_glb(OUT_DIR / "larry_trophy.glb")


def build_arena_jumbotron() -> None:
    """Sculpt a dramatic 4-sided suspended NBA Center-Hung Arena Jumbotron."""
    clear_scene()
    truss_mat = make_pbr_mat("Jumbotron_Truss", (0.06, 0.08, 0.13, 1.0), metallic=0.78, roughness=0.32)
    gold_trim = make_pbr_mat("Jumbotron_Gold", (0.98, 0.76, 0.20, 1.0), metallic=0.92, roughness=0.18, emission=(0.98, 0.72, 0.15), emission_strength=0.65)
    screen_blue = make_pbr_mat("Jumbotron_ScreenBlue", (0.08, 0.28, 0.78, 1.0), metallic=0.10, roughness=0.20, emission=(0.14, 0.48, 1.0), emission_strength=2.2)
    screen_red = make_pbr_mat("Jumbotron_ScreenRed", (0.85, 0.10, 0.22, 1.0), metallic=0.10, roughness=0.20, emission=(1.0, 0.14, 0.26), emission_strength=2.0)
    ring_led = make_pbr_mat("Jumbotron_RingLED", (0.85, 0.88, 0.94, 1.0), metallic=0.6, roughness=0.25, emission=(0.45, 0.65, 1.0), emission_strength=0.65)

    def add_box(name, loc, scale, mat):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
        obj = bpy.context.active_object
        obj.name = name
        obj.scale = scale
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        obj.data.materials.append(mat)
        return obj

    # Core structural frame
    add_box("Jumbotron_Core", (0, 0, 0), (5.4, 3.6, 2.2), truss_mat)
    # 4 glowing LED broadcast screens (Front/Back Blue, Sides Red)
    add_box("Screen_Front", (0, -1.84, 0.05), (4.8, 0.08, 1.65), screen_blue)
    add_box("Screen_Back", (0, 1.84, 0.05), (4.8, 0.08, 1.65), screen_blue)
    add_box("Screen_Left", (-2.74, 0, 0.05), (0.08, 3.1, 1.65), screen_red)
    add_box("Screen_Right", (2.74, 0, 0.05), (0.08, 3.1, 1.65), screen_red)

    # Top & Bottom Illuminated Gold Championship Ribbons
    bpy.ops.mesh.primitive_torus_add(major_radius=3.55, minor_radius=0.10, major_segments=48, minor_segments=10, location=(0, 0, 1.28))
    top_ring = bpy.context.active_object
    top_ring.name = "Jumbotron_TopRing"
    top_ring.scale = (1.0, 0.72, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    top_ring.data.materials.append(gold_trim)

    bpy.ops.mesh.primitive_torus_add(major_radius=3.15, minor_radius=0.12, major_segments=48, minor_segments=10, location=(0, 0, -1.25))
    bot_ring = bpy.context.active_object
    bot_ring.name = "Jumbotron_BotRing"
    bot_ring.scale = (1.0, 0.72, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    bot_ring.data.materials.append(ring_led)

    # 4 vertical suspension cables going up into arena rafters
    for sx in (-2.1, 2.1):
        for sy in (-1.3, 1.3):
            bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.055, depth=5.5, location=(sx, sy, 3.8))
            cab = bpy.context.active_object
            cab.name = f"Cable_{sx}_{sy}"
            cab.data.materials.append(truss_mat)

    export_glb(OUT_DIR / "arena_jumbotron.glb")


def build_mystery_pack_3d() -> None:
    """Sculpt a sleek Pearl-White & NBA Royal-Blue/Crimson 3D pillow-pouch Booster Pack split into `PackTopCap` and `PackBody`!"""
    clear_scene()
    # Predominantly clean satin pearl-white metallic foil + authentic NBA Blue (#1D428A) & NBA Red (#C8102E) accents!
    foil_white = make_pbr_mat("Pack_FoilWhite", (0.94, 0.95, 0.97, 1.0), metallic=0.28, roughness=0.20)
    foil_nba_blue = make_pbr_mat("Pack_FoilBlue", (0.04, 0.16, 0.48, 1.0), metallic=0.58, roughness=0.22)
    foil_nba_red = make_pbr_mat("Pack_FoilRed", (0.76, 0.04, 0.14, 1.0), metallic=0.58, roughness=0.22)
    silver_chrome = make_pbr_mat("Pack_SilverCrimp", (0.86, 0.89, 0.94, 1.0), metallic=0.92, roughness=0.16)
    gold_accent = make_pbr_mat("Pack_GoldAccent", (0.96, 0.78, 0.28, 1.0), metallic=0.94, roughness=0.16)
    energy_core = make_pbr_mat("Pack_EnergyCore", (0.95, 0.97, 1.0, 1.0), metallic=0.05, roughness=0.1, emission=(0.75, 0.88, 1.0), emission_strength=2.2)

    # 1. `PackBody`: Sculpted pillowed pearl-white metallic pouch (width 1.84, height 2.34)
    body_mesh = bpy.data.meshes.new("PackBody_Mesh")
    bm = bmesh.new()
    nx, nz = 22, 26
    w_half, h_bot, h_top = 0.92, -1.34, 0.92
    front_grid = []
    back_grid = []
    for iz in range(nz + 1):
        vz = iz / nz
        z = h_bot + vz * (h_top - h_bot)
        z_puff = math.sin(vz * math.pi) ** 0.70
        row_f = []
        row_b = []
        for ix in range(nx + 1):
            vx = ix / nx
            x = -w_half + vx * (2.0 * w_half)
            x_puff = math.sin(vx * math.pi) ** 0.62
            wrinkle = 0.011 * math.sin(vx * 10.0 + vz * 6.0)
            y = 0.026 + 0.20 * z_puff * x_puff + wrinkle
            row_f.append(bm.verts.new((x, -y, z)))
            row_b.append(bm.verts.new((x, y, z)))
        front_grid.append(row_f)
        back_grid.append(row_b)

    for iz in range(nz):
        for ix in range(nx):
            f1 = bm.faces.new((front_grid[iz][ix], front_grid[iz][ix + 1], front_grid[iz + 1][ix + 1], front_grid[iz + 1][ix]))
            f2 = bm.faces.new((back_grid[iz][ix + 1], back_grid[iz][ix], back_grid[iz + 1][ix], back_grid[iz + 1][ix + 1]))
            # Clean predominantly PEARL-WHITE front with sleek NBA Blue upper-left & NBA Red lower-right corner stripes!
            vx = (ix + 0.5) / nx
            vz = (iz + 0.5) / nz
            if (vx < 0.14 and vz > 0.42) or (vz > 0.88 and vx < 0.50):
                mat_i = 1  # NBA Royal Blue accent band
            elif (vx > 0.86 and vz < 0.58) or (vz < 0.12 and vx >= 0.50):
                mat_i = 2  # NBA Crimson Red accent band
            else:
                mat_i = 0  # Clean Satin Pearl-White Foil Body!
            f1.material_index = mat_i
            f2.material_index = mat_i

    for iz in range(nz):
        bm.faces.new((back_grid[iz][0], front_grid[iz][0], front_grid[iz + 1][0], back_grid[iz + 1][0])).material_index = 1
        bm.faces.new((front_grid[iz][nx], back_grid[iz][nx], back_grid[iz + 1][nx], front_grid[iz + 1][nx])).material_index = 2
    for ix in range(nx):
        bm.faces.new((back_grid[0][ix], back_grid[0][ix + 1], front_grid[0][ix + 1], front_grid[0][ix])).material_index = 3
        bm.faces.new((front_grid[nz][ix], front_grid[nz][ix + 1], back_grid[nz][ix + 1], back_grid[nz][ix])).material_index = 5

    bm.to_mesh(body_mesh)
    bm.free()
    body_obj = bpy.data.objects.new("PackBody", body_mesh)
    bpy.context.collection.objects.link(body_obj)
    for m in (foil_white, foil_nba_blue, foil_nba_red, silver_chrome, gold_accent, energy_core):
        body_obj.data.materials.append(m)
    for poly in body_obj.data.polygons:
        poly.use_smooth = True

    # Bottom Brushed Platinum Crimp Seal Bar parented to PackBody
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, h_bot - 0.11))
    bot_crimp = bpy.context.active_object
    bot_crimp.name = "PackBotCrimp"
    bot_crimp.scale = (1.88, 0.055, 0.22)
    bpy.ops.object.transform_apply(scale=True)
    bot_crimp.data.materials.append(silver_chrome)
    bot_crimp.parent = body_obj

    # Clean Modern NBA Tri-Color Vertical Shield Emblem + Sculpted Silver/Gold Basketball Relief on Front
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(-0.18, -0.225, -0.14))
    shield_l = bpy.context.active_object
    shield_l.name = "PackShieldBlue"
    shield_l.scale = (0.34, 0.04, 0.78)
    bpy.ops.object.transform_apply(scale=True)
    shield_l.data.materials.append(foil_nba_blue)
    shield_l.parent = body_obj

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.18, -0.225, -0.14))
    shield_r = bpy.context.active_object
    shield_r.name = "PackShieldRed"
    shield_r.scale = (0.34, 0.04, 0.78)
    bpy.ops.object.transform_apply(scale=True)
    shield_r.data.materials.append(foil_nba_red)
    shield_r.parent = body_obj

    # Sculpted Chrome Ring + Embossed Metallic Pearl/Gold Basketball Medallion centered over the NBA Shield
    bpy.ops.mesh.primitive_torus_add(major_radius=0.38, minor_radius=0.042, major_segments=36, minor_segments=12, location=(0, -0.245, -0.14), rotation=(math.pi / 2, 0, 0))
    crest_ring = bpy.context.active_object
    crest_ring.name = "PackCrestRing"
    crest_ring.data.materials.append(silver_chrome)
    crest_ring.parent = body_obj

    bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=16, radius=0.30, location=(0, -0.235, -0.14))
    crest_ball = bpy.context.active_object
    crest_ball.name = "PackCrestBall"
    crest_ball.scale = (1.0, 0.34, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    crest_ball.data.materials.append(foil_white)
    crest_ball.parent = body_obj

    # Sleek Horizontal Metallic Accent Bars framing the white front face
    for tag, zpos, mat in (("BarTopBlue", 0.56, foil_nba_blue), ("BarBotRed", -0.84, foil_nba_red)):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, -0.165, zpos))
        bar = bpy.context.active_object
        bar.name = tag
        bar.scale = (1.42, 0.032, 0.055)
        bpy.ops.object.transform_apply(scale=True)
        bar.data.materials.append(mat)
        bar.parent = body_obj

    # 2. `PackTopCap`: Separate tearable Brushed Platinum Top Foil Strip with NBA Blue/Red tear notch accent!
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, h_top + 0.16))
    top_cap = bpy.context.active_object
    top_cap.name = "PackTopCap"
    top_cap.scale = (1.88, 0.065, 0.30)
    bpy.ops.object.transform_apply(scale=True)
    top_cap.data.materials.append(silver_chrome)

    # Crisp NBA Blue & Red perforation trim bar right at the bottom edge of PackTopCap!
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(-0.47, -0.038, h_top + 0.04))
    t_blue = bpy.context.active_object
    t_blue.name = "TearTrimBlue"
    t_blue.scale = (0.94, 0.015, 0.045)
    bpy.ops.object.transform_apply(scale=True)
    t_blue.data.materials.append(foil_nba_blue)
    t_blue.parent = top_cap

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.47, -0.038, h_top + 0.04))
    t_red = bpy.context.active_object
    t_red.name = "TearTrimRed"
    t_red.scale = (0.94, 0.015, 0.045)
    bpy.ops.object.transform_apply(scale=True)
    t_red.data.materials.append(foil_nba_red)
    t_red.parent = top_cap

    # 14 sculptural 3D serrated platinum zigzag teeth along top edge of PackTopCap!
    for i in range(14):
        tx = -0.865 + (i + 0.5) * (1.73 / 14)
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.065, radius2=0.0, depth=0.11, location=(tx, 0, h_top + 0.34))
        tooth = bpy.context.active_object
        tooth.name = f"TopTooth_{i}"
        tooth.data.materials.append(silver_chrome)
        tooth.parent = top_cap

    export_glb(OUT_DIR / "mystery_pack_3d.glb")


if __name__ == "__main__":
    print(f"[blender-v7] Running inside Blender {bpy.app.version_string}")
    build_pro_basketball()
    build_nba_hoop()
    build_larry_trophy()
    build_arena_jumbotron()
    build_mystery_pack_3d()
    print("[blender-v7] All 5 Blender 3D GLB assets built successfully!")
