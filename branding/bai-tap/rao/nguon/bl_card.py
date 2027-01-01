import sys; sys.path.insert(0,"/private/tmp/claude-501/s/628622234509/scratchpad/work"); from bl_common import *
a=sys.argv[sys.argv.index('--')+1:]; pct,spp=int(a[0]),int(a[1]); s=reset(spp=spp); W,H,T=.090,.054,.0011
def face(n,img): m=mat(n,BLUE,.62); tx=teximg(m,D+img); m.node_tree.links.new(tx.outputs[0],m.node_tree.nodes['Principled BSDF'].inputs['Base Color']); return m
F,B_=face('Truoc',"tex/tx_card_f.png"),face('Sau',"tex/tx_card_b.png"); E=mat('CanhCam',ORANGE,.7); EB=mat('CanhXanh',BLUE,.7)
def card(x,y,z,rx=0,ry=0,rz=0,front=True):
    w,h,t=W/2,H/2,T/2; v=[(-w,-h,-t),(w,-h,-t),(w,h,-t),(-w,h,-t),(-w,-h,t),(w,-h,t),(w,h,t),(-w,h,t)]
    o=obj('The',v,[(4,5,6,7),(1,0,3,2),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]); me=o.data
    for m in ((F,B_,E) if front else (B_,F,EB)): me.materials.append(m)
    for i,p in enumerate(me.polygons): p.material_index=min(i,2)
    L=me.uv_layers.new()
    for pi in (0,1):
        for li,uv in zip(me.polygons[pi].loop_indices,((0,0),(1,0),(1,1),(0,1))): L.data[li].uv=uv
    o.location=(x,y,z); o.rotation_euler=(rx,ry,rz); return o
gx,gy=.1015,.0655
for j in range(-4,5):
    for i in range(-5,6):
        if (i,j)!=(0,0): card(i*gx+(j%2)*gx/2,j*gy,T/2)
card(0,0,.0185,rx=math.radians(-7),ry=math.radians(11),front=False)
obj('Ban',[(-3,-3,0),(3,-3,0),(3,3,0),(-3,3,0)],[(0,1,2,3)],mat('Ban',(.63,.67,.69,1),.9))
world((.80,.87,.93,1),.55); area((-.55,.55,.62),(0,0,0),.16,7.5,(1,.97,.93)); area((.7,-.5,.6),(0,0,0),.6,2.2,(.85,.92,1))
camera((.10,-.36,.50),(.006,-.004,0),62,4.0,(0,0,.018))
render(f"r_card{'_thu' if pct<100 else ''}.png",pct)
