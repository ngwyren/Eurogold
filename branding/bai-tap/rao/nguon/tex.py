from rao import *; from css import FONTS
import math
def page(name,w,h,body): open(f"{name}.html","w").write(f'<meta charset=utf-8><style>{FONTS}*{{margin:0;padding:0}}body{{width:{w}px;height:{h}px;position:relative;overflow:hidden;font-family:BV}}.a{{position:absolute}}</style>{body}')
# tấm poncho 1,4 x 2,2 m -> 2100x3300. dưới = gấu trước
def poncho(name,bg,fg,logoc):
    w,h=2100,3300; M=420
    top=2470; n=lambda i,t:min(4,max(1,i))
    pat=rain(w,h-top,M,lambda i,t:max(0,min(4,i+1)),y0=0)
    page(name,w,h,f'<div class=a style="inset:0;background:{bg}"></div><div class=a style="left:{(w-820*W/H_)/2:.0f}px;top:1500px">{logo(820,logoc)}</div>'
      f'<svg class=a style="left:0;top:{top}px" width={w} height={h-top} viewBox="0 0 {w} {h-top}"><path fill="{fg}" d="{pat}"/></svg>')
poncho("tx_poncho",BLUE,NYLON,NYLON); poncho("tx_mask","#000","#fff","#fff")
# túi đựng 20x25 cm -> 1200x1500
IT=[("Phùn","Áo khoác mỏng",1),("Ngâu","Poncho hai đầu",2),("Rào","Poncho một người",3),("Dông","Bộ áo quần rời",4)]
for i,(t,s,n) in enumerate(IT):
    M=300; w,h=1200,1500; top=600
    page(f"tx_tui{i+1}",w,h,f'<div class=a style="inset:0;background:{BLUE}"></div>'
     f'<div class=a style="left:292px;top:225px;font:700 270px/1 BS;color:{NYLON};letter-spacing:-.01em">{t}</div>'
     f'<div class=a style="left:298px;top:560px;font:600 54px/1 BV;color:{NYLON}">{s}</div>'
     f'<svg class=a style="left:0;top:{top+130}px" width={w} height={h-top-130} viewBox="0 0 {w} {h-top-130}"><path fill="{NYLON}" d="{rain(w,h-top-130,M,n,y0=0)}"/></svg>')
# danh thiếp 90x54 mm -> 1800x1080
page("tx_card_f",1800,1080,f'<div class=a style="inset:0;background:{BLUE}"></div><div class=a style="left:{(1800-560*W/H_)/2:.0f}px;top:235px">{logo(560,NYLON)}</div>')
page("tx_card_b",1800,1080,f'<div class=a style="inset:0;background:{ORANGE}"></div><div class=a style="left:120px;top:110px">{logo_dry(470,INK)}</div>'
  f'<div class=a style="left:120px;bottom:112px;font:600 54px/1.5 BV;color:{INK}">Nguyễn Văn Rào<br>Bán hàng</div><div class=a style="right:120px;bottom:112px;font:600 54px/1.5 BV;color:{INK};text-align:right">0900 000 000<br>rao.example</div>')
# thẻ treo 60x120 mm -> 900x1800
page("tx_tag_f",900,1800,f'<div class=a style="inset:0;background:{BLUE}"></div><svg class=a style="left:0;top:0" width=900 height=1800 viewBox="0 0 900 1800"><path fill="{NYLON}" d="{rain(900,1100,300,lambda i,t:max(0,min(4,i+1)))}" transform="translate(0 760)"/></svg><div class=a style="left:{(900-400*W/H_)/2:.0f}px;top:250px">{logo(400,NYLON)}</div>')
page("tx_tag_b",900,1800,f'<div class=a style="inset:0;background:{ORANGE}"></div><div class=a style="left:90px;top:300px;font:700 204px/1.1 BS;color:{INK}">À, nhớ<br>phơi khô<br>rồi hãy<br>gấp.</div><div class=a style="left:92px;bottom:110px">{logo_dry(250,INK)}</div>')
# biển hiệu 4 x 0,9 m -> 4000x900
page("tx_bien",4000,900,f'<div class=a style="inset:0;background:{BLUE}"></div><svg class=a style="left:0;top:0" width=4000 height=900 viewBox="0 0 4000 900"><path fill="{NYLON}" d="{rain(2100,1000,420,4)}" transform="translate(1900 -20)"/></svg><div class=a style="left:0;top:0;width:1900px;height:900px;background:{BLUE}"></div><div class=a style="left:420px;top:110px">{logo(670,NYLON)}</div>')
