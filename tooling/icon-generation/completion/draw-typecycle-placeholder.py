# Temporary line-art masters for typecycle (placeholder until hand-generated Image Gen masters arrive).
# A bicycle seen from the side, riding right, with a floppy disk on the rear rack.
# Usage: python3 draw-typecycle-placeholder.py tooling/icon-generation/completion/masters
import sys
from PIL import Image, ImageDraw
S=1254; SS=2  # supersample
def draw(ink, tyre, disc, frame, body, label, shutter, out, alpha=255, stroke=64, spokes=None):
    W=S*SS; im=Image.new('RGBA',(W,W),(0,0,0,0)); d=ImageDraw.Draw(im)
    k=lambda v:int(v*SS)
    def seg(pts,colour,width):
        pts=[(k(x),k(y)) for x,y in pts]; w=k(width); r=w//2
        d.line(pts,fill=colour+(255,),width=w,joint='curve')
        for x,y in (pts[0],pts[-1]): d.ellipse([x-r,y-r,x+r,y+r],fill=colour+(255,))
    A,F,BB,ST,HT=(330,860),(924,860),(610,860),(520,500),(850,470)  # axles, bottom bracket, seat cluster, head
    R=250
    # wheels: a filled disc, optional spokes, then the tyre ring
    for cx,cy in (A,F):
        d.ellipse([k(cx-R),k(cy-R),k(cx+R),k(cy+R)],fill=disc+(alpha,))
        if spokes:
            for dx,dy in ((R,0),(0,R),(177,177),(177,-177)):
                d.line([(k(cx-dx),k(cy-dy)),(k(cx+dx),k(cy+dy))],fill=spokes+(255,),width=k(12))
        d.ellipse([k(cx-R),k(cy-R),k(cx+R),k(cy+R)],outline=tyre+(255,),width=k(stroke))
    # rear rack: a platform over the rear wheel and its stay down to the axle
    seg([(100,570),(470,570)],ink,stroke*.7); seg([(190,570),A],ink,stroke*.5)
    # the diamond frame, fork, seat post and handlebar stem
    seg([A,BB,ST,A],frame,stroke); seg([ST,HT],frame,stroke); seg([BB,(868,560)],frame,stroke)
    seg([HT,(868,560),F],frame,stroke)
    seg([ST,(505,425)],ink,stroke*.7); seg([HT,(838,390)],ink,stroke*.7)
    # saddle and handlebar
    seg([(450,405),(590,405)],ink,stroke*1.1); seg([(770,400),(838,390),(930,350)],ink,stroke*.9)
    # crank and hubs
    seg([BB,(680,950)],ink,stroke*.6); seg([(650,950),(720,950)],ink,stroke*.6)
    h=stroke*.68
    for cx,cy in (A,F,BB): d.ellipse([k(cx-h),k(cy-h),k(cx+h),k(cy+h)],fill=ink+(255,))
    # the floppy disk on the rack: body with a clipped corner, metal shutter, label
    L,T,Rt,B=k(96),k(214),k(436),k(554); c=k(46)
    disk=[(L,T),(Rt-c,T),(Rt,T+c),(Rt,B),(L,B)]
    d.polygon(disk,fill=body+(alpha,)); d.line(disk+[disk[0]],fill=ink+(255,),width=k(stroke*.7),joint='curve')
    d.rectangle([k(176),k(232),k(346),k(330)],fill=shutter+(255,))
    d.rectangle([k(286),k(250),k(322),k(312)],fill=body+(255,))
    d.rectangle([k(150),k(400),k(382),k(536)],fill=label+(255,))
    im.resize((S,S),Image.LANCZOS).save(out)
base=sys.argv[1]
P=lambda e,n='typecycle': f'{base}/{e}/{n}.png'
#     ink            tyre           disc           frame          floppy body    label          shutter
draw((0,0,0),      (0,0,0),       (255,255,255), (0,0,0),       (0,0,0),       (255,255,255), (255,255,255), P('classic'),stroke=46)
draw((40,40,48),   (40,40,48),    (222,222,226), (170,40,40),   (70,70,90),    (246,242,232), (190,190,196), P('platinum'),stroke=68)
draw((30,40,60),   (40,50,70),    (214,232,250), (30,120,215),  (45,55,85),    (252,248,236), (200,206,216), P('aqua'),spokes=(150,170,195))
draw((35,40,50),   (45,48,58),    (224,230,238), (190,55,45),   (50,55,70),    (250,248,242), (196,200,208), P('snow-leopard'),spokes=(150,158,170))
draw((60,70,85),   (70,80,95),    (236,242,248), (255,110,60),  (60,130,240),  (255,255,255), (215,225,238), P('yosemite'),stroke=54)
draw((55,60,72),   (60,66,80),    (238,240,244), (30,160,120),  (70,100,230),  (255,253,248), (212,218,230), P('big-sur'),stroke=58)
draw((0,0,0),      (0,0,0),       (200,200,200), (85,85,85),    (60,60,60),    (236,236,236), (170,170,170), P('nextstep'),stroke=68)
draw((40,70,120),  (40,70,120),   (228,240,255), (30,130,235),  (60,100,170),  (255,255,255), (190,215,245), P('liquid-glass'),stroke=56)
draw((230,232,238),(225,228,236), (70,76,90),    (120,170,255), (105,120,150), (36,40,48),    (190,196,210), P('liquid-glass','typecycle-dark'),stroke=56)
draw((120,125,135),(135,140,150), (245,247,250), (165,172,185), (225,230,238), (250,251,253), (200,205,214), P('liquid-glass','typecycle-clear'),alpha=150,stroke=52)
print('ok')
