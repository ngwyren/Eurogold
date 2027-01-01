import sys; sys.path.insert(0,"/private/tmp/claude-501/s/628622234509/scratchpad/work"); from bl_common import *
import time; t0=time.time(); s=reset(); out=set()
WX,HZ=.20,.25; NX,NZ=44,55
for n in range(4):
    random.seed(10+n); g=lambda i,j:(i/NX-.5)*WX; verts=[];uv=[];idx={}
    for side in (-1,1):
        for j in range(NZ+1):
            for i in range(NX+1):
                edge=i in(0,NX) or j in(0,NZ)
                if edge and side==1: idx[1,i,j]=idx[-1,i,j]; continue
                idx[side,i,j]=len(verts); u,v=i/NX,j/NZ
                verts.append(((u-.5)*WX,side*(0 if edge else .004)+random.uniform(-.0012,.0012),(v-.5)*HZ)); uv.append((u,v))
    F=[]
    for side in (-1,1):
        for j in range(NZ):
            for i in range(NX):
                q=[idx[side,i,j],idx[side,i+1,j],idx[side,i+1,j+1],idx[side,i,j+1]]; F.append(q if side==-1 else q[::-1])
    o=obj(f'Tui{n+1}',verts,F,None,True); L=o.data.uv_layers.new(name='UV')
    for lp in o.data.loops: L.data[lp.index].uv=uv[lp.vertex_index]
    c=o.modifiers.new('Cloth','CLOTH'); cs=c.settings; cs.quality=10; cs.mass=.08; cs.use_pressure=True; cs.uniform_pressure_force=[2.2,3.2,2.7,4.0][n]; cs.effector_weights.gravity=0; cs.air_damping=3
    cs.tension_stiffness=30; cs.compression_stiffness=30; cs.shear_stiffness=15; cs.bending_stiffness=.08; cs.shrink_min=-.03; c.point_cache.frame_end=60; o.location.x=n*.5
for f in range(1,46): s.frame_set(f)
dg=bpy.context.evaluated_depsgraph_get()
for n in range(4):
    me=bpy.data.meshes.new_from_object(bpy.data.objects[f'Tui{n+1}'].evaluated_get(dg)); me.name=f'TuiM{n+1}'; out.add(me)
    print(n+1,[round(max(v.co[k] for v in me.vertices)-min(v.co[k] for v in me.vertices),3) for k in range(3)])
bpy.data.libraries.write(D+"tui_mesh.blend",out); print("SIM xong",round(time.time()-t0,1),"s")
