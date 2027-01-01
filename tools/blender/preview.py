"""Render nhanh (Workbench) các món trong blender/tu-ao.blend hoặc blender/bep.blend để soát dáng:
... -b blender/tu-ao.blend -P tools/blender/preview.py -- renders/bl [món…]"""
import bpy, sys, math, os
from mathutils import Vector as V
out = sys.argv[sys.argv.index('--') + 1]; os.makedirs(out, exist_ok=True)
S = bpy.context.scene; S.render.engine = 'BLENDER_WORKBENCH'; S.render.resolution_x = S.render.resolution_y = 900
S.display.shading.light = 'STUDIO'; S.display.shading.color_type = 'SINGLE'; S.display.shading.single_color = (0.8, 0.78, 0.74)
S.display.shading.show_cavity = True; S.display.shading.show_shadows = True
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); S.collection.objects.link(cam); S.camera = cam
groups = {'shirt': ['SM_shirt_cloth', 'SM_shirt_btn'], 'coat': ['SM_coat_cloth', 'SM_coat_btn'], 'shoe': ['SM_shoe_upper', 'SM_shoe_sole', 'SM_shoe_lace'], 'trouser': ['SM_trouser_a'], 'fold': ['SM_fold_a'], 'bag': ['SM_bag_body', 'SM_bag_trim', 'SM_bag_handle', 'SM_bag_metal']}
views = {'shirt': [((0.25, -1.3, -0.35), (0, 0, -0.4)), ((1.1, -0.8, -0.3), (0, 0, -0.4)), ((0.35, -0.45, 0.05), (0, 0, -0.1))],
         'coat': [((0.3, -1.6, -0.45), (0, 0, -0.5)), ((1.3, -0.9, -0.4), (0, 0, -0.5))],
         'shoe': [((0.3, -0.35, 0.22), (0, 0, 0.03)), ((0.35, 0.2, 0.25), (0, 0, 0.03))],
         'trouser': [((0.45, -0.55, 0.1), (0, 0, -0.1))], 'fold': [((0.3, -0.45, 0.3), (0, 0, 0))], 'bag': [((0.4, -0.6, 0.35), (0, 0, 0.13))]}
only = sys.argv[sys.argv.index('--') + 2:]                       # vd: -- renders/bl shirt coat
kit = {}                                                          # bep.blend (kitchen.py): mỗi nhóm tự canh khung theo cỡ món
for o in S.objects:
    if o.get('nhom'): kit.setdefault(o['nhom'], []).append(o)
if kit: groups = {}
for g, os_ in kit.items():
    if only and g not in only: continue
    for o in S.objects:
        if o.type == 'MESH': o.hide_render = o not in os_
    P = [o.matrix_world @ v.co for o in os_ for v in o.data.vertices]
    lo, hi = [V([f(p[a] for p in P) for a in range(3)]) for f in (min, max)]
    c, r = (lo + hi) / 2, (hi - lo).length / 2
    d = V((0.45, -1, 0.5)).normalized(); cam.location = c + d * r * 3.1; cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = 50; cam.data.clip_start = 0.005
    S.render.resolution_x = S.render.resolution_y = 600
    S.render.filepath = os.path.join(out, f'{g}.png'); bpy.ops.render.render(write_still=True)
for g, names in groups.items():
    if only and g not in only: continue
    for o in S.objects:
        if o.type == 'MESH': o.hide_render = o.name not in names
    for k, (p, t) in enumerate(views[g]):
        cam.location = p; d = V(t) - V(p); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = 50
        S.render.filepath = os.path.join(out, f'{g}{k}.png'); bpy.ops.render.render(write_still=True)
