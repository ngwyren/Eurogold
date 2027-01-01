import bpy, math, os, random, bmesh
from mathutils import Vector
D="/private/tmp/claude-501/s/628622234509/scratchpad/work/"
def hexc(h,a=1): 
    c=[int(h[i:i+2],16)/255 for i in (1,3,5)]; return tuple((x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4) for x in c)+(a,)
BLUE,ORANGE,INK,NYLON=map(hexc,("#0B57D0","#FF6B1A","#12171F","#EDF1F3"))
def reset(w=1920,h=1080,spp=96,exposure=0.0):
    bpy.ops.wm.read_factory_settings(use_empty=True); s=bpy.context.scene
    s.render.engine='CYCLES'; p=bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type='METAL'; p.get_devices()
    for d in p.devices: d.use=(d.type=='METAL')
    s.cycles.device='GPU'; s.cycles.samples=spp; s.cycles.use_adaptive_sampling=True; s.cycles.adaptive_threshold=.02; s.cycles.use_denoising=True; s.cycles.denoiser='OPENIMAGEDENOISE'
    s.cycles.max_bounces=8; s.cycles.caustics_reflective=False; s.cycles.caustics_refractive=False
    s.render.resolution_x=w; s.render.resolution_y=h; s.view_settings.view_transform='Khronos PBR Neutral'; s.view_settings.exposure=exposure
    s.render.image_settings.file_format='PNG'; s.world=bpy.data.worlds.new('W'); s.world.use_nodes=True; return s
def world(col,strength): 
    b=bpy.context.scene.world.node_tree.nodes['Background']; b.inputs[0].default_value=col; b.inputs[1].default_value=strength
def mat(name,col=(.8,.8,.8,1),rough=.5,metal=0,**k):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=col; b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    for a,v in k.items(): b.inputs[a].default_value=v
    return m
def teximg(m,path,noncolor=False):
    n=m.node_tree.nodes.new('ShaderNodeTexImage'); n.image=bpy.data.images.load(path); n.extension='EXTEND'
    if noncolor: n.image.colorspace_settings.name='Non-Color'
    return n
def area(loc,target,size,power,col=(1,1,1),size_y=None):
    l=bpy.data.lights.new('A','AREA'); l.energy=power; l.size=size; l.color=col
    if size_y: l.shape='RECTANGLE'; l.size_y=size_y
    o=bpy.data.objects.new('A',l); bpy.context.collection.objects.link(o); o.location=loc; o.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); return o
def camera(loc,target,lens=50,fstop=None,focus=None):
    c=bpy.data.cameras.new('CAM'); c.lens=lens; o=bpy.data.objects.new('CAM_Hero',c); bpy.context.collection.objects.link(o); o.location=loc
    o.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); bpy.context.scene.camera=o
    if fstop: c.dof.use_dof=True; c.dof.aperture_fstop=fstop; c.dof.focus_distance=(Vector(focus or target)-Vector(loc)).length
    return o
def obj(name,verts,faces,m=None,smooth=False):
    me=bpy.data.meshes.new(name); me.from_pydata(verts,[],faces); me.update(); o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o)
    if m: me.materials.append(m)
    if smooth: me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    return o
def box(name,c,s,m=None,bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=c); o=bpy.context.object; o.name=name; o.scale=s; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if m: o.data.materials.append(m)
    if bevel: b=o.modifiers.new('B','BEVEL'); b.width=bevel; b.segments=3
    return o
def rod(name,a,b,r,m):
    a,b=Vector(a),Vector(b); bpy.ops.mesh.primitive_cylinder_add(radius=r,depth=(b-a).length,location=(a+b)/2,vertices=32); o=bpy.context.object; o.rotation_euler=(b-a).to_track_quat('Z','Y').to_euler(); o.data.materials.append(m); bpy.ops.object.shade_smooth(); return o
def cyc(y,m,w=14,h=7,r=1.2,front=-6):
    pts=[(front,0)]+[(y-r+r*math.sin(a*math.pi/24),r-r*math.cos(a*math.pi/24)) for a in range(13)]+[(y,h)]
    v=[(x,p[0],p[1]) for p in pts for x in (-w/2,w/2)]; f=[(2*i,2*i+1,2*i+3,2*i+2) for i in range(len(pts)-1)]; return obj('Phong',v,f,m,True)
def render(out,pct=100):
    s=bpy.context.scene; s.render.resolution_percentage=pct; s.render.filepath=D+out; bpy.ops.render.render(write_still=True)
