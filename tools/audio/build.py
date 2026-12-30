#!/usr/bin/env python3
"""
Builds the game's sound files (public/assets/audio) and their list (src/engine/audio/clips.json)
from CC0 recordings off Freesound, given as DIR/<number>.mp3 (see public/assets/audio/CREDITS.md):

    python3 tools/audio/build.py DIR        (needs numpy, scipy and ffmpeg)

(`engines:muscle` builds that one engine.) Engines: see revs.py; each is a file of loops at known revs,
its throttle open and shut, which the game turns in step and crosses between, and its starter. Everything
looped is written with some of its own end before its start and its start after its end, so it loops
without a click wherever an encoder's padding puts it.
"""
import fcntl,json,os,subprocess,sys
import numpy as np
from scipy.io import wavfile
from scipy.ndimage import gaussian_filter1d
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from revs import comb,cycles,follow,join,orders,tame,turn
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
def bands(x):
    Z=np.abs(np.fft.rfft(x))**2; f=np.arange(len(Z))*OUT/len(x); E=[25*2**(i/1) for i in range(10)]; return np.array([10*np.log10(Z[(f>=a)&(f<2*a)].sum()/len(x)**2+1e-14) for a in E])
# how loud each octave (from 25 Hz) is of a car heard from a few metres behind, dB
FROM_BEHIND=np.array([-14,-3,0,-2,-5,-9,-14,-20,-27,-36.])
def even(L,amount=.6):
    """bring the loops of a kind part of the way towards each other's colour, and a car's as it's heard from behind"""
    B=np.array([bands(d['x']) for d in L]); B-=B.mean(1,keepdims=True); m=np.array([gaussian_filter1d(b,1) for b in B.T]).T
    c=np.log2(25*2**.5)+np.arange(10); mean=m.mean(0)-m.mean(0).max()
    for d,b in zip(L,m):
        Z=np.fft.rfft(d['x']); f=np.maximum(1,np.arange(len(Z))*OUT/len(d['x'])); Z*=10**(np.interp(np.log2(f),c,np.clip((mean*.6+FROM_BEHIND*.4-b+b.max())*amount,-12,12))/20); d['x']=np.fft.irfft(Z,len(d['x']))
def loud(x):
    """how loud it is to the ear (as broadcasters weigh it: the rumble counts for less, the edge for more), of a loop"""
    Z=np.fft.rfft(x); f=np.maximum(.1,np.arange(len(Z))*OUT/len(x)); Z*=1/(1+(38/f)**4)**.5*10**(4/(1+(1500/f)**4)/20); return np.sqrt(2*np.sum(np.abs(Z)**2)+1e-20)/len(x)
# Each kind of engine: its idle, then its loops with the throttle open (`on`) and shut (`off`), rising.
# A row: recording, its cylinders, [s, rpm] at a few moments between which it's cut (read off a
# spectrogram; followed exactly from there), and: secs, how long a loop; comb, how far what's between
# the engine's own notes (wind, road, room) is held down, dB; lp, hp, filters, Hz; notch, a hum in the
# recording, Hz; as_, only its firing's kept, and it's taken for an engine of that many cylinders.
K={
 # an American V8, its two banks' pulses uneven: a Dodge Challenger SRT, a Mustang GT500 passing, a hot rod on a dynamometer
 'muscle':dict(start=('760645',34.45,36.0,.75),idle=('760645',8,[(45.4,697),(50,668)],dict(secs=3.4)),
  on=[('760645',8,[(63,1479),(63.7,1800)]),('760645',8,[(64,1939),(64.8,2210)]),('205508',8,[(13.9,2840),(16.2,3100)],dict(comb=4)),('213665',8,[(3.6,4339),(5,4686)],dict(comb=8)),('213665',8,[(8.3,5510),(9.6,5930)],dict(comb=9)),('213665',8,[(12,6670),(13,6981)],dict(comb=9))],
  off=[('760645',8,[(71,1757),(72,1495)]),('760645',8,[(68.8,2130),(70.2,1910)]),('760645',8,[(66.5,2475),(67.7,2340)],dict(comb=4)),('213665',8,[(15.1,5160),(16,4381)],dict(comb=10))]),
 # a big, lazy V8: a Chevrolet Caprice, the GT500 at part throttle, the same hot rod with its edge taken off
 'truck':dict(start=('337809',.93,2.3,.72),idle=('391671',8,[(44.5,660),(47.5,626)],dict(secs=2.9,comb=3)),
  on=[('391671',8,[(25,878),(31,888)],dict(comb=5)),('391671',8,[(11.7,1450),(13.4,1470)],dict(comb=3)),('205506',8,[(10.2,2178),(11.7,2320)]),('205508',8,[(13.9,2840),(16.2,3100)],dict(comb=4,lp=3500)),('213665',8,[(4.2,4460),(5.6,4830)],dict(comb=9,lp=2800)),('213665',8,[(8.6,5610),(10,6066)],dict(comb=10,lp=3000))],
  off=[('391671',8,[(13.5,1460),(14.5,1267)],dict(comb=3)),('760645',8,[(69.3,2050),(70.6,1840)],dict(lp=3000)),('213665',8,[(15.3,4950),(16,4381)],dict(comb=10,lp=2500))]),
 # Jaguar's V8, revved at a stand; above 4000 a Maserati's under way
 'jaguar':dict(start=('399159',5.02,6.5,.5),idle=('113204',8,[(.5,661),(4.6,653)],dict(secs=3.2)),
  on=[('186556',8,[(14,1339),(17,1307)]),('113204',8,[(29.75,2590),(30.2,2684)]),('113204',8,[(31.6,3120),(32.1,3730)]),('113204',8,[(23.9,3662),(24.6,3951)]),('585215',8,[(8.75,4470),(9.1,5250)],dict(comb=4,notch=85.9)),('585215',8,[(9.3,5760),(9.65,6500)],dict(comb=5,notch=85.9))],
  off=[('113204',8,[(26.4,2102),(27,1923)],dict(comb=4)),('113204',8,[(25.5,2840),(26.1,2280)],dict(comb=4)),('113204',8,[(24.8,3760),(25.2,3178)],dict(comb=5))]),
 # Maserati's 4.7 (a cross-plane V8 that isn't blown), idling, launched and driven by
 'maserati':dict(start=('399159',5.02,6.5,.5),idle=('585215',8,[(1,856),(5.4,838)],dict(secs=3.2)),
  on=[('113212',8,[(4.4,1274),(6.2,1291)]),('113212',8,[(11.1,2116),(11.4,2683)],dict(comb=5)),('585214',8,[(4.3,3110),(5.2,3445)],dict(comb=5,notch=85.9)),('585214',8,[(2.8,3515),(3.5,4170)],dict(comb=6,notch=85.9)),('585215',8,[(8.75,4470),(9.1,5250)],dict(comb=4,notch=85.9)),('585215',8,[(9.3,5760),(9.65,6500)],dict(comb=5,notch=85.9))],
  off=[('113212',8,[(12.2,2594),(12.65,1917)],dict(comb=5)),('585214',8,[(5.9,3090),(6.8,2800)],dict(comb=5,notch=85.9))]),
 # a V6: a Jeep's Pentastar idling, a V6 Mustang's exhaust; above 3500 a Toyota Supra's six
 'v6':dict(start=('186554',1.1,2.6,.8),idle=('822957',6,[(30.1,1010),(32.4,960)],dict(secs=2.8,comb=6)),
  on=[('466715',6,[(.9,1450),(2.4,1372)]),('113213',6,[(43.5,2287),(44.1,2560)]),('113213',6,[(45.2,2990),(46,3158)]),('496171',6,[(9.5,3709),(10.4,4128)],dict(comb=4)),('496171',6,[(21.6,4760),(22.3,5260)],dict(comb=6)),('496171',6,[(23.1,6220),(23.6,6730)],dict(comb=6))],
  off=[('173005',6,[(20.2,2018),(20.9,1480)],dict(comb=4)),('113213',6,[(38.2,2943),(38.8,2655)]),('496171',6,[(26.7,5400),(27.2,4600)],dict(comb=8))]),
 # a Porsche Cayenne's blown V6; above 3500 the Supra's again
 'cayenne':dict(start=('867093',0,1.6,.8),idle=('840317',6,[(3,641),(9,648)],dict(secs=3.2,comb=3)),
  on=[('840305',6,[(.62,1350),(.95,1960)],dict(comb=6)),('840333',6,[(1.4,2146),(1.95,2720)],dict(comb=6)),('840305',6,[(1.7,3190),(2.2,3365)],dict(comb=7)),('496171',6,[(9.5,3709),(10.4,4128)],dict(comb=4,lp=4500)),('496171',6,[(21.6,4760),(22.3,5260)],dict(comb=6,lp=5000)),('496171',6,[(23.1,6220),(23.6,6730)],dict(comb=6,lp=5000))],
  off=[('173005',6,[(20.2,2018),(20.9,1480)],dict(comb=4)),('840306',6,[(1.6,2851),(2,2381)],dict(comb=8)),('840306',6,[(1,3654),(1.45,3000)],dict(comb=8))]),
 # a straight six: a BMW 320i's, and a turbocharged Supra's on a dynamometer
 'straight6':dict(start=('173005',.75,2.2,.6),idle=('173005',6,[(12.4,735),(14.5,727)],dict(secs=2.9,comb=4)),
  on=[('466715',6,[(.9,1450),(2.4,1372)]),('173005',6,[(16.6,1754),(17.1,2090)],dict(comb=5)),('173005',6,[(17.8,2922),(18.6,3143)],dict(comb=3)),('496171',6,[(9.3,3630),(10.3,4090)],dict(comb=3)),('496171',6,[(21.6,4760),(22.3,5260)],dict(comb=4)),('496171',6,[(23.1,6220),(23.6,6730)],dict(comb=4)),('496171',6,[(24.6,7760),(25.1,8120)],dict(comb=4))],
  off=[('173005',6,[(20.2,2018),(20.9,1480)],dict(comb=4)),('173005',6,[(19.4,2999),(20,2196)],dict(comb=4)),('496171',6,[(26.7,5400),(27.2,4600)],dict(comb=6))]),
 # an ordinary four: a Nissan Rogue idling, a Rover 620's (a Honda's) under way, a Scion FR-S's (a flat four)
 'four':dict(start=('760690',2.74,4.4,.72),idle=('609825',4,[(2,655),(8.4,655)],dict(secs=3.2)),
  on=[('135505',4,[(27,1533),(29.5,1699)],dict(comb=6)),('135505',4,[(55.2,2170),(56.5,2415)],dict(comb=3)),('183654',4,[(6.45,2741),(7.3,2840)],dict(comb=6)),('183654',4,[(11.5,4010),(12.5,4275),(13.2,4490)],dict(comb=5)),('183654',4,[(15.9,5540),(17.7,5890)],dict(comb=4)),('183654',4,[(21.2,7320),(23.2,7320)],dict(comb=4,wide=.05))],
  off=[('432636',4,[(8.85,2230),(9.2,1620)],dict(comb=4)),('432636',4,[(8.45,2700),(8.75,2400)],dict(comb=4)),('669623',4,[(44.3,4960),(45.6,4600)],dict(lp=3000))]),
 # a turbocharged four: a Mini Cooper S's, throughout
 'mini':dict(start=('322552',9.13,10.9,.68),idle=('669623',4,[(.05,891),(.8,898)],dict(secs=2.6)),
  on=[('669623',4,[(1.5,1468),(2,1965)]),('669623',4,[(2.2,2130),(2.7,2650)]),('669623',4,[(33,3061),(34.2,3350)]),('669623',4,[(37.6,4130),(39,4392)]),('669623',4,[(6.9,4560),(7.6,5210)]),('669623',4,[(8.35,5820),(8.8,6190)])],
  off=[('669623',4,[(30.8,3180),(32,2901)]),('669623',4,[(48.2,3920),(50,3480)]),('669623',4,[(44.3,4960),(45.6,4600)])]),
 # a twelve: an Aston Martin Rapide's V12 idling; on the move, a BMW M5's V10, its firing alone, taken for a twelve's
 'twelve':dict(start=('320096',.52,2.3,.55),idle=('320096',12,[(3,1213),(5.4,1100)],dict(secs=2.4)),
  on=[('718130',10,[(.4,1970),(1.4,2160)],dict(as_=12,comb=6)),('718130',10,[(2.2,2425),(3.2,2880)],dict(as_=12,comb=6)),('718130',10,[(4.4,3470),(5.3,3990)],dict(as_=12,comb=6)),('718130',10,[(6.8,4890),(7.7,5480)],dict(as_=12,comb=6)),('718130',10,[(9.4,6600),(10.2,7110)],dict(as_=12,comb=6)),('718130',10,[(11.7,7940),(12.6,8232)],dict(as_=12,comb=6))],off=[]),
 # a diesel: a coach's idling; on the move a Peugeot 3008's, its edge taken off
 'diesel':dict(start=None,idle=('453415',6,[(8,602),(18,602)],dict(secs=4)),
  on=[('865222',4,[(13.4,1870),(14.8,2080)],dict(comb=3,lp=2500)),('865222',4,[(16.9,3643),(17.8,3900)],dict(lp=2500))],off=[]),
}
def cut(name,row,secs):
    """one loop of an engine"""
    rid,cyl,at,o=(*row,{})[:4]; x=load(rid,SR); T,C,clear=follow(x,SR,at,o.get('wide',.05)); c=np.median(C); per=int(round(OUT/c)); Y,same=cycles(x,SR,T,C,per,cyl)
    secs=o.get('secs',secs); N=max(6,round(secs*c)); as_=o.get('as_')
    if as_: N=round(N/6)*6
    # (even its loudness out, cycle by cycle, before it's cut up)
    e=np.sqrt(gaussian_filter1d((Y**2).mean(1),1.5)+1e-14); Y=Y/e[:,None]
    z,N=join(Y,N,run=6 if as_ else 5); f=np.maximum(.1,np.arange(len(z)//2+1)*OUT/len(z)); Z=np.fft.rfft(z); Z*=1/(1+(o.get('hp',28)/f)**6)**.5/(1+(f/o.get('lp',12500))**6)**.5
    if 'notch' in o:
        # (a hum stands still while the engine's notes move: straightening them has smeared it over this much)
        lo,hi=c/C.max()*o['notch'],c/C.min()*o['notch']; Z*=1-.9*np.exp(-np.maximum(0,np.maximum(lo-f,f-hi))**2/2/1.5**2)
    z=tame(comb(np.fft.irfft(Z,len(z)),N,o.get('comb',0)),N); cy=N
    if as_:
        # (every cyl/2 of its notes is kept as an as_/2 of the other's: the same sound, called by another engine's revs)
        z=orders(z,N,lambda k:0 if k%(cyl//2)==0 else -14); cy=N*cyl/as_; assert abs(cy-round(cy))<1e-9; cy=round(cy)
    return dict(x=z,N=cy,rpm=120*cy*OUT/len(z),same=same,clear=clear,src=rid,sweep=C.max()/C.min())
def engines(*only):
    for kind,k in K.items():
        if only and kind not in only: continue
        L=[('idle',cut(kind,k['idle'],3))]+[(f'on{i}',cut(kind,r,1.5)) for i,r in enumerate(k['on'])]+[(f'off{i}',cut(kind,r,1.2)) for i,r in enumerate(k['off'])]
        even([d for _,d in L if _[:3]!='off']); 
        if k['off']: even([d for _,d in L if _[:3]=='off'])
        # each turned to lie best over the one it's crossed with: the next slower with its throttle the same way, a shut one with the open one nearest it
        done=[L[0][1]]; ons=[d for q,d in L if q[:3]!='off']
        for n,(q,d) in enumerate(L):
            d['x']*=.1/loud(d['x']); d['x']*=min(1,.93/np.abs(d['x']).max())
            if q=='idle': continue
            to=L[n-1][1] if q[:2]=='on' else min(ons,key=lambda e:abs(np.log(e['rpm']/d['rpm']))); p,d['meets']=turn(to['x'],to['N'],d['x'],d['N'],np.sqrt(to['rpm']*d['rpm'])/120); d['x']=np.roll(d['x'],int(round(p*len(d['x'])/d['N'])))
            print('  ',kind,q,d['src'],f"{d['rpm']:.1f} rpm, {d['N']} cycles, clear {d['clear']:.2f}, alike {d['same']:.2f}, sweep {d['sweep']:.2f}, meets {d['meets']:.2f}, peak {np.abs(d['x']).max():.2f}")
        parts=[(q,d['x'],1,dict(rpm=round(d['rpm'],6),**({'meets':round(d['meets'],2)} if 'meets' in d else {}))) for q,d in L]
        if k['start']: i,a,b,at=k['start']; parts.append(('start',starter(shot(i,a,b,hp=45,fi=.004,fo=.55),at),0,dict(catch=at)))
        write('engine-'+kind,parts,'48k')
def parts():
    """what else a car has: doors, an indicator's relay, horns, a turbo's sigh, a pop in an exhaust"""
    horn=lambda i,a,b: level(shape(bed(i,a,b-a-.08,.08,hp=200),200),-17)
    write('parts',[
        ('openBig',shot('537844',.55,1.5,peak=.5),0,{}),('shutBig',shot('537844',6.5,7.1,peak=.85,fi=.0005,fo=.25),0,{}),
        ('openMid',shot('827291',1.42,2.0,peak=.5),0,{}),('shutMid',shot('827291',6.33,6.85,peak=.85,fi=.0005,fo=.2),0,{}),
        ('openCar',shot('631839',2.58,3.05,peak=.5),0,{}),('shutCar',shot('208695',.1,.56,peak=.8,fi=.0005,fo=.2),0,{}),
        ('tick',shot('195994',.68,.8,hp=250,peak=.6,fi=.001,fo=.05),0,{}),('tock',shot('195994',1.02,1.14,hp=250,peak=.5,fi=.001,fo=.05),0,{}),
        ('tickBig',shot('490543',.11,.25,hp=200,peak=.6,fi=.001,fo=.06),0,{}),('tockBig',shot('490543',.46,.6,hp=200,peak=.5,fi=.001,fo=.06),0,{}),
        ('hornUS',horn('331542',16,17.1),1,{}),('hornJP',horn('563898',.6,.86),1,{}),
        ('blow',shot('659544',1.26,1.75,hp=1800,peak=.6,fi=.03,fo=.2),0,{}),
        *[(f'pop{k}',shot('675723',a,a+.34,hp=60,lp=2600,peak=.8,fi=.001,fo=.24),0,{}) for k,a in enumerate((1.82,3.96,5.04))],
    ],'48k')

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
def starter(x,catch):
    """a starter turning over (till `catch` s) and its engine taking: each as loud as any other car's"""
    n=int(catch*OUT); m=n+int(.35*OUT); r=lambda a,b: loud(x[a:b]); g=np.full(len(x),min(.15/r(n,m),8)); g[:n]=min(.05/r(0,n-OUT//20),6)
    x=x*10**(gaussian_filter1d(20*np.log10(g),.03*OUT)/20); return x*min(1,.9/np.abs(x).max())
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
        L[key]=dict(at=round(at+PAD,8),secs=round(len(x)/OUT,8),**({'loop':1} if looped else {}),**more); at+=PAD*2+len(x)/OUT
    wav=f'/tmp/{os.getpid()}.wav'; wavfile.write(wav,OUT,(np.clip(np.concatenate(seq),-1,1)*32767).astype(np.int16))
    aac=f"{int(rate[:-1])*5//4}k"
    for ext,c in (('ogg',['-c:a','libopus','-b:a',rate,'-application','audio']),('m4a',['-c:a','aac','-b:a',aac,'-movflags','+faststart'])):
        subprocess.run(['ffmpeg','-v','error','-y','-i',wav,'-map_metadata','-1',*c,f'{DEST}/{name}.{ext}'],check=True)
    os.remove(wav); listed(name,L); print(name,f'{at:.1f}s',*(os.path.getsize(f'{DEST}/{name}.{x}')//1024 for x in ('ogg','m4a')),'KB',flush=True)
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
def close(y,L,F):
    """samples (L and F more) closed into a loop L long, the F after its end led into its start"""
    r=np.linspace(0,np.pi/2,F); z=y[:L].copy(); z[:F]=z[:F]*np.sin(r)+y[L:L+F]*np.cos(r); return z
def crackle(cuts,secs,fold=1.,hp=260):
    """an afterburner's crackle: the sharp fronts of its loudest noise, from a jet going by. Each cut's held level, turned the right
    way up (its fronts are pushes, not pulls), and led into the next"""
    F=int(.6*OUT); out=np.zeros(0)
    for i,a,b in cuts:
        x=shape(load(i)[int(a*OUT):int(b*OUT)],hp); n=OUT//50; q=np.array([np.mean(x[k:k+n]**2) for k in range(0,len(x),n)]); e=np.interp(np.arange(len(x)),np.arange(len(q))*n+n/2,np.sqrt(gaussian_filter1d(q,12,mode='nearest'))); x=x/e
        d=np.diff(x); x*=np.sign(np.mean((d-d.mean())**3)); r=np.sin(np.linspace(0,np.pi/2,F))
        if len(out): x[:F]=x[:F]*r+out[-F:]*r[::-1]; out=np.concatenate([out[:-F],x])
        else: out=x
    return close(out,int(secs*OUT),int(fold*OUT))
def jets():
    # an F-16 idling; an F-4 with its power on; an F-15 taking off, its burner lit; a Eurofighter's crackle; a burner lighting; a sonic boom, its two claps
    c=level(crackle([(78559,27.0,32.3),(78559,49.9,54.6)],8),-20,.98)
    write('jet',[
        ('whine',bed(322178,20,8,2.5,hp=220,steady=2,tilt=[(100,-6),(400,-5),(1500,0),(6000,5),(12000,6)]),1,{}),
        ('roar',bed(104883,12,6.5,2,hp=45,steady=1),1,{}),
        ('burner',level(bed(187708,0,8,2,hp=30,steady=.8)+.35*c,-20),1,{}),('crackle',c,1,{}),
        ('light',shot(413312,.02,1.9,hp=28,lp=2500,peak=.9,fi=.012,fo=1.3),0,{}),
        ('boom',shot(668561,1.888,3.9,hp=26,peak=.95,fi=.001,fo=1.5),0,{}),
    ],'64k')
    # (a bomber's eight old engines: their whine as it comes, their roar as it goes; and a jet from inside)
    write('bomber',[('whine',bed(437930,17.2,5,2,hp=900,steady=.8),1,{}),('roar',bed(437930,36,5.5,2,hp=40,steady=1),1,{})],'48k')
    write('cockpit',[('hum',bed(437922,20,9,2.5,hp=45,steady=2),1,{})],'40k')
def storm():
    write('rain',[('loop',bed(321885,2,24,3,hp=90,steady=3),1,{}),('roof',bed(669487,4,16,2.5,hp=60,steady=3),1,{})],'40k')
    # (thunder: one close by, two rolling in from further off)
    write('thunder',[('near',shot(534023,0,9,hp=28,peak=.8,fo=2.5),0,{}),('far0',shot(585151,2,16,hp=24,peak=.7,fi=.05,fo=4),0,{}),('far1',shot(585151,53,68,hp=24,peak=.7,fi=.05,fo=4),0,{})],'48k')
if __name__=='__main__':
    for w in sys.argv[2:] or ['engines','parts','cars','people','beds','planes','jets','storm']: w,*of=w.split(':'); globals()[w](*of)
