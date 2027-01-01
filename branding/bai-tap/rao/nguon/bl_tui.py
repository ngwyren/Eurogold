import sys; sys.path.insert(0,"/private/tmp/claude-501/s/628622234509/scratchpad/work"); from bl_common import *
a=sys.argv[sys.argv.index('--')+1:]; pct,spp=int(a[0]),int(a[1]); s=reset(spp=spp)
with bpy.data.libraries.load(D+"tui_mesh.blend") as (f,t): t.meshes=[f'TuiM{i}' for i in (1,2,3,4)]
steel=mat('Thep',(.62,.65,.68,1),.25,1); web=mat('Dai',ORANGE,.7); RZ=.50; rod('Thanh',(-3,0,RZ),(3,0,RZ),.009,steel)
nzs=[]
for i,me in enumerate(t.meshes):
    o=bpy.data.objects.new(f'Tui{i+1}',me); bpy.context.collection.objects.link(o); o.modifiers.new('S','SUBSURF').render_levels=2; me.materials.clear()
    m=mat(f'Vai{i+1}',BLUE,.5); tx=teximg(m,D+f"tex/tx_tui{i+1}.png"); nt=m.node_tree; b=nt.nodes['Principled BSDF']; nt.links.new(tx.outputs[0],b.inputs['Base Color']); b.inputs['Sheen Weight'].default_value=.12
    nz=nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value=38; nz.inputs['Detail'].default_value=4; bp=nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=.16; bp.inputs['Distance'].default_value=.003; nt.links.new(nz.outputs[0],bp.inputs['Height']); nt.links.new(bp.outputs[0],b.inputs['Normal'])
    me.materials.append(m); x=(i-1.5)*.262; rz=[.05,-.07,.04,-.05][i]; zt=max(v.co.z for v in me.vertices); ztop=sum(v.co.z for v in me.vertices if abs(v.co.x)<.012 and v.co.z>zt-.03 and abs(v.co.y)<.004)/max(1,len([1 for v in me.vertices if abs(v.co.x)<.012 and v.co.z>zt-.03 and abs(v.co.y)<.004])); o.location=(x,0,RZ-.085-ztop); o.rotation_euler=(0,0,rz)
    # quai cam vòng qua thanh
    R=.0115; path=[(-.003,-.095)]+[(-R*math.cos(k*math.pi/12),.0+R*math.sin(k*math.pi/12)) for k in range(13)]+[(.003,-.095)]; hw=.013
    v=[(x+sx*hw*math.cos(rz)-0,y+sx*hw*math.sin(rz),RZ+z) for y,z in path for sx in (-1,1)]; f=[(2*k,2*k+1,2*k+3,2*k+2) for k in range(len(path)-1)]
    w=obj('Quai',v,f,web); sd=w.modifiers.new('D','SOLIDIFY'); sd.thickness=.0018
world((.80,.87,.93,1),.50); cyc(.17,mat('Nen',(.50,.55,.58,1),.9),front=-3,r=.02)
area((-1.3,-1.5,1.7),(0,0,.3),.45,34,(1,.97,.93)); area((1.4,-1.0,.5),(0,0,.3),.8,7,(.8,.9,1))
camera((.10,-2.35,.36),(.0,0,.325),80)
render(f"r_tui{'_thu' if pct<100 else ''}.png",pct)
