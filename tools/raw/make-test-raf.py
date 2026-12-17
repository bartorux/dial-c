# Robi sztuczny, nieskompresowany plik RAF (X-Trans, 14 bit) ze znanych kolorów, do testów dekodera.
import numpy as np, struct, io, sys, cv2
from PIL import Image
def be(f,*a): return struct.pack('>'+f,*a)
def make(src,dst,model='X-T30 III',bias=-0.72,orient=1,dr=100,patches=True,wbshot=(560,302,520)):
    RW,RH,W,H=6384,4182,6246,4170
    im=cv2.cvtColor(cv2.imread(src),cv2.COLOR_BGR2RGB); k=max(W/im.shape[1],H/im.shape[0]); im=cv2.resize(im,(int(im.shape[1]*k+1),int(im.shape[0]*k+1)),interpolation=cv2.INTER_CUBIC)[:H,:W]
    s=im.astype(np.float32)/255; lin=np.where(s<=.04045,s/12.92,((s+.055)/1.055)**2.4)
    P=[(.18,.18,.18),(.5,.5,.5),(.9,.9,.9),(.4,.08,.06),(.08,.3,.08),(.05,.08,.35),(.55,.45,.06),(.5,.1,.3),(.04,.3,.4),(.5,.28,.19)]
    if patches:
        for i,p in enumerate(P): lin[200:600,200+i*560:200+i*560+480]=p
        lin[700:900,200:5800]=np.linspace(0,2.2,5600)[None,:,None]
    cx=np.array([12836,-5909,-1032,-3087,11132,2236,-35,872,5330]).reshape(3,3)/1e4
    xyz_rgb=np.array([[.412453,.357580,.180423],[.212671,.715160,.072169],[.019334,.119193,.950227]])
    cr=cx@xyz_rgb; cr/=cr.sum(1,keepdims=True)
    cam=lin@cr.T.astype(np.float32); m=np.array(wbshot)/wbshot[1]; cam/=m.astype(np.float32)
    full=np.zeros((RH,RW,3),np.float32); t,l=(RH-H>>2<<1),(RW-W>>2<<1); full[t:t+H,l:l+W]=cam
    stored=[1,1,0,1,1,2, 1,1,2,1,1,0, 2,0,1,0,2,1, 1,1,2,1,1,0, 1,1,0,1,1,2, 0,2,1,2,0,1]; ab=np.array(stored[::-1]).reshape(6,6)
    cfa=np.tile(ab,(RH//6+1,RW//6+1))[:RH,:RW]; v=np.take_along_axis(full,cfa[...,None],2)[...,0]
    bl=1022; rng=np.random.default_rng(1); raw=bl+(16383-bl)*v*2**bias; raw+=rng.normal(0,6,raw.shape); raw=np.clip(raw,0,16383).astype('<u2')
    ex=Image.Exif(); ex.endian='<'; ex[0x010f]='FUJIFILM'; ex[0x0110]=model; ex[0x0112]=orient
    b=io.BytesIO(); Image.fromarray(im).resize((1920,1280)).save(b,'JPEG',quality=90,exif=ex.tobytes()); jpg=b.getvalue()
    if jpg[2:4]==b'\xff\xe0': n=struct.unpack('>H',jpg[4:6])[0]; jpg=jpg[:2]+jpg[4+n:]
    R,G,B=wbshot; rec=[(0x100,be('HH',RH,RW)),(0x110,be('HH',16,74)),(0x111,be('HH',4160,6240)),(0x115,be('HH',2,3)),(0x121,be('HH',H,W)),(0x130,bytes([12,12,12,12])),(0x131,bytes(stored)),
      (0x2000,be('HHHH',302,560,302,520)),(0x2100,be('HHHH',302,520,302,540)),(0x2200,be('HHHH',302,650,302,430)),(0x2400,be('HHHH',302,340,302,900)),(0x2ff0,be('HHHH',G,R,G,B)),(0x4000,be('HHHH',bl,bl,bl,bl)),(0x9650,be('hh',round(bias*100),100))]
    cfah=be('I',len(rec))+b''.join(be('HH',t_,len(d))+d for t_,d in rec)
    jo=148; co=jo+len(jpg)+(-len(jpg)%4); do=co+len(cfah)+(-len(cfah)%4)
    ents=[(0xf001,4,1,RW),(0xf002,4,1,RH),(0xf003,4,1,14),(0xf007,4,1,0),(0xf008,4,1,raw.nbytes),(0xf00a,4,4,0)]
    ifd2=26; size=2+12*len(ents)+4; blk=ifd2+size; pos=2048
    ents[3]=(0xf007,4,1,pos); ents[5]=(0xf00a,4,4,blk)
    tif=b'II*\0'+struct.pack('<I',8)+struct.pack('<H',1)+struct.pack('<HHII',0xf000,13,1,ifd2)+struct.pack('<I',0)
    tif+=struct.pack('<H',len(ents))+b''.join(struct.pack('<HHII',*e) for e in ents)+struct.pack('<I',0)+struct.pack('<4I',bl,bl,bl,bl)
    tif=tif.ljust(pos,b'\0'); data=tif+raw.tobytes()
    h=b'FUJIFILMCCD-RAW 0201FF393103'+model.encode().ljust(32,b'\0')+b'0100'+b'\0'*20
    h+=be('IIIIII',jo,len(jpg),co,len(cfah),do,len(data)); h=h.ljust(jo,b'\0')
    f=h+jpg; f=f.ljust(co,b'\0')+cfah; f=f.ljust(do,b'\0')+data; open(dst,'wb').write(f); return P
if __name__=='__main__':
    make('/tmp/valley_src.png','t1.raf'); make('/tmp/valley_src.png','t2.raf',orient=6,bias=-1.72,dr=200)
