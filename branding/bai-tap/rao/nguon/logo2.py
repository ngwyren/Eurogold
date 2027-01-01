from logo import rr,para,svg,K
def arch_r(x,X,S,H,arm,drop,r):
    """r: thanh + tay ngang, đầu tay cắt xiên 1:3, góc trong bo nhẹ"""
    t=-X; k=K; hx=x+S+arm
    return (f"M{x:.2f} {t:.2f}H{hx:.2f}L{hx+drop/3:.2f} {t+drop:.2f}H{x+S+r:.2f}"
            f"C{x+S+r-r*k:.2f} {t+drop:.2f} {x+S:.2f} {t+drop+r-r*k:.2f} {x+S:.2f} {t+drop+r:.2f}V0H{x:.2f}Z"), hx+drop/3
def a_shape(x,X,S,C,H,R,r,nw,nh,top=True):
    """a một tầng; rãnh xiên 1:3 tách bụng chữ với thanh đứng (bẫy mực)"""
    W=2*S+C; t=-X; k=K; sx=x+W-S
    d=f"M{x+R:.2f} {t:.2f}"
    if top: d+=f"H{sx-nw-nh/3:.2f}L{sx-nw/3:.2f} {t+nh:.2f}L{sx:.2f} {t+nh:.2f}V{t:.2f}"
    d+=f"H{x+W:.2f}V0H{sx:.2f}V{-nh:.2f}"
    d+=f"H{sx-nw*0.55-nh/3:.2f}L{sx-nw*0.55:.2f} 0" if False else f"L{sx-nw-nh/3+nh/3:.2f} 0"
    d+=f"H{x+R:.2f}C{x+R-R*k:.2f} 0 {x:.2f} {-R+R*k:.2f} {x:.2f} {-R:.2f}V{t+R:.2f}C{x:.2f} {t+R-R*k:.2f} {x+R-R*k:.2f} {t:.2f} {x+R:.2f} {t:.2f}Z"
    return d+rr(x+S,t+H,C,X-2*H,r,r,r,r), W
def word(X=460,S=104,C=70,H=86,R=124,r=35,arm=66,drop=104,sp=36,A=250,gap=52,nw=26,nh=60,top=False,acc=0,notch=True):
    out=[]; p,x=arch_r(0,X,S,H,arm,drop,16); out.append(p)
    x+=sp-16; ax=x
    if notch: p,W=a_shape(x,X,S,C,H,R,r,nw,nh,top)
    else: W=2*S+C; p=rr(x,-X,W,X,tl=R,bl=R)+rr(x+S,-X+H,C,X-2*H,r,r,r,r)
    out.append(p); x+=W+sp
    out.append(rr(x,-X,W,X,R,R,R,R)+rr(x+S,-X+H,C,X-2*H,r,r,r,r))
    out.append(para(ax+W/2-S/2-A/6-10+acc,-X-gap-A,S,A)); return out,x+W,X+gap+A,(ax,W)
if __name__=="__main__":
    opts={"a. rãnh dưới":word(),"b. rãnh trên và dưới":word(top=True),"c. không rãnh, dấu dài":word(notch=False,A=300),
          "d. hẹp hơn":word(S=96,C=58,X=470,R=112,r=29,H=80,arm=54,drop=100,sp=34,A=270),
          "e. thoáng hơn":word(S=92,C=96,X=440,R=136,r=46,H=78,arm=74,drop=96,sp=38,A=250,nw=24)}
    cells=""
    for n,(p,w,h,_) in opts.items():
        s=svg(p,w,h)
        cells+=f'<div><small>{n}</small><div>{s.replace("<svg","<svg height=330")}</div><div style="display:flex;gap:22px;align-items:end;margin-top:26px">'+"".join(s.replace("<svg",f"<svg height={q}") for q in (80,40,22,14))+"</div></div>"
    open("logo2.html","w").write(f'<meta charset=utf-8><body style="margin:40px;font:14px sans-serif;background:#fff"><div style="display:flex;gap:56px;flex-wrap:wrap">{cells}</div>')
