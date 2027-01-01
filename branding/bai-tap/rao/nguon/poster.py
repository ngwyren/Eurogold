from rao import *; from css import FONTS
PW,PH=1200,1697
def stroke(x,y,w,fill,lean=1/3):
    h=w*AC/ST; return f'<path fill="{fill}" d="{para(x,y,w,h,lean)}"/>'
def big(txt,x,y,fs,fill): return f'<text x="{x}" y="{y}" font-family="BS" font-weight="700" font-size="{fs}" fill="{fill}" letter-spacing="{-fs*.012:.1f}">{txt}</text>'
def lg(x,y,h,fill,dry=False): k=h/H_; return f'<path transform="translate({x} {y+h}) scale({k:.5f})" fill="{fill}" fill-rule="evenodd" d="{DRY if dry else LOGO}"/>'
def svgp(body,bg): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {PW} {PH}" width="{PW}" height="{PH}"><rect width="{PW}" height="{PH}" fill="{bg}"/>{body}</svg>'
# chữ A viết tay dấu: dấu của "À" chính là nét mưa của logo
M=300; SWD=M/8
def field(y,h,n,fill): return f'<svg x="0" y="{y}" width="{PW}" height="{h}" viewBox="0 0 {PW} {h}"><path fill="{fill}" d="{rain(PW,h,M,n)}"/></svg>'
FS=322; Y1,Y2=414,762; GY,GH=880,429; GW=GH/(AC/ST)
def base(l1,l2,line,fg,bg,mid,dry=False):
    return svgp(big(l1,82,Y1,FS,fg)+big(l2,82,Y2,FS,fg)+mid+lg(88,1400,209,fg,dry)+f'<text x="{PW-88}" y="1608" text-anchor="end" font-family="BV" font-weight="600" font-size="34" fill="{fg}">{line}</text>',bg)
p1=base("À,","mưa rồi.","Áo mưa cho người đi xe máy",NYLON,BLUE,f'<svg x="0" y="{GY}" width="{PW}" height="{GH}" viewBox="0 0 {PW} {GH}"><path fill="{NYLON}" d="{rain(PW,GH,262,lambda i,t:max(0,min(4,i+1)))}"/></svg>')
p2=base("À, chở","ai đấy?","Ngâu, poncho hai đầu",NYLON,BLUE,stroke(88,GY,GW,NYLON)+stroke(88+GW*1.9,GY,GW,NYLON))
p3=base("À,","tạnh rồi.","Nhớ phơi khô rồi hãy gấp",INK,ORANGE,stroke(88+GH/3,GY,GW,INK,-1/3),True)
POSTERS=[("ap-phich-1-mua-roi",p1),("ap-phich-2-cho-ai-day",p2),("ap-phich-3-tanh-roi",p3)]
if __name__=="__main__":
    import json; J=[]
    for n,s in POSTERS:
        open(n+".html","w").write(f'<meta charset=utf-8><style>{FONTS}@page{{size:{PW}px {PH}px;margin:0}}*{{margin:0;padding:0}}html,body{{width:{PW}px;height:{PH}px;overflow:hidden}}svg{{display:block}}</style>{s}'); J.append(dict(html=n+".html",out=n+".png",w=PW,h=PH,scale=1))
    json.dump(J,open("jpo.json","w"))
    open("pv3.html","w").write('<body style="margin:0;background:#888;display:flex;gap:16px">'+"".join(f'<img src="{n}.png" height=900>' for n,_ in POSTERS)+'<img src="tex/tx_card_b.png" height=300>'+'<img src="tex/tx_tag_b.png" height=700>')
    json.dump([dict(html="pv3.html",out="pv3.png",w=2860,h=900)],open("jpv3.json","w"))
