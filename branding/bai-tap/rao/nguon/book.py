from rao import *; from css import FONTS; from poster import POSTERS,stroke
from logo import v1,v2,v4,svg as rawsvg
WIN,HIN=1920,1080
CSS=FONTS+f"""@page{{size:{WIN}px {HIN}px;margin:0}}*{{margin:0;padding:0;box-sizing:border-box}}body{{width:{WIN}px;font-family:BV;font-weight:500;color:{INK};-webkit-print-color-adjust:exact}}
.p{{position:relative;width:{WIN}px;height:{HIN}px;overflow:hidden;break-after:page;background:{NYLON}}}.p:last-child{{break-after:auto}}
.a{{position:absolute}}.p svg{{display:block}}.d{{font-family:BS;font-weight:700;letter-spacing:-.012em;line-height:1.08}}
.t{{font-size:30px;line-height:1.55}}.s{{font-size:24px;line-height:1.5}}b{{font-weight:700}}
.no{{position:absolute;right:110px;bottom:56px;font-size:20px;font-weight:600;font-variant-numeric:tabular-nums}}.nm{{position:absolute;left:110px;bottom:56px;font-size:20px;font-weight:600}}
.cap{{position:absolute;left:110px;bottom:56px;font-size:24px;font-weight:600}}img.f{{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}}"""
pages=[]
def P(body,bg=NYLON,fg=INK,name="",num=True):
    i=len(pages)+1; pages.append(f'<section class=p style="background:{bg};color:{fg}">{body}'+(f'<div class=nm>{name}</div>' if name else '')+(f'<div class=no>{i}</div>' if num else '')+'</section>')
def at(x,y,html,w=None,cls="",st=""): return f'<div class="a {cls}" style="left:{x}px;top:{y}px;{f"width:{w}px;" if w else ""}{st}">{html}</div>'
def R(w,h,M,n,fg): return f'<svg width="{w}" height="{h}" viewBox="0 0 {w} {h}"><path fill="{fg}" d="{rain(w,h,M,n)}"/></svg>'
def strokes(n,w,fg,lean=1/3,gap=1.9):
    h=w*AC/ST; tot=(n-1)*w*gap+w+h*abs(lean); x0=0 if lean>=0 else h*abs(lean)
    return f'<svg width="{tot:.1f}" height="{h:.1f}" viewBox="0 0 {tot:.2f} {h:.2f}">'+"".join(stroke(x0+i*w*gap,0,w,fg,lean) for i in range(n))+"</svg>"
def fold(a,c,flap,under,sh=.28):
    """góc trang gập theo đường nối (W-a,H) và (W,H-c); phản chiếu góc trang qua đường gập"""
    import math
    x1,y1,x2,y2=WIN-a,HIN,WIN,HIN-c; dx,dy=x2-x1,y2-y1; L=dx*dx+dy*dy; t=((WIN-x1)*dx+(HIN-y1)*dy)/L; fx,fy=x1+t*dx,y1+t*dy; rx,ry=2*fx-WIN,2*fy-HIN
    return f'''<svg class=a style="left:0;top:0" width={WIN} height={HIN} viewBox="0 0 {WIN} {HIN}"><defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="{fx}" y1="{fy}" x2="{rx}" y2="{ry}"><stop offset="0" stop-color="#000" stop-opacity=".20"/><stop offset=".35" stop-color="#000" stop-opacity="0"/></linearGradient></defs>
    <polygon points="{x1},{y1} {WIN},{HIN} {x2},{y2}" fill="{under}"/><polygon points="{x1},{y1} {rx:.1f},{ry:.1f} {x2},{y2}" fill="{flap}"/><polygon points="{x1},{y1} {rx:.1f},{ry:.1f} {x2},{y2}" fill="url(#g)"/></svg>'''
full=lambda f,pos="50% 50%": f'<img class=f src="{f}" style="object-position:{pos}">'

# 1 bìa
P(at(110,120,logo(560,NYLON))+f'<div class=a style="left:0;top:800px">{R(WIN,280,300,lambda i,t:max(0,min(4,i+1)),NYLON)}</div>'+fold(560,760,ORANGE,NYLON)+at(900,120,"Bộ nhận diện",cls="t",st=f"color:{NYLON};font-weight:600")+at(900,166,"Thương hiệu giả định, bài tập thiết kế",cls="t",st=f"color:{NYLON}"),BLUE,NYLON,num=False)
# 2 đề bài
P(at(110,100,"Một hãng áo mưa<br>cho người đi xe máy",cls="d",st="font-size:150px")
  +at(110,520,"Người đi xe máy mua áo mưa lúc trời đã đổ mưa, ở vỉa hè, trong một phút. Áo nào cũng na ná nhau, rách rồi bỏ.",720,"t")
  +at(110,720,"Rào cần một dáng vẻ nhận ra được từ bên kia đường, trong mưa, lúc chập tối. Và cần một lý do để người ta giữ cái áo lại.",720,"t")
  +at(1010,520,"Trên đường ai cũng đã quen một món che mưa: tấm bạt nhựa hai mặt, xanh và cam. Rào lấy màu từ đó.",720,"t")
  +f'<div class=a style="left:1010px;top:740px;width:400px;height:190px;background:{BLUE}"></div><div class=a style="left:1410px;top:740px;width:400px;height:190px;background:{ORANGE}"></div>',name="Đề bài")
# 3 hai nghĩa
cw=(WIN-220)/3
P(at(110,110,strokes(4,74,INK))+at(110,360,"mưa rào",cls="d",st="font-size:120px")+at(110,510,"Nét nghiêng, rơi xuống.",430,"t")
  +at(110+cw,110,strokes(4,74,INK,0))+at(110+cw,360,"hàng rào",cls="d",st="font-size:120px")+at(110+cw,510,"Nét đứng, chắn lại.",430,"t")
  +at(110+2*cw,110,logo(189,BLUE))+at(110+2*cw,360,"Rào",cls="d",st=f"font-size:120px;color:{BLUE}")+at(110+2*cw,510,"Chữ đứng như hàng rào. Dấu huyền rơi như hạt mưa.",440,"t")
  +at(110,740,"Một từ, hai nghĩa: cơn mưa, và thứ chắn được cơn mưa.",1300,"d",f"font-size:84px"),name="Tên gọi")
# 4 logo
P(at((WIN-600*RW)/2,(HIN-600)/2-20,logo(600,BLUE)),num=True)
# 5 rào / ráo
half=WIN/2; lh=430
P(f'<div class=a style="left:0;top:0;width:{half}px;height:{HIN}px;background:{BLUE}"></div><div class=a style="left:{half}px;top:0;width:{half}px;height:{HIN}px;background:{ORANGE}"></div>'
  +at((half-lh*RW)/2,210,logo(lh,NYLON))+at(half+(half-lh*RW)/2,210,logo_dry(lh,INK))
  +at(110,760,"Mặt ướt",cls="d",st=f"font-size:84px;color:{NYLON}")+at(110,862,"Quay ra ngoài trời: áo, túi, biển hiệu, mặt trước danh thiếp.",640,"t",f"color:{NYLON}")
  +at(half+110,760,"Mặt khô",cls="d",st=f"font-size:84px;color:{INK}")+at(half+110,862,"Quay vào người: lớp lót, mặt sau. Đảo một nét, rào thành ráo.",640,"t",f"color:{INK}"),num=False)
# 6 dựng hình
k=620/H_; ox,oy=150,110+620
def L(x1,y1,x2,y2,c=ORANGE,w=2,d=""): return f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{c}" stroke-width="{w}" {d}/>'
X=lambda u:ox+u*k; Y=lambda v:oy+v*k
ax0=AX+AW/2-ST/2-AC/6-10; yt,yb=-XH-52-AC,-XH-52
g="".join(L(80,Y(v),ox+W*k+70,Y(v),INK,1.5,'stroke-dasharray="3 7"') for v in (0,-XH,yb,yt))
g+=L(X(ax0),Y(yt),X(ax0),Y(yb),ORANGE,4)+L(X(ax0),Y(yb),X(ax0+AC/3),Y(yb),ORANGE,4)
def dim(x,y,w): return L(x,y,x+w,y,ORANGE,4)+L(x,y-12,x,y+12,ORANGE,4)+L(x+w,y-12,x+w,y+12,ORANGE,4)
g+=dim(X(0),oy+46,ST*k)+dim(X(AX),oy+46,ST*k)+dim(X(AX+AW-ST),oy+46,ST*k)+dim(X(W-ST),oy+46,ST*k)
P(f'<svg class=a style="left:0;top:0" width={WIN} height={HIN}><path transform="translate({ox} {oy}) scale({k:.5f})" fill="{BLUE}" fill-rule="evenodd" d="{LOGO}"/>{g}<text x="{X(ax0)-22:.0f}" y="{Y((yt+yb)/2)+10:.0f}" font-family="BV" font-weight="700" font-size="30" text-anchor="end" fill="{INK}">3</text><text x="{X(ax0+AC/6):.0f}" y="{Y(yb)+34:.0f}" font-family="BV" font-weight="700" font-size="28" text-anchor="middle" fill="{INK}"></text></svg>'
  +at(1010,110,"Xuống ba,<br>sang một",cls="d",st="font-size:140px")+at(1010,460,"Dấu huyền nghiêng theo tỉ lệ 3:1. Ai có thước kẻ ô cũng vẽ lại được.",700,"t")
  +at(1010,600,"Bề ngang của dấu bằng bề ngang mọi nét đứng trong chữ. Vì thế dấu trông như một thanh rào vừa rời ra.",700,"t")+at(1010,790,"Đầu chữ r cũng cắt theo đúng độ nghiêng đó.",700,"t"),name="Dựng hình")
# 7 cỡ và biểu tượng
def sz(x,h,small,lab): return at(x,560-h,(logo(h,INK,small)))+at(x,590,lab,cls="s",st="font-weight:600")
P(at(110,100,"Nhỏ vẫn đọc được",cls="d",st="font-size:110px")
  +sz(110,220,False,"bản thường")+sz(440,110,False,"110 px")+sz(640,56,False,"56 px")+sz(790,32,False,"32 px")
  +sz(1010,220,True,"bản nhỏ")+sz(1350,32,True,"32 px")+sz(1470,20,True,"20 px")+sz(1580,12,True,"12 px")
  +at(110,720,"Cao từ 32 px hoặc 8 mm trở lên, dùng bản thường. Chừa quanh logo một khoảng bằng chiều rộng chữ o.",720,"t")
  +at(1010,720,"Nhỏ hơn thế, dùng bản nhỏ: nét mảnh hơn, ruột chữ rộng hơn. Tối thiểu 12 px hoặc 4 mm.",700,"t"),name="Cỡ chữ logo")
P(at(110,100,"À",cls="d",st="font-size:110px")+at(110,260,"Chữ giữa của tên đứng một mình làm biểu tượng. “À” cũng là tiếng người ta bật ra khi sực nhớ: à, quên áo mưa.",620,"t")
  +at(110,560,"Dùng cho ảnh đại diện, biểu tượng ứng dụng, cúc bấm, tem niêm phong.",620,"t")
  +at(860,110,sym(560,BLUE,NYLON,.22,.70))+at(1460,110,sym(250,ORANGE,INK,.5,.64))+at(1460,420,sym(120,BLUE,NYLON,.22,.70))+at(1610,420,sym(64,BLUE,NYLON,.22,.72))+at(1700,420,sym(32,BLUE,NYLON,.22,.76))
  +f'<div class=a style="left:1460px;top:580px;width:350px;height:90px;border-radius:45px;background:#fff;display:flex;align-items:center;gap:20px;padding:0 13px">{sym(64,BLUE,NYLON,.5,.62)}<span style="font-size:26px;font-weight:700">rao.vietnam</span></div>',name="Biểu tượng")
# 9 các hướng đã bỏ
def cand(f,h,fill=INK): p,w,hh=f(); return rawsvg(p,w,hh,fill).replace("<svg",f'<svg height="{h}" width="{h*w/hh:.0f}"')
P(at(110,100,"Ba hướng đã thử",cls="d",st="font-size:110px")
  +at(110,330,cand(v4,300))+at(110,680,"Khắc thủng",cls="d",st="font-size:56px")+at(110,760,"Giống chữ xịt sơn trên bạt. Nhưng cỡ nhỏ thì nát, và tay chữ r giành chỗ với dấu huyền.",460,"s")
  +at(700,330,cand(v2,300))+at(700,680,"Tròn",cls="d",st="font-size:56px")+at(700,760,"Dễ đọc nhất. Nhưng thay tên khác vào vẫn hợp, nên không phải của riêng Rào.",440,"s")
  +at(1330,330,logo(300,BLUE))+at(1330,680,"Hàng rào",cls="d",st=f"font-size:56px;color:{BLUE}")+at(1330,760,"Được chọn. Chữ đứng thẳng và hẹp, nên một nét nghiêng là đủ thấy mưa.",440,"s"),name="Quá trình")
# 10 màu
def sw(x,y,w,h,bg,fg,n,hx,rgb,use): return f'<div class=a style="left:{x}px;top:{y}px;width:{w}px;height:{h}px;background:{bg};color:{fg};padding:44px 48px"><div class=d style="font-size:76px">{n}</div><div class=s style="margin-top:12px;font-weight:600">{hx}<br>RGB {rgb}</div><div class=s style="position:absolute;left:48px;bottom:40px;width:{min(w-96,520)}px">{use}</div></div>'
P(sw(0,0,960,700,BLUE,NYLON,"Xanh bạt",BLUE,"11 87 208","Mặt ướt. Chữ đặt lên màu này luôn là nilông.")+sw(960,0,960,700,ORANGE,INK,"Cam lót",ORANGE,"255 107 26","Mặt khô. Chữ đặt lên màu này luôn là nhựa đường.")
  +sw(0,700,960,380,NYLON,INK,"Nilông",NYLON,"237 241 243","")+sw(960,700,960,380,INK,NYLON,"Nhựa đường",INK,"18 23 31","")
  +at(480,752,"Nền giấy, chữ trên xanh.<br>Nét mưa in mực phản quang.",430,"s")+at(1490,752,"Chữ trên cam và trên nilông.",330,"s",f"color:{NYLON}"),num=False)
# 11 chữ
P(at(110,70,"Mưa bất chợt,<br>đường ướt",cls="d",st="font-size:230px;line-height:1.12")
  +at(110,650,"Big Shoulders Bold",cls="t",st="font-weight:700")+at(110,700,"Tiêu đề và tên hàng. Chữ hẹp, đứng, đọc được từ xa, đủ dấu tiếng Việt.",560,"s")
  +at(110,820,"ờ ấ ữ ế ở ộ ẳ ỗ ệ 0123456789",700,"d","font-size:60px")
  +at(1010,650,"Be Vietnam Pro",cls="t",st="font-weight:700")+at(1010,700,"Mọi thứ còn lại: giá, cỡ áo, cách giặt, hoá đơn. Bộ chữ làm cho tiếng Việt, dấu không chạm dòng trên.",620,"s")
  +at(1010,830,"ờ ấ ữ ế ở ộ ẳ ỗ ệ 0123456789",760,"","font-size:40px;font-weight:600"),name="Chữ")
# 12 hệ mưa
IT=[("Phùn","Áo khoác mỏng",1),("Ngâu","Poncho hai đầu",2),("Rào","Poncho một người",3),("Dông","Bộ áo quần rời",4)]; w4=WIN/4
b="".join(f'<div class=a style="left:{i*w4}px;top:0;width:{w4}px;height:620px;background:{BLUE};overflow:hidden">{R(int(w4),620,160,n,NYLON)}</div>'+at(i*w4+(110 if i==0 else 40),664,strokes(n,22,INK))+at(i*w4+(110 if i==0 else 40),740,t,cls="d",st="font-size:96px")+at(i*w4+(110 if i==0 else 40),856,s,cls="s",st="font-weight:600") for i,(t,s,n) in enumerate(IT))
P(b+at(520,960,"Mỗi loại áo mang tên một cơn mưa. Đếm số nét là biết áo nào: một nét cho mưa phùn, bốn nét cho mưa dông. Dày nhất thì mưa tự thành hàng rào.",1180,"s"),name="Hệ mưa")
# 13 túi
P(full("r_tui.jpg")+f'<div class=cap style="color:{INK}">Túi đựng. Số nét đếm được từ xa, quai cam là phần lớp lót lộ ra.</div>',num=False)
P(full("r_ngay.jpg")+f'<div class=cap style="color:{INK}">Poncho Rào. Lật góc mới thấy mặt cam.</div>',num=False)
P(full("r_dem.jpg")+f'<div class=cap style="color:{NYLON}">Ban đêm, nét mưa bắt đèn pha.</div>',BLUE,num=False)
# 16 giọng
P(at(110,80,"À, quên áo mưa.<br>À, cốp xe còn chỗ.<br>À, chở ai đấy?<br>À, tạnh rồi.",cls="d",st="font-size:188px;line-height:1.14")
  +at(1330,110,"Câu nào cũng mở đầu bằng “À,” như người quen nhắc nhỏ lúc dắt xe ra cửa.",480,"t")+at(1330,330,"Câu ngắn, dưới sáu chữ. Không doạ mưa bão, không khoe công nghệ.",480,"t"),ORANGE,INK,"Giọng nói")
# 17 áp phích
ph=860; pw=ph*1200/1697
P("".join(f'<div class=a style="left:{(WIN-3*pw-2*40)/2+i*(pw+40):.1f}px;top:{(HIN-ph)/2:.0f}px;width:{pw:.1f}px;height:{ph}px">{s.replace("width=",f"data-w=",1).replace("height=","data-h=",1).replace("<svg",f"<svg style=width:{pw:.1f}px;height:{ph}px",1)}</div>' for i,(n,s) in enumerate(POSTERS)),"#C9D1D6",num=False)
P(full("r_card.jpg"),num=False)
# 19 thẻ treo
th=820; tw=th/2
P(f'<div class=a style="left:110px;top:110px;width:{tw}px;height:{th}px"><img src="tex/tx_tag_f.png" style="width:100%;display:block"><i class=a style="left:{tw/2-13}px;top:40px;width:26px;height:26px;border-radius:50%;background:{NYLON}"></i></div>'
  +f'<div class=a style="left:{110+tw+50}px;top:110px;width:{tw}px;height:{th}px"><img src="tex/tx_tag_b.png" style="width:100%;display:block"><i class=a style="left:{tw/2-13}px;top:40px;width:26px;height:26px;border-radius:50%;background:{NYLON}"></i></div>'
  +at(1110,100,"Thẻ treo nhắc<br>một việc",cls="d",st="font-size:120px")+at(1110,400,"Áo mưa hỏng thường vì gấp lúc còn ướt. Mặt xanh để bán hàng, mặt cam để nhắc.",660,"t")+at(1110,560,"Xỏ dây dù cam, cỡ 60 × 120 mm.",660,"t"),name="Thẻ treo")
P(full("r_tiem.jpg")+f'<div class=cap style="color:{NYLON};left:110px">Cửa tiệm. Mái hiên chính là tấm bạt: trên xanh, dưới cam.</div>',num=False)
# 21 giữ đúng
def cell(i,svgc,txt,bg=NYLON): 
    x=110+(i%3)*580; y=250+(i//3)*385; return f'<div class=a style="left:{x}px;top:{y}px;width:540px;height:230px;background:{bg};display:flex;align-items:center;justify-content:center;overflow:hidden">{svgc}</div>'+at(x,y+246,txt,530,"s")
def variant(acc,h,fill): return f'<svg viewBox="0 {-H_} {W} {H_}" height="{h}" width="{h*RW}" fill="{fill}" fill-rule="evenodd"><path d="{"".join(P0)+acc}"/></svg>'
P0=LOGO[:LOGO.rindex("M")]
acc_up=para(AX+AW/2-ST/2,-XH-52-AC,ST,AC,0)
P(at(110,90,"Sáu lỗi hay gặp",cls="d",st="font-size:110px")
  +cell(0,variant(acc_up,150,INK),"Dựng đứng dấu huyền. Mất mưa, chỉ còn hàng rào.","#DDE3E7")
  +cell(1,logo_dry(150,NYLON),"Dùng “ráo” trên nền xanh. Ráo chỉ ở mặt khô.",BLUE)
  +cell(2,logo(150,NYLON),"Chữ nilông trên nền cam. Tương phản chỉ 2,5:1.",ORANGE)
  +cell(3,f'<div style="width:50%;height:100%;background:{BLUE}"></div><div style="width:50%;height:100%;background:{ORANGE}"></div>',"Chia đôi xanh cam để trang trí. Hai màu chỉ gặp nhau ở nếp gấp hoặc mép.")
  +cell(4,logo(150,BLUE,extra='preserveAspectRatio="none"').replace(f'width="{150*RW:.2f}"','width="330"'),"Kéo giãn chữ. Nét đứng và dấu không còn bằng nhau.","#DDE3E7")
  +cell(5,f'<div style="align-self:flex-start">{R(540,230,110,lambda i,t:(3,1,4,2,3)[i%5] if i>=0 else 2,BLUE)}</div>',"Trộn số nét cho vui mắt. Số nét là tên loại áo.","#DDE3E7"),name="Giữ đúng")
# 22 kết
P(at((WIN-520*RW)/2,(HIN-520)/2-20,logo_dry(520,INK)),ORANGE,num=False)
html=f'<!doctype html><html lang=vi><meta charset=utf-8><title>Rào, bộ nhận diện</title><style>{CSS}</style><body>{"".join(pages)}'
open("book.html","w").write(html); print(len(pages),"trang")
import json
J=[]
for i,p in enumerate(pages,1):
    open(f"pg{i:02d}.html","w").write(f'<!doctype html><meta charset=utf-8><style>{CSS}</style><body>{p}'); J.append(dict(html=f"pg{i:02d}.html",out=f"pg{i:02d}.png",w=WIN,h=HIN,scale=1))
json.dump(J,open("jb.json","w"))
