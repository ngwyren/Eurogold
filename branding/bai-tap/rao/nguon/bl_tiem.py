import sys; sys.path.insert(0,"/private/tmp/claude-501/s/628622234509/scratchpad/work"); from bl_common import *
a=sys.argv[sys.argv.index('--')+1:]; pct,spp=int(a[0]),int(a[1]); s=reset(spp=spp,exposure=.1); random.seed(3)
def noisy(m,scale,strength,dist,cv=None):
    nt=m.node_tree; b=nt.nodes['Principled BSDF']; n=nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=scale; n.inputs['Detail'].default_value=8
    bp=nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=strength; bp.inputs['Distance'].default_value=dist; tc=nt.nodes.new('ShaderNodeTexCoord')
    nt.links.new(tc.outputs['Object'],n.inputs['Vector']); nt.links.new(n.outputs[0],bp.inputs['Height']); nt.links.new(bp.outputs[0],b.inputs['Normal'])
    if cv:
        r=nt.nodes.new('ShaderNodeValToRGB'); e=r.color_ramp.elements; e[0].position=.35; e[1].position=.7; e[0].color,e[1].color=cv
        n2=nt.nodes.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value=1.1; n2.inputs['Detail'].default_value=6; nt.links.new(tc.outputs['Object'],n2.inputs['Vector']); nt.links.new(n2.outputs[0],r.inputs[0]); nt.links.new(r.outputs[0],b.inputs['Base Color'])
    return m
wall=noisy(mat('Vua',rough=.92),22,.25,.01,((.50,.53,.53,1),(.62,.645,.64,1))); steel=mat('Cua',(.33,.36,.38,1),.45,.6); conc=noisy(mat('Be',rough=.8),14,.3,.01,((.30,.315,.32,1),(.40,.41,.41,1)))
X,Ht,WT=1.75,2.55,6
for n,c,sz in (('T1',((-X-7)/2,.15,WT/2),(7-X,.3,WT)),('T2',((X+7)/2,.15,WT/2),(7-X,.3,WT)),('T3',(0,.15,(Ht+WT)/2),(2*X,.3,WT-Ht))): box(n,c,sz,wall)
room=mat('Phong',(.72,.74,.73,1),.9)
for c,sz in (((0,2.6,1.3),(3.9,.1,2.9)),((-1.95,1.4,1.3),(.1,2.4,2.9)),((1.95,1.4,1.3),(.1,2.4,2.9)),((0,1.4,2.75),(3.9,2.5,.1))): box('Phong',c,sz,room)
box('San',(0,1.3,.07),(3.9,2.8,.14),conc)
al=bpy.data.lights.new('Den','AREA'); al.shape='RECTANGLE'; al.size=2.8; al.size_y=.25; al.energy=80; al.color=(1,.93,.82); ao=bpy.data.objects.new('Den',al); bpy.context.collection.objects.link(ao); ao.location=(0,1.1,2.66)
bm=mat('VaiX',BLUE,.5); om=mat('VaiC',ORANGE,.5); rod('Thanh',(-1.7,2.1,1.85),(1.7,2.1,1.85),.014,steel)
for k in range(26):
    x=-1.55+k*.124; h=1.05+.05*math.sin(k*2.1); o=box('Ao',(x,2.1,1.83-h/2),(.035,.46,h),om if k in (6,17) else bm,.012); o.rotation_euler.z=random.uniform(-.12,.12)
for side in (-1,1):
    for k in range(9): rod('Song',(side*(X-.03-k*.055),.10+(k%2)*.05,.14),(side*(X-.03-k*.055),.10+(k%2)*.05,Ht),.011,steel)
    for z in (.45,1.3,2.15): rod('Ngang',(side*(X-.03),.12,z),(side*(X-.03-8*.055),.12,z),.008,steel)
box('Ray',(0,.12,Ht-.03),(2*X,.10,.06),steel)
sg=mat('Bien',BLUE,.6); tx=teximg(sg,D+"tex/tx_bien.png"); sg.node_tree.links.new(tx.outputs[0],sg.node_tree.nodes['Principled BSDF'].inputs['Base Color']); BX,BZ0,BZ1=2.0,3.40,4.30
b=obj('Bien',[(-BX,-.132,BZ0),(BX,-.132,BZ0),(BX,-.132,BZ1),(-BX,-.132,BZ1)],[(0,1,2,3)],sg); L=b.data.uv_layers.new()
for i,u in enumerate(((0,0),(1,0),(1,1),(0,1))): L.data[i].uv=u
box('Hop',(0,-.065,(BZ0+BZ1)/2),(2*BX,.13,BZ1-BZ0),mat('Vien',BLUE,.5))
m=bpy.data.materials.new('Bat'); m.use_nodes=True; nt=m.node_tree; N=nt.nodes; p1=N['Principled BSDF']; p2=N.new('ShaderNodeBsdfPrincipled'); mx=N.new('ShaderNodeMixShader'); g=N.new('ShaderNodeNewGeometry'); p1.inputs['Base Color'].default_value=BLUE; p2.inputs['Base Color'].default_value=ORANGE
for p in (p1,p2): p.inputs['Roughness'].default_value=.45
nt.links.new(g.outputs['Backfacing'],mx.inputs[0]); nt.links.new(p1.outputs[0],mx.inputs[1]); nt.links.new(p2.outputs[0],mx.inputs[2]); nt.links.new(mx.outputs[0],N['Material Output'].inputs['Surface'])
nx,ny=80,20; y0,z0,y1,z1=-.02,2.94,-1.55,2.74; v=[];f=[]
for j in range(ny+5):
    for i in range(nx+1):
        x=-2.15+4.3*i/nx; t=min(1,j/ny); sag=-.04*abs(math.sin((i/nx)*math.pi*4))*math.sin(t*math.pi)
        if j<=ny: v.append((x,y0+(y1-y0)*t,z0+(z1-z0)*t+sag))
        else: q=(j-ny)/4; v.append((x,y1-.014*math.sin(i*.8)*q,z1-.17*q))
for j in range(ny+4):
    for i in range(nx): k=j*(nx+1)+i; f.append((k,k+nx+1,k+nx+2,k+1))
obj('MaiBat',v,f,m,True)
for i in range(5): x=-2.15+4.3*i/4; rod('Khung',(x,y0,z0-.03),(x,y1,z1-.02),.013,steel)
rod('KhungN',(-2.15,y1+.02,z1-.02),(2.15,y1+.02,z1-.02),.014,steel)
box('He',(0,-1.3,.05),(40,2.9,.14),conc)
wet=noisy(mat('Duong',(.055,.06,.068,1),.3),90,.35,.006); nt=wet.node_tree; n=nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=.55; n.inputs['Detail'].default_value=3; r=nt.nodes.new('ShaderNodeValToRGB'); e=r.color_ramp.elements; e[0].position=.44; e[1].position=.56; e[0].color=(.03,.03,.03,1); e[1].color=(.42,.42,.42,1)
tc=nt.nodes.new('ShaderNodeTexCoord'); nt.links.new(tc.outputs['Object'],n.inputs['Vector']); nt.links.new(n.outputs[0],r.inputs[0]); nt.links.new(r.outputs[0],nt.nodes['Principled BSDF'].inputs['Roughness']); mm=nt.nodes.new('ShaderNodeMath'); mm.operation='MULTIPLY'; mm.inputs[1].default_value=.9; nt.links.new(r.outputs[0],mm.inputs[0]); nt.links.new(mm.outputs[0],[k for k in nt.nodes if k.type=='BUMP'][0].inputs['Strength'])
obj('Duong',[(-20,-22,0),(20,-22,0),(20,-2.7,0),(-20,-2.7,0)],[(0,1,2,3)],wet)
world((.62,.72,.82,1),.75); area((-6,-9,9),(0,0,2),6,900,(.86,.93,1)); area((0,-.9,.3),(0,-.8,3),1.8,26,(1,.9,.8))
c=camera((1.0,-7.4,.55),(.30,0,.55),29.5); c.data.shift_y=.172
render(f"r_tiem{'_thu' if pct<100 else ''}.png",pct)
