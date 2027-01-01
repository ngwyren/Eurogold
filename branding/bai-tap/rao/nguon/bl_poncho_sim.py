import sys; sys.path.insert(0,"/private/tmp/claude-501/s/628622234509/scratchpad/work"); from bl_common import *
import time; t0=time.time(); random.seed(4); s=reset()
NX,NY=96,150; WX,LY=1.4,2.2; VL=.405; Z0=1.95; off=.012; verts=[];uv=[]
def wob(x,d): return .018*math.sin(x*9+.6)*min(1,d*3)+.010*math.sin(x*21+1.7+d*2)*min(1,d*3)
for j in range(NY+1):
    v=j/NY; d=(v-VL)*LY
    for i in range(NX+1):
        u=i/NX; x=(u-.5)*WX*.955
        y=(-off if d>0 else off) if abs(d)>.02 else -off*d/.02
        w=wob(x,abs(d)); verts.append((x,y-abs(w)*1.2 if d>0 else y+abs(w)*1.2,Z0-abs(d)+random.uniform(-.0005,.0005))); uv.append((u,1-v))
faces=[(j*(NX+1)+i,j*(NX+1)+i+1,(j+1)*(NX+1)+i+1,(j+1)*(NX+1)+i) for j in range(NY) for i in range(NX)]
o=obj('Poncho',verts,faces,None,True); L=o.data.uv_layers.new(name='UV')
for lp in o.data.loops: L.data[lp.index].uv=uv[lp.vertex_index]
pin=o.vertex_groups.new(name='PIN_Cloth'); jl=round(VL*NY); cj=[]
for j in (jl-1,jl,jl+1): pin.add([j*(NX+1)+i for i in range(NX+1)],1,'REPLACE')
for j in range(NY-3,NY+1):
    for i in range(NX-3,NX+1): cj.append(j*(NX+1)+i)
pin.add(cj,1,'REPLACE')
o.shape_key_add(name='Basis'); A=o.shape_key_add(name='giua'); B=o.shape_key_add(name='tren'); c0=Vector(verts[cj[-1]])
for k in cj:
    r=Vector(verts[k])-c0; A.data[k].co=Vector((.58,-.36,.86))+r; B.data[k].co=Vector((.27,-.085,1.04))+Vector((-r.z*.7,-.01,-r.x*.7))
for key,fr in ((A,((1,0),(28,1),(56,0))),(B,((1,0),(28,0),(56,1)))):
    for f,val in fr: key.value=val; key.keyframe_insert('value',frame=f)
c=o.modifiers.new('Cloth','CLOTH'); cs=c.settings; cs.vertex_group_mass='PIN_Cloth'; cs.quality=8; cs.mass=.16; cs.air_damping=1.4; cs.tension_stiffness=25; cs.compression_stiffness=25; cs.shear_stiffness=12; cs.bending_stiffness=.25; cs.tension_damping=8; cs.bending_damping=.6
cc=c.collision_settings; cc.use_self_collision=True; cc.self_distance_min=.004; cc.collision_quality=3; cc.distance_min=.004
c.point_cache.frame_end=120
for f in range(1,111): s.frame_set(f)
me=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); me.name='PonchoM'
bpy.data.libraries.write(D+"poncho_mesh.blend",{me}); print("SIM xong",round(time.time()-t0,1),"s",len(me.vertices))
