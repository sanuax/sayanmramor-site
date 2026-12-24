# The picture of «Эксклюзивные изделия» on the home page. First the two models as volumes of distances:
#   python bake.py bear 0.8 <path>/3d-kedrik/kedrik-model.py   (the owner's bear; not kept in this repository)
#   python bake.py duo 1.4 <path>/3d-kedrik/kedrik-model.py
# -> bear.bin, duo.bin (float16, mm, x fastest) and .json beside them; then render.js.
import sys,types,json,time,numpy as np
from concurrent.futures import ThreadPoolExecutor
what,step=sys.argv[1],float(sys.argv[2])
for n in('skimage','skimage.measure','trimesh'): sys.modules[n]=types.ModuleType(n)
sys.modules['skimage.measure'].marching_cubes=None
import importlib.util
sp=importlib.util.spec_from_file_location('kedrik',sys.argv[3]); K=importlib.util.module_from_spec(sp); sys.dont_write_bytecode=True; sp.loader.exec_module(K)
ell,cone,smin,smax,rot,local=K.ell,K.cone,K.smin,K.smax,K.rot,K.local

def spline(P,n):   # Catmull-Rom through the rows of P (any columns), n points
    P=np.array(P,float); P=np.vstack([2*P[0]-P[1],P,2*P[-1]-P[-2]]); m=len(P)-3; out=[]
    for u in np.linspace(0,m,n):
        i=min(int(u),m-1); t=u-i; a,b,c,d=P[i:i+4]
        out.append(.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t**3))
    return np.array(out)

def sweep(p,C,k=5.,folds=None):
    """A body along the points C (x,y,z,rx,ry,turn): at each height an ellipse; C rises in z."""
    z=p[...,2]; Z=C[:,2]
    def at(j): return np.interp(z,Z,C[:,j]).astype(np.float32)
    x=p[...,0]-at(0); y=p[...,1]-at(1); a=at(5); c,s=np.cos(a),np.sin(a)
    u=x*c+y*s; v=-x*s+y*c; rx,ry=at(3),at(4)
    q=np.sqrt((u/rx)**2+(v/ry)**2)+1e-6; g=np.sqrt((u/rx**2)**2+(v/ry**2)**2)+1e-6
    d=(q-1)*q/g
    if folds: d=d-folds(np.arctan2(v/ry,u/rx),z)
    sl=np.hypot(np.gradient(C[:,0],Z),np.gradient(C[:,1],Z)); d=d/np.sqrt(1+np.interp(z,Z,sl)**2)
    return smax(smax(d,(z-Z[-1]),k),Z[0]-z,k).astype(np.float32)

def tube(p,P,n=26,k=3.):
    C=spline(P,n).astype(np.float32); d=None
    for i in range(n-1):
        e=cone(p,C[i,:3],C[i+1,:3],C[i,3],C[i+1,3]); d=e if d is None else np.minimum(d,e)
    return d

exec(open('duo.py',encoding='utf-8').read())

if what=='bear': F,lo,hi=K.field,(-104,-116,-3),(104,88,292)
else: F,lo,hi=duo,DUO_LO,DUO_HI
ax=[np.arange(l,h+step,step,dtype=np.float32) for l,h in zip(lo,hi)]
Y,X=np.meshgrid(ax[1],ax[0],indexing='ij')
def slab(z):
    P=np.empty(X.shape+(3,),np.float32); P[...,0]=X; P[...,1]=Y; P[...,2]=z
    return F(P).astype(np.float16)
t=time.time()
def chunk(i):   # several heights at once
    zs=ax[2][i:i+6]; P=np.empty((len(zs),)+X.shape+(3,),np.float32); P[...,0]=X; P[...,1]=Y; P[...,2]=zs[:,None,None]
    return F(P).astype(np.float16)
with ThreadPoolExecutor(8) as ex: V=np.concatenate(list(ex.map(chunk,range(0,len(ax[2]),6))))
V.tofile(what+'.bin'); json.dump(dict(lo=[float(a[0]) for a in ax],step=step,dim=[len(a) for a in ax]),open(what+'.json','w'))
print(what,V.shape,round(time.time()-t,1),'s','edge',float(min(V[:,0].min(),V[:,-1].min(),V[:,:,0].min(),V[:,:,-1].min(),V[-1].min())))
if what=='bear': print('EYEY',K.EYEY)
