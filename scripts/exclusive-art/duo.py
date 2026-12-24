# «Двое»: two draped figures rising from one stone, turned round each other, forehead to forehead.
DUO_LO,DUO_HI=(-150,-130,-3),(150,130,556)
def _body(sg,H,r,wa,sh):
    #     t    along    across  rx  ry   turn
    T=[(0.00, 40,  22, 82, 70, .3),
       (0.10, 38,  24, 68, 58, .4),
       (0.24, 40,  22, 53, 45, .5),
       (0.38, 47,  12, 44, 38, .5),
       (0.50, 54,   0, 40, 34, .4),   # hips
       (0.63, 57,  -8, 27*wa, 23*wa, .15),   # waist
       (0.78, 49,  -5, 35*sh, 25, 1.35),   # chest: broad across, not towards each other
       (0.88, 43,   0, 34*sh, 20, 1.5),  # shoulders
       (0.945,38,   0, 14.5, 14, 0),
       (1.00, 31,   0, 12, 12, 0)]
    P=[(sg*a, sg*b, t*H, rx*r, ry*r, tu) for t,a,b,rx,ry,tu in T]
    return spline(P,900).astype(np.float32)
HA0,HB0=448,418
_A=_body(-1,HA0,1.0,1.08,1.12); _B=_body(1,HB0,.92,.93,1.0)
def _folds(phase,H,n):
    def f(a,z):
        t=np.clip(z/H,0,1); w=np.clip((.60-t)/.50,0,1); w=w*w*(3-2*w)
        s=a*n+phase+7.5*t+.9*np.sin(a*2+t*6+phase)
        r=np.sqrt(np.sin(s*.5)**2+.012)                     # round folds, deep narrow valleys between them
        m=.7+.3*np.sin(a*3+phase*2+t*4)
        return w*(12.5*r*m-6.5)
    return f
def _egg(p,c,tilt,r):   # a head without a face: the bow says it all
    q=local(p,c,rot('y',tilt)); c=np.array(c,np.float32)
    return smin(ell(q,c+[0,0,4],r),ell(q,c-[0,0,8],(r[0]*.80,r[1]*.80,r[2]*.86)),8)
def duo(p):
    A=sweep(p,_A,6.,_folds(.4,HA0,11)); B=sweep(p,_B,6.,_folds(2.1,HB0,11))
    B=smin(B,ell(p,(40,-12,322),(14,12,15)),14); B=smin(B,ell(p,(40,12,322),(14,12,15)),14)
    B=smin(B,ell(p,(66,0,212),(25,29,34)),18)
    d=smin(A,B,7)
    if p[...,2].max()<215: return smax(d,-p[...,2],1.)      # below the arms: the draperies alone
    d=smin(d,cone(p,(-43,0,404),(-30,0,452),13,8.8),11); d=smin(d,cone(p,(41,0,372),(28,0,424),11,7.8),11)
    d=smin(d,_egg(p,(-20.5,0,476),24,(20.5,19,27.5)),7); d=smin(d,_egg(p,(18.5,0,447),-27,(18.5,17.5,25)),5)
    for c,r in(((-46,33,390),17),((-44,-33,392),17),((44,28,360),14),((42,-28,362),14)):
        d=smin(d,np.linalg.norm(p-np.array(c,np.float32),axis=-1)-r,18)
    # his arms close round her waist and back
    d=smin(d,tube(p,[(-44,-35,390,15.5),(-24,-49,346,13.6),(10,-50,304,11.8),(46,-40,286,9.8),(70,-24,286,8),(82,-4,290,5.5)],52),6)
    d=smin(d,tube(p,[(-46,35,388,15.5),(-28,49,340,13.6),(8,49,290,11.8),(44,41,262,9.8),(70,26,254,8),(84,4,256,5.5)],52),6)
    # hers go up over his shoulders
    d=smin(d,tube(p,[(43,-29,362,13),(27,-41,374,11.4),(-6,-45,398,9.8),(-38,-37,416,8.2),(-56,-20,418,6.8),(-62,-2,412,5)],52),5)
    d=smin(d,tube(p,[(45,29,360,13),(27,42,370,11.4),(-8,45,392,9.8),(-40,37,408,8.2),(-58,18,408,6.8),(-62,0,402,5)],52),5)
    return smax(d,-p[...,2],1.)
