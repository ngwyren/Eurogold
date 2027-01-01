from rao import *
g=lambda i,t:min(4,max(1,1+int(4*i/t)))
b='<meta charset=utf-8><style>body{margin:0;background:#fff;font:13px sans-serif}div.r{display:flex;gap:20px;padding:20px;align-items:center}</style>'
b+='<div class=r>'+rain_svg(300,300,80,1,BLUE,NYLON)+rain_svg(300,300,80,2,BLUE,NYLON)+rain_svg(300,300,80,3,BLUE,NYLON)+rain_svg(300,300,80,4,BLUE,NYLON)+rain_svg(300,300,80,g,ORANGE,INK)+'</div>'
b+='<div class=r>'+logo(260,BLUE)+logo(260,INK,True)+sym(260,BLUE,NYLON)+sym(260,ORANGE,INK)+''.join(tally(n,70,INK) for n in (1,2,3,4))+'</div>'
b+='<div class=r>'+logo(40,INK)+logo(24,INK)+logo(16,INK)+logo(12,INK)+' | '+logo(40,INK,True)+logo(24,INK,True)+logo(16,INK,True)+logo(12,INK,True)+sym(48,BLUE,NYLON)+sym(32,BLUE,NYLON)+sym(16,BLUE,NYLON)+'</div>'
open('t1.html','w').write(b)
