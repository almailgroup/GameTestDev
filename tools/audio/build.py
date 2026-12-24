#!/usr/bin/env python3
"""
Builds the game's sound files (public/assets/audio) and their list (src/engine/audio/clips.json)
from CC0 recordings off Freesound, given as DIR/<number>.mp3 (see public/assets/audio/CREDITS.md):

    python3 tools/audio/build.py DIR        (needs numpy, scipy and ffmpeg)

Engines: each recording's engine cycle is followed by its harmonics and its pitch straightened, so
whole cycles close into a loop at a known number of revs; the game crosses between them. Everything
looped is written with some of its own end before its start and its start after its end, so it loops
without a click wherever an encoder's padding puts it.
"""
import fcntl,json,os,subprocess,sys
import numpy as np
from scipy.io import wavfile
from scipy.ndimage import gaussian_filter1d
SRC=sys.argv[1]; ROOT=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); DEST=ROOT+'/public/assets/audio'
SR=44100; OUT=32000; PAD=.15
def load(i,sr=OUT):
    return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f'{SRC}/{i}.mp3','-ac','1','-ar',str(sr),'-f','f32le','-'],capture_output=True,check=True).stdout,np.float32).astype(float)
def rms(x): return np.sqrt(np.mean(x**2)+1e-12)
def level(x,db,peak=.9):
    x=x*10**(db/20)/rms(x); p=np.abs(x).max(); return x*min(1,peak/p)
def shape(x,hp=0,lp=0,tilt=None):
    Z=np.fft.rfft(x); f=np.maximum(.1,np.arange(len(Z))*OUT/len(x))
    if hp: Z/=np.sqrt(1+(hp/f)**6)
    if lp: Z/=np.sqrt(1+(f/lp)**6)
    if tilt: Z*=10**(np.interp(np.log2(f),np.log2([p[0] for p in tilt]),[p[1] for p in tilt])/20)
    return np.fft.irfft(Z,len(x))
def follow(x,t0,t1,c0,H=20,pin=0):
    """cycle Hz every 25 ms from t0 to t1, starting near c0 at the middle"""
    n=int(.22*SR); w=np.hanning(n); T=np.arange(t0,t1+.001,.025); mid=len(T)//2; C=np.zeros(len(T))
    h=np.arange(1,H+1)
    def at(t,c,wide):
        i=int(t*SR)-n//2; s=x[max(0,i):i+n]; s=np.pad(s,(0,n-len(s)))*w; Z=np.log(np.abs(np.fft.rfft(s,1<<17))+1e-7); df=SR/(1<<17)
        g=c*np.exp(np.arange(-wide,wide+1e-9,.0008)); a=(np.outer(g,h)/df).round().astype(int); b=(np.outer(g,h-.5)/df).round().astype(int)
        s=((Z[a]-Z[b])/h**.3).sum(1)-(np.log(g/c)/.05)**2; return g[s.argmax()],s.max()
    if pin:
        c=at((t0+t1)/2,c0,.05)[0]; R=[at(t,c,pin) for t in T]; return T,gaussian_filter1d(np.array([r[0] for r in R]),6),np.mean([r[1] for r in R])
    C[mid],q=at(T[mid],c0,.05); Q=[q]
    for k in range(mid+1,len(T)): C[k],q=at(T[k],C[k-1],.03); Q.append(q)
    for k in range(mid-1,-1,-1): C[k],q=at(T[k],C[k+1],.03); Q.append(q)
    return T,gaussian_filter1d(C,1.6),np.mean(Q)
def loop(name,rid,t0,t1,c0,cyl,fold=8,hp=30,pin=0,down=1):
    x=load(rid,SR); T,C,q=follow(x,t0,t1,c0,pin=pin); i0,i1=int(t0*SR),int(t1*SR); t=np.arange(i0,i1)/SR
    ph=np.cumsum(np.interp(t,T,C))/SR; c=np.median(C); n=int(np.floor(ph[-1]))-1; fold=min(fold,max(2,n//4)); N=n-fold
    per=int(round(OUT*down/c)); g=np.arange((N+fold)*per)/per; pos=np.interp(g+ph[0],ph,t*SR)
    k=np.floor(pos).astype(int); f=pos-k; X=lambda j:x[np.clip(j,0,len(x)-1)]
    y=X(k)+.5*f*(X(k+1)-X(k-1)+f*(2*X(k-1)-5*X(k)+4*X(k+1)-X(k+2)+f*(3*(X(k)-X(k+1))+X(k+2)-X(k-1))))
    # even out the loudness, then fold the tail over the head
    e=np.sqrt(gaussian_filter1d(y**2,per*3)+1e-12); y=y/e*np.median(e); F=fold*per; r=np.sin(np.linspace(0,np.pi/2,F)); L=N*per; z=y[:L].copy(); z[:F]=z[:F]*r+y[L:L+F]*np.cos(np.linspace(0,np.pi/2,F))
    Z=np.fft.rfft(z); fr=np.arange(len(Z))*OUT/L; Z*=1/(1+(hp/np.maximum(fr,.1))**6)**.5; Z[fr>13500]=0; z=np.fft.irfft(Z,L)
    rpm=c0 and OUT/per*120; return dict(name=name,x=z,rpm=rpm,per=per,N=N,q=q,drift=C.max()/C.min(),src=rid)
def orders(d,want):
    """re-weigh the half orders: `want(k)` dB for order k (in halves)"""
    Z=np.fft.rfft(d['x']); k=np.arange(len(Z))/d['N']; near=np.exp(-((k-np.round(k))/.12)**2); g=np.array([want(int(v)) for v in np.round(k)]); Z*=10**(g*near/20); d['x']=np.fft.irfft(Z,len(d['x'])); return d
def bands(x):
    Z=np.abs(np.fft.rfft(x))**2; f=np.arange(len(Z))*OUT/len(x); E=[25*2**(i/1) for i in range(10)]; return np.array([10*np.log10(Z[(f>=a)&(f<2*a)].sum()/len(x)**2+1e-14) for a in E])
# how loud each octave (from 25 Hz) is of a car heard from a few metres behind, dB
FROM_BEHIND=np.array([-14,-3,0,-2,-5,-9,-14,-20,-27,-36.])
def even(L,amount=.6):
    """bring the loops of a kind towards each other's colour, so crossing between them is smooth"""
    B=np.array([bands(d['x']) for d in L]); B-=B.mean(1,keepdims=True); m=np.array([gaussian_filter1d(b,1) for b in B.T]).T
    c=np.log2(25*2**.5)+np.arange(10)
    for d,b in zip(L,m):
        Z=np.fft.rfft(d['x']); f=np.maximum(1,np.arange(len(Z))*OUT/len(d['x'])); g=np.interp(np.log2(f),c,np.clip(((m.mean(0)-m.mean(0).max())*.5+FROM_BEHIND*.5-b+b.max())*amount,-12,12)); Z*=10**(g/20); x=np.fft.irfft(Z,len(d['x'])); d['x']=x*10**(-20/20)/np.sqrt(np.mean(x**2))*1.0; p=np.abs(d['x']).max(); d['x']*=min(1,.95/p)
    return L
six=lambda k: 5 if k%6==0 else (0 if k%3==0 else -9)
K={
 # recording, from, to (s), the cycle's Hz about the middle (rpm = 120 x), pinned (a steady idle), slowed down by
 'v8':[('873856',21.5,26.5,11.42,.012,2),('873856',26.5,30,11.42,.012,1),('205506',9.9,11.8,18.5,0,1),('205508',13.8,16.3,24.67,0,1),('205504',9,14,28.15,0,1),('205505',2.9,5.4,53.4,0,1)],
 'four':[('609825',2,8.5,5.44,.012,1),('183654',6.4,8.4,23.1,0,1),('861293',9.4,12.8,35.83,0,1,3200),('183654',15.8,17.8,47.6,0,1),('183654',21.2,23.3,61,0,1)],
 'six':[('276471',6,14,8.35,.012,1),('466715',.8,2.5,11.9,0,1),('183654',6.4,8.4,23.1,0,1),('183654',10,12.2,32.25,0,1),('183654',15.8,17.8,47.6,0,1)],
 'diesel':[('453415',8,18,5.02,.01,1)],
}

def bed(i,t0,secs,fold=2.,hp=60,lp=0,db=-20,tilt=None,steady=0):
    """a stretch of a recording closed into a loop; `steady`: evens its loudness out over this many seconds"""
    x=load(i); a=int(t0*OUT); L=int(secs*OUT); F=int(fold*OUT); y=x[a:a+L+F]; y=np.pad(y,(0,max(0,L+F-len(y))))
    if steady:
        n=OUT//50; q=np.array([np.mean(y[k:k+n]**2) for k in range(0,len(y),n)]); e=np.sqrt(gaussian_filter1d(q,steady*50/2.4,mode='nearest')+1e-12)
        e=np.interp(np.arange(len(y)),np.arange(len(e))*n+n/2,e); y=y*(np.median(e)/e)**.85
    r=np.linspace(0,np.pi/2,F); z=y[:L].copy(); z[:F]=z[:F]*np.sin(r)+y[L:L+F]*np.cos(r)
    return level(shape(z,hp,lp,tilt),db)
def texture(i,t0,t1,secs,hp=60,db=-20,tilt=None):
    """a steady noise with a recording's own colour (its spectrum, its phases drawn afresh): nothing in it comes round again"""
    x=load(i)[int(t0*OUT):int(t1*OUT)]; n=4096; w=np.hanning(n); P=np.median([np.abs(np.fft.rfft(x[k:k+n]*w)) for k in range(0,len(x)-n,n//2)],0)
    L=int(secs*OUT); r=np.random.default_rng(965); f=np.arange(L//2+1)*n/L; Z=np.interp(f,np.arange(len(P)),P)*r.rayleigh(1,L//2+1)*np.exp(2j*np.pi*r.random(L//2+1)); return level(shape(np.fft.irfft(Z,L),hp,0,tilt),db)
def shot(i,t0,t1,hp=40,peak=.7,fi=.003,fo=.06,rate=1.,lp=0,tilt=None):
    x=load(i)[max(0,int(t0*OUT)):int(t1*OUT)]
    if rate!=1: x=np.interp(np.arange(0,len(x)-1,rate),np.arange(len(x)),x)
    x=shape(np.pad(x,(0,800)),hp,lp,tilt)[:len(x)]; a,b=int(fi*OUT),int(fo*OUT); x[:a]*=np.linspace(0,1,a); x[-b:]*=np.linspace(1,0,b)**2; return x*peak/np.abs(x).max()
def onsets(i,gap,n,hp=80):
    """the `n` clearest separate hits (footsteps) in a recording, s"""
    x=shape(load(i),hp); e=gaussian_filter1d(np.abs(x),.008*OUT)[::160]; o=[]; q=e.copy(); T=.6*np.sort(e)[-len(e)//200]
    while len(o)<40 and q.max()>T*.35: k=int(q.argmax()); o.append(k); q[max(0,k-int(gap*200)):k+int(gap*200)]=0
    return sorted(k*160/OUT for k in o[:n])
LIST=ROOT+'/src/engine/audio/clips.json'
def listed(name,L):
    # (several of these may be running at once)
    with open(LIST,'a+') as f:
        fcntl.flock(f,fcntl.LOCK_EX); f.seek(0); d=json.loads(f.read() or '{}'); d[name]=L
        f.seek(0); f.truncate(); json.dump(dict(sorted(d.items())),f,indent=1); f.write('\n')
def write(name,parts,rate='40k'):
    """parts: [key, samples, loop?, more] in one file, encoded twice (Opus; AAC for Safari)"""
    pad=int(PAD*OUT); at=0; seq=[]; L={}
    for key,x,looped,more in parts:
        if looped: k=np.arange(-pad,len(x)+pad)%len(x); seq.append(x[k])
        else: seq+=[np.zeros(pad),x,np.zeros(pad)]
        L[key]=dict(at=round(at+PAD,5),secs=round(len(x)/OUT,6),**({'loop':1} if looped else {}),**more); at+=PAD*2+len(x)/OUT
    wav=f'/tmp/{os.getpid()}.wav'; wavfile.write(wav,OUT,(np.clip(np.concatenate(seq),-1,1)*32767).astype(np.int16))
    aac=f"{int(rate[:-1])*5//4}k"
    for ext,c in (('ogg',['-c:a','libopus','-b:a',rate,'-application','audio']),('m4a',['-c:a','aac','-b:a',aac,'-movflags','+faststart'])):
        subprocess.run(['ffmpeg','-v','error','-y','-i',wav,'-map_metadata','-1',*c,f'{DEST}/{name}.{ext}'],check=True)
    os.remove(wav); listed(name,L); print(name,f'{at:.1f}s',*(os.path.getsize(f'{DEST}/{name}.{x}')//1024 for x in ('ogg','m4a')),'KB',flush=True)
def engines():
    for kind,rows in K.items():
        L=[loop(kind,*r[:4],8,pin=r[4],down=r[5]) for r in rows]
        for d,r in zip(L,rows):
            if len(r)>6: d['x']=shape(d['x'],lp=r[6])
        if kind=='six':
            for d in L[2:]: orders(d,six)
        L.sort(key=lambda d:d['rpm']); even(L)
        write('engine-'+kind,[(str(int(round(d['rpm']))),d['x'],1,dict(rpm=int(round(d['rpm'])))) for d in L],'48k')
def cars():
    horn=lambda i,a,b: level(shape(bed(i,a,b-a-.08,.08,hp=200),200),-17)
    write('car',[
        ('roll',texture(403667,5,32,9,hp=70,tilt=[(60,0),(200,0),(800,4),(3000,8),(12000,8)]),1,{}),
        ('gravel',bed(577501,54.5,8,1.5,hp=90,steady=1.5),1,{}),
        ('squeal',bed(76804,7.75,1.1,.25,hp=450,steady=.4),1,{}),
        ('hornA',horn(505322,2.45,3.0),1,{}),('hornB',horn(517673,.12,.92),1,{}),('hornC',horn(457425,1.18,1.4),1,{}),
        ('open',shot(556690,.55,1.05,peak=.5),0,{}),('shut',shot(778421,0,.42,peak=.8,fi=.0005),0,{}),
        ('start',shot(401558,.05,1.55,peak=.7,fo=.5),0,{}),
        ('smash',shot(592388,0,2.3,peak=.95,fi=.001,fo=.4),0,{}),('crash',shot(237375,.42,2.4,peak=.95,fi=.001,fo=.5),0,{}),('knock',shot(332058,0,.6,peak=.9,fi=.001,fo=.35),0,{}),
    ])
def people():
    S=[(f'hard{k}',shot(459964,t-.03,t+.26,hp=70,peak=.5,fo=.12),0,{}) for k,t in enumerate(onsets(459964,.28,8))]
    S+=[(f'sand{k}',shot(564893,t-.07,t+.3,hp=90,peak=.45,fi=.02,fo=.15),0,{}) for k,t in enumerate(onsets(564893,.3,8))]
    W=[('splash',shot(434978,0,2.2,hp=60,peak=.9,fi=.002,fo=.8),0,{})]+[(f'stroke{k}',shot(530158,t-.12,t+.7,hp=120,peak=.5,fi=.06,fo=.35),0,{}) for k,t in enumerate(onsets(530158,.8,6))]
    write('steps',S); write('water',W+[('under',bed(504641,14,12,2,hp=40),1,{})])
def beds():
    for name,x in dict(
        city=lambda:bed(407334,76,26,3,hp=70),night=lambda:bed(823212,28,28,3,hp=80),
        waves=lambda:bed(578524,38,30,3,hp=50),gulls=lambda:bed(328807,24,24,2,hp=1300,db=-24),
        birds=lambda:bed(567909,12,26,2,hp=1700,db=-23),crickets=lambda:bed(651241,20,12,2,hp=4200,lp=9000,db=-24),
        wind=lambda:bed(156414,4,34,4,hp=90),highway=lambda:bed(479563,1,10.5,1.8,hp=60,steady=3),generator=lambda:bed(516759,21,12,1.5,hp=40,steady=3)).items():
        write(name,[('loop',x(),1,{})],'40k')
def planes():
    # (a jet's whine as it taxis; the roar of one with its power on)
    write('plane',[('whine',bed(479506,46,16,3,hp=120,steady=3),1,{}),('roar',bed(828887,15.5,10,2.5,hp=35,steady=1.2),1,{})],'48k')
def storm():
    write('rain',[('loop',bed(321885,2,24,3,hp=90,steady=3),1,{}),('roof',bed(669487,4,16,2.5,hp=60,steady=3),1,{})],'40k')
    # (thunder: one close by, two rolling in from further off)
    write('thunder',[('near',shot(534023,0,9,hp=28,peak=.8,fo=2.5),0,{}),('far0',shot(585151,2,16,hp=24,peak=.7,fi=.05,fo=4),0,{}),('far1',shot(585151,53,68,hp=24,peak=.7,fi=.05,fo=4),0,{})],'48k')
if __name__=='__main__':
    for w in sys.argv[2:] or ['engines','cars','people','beds','planes','storm']: globals()[w]()
