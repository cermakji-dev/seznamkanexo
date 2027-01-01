"""Skleněná ikona Queero. Použití: python3 deploy/icon.py assets/icons (potřebuje numpy, scipy a pillow).
Q je skleněná trubice: z výšky skla se spočítá sklon, podle něj se láme pozadí, na hranách vznikne odlesk."""
import sys, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
OUT=sys.argv[1]
def smooth(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def hexc(h): return np.array([int(h[i:i+2],16)/255 for i in (1,3,5)])**2.2
def render(size, scale=1.0, ss=2, thick=1.0, milk=.44):
    n=size*ss; g=(np.arange(n)+.5)/n; X,Y=np.meshgrid(g,g)
    # pozadí: barvy loga, sytý přechod s jedním světlým a jedním tmavým místem
    t=np.clip(Y*.86+X*.14,0,1)[...,None]
    bg=hexc('#cf4f9f')*(1-smooth(0,.62,t))+hexc('#7d1f60')*smooth(0,.62,t)
    bg=bg*(1-smooth(.45,1.02,t))+hexc('#2a0822')*smooth(.45,1.02,t)
    w=np.exp(-((X-.30)**2/.30+(Y+.05)**2/.085))[...,None]*.55; bg=bg*(1-w)+hexc('#f59ccd')*w
    # tvar: kruh a nožka z loga
    k=.0118*scale; cx,cy=.5-26.5*k,.5-26.5*k
    px,py=(X-cx)/k,(Y-cy)/k; R=5.1*thick
    ring=np.abs(np.hypot(px-25,py-25)-20.5)-R
    ax,ay,bx,by=30.,32.,47.5,49.5
    h=np.clip(((px-ax)*(bx-ax)+(py-ay)*(by-ay))/((bx-ax)**2+(by-ay)**2),0,1)
    tail=np.hypot(px-ax-h*(bx-ax),py-ay-h*(by-ay))-R
    m=2.2; q=np.clip(.5+.5*(tail-ring)/m,0,1); d=(tail*(1-q)+ring*q-m*q*(1-q))*k   # plynulé spojení
    aa=1/size; mask=smooth(aa*.6,-aa*.6,d)[...,None]
    # výška skla a sklon
    r=R*k; u=np.clip(-d/r,0,1); H=np.sqrt(np.clip(1-(1-u)**2.6,0,1))*r
    H=gaussian_filter(H,n*.0022); gy,gx=np.gradient(H,1/n)
    L=np.sqrt(gx*gx+gy*gy+1); nx,ny,nz=-gx/L,-gy/L,1/L
    # stín pod sklem
    sh=gaussian_filter(smooth(0,-.004,d),n*.022); sh=np.roll(sh,(int(n*.022),int(n*.006)),(0,1))[...,None]
    base=bg*(1-.42*sh)
    # lom s lehkým rozkladem barev u okraje
    soft=np.stack([gaussian_filter(bg[...,c],n*.006) for c in range(3)],-1); ref=[]
    for c,f in enumerate((.94,1.,1.07)):
        a=.34*f*(1-nz)**.9
        ref.append(map_coordinates(soft[...,c],[(Y+ny*a)*n,(X+nx*a)*n],order=1,mode='reflect'))
    glass=np.stack(ref,-1)
    fres=((1-nz)**2.2)[...,None]
    tint=np.array([1.,.86,.95])*(1-Y[...,None])+np.array([1.,.58,.83])*Y[...,None]; veil=(milk*(1.2-.45*Y[...,None])+.10*fres)
    glass=glass*1.22*(1-veil)+tint*veil                             # čiré sklo s jemným závojem
    # odlesky: hlavní shora zleva, slabší protisvětlo zdola zprava
    def spec(lx,ly,lz,p):
        l=np.sqrt(lx*lx+ly*ly+lz*lz); return np.clip((nx*lx+ny*ly+nz*lz)/l,0,1)**p
    rim=smooth(-r*.30,-r*.03,d)
    s1=spec(-.62,-.78,.42,7)*rim; s2=spec(.62,.78,.36,9)*rim; s3=spec(-.45,-.62,.95,60)
    glass=glass+(s1*1.35+s2*.85+s3*.22)[...,None]
    glass*=1-.30*(spec(.5,.85,.5,3)*(1-rim)*(1-nz))[...,None]      # odvrácená stěna
    img=base*(1-mask)+glass*mask
    # obrys skla drží tvar i v malé velikosti
    line=(np.exp(-((d+aa*1.1)/(aa*1.0))**2)*(.20+.35*np.clip(-(nx+ny),0,1)))[...,None]; img=img+line*mask
    img=np.clip(img,0,1)**(1/2.2)
    im=Image.fromarray((img*255+.5).astype('uint8')).resize((size,size),Image.LANCZOS); return im
def rounded(im,edge=True):
    n=im.width; g=(np.arange(n*4)+.5)/(n*4)*2-1; X,Y=np.meshgrid(g,g)
    a=(np.abs(X)**5+np.abs(Y)**5<1).astype('uint8')*255
    im=im.convert('RGBA'); im.putalpha(Image.fromarray(a).resize((n,n),Image.LANCZOS)); return im
if __name__=='__main__':
    full=render(1024)
    full.resize((180,180),Image.LANCZOS).save(OUT+'/apple-touch-icon.png',optimize=True)
    for s in (192,512): rounded(full.resize((s,s),Image.LANCZOS)).save(f'{OUT}/icon-{s}.png',optimize=True)
    render(512,.80).save(OUT+'/maskable-512.png',optimize=True)
    small=rounded(render(256,1.20,thick=1.14,milk=.80)); 
    for s in (32,48): small.resize((s,s),Image.LANCZOS).save(f'{OUT}/favicon-{s}.png',optimize=True)
