import sys; sys.path.insert(0,"/private/tmp/claude-501/s/628622234509/scratchpad/work"); from bl_common import *
a=sys.argv[sys.argv.index('--')+1:]; mode,pct,spp=a[0],int(a[1]),int(a[2]); s=reset(spp=spp); night=mode=='dem'
with bpy.data.libraries.load(D+"poncho_mesh.blend") as (f,t): t.meshes=['PonchoM']
o=bpy.data.objects.new('Poncho',t.meshes[0]); bpy.context.collection.objects.link(o); sb=o.modifiers.new('S','SUBSURF'); sb.render_levels=2
m=bpy.data.materials.new('Nilong'); m.use_nodes=True; nt=m.node_tree; N=nt.nodes; Lk=nt.links; outn=N['Material Output']; o.data.materials.clear(); o.data.materials.append(m); p1=N['Principled BSDF']; p2=N.new('ShaderNodeBsdfPrincipled')
tx=teximg(m,D+"tex/tx_poncho.png"); mk=teximg(m,D+"tex/tx_mask.png",True); geo=N.new('ShaderNodeNewGeometry'); mix=N.new('ShaderNodeMixShader')
Lk.new(tx.outputs[0],p1.inputs['Base Color']); p2.inputs['Base Color'].default_value=ORANGE
for p in (p1,p2): p.inputs['Roughness'].default_value=.38; p.inputs['Coat Weight'].default_value=.25; p.inputs['Coat Roughness'].default_value=.25
nz=N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value=55; nz.inputs['Detail'].default_value=3; bp=N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=.10; bp.inputs['Distance'].default_value=.004
Lk.new(nz.outputs[0],bp.inputs['Height']); [Lk.new(bp.outputs[0],p.inputs['Normal']) for p in (p1,p2)]
Lk.new(geo.outputs['Backfacing'],mix.inputs[0]); Lk.new(p2.outputs[0],mix.inputs[1]); Lk.new(p1.outputs[0],mix.inputs[2]); Lk.new(mix.outputs[0],outn.inputs['Surface'])
steel=mat('Day',(.25,.27,.29,1),.35,.9); wood=mat('Kep',(.55,.40,.24,1),.6)
rod('Day',(-5,0,1.945),(5,0,1.945),.004,steel)
for x in (-.60,.59): 
    for dy in (-.011,.011): box('Kep',(x,dy-.006,1.945),(.013,.008,.075),wood,.002)
if night:
    # phản quang: nét in phát sáng theo luồng đèn pha
    tc=N.new('ShaderNodeTexCoord'); vm=N.new('ShaderNodeVectorMath'); vm.operation='DISTANCE'; vm.inputs[1].default_value=(-.10,0,1.05); mr=N.new('ShaderNodeMapRange'); mr.interpolation_type='SMOOTHERSTEP'
    mr.inputs['From Min'].default_value=.10; mr.inputs['From Max'].default_value=.86; mr.inputs['To Min'].default_value=1; mr.inputs['To Max'].default_value=.015
    mu=N.new('ShaderNodeMath'); mu.operation='MULTIPLY'; mu2=N.new('ShaderNodeMath'); mu2.operation='MULTIPLY'; mu2.inputs[1].default_value=1.5
    Lk.new(geo.outputs['Position'],vm.inputs[0]); Lk.new(vm.outputs['Value'],mr.inputs[0]); Lk.new(mr.outputs[0],mu.inputs[0]); Lk.new(mk.outputs[0],mu.inputs[1]); Lk.new(mu.outputs[0],mu2.inputs[0]); Lk.new(mu2.outputs[0],p1.inputs['Emission Strength']); p1.inputs['Emission Color'].default_value=(.90,.96,1,1)
    world((.01,.013,.02,1),.35); cyc(2.2,mat('Nen',(.03,.035,.045,1),.6))
    sp=bpy.data.lights.new('Pha','SPOT'); sp.energy=55; sp.spot_size=.42; sp.spot_blend=.9; sp.color=(1,.95,.86); so=bpy.data.objects.new('Pha',sp); bpy.context.collection.objects.link(so); so.location=(-.5,-4.4,.8); so.rotation_euler=(Vector((-.05,0,1.1))-so.location).to_track_quat('-Z','Y').to_euler()
    area((2.6,1.2,2.2),(0,0,1.3),.8,26,(1,.30,.10)); area((-3,.9,2.4),(0,0,1.4),1,14,(.35,.55,1))
    camera((.45,-3.9,1.15),(.0,0,1.285),49)
else:
    world((.78,.86,.93,1),.55); cyc(1.5,mat('Nen',(.44,.49,.52,1),.85))
    area((-3.2,-3.0,3.6),(0,0,1.3),1.1,250,(1,.97,.93)); area((3.2,-1.4,1.8),(0,0,1.2),1.6,38,(.80,.90,1))
    camera((.55,-3.9,1.30),(.0,0,1.285),49)
render(f"r_{mode}{'_thu' if pct<100 else ''}.png",pct)
