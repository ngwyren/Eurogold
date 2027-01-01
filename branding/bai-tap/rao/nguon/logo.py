# Hình học của logo Rào. Trục y hướng xuống, đường chân chữ y=0.
K=0.58
def rr(x,y,w,h,tl=0,tr=0,br=0,bl=0,k=K):
    """chữ nhật bo góc, từng góc một bán kính; k nhỏ hơn -> góc căng hơn"""
    X,Y=x+w,y+h
    d=f"M{x+tl:.2f} {y:.2f}H{X-tr:.2f}"
    if tr: d+=f"C{X-tr+tr*k:.2f} {y:.2f} {X:.2f} {y+tr-tr*k:.2f} {X:.2f} {y+tr:.2f}"
    d+=f"V{Y-br:.2f}"
    if br: d+=f"C{X:.2f} {Y-br+br*k:.2f} {X-br+br*k:.2f} {Y:.2f} {X-br:.2f} {Y:.2f}"
    d+=f"H{x+bl:.2f}"
    if bl: d+=f"C{x+bl-bl*k:.2f} {Y:.2f} {x:.2f} {Y-bl+bl*k:.2f} {x:.2f} {Y-bl:.2f}"
    d+=f"V{y+tl:.2f}"
    if tl: d+=f"C{x:.2f} {y+tl-tl*k:.2f} {x+tl-tl*k:.2f} {y:.2f} {x+tl:.2f} {y:.2f}"
    return d+"Z"
def para(x,y,w,h,lean=1/3):
    """nét mưa: hình bình hành, xuống 3 sang 1; x = mép trái ở ĐỈNH"""
    dx=h*lean
    return f"M{x:.2f} {y:.2f}H{x+w:.2f}L{x+w+dx:.2f} {y+h:.2f}H{x+dx:.2f}Z"

def halfL(x,X,S,H,reach,R,r,cut=1/3):
    """nửa trái của o/a: thanh đứng + hai tay ngang vươn tới x+reach, đầu tay cắt xiên 1:3"""
    k=K; t=-X; d=H*cut
    return (f"M{x+R:.2f} {t:.2f}H{x+reach-d/2:.2f}L{x+reach+d/2:.2f} {t+H:.2f}H{x+S+r:.2f}"
            f"C{x+S+r-r*k:.2f} {t+H:.2f} {x+S:.2f} {t+H+r-r*k:.2f} {x+S:.2f} {t+H+r:.2f}"
            f"V{-H-r:.2f}C{x+S:.2f} {-H-r+r*k:.2f} {x+S+r-r*k:.2f} {-H:.2f} {x+S+r:.2f} {-H:.2f}"
            f"H{x+reach-d/2:.2f}L{x+reach+d/2:.2f} 0H{x+R:.2f}"
            f"C{x+R-R*k:.2f} 0 {x:.2f} {-R+R*k:.2f} {x:.2f} {-R:.2f}V{t+R:.2f}"
            f"C{x:.2f} {t+R-R*k:.2f} {x+R-R*k:.2f} {t:.2f} {x+R:.2f} {t:.2f}Z")
def halfR(x,X,S,H,reach,R,r,cut=1/3):
    """nửa phải: x = mép phải ngoài; tay vươn sang trái tới x-reach"""
    k=K; t=-X; d=H*cut
    return (f"M{x-R:.2f} {t:.2f}C{x-R+R*k:.2f} {t:.2f} {x:.2f} {t+R-R*k:.2f} {x:.2f} {t+R:.2f}V{-R:.2f}"
            f"C{x:.2f} {-R+R*k:.2f} {x-R+R*k:.2f} 0 {x-R:.2f} 0H{x-reach+d/2:.2f}L{x-reach-d/2:.2f} {-H:.2f}H{x-S-r:.2f}"
            f"C{x-S-r+r*k:.2f} {-H:.2f} {x-S:.2f} {-H-r+r*k:.2f} {x-S:.2f} {-H-r:.2f}V{t+H+r:.2f}"
            f"C{x-S:.2f} {t+H+r-r*k:.2f} {x-S-r+r*k:.2f} {t+H:.2f} {x-S-r:.2f} {t+H:.2f}H{x-reach+d/2:.2f}L{x-reach-d/2:.2f} {t:.2f}Z")

def v1():   # liền khối, chữ hẹp
    X,S,H,C=460,104,84,66; W=2*S+C; sp=40; out=[]; x=0
    out.append(rr(0,-X,S,X)); aw=S+C+52
    out.append(f"M{S-2} {-X}H{aw}L{aw+ (H+30)/3:.1f} {-X+H+30}H{S+C+14}V{-X+H+18}C{S+C+14} {-X+H+4} {S+C+6} {-X+H} {S+C-8} {-X+H}H{S-2}Z")
    x=aw+sp+14
    out.append(rr(x,-X,W,X,tl=128,bl=128)+rr(x+S,-X+H,C,X-2*H,33,33,33,33)); ax=x
    x+=W+sp; out.append(rr(x,-X,W,X,128,128,128,128)+rr(x+S,-X+H,C,X-2*H,33,33,33,33))
    A=216; out.append(para(ax+W/2-S/2-A/6-12,-X-58-A,S+4,A)); return out,x+W,X+58+A
def v2():   # tròn hình học
    import math
    S=98; D=330; out=[]; x=0
    def ring(cx,r,s): 
        ri=r-s; return f"M{cx-r} {-r}a{r} {r} 0 1 0 {2*r} 0a{r} {r} 0 1 0 {-2*r} 0ZM{cx-ri} {-r}a{ri} {ri} 0 1 1 {2*ri} 0a{ri} {ri} 0 1 1 {-2*ri} 0Z"
    out.append(rr(0,-D,S,D)); out.append(f"M{S-1} {-D+150}C{S-1} {-D+40} {S+60} {-D} {S+130} {-D}L{S+162} {-D+96}C{S+80} {-D+96} {S-1} {-D+130} {S-1} {-D+250}Z")
    x=S+130+46; ax=x; out.append(ring(x+D/2,D/2,S)); out.append(rr(x+D-S+14,-D,S,D)); x+=D+14+40
    out.append(ring(x+D/2,D/2,S)); A=260; out.append(para(ax+D/2-S/2-A/6,-D-46-A,S,A)); return out,x+D,D+46+A
def v4(S=104,C=66,X=470,H=86,g=24,sp=34,A=232,gap=54,R=118,r=30):   # 5 thanh rào + 1 hạt mưa
    W=2*S+C; mid=S+C/2; out=[]
    out.append(rr(0,-X,S,X))                                   # r: thanh
    hx=S+g; hh=H+54                                           # r: tay, rời khỏi thanh
    d=hh/3
    out.append(f"M{hx} {-X}H{hx+62}L{hx+62+d:.2f} {-X+hh}H{hx+d:.2f}Z")
    x=hx+62+d+sp-10; ax=x
    out.append(halfL(x,X,S,H,S+C-g,R,r,cut=0)); out.append(rr(x+S+C,-X,S,X))
    x+=W+sp; out.append(halfL(x,X,S,H,mid-g/2,R,r)); out.append(halfR(x+W,X,S,H,mid-g/2,R,r))
    out.append(para(ax+W/2-S/2-A/6-8,-X-gap-A,S,A)); return out,x+W,X+gap+A
def svg(parts,w,h,fill="#111",pad=0):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-pad} {-h-pad} {w+2*pad} {h+2*pad}" fill="{fill}" fill-rule="evenodd">'+"".join(f'<path d="{p}"/>' for p in parts)+"</svg>"
if __name__=="__main__":
    cells=""
    for n,f in (("V1 liền khối",v1),("V2 tròn",v2),("V4 năm thanh rào",v4)):
        p,w,h=f(); s=svg(p,w,h)
        cells+=f'<div><small>{n}</small><div style="height:330px">{s.replace("<svg","<svg height=330")}</div><div style="display:flex;gap:30px;align-items:end;margin-top:26px">'+"".join(s.replace("<svg",f"<svg height={q}") for q in (80,40,22,14))+"</div></div>"
    open("logo.html","w").write(f'<meta charset=utf-8><body style="margin:40px;font:14px sans-serif;background:#fff"><div style="display:flex;gap:70px">{cells}</div>')
