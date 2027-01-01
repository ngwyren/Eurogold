"""Bộ hình gốc của Rào: màu, logo, dấu huyền, hệ mưa."""
from logo import rr,para,K
from logo2 import word,a_shape
BLUE="#0B57D0"; ORANGE="#FF6B1A"; INK="#12171F"; NYLON="#EDF1F3"; SILVER="#C5CED6"
# --- logo
P,W,H_,(AX,AW)=word(X=450,S=98,C=82,H=82,R=130,r=41,arm=70,drop=100,sp=37,A=250,gap=52,nw=26,nh=58)
SP,SW,SH,_=word(X=430,S=88,C=112,H=76,R=132,r=50,arm=80,drop=92,sp=46,A=220,gap=60,nw=0,nh=0,notch=False)   # bản cỡ nhỏ
XH=450; ST=98; AC=250
LOGO="".join(P); LOGO_S="".join(SP)
def logo(h,fill,small=False,extra=""):
    d,w,hh=(LOGO_S,SW,SH) if small else (LOGO,W,H_)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 {-hh:.2f} {w:.2f} {hh:.2f}" height="{h}" width="{h*w/hh:.2f}" fill="{fill}" fill-rule="evenodd" {extra}><path d="{d}"/></svg>'
# --- biểu tượng "à": chữ a + dấu huyền, tâm quang học ở giữa
_ap,_aw=a_shape(0,450,98,82,82,130,41,26,58,False)
_acc=para(_aw/2-49-AC/6-10,-450-52-AC,98,AC)
A_D=_ap+_acc; A_W=_aw; A_H=450+52+AC
def sym(size,bg,fg,radius=0.22,scale=0.66):
    k=size*scale/A_H; x=(size-A_W*k)/2; y=size/2+A_H*k/2
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" width="{size}" height="{size}"><rect width="{size}" height="{size}" rx="{size*radius}" fill="{bg}"/>'
            f'<path transform="translate({x:.2f} {y:.2f}) scale({k:.4f})" fill="{fg}" fill-rule="evenodd" d="{A_D}"/></svg>')
# --- hệ mưa: ô rộng M, nét rộng M/8, bước M/4; mỗi nét đúng bằng dấu huyền trong logo
def rain(w,h,M,n,y0=0.0,x0=0.0,gap=0.12):
    """n: số nét mỗi ô (1..4) hoặc hàm(row,tổng hàng)->n. Trả path phủ kín w×h."""
    sw=M/8; sh=sw*AC/ST; step=sh+gap*M; rows=int(h/step)+2; d=[]
    for i in range(-1,rows):
        c=n(i,rows) if callable(n) else n
        y=y0+i*step; base=x0+(i%2)*M/2+y/3
        j0=int((-base-M)/M)-1; j1=int((w-base)/M)+2
        for j in range(j0,j1):
            for s in range(c):
                x=base+j*M+s*M/4
                if x+sw+sh/3<0 or x>w: continue
                d.append(f"M{x:.1f} {y:.1f}h{sw:.1f}l{sh/3:.1f} {sh:.1f}h{-sw:.1f}z")
    return "".join(d)
def rain_svg(w,h,M,n,bg,fg,attrs="",**k):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" {attrs}>'
            f'<rect width="{w}" height="{h}" fill="{bg}"/><path d="{rain(w,h,M,n,**k)}" fill="{fg}"/></svg>')
def tally(n,h,fill,sw=None):
    """ký hiệu cấp mưa: n dấu huyền đứng cạnh nhau"""
    u=h/AC; w=ST*u; dx=AC*u/3; d="".join(f"M{i*w*1.9:.2f} 0h{w:.2f}l{dx:.2f} {h}h{-w:.2f}z" for i in range(n)); tot=(n-1)*w*1.9+w+dx
    return f'<svg viewBox="0 0 {tot:.2f} {h}" width="{tot:.2f}" height="{h}" fill="{fill}"><path d="{d}"/></svg>'
# --- mặt khô: đảo chiều dấu -> "ráo". Chỉ dùng trên mặt cam.
_cx=AX+AW/2
_sac=para(_cx-ST/2+AC/6+10,-XH-52-AC,ST,AC,lean=-1/3)
DRY="".join(P[:-1])+_sac
def logo_dry(h,fill,extra=""):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 {-H_:.2f} {W:.2f} {H_:.2f}" height="{h}" width="{h*W/H_:.2f}" fill="{fill}" fill-rule="evenodd" {extra}><path d="{DRY}"/></svg>'
RW=W/H_
