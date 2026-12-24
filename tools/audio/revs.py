"""
What an engine's turning over at, along a recording, and loops made of it: used by build.py.

A four-stroke's sound comes round once in two turns (a cycle: rpm/120 a second) and is made of
multiples of that. Given roughly what the revs are at a few moments (read off a spectrogram), they're
followed exactly by those multiples, the recording's pitch straightened by them, and its cycles joined
into a loop that closes on itself, at a known number of revs to the last decimal.
"""
import numpy as np
from scipy.ndimage import gaussian_filter1d

def follow(x,sr,at,wide=.06,dt=.02,top=2400,win=5.):
    """cycle Hz every `dt` s from the first of `at` ([s, rpm], ...) to the last, within `wide` of the way between them; how clear it is (0 .. 1.5)"""
    A=np.array(at,float); T=np.arange(A[0,0],A[-1,0]+1e-9,dt); mid=np.interp(T,A[:,0],np.log(A[:,1]/120)); st=.0015; e=np.arange(-round(wide/st),round(wide/st)+1)*st
    NF=1<<17; df=sr/NF; h=np.arange(1,97); S=np.zeros((len(T),len(e)))
    for i,t in enumerate(T):
        g=np.exp(mid[i]+e); n=int(np.clip(win/g[len(g)//2],.09,.6)*sr); s=x[max(0,int(t*sr)-n//2):int(t*sr)+n//2]; s=np.pad(s,(0,n-len(s)))*np.hanning(n); Z=np.log(np.abs(np.fft.rfft(s,NF))+1e-6)
        f=np.outer(g,h); w=((f<top)&(f>18))/h**.25; a=np.minimum((f/df).round().astype(int),NF//2); b=np.minimum((np.outer(g,h-.5)/df).round().astype(int),NF//2); d=np.clip(Z[a]-.5*(Z[b]+Z[np.minimum((np.outer(g,h+.5)/df).round().astype(int),NF//2)]),-2,3); S[i]=(d*w).sum(1)/w.sum(1)
    # (the clearest way through that never jumps)
    D=10; d=np.arange(-D,D+1); pen=(d/5.)**2*.12; P=np.zeros(S.shape,int); V=S[0].copy(); n=S.shape[1]
    for i in range(1,len(T)):
        Q=np.full((len(d),n),-1e9)
        for q,k in enumerate(d):
            if k>=0: Q[q,k:]=V[:n-k]-pen[q]
            else: Q[q,:k]=V[-k:]-pen[q]
        j=Q.argmax(0); P[i]=j; V=Q.max(0)+S[i]
    o=np.zeros(len(T),int); o[-1]=V.argmax()
    for i in range(len(T)-1,0,-1): o[i-1]=o[i]-d[P[i][o[i]]]
    return T,np.exp(mid+gaussian_filter1d(e[o],1.5)),float(S[np.arange(len(T)),o].mean())

def cubic(x,pos):
    k=np.floor(pos).astype(int); f=pos-k; X=lambda j:x[np.clip(j,0,len(x)-1)]
    return X(k)+.5*f*(X(k+1)-X(k-1)+f*(2*X(k-1)-5*X(k)+4*X(k+1)-X(k+2)+f*(3*(X(k)-X(k+1))+X(k+2)-X(k-1))))

def cycles(x,sr,T,C,per,cyl):
    """the recording from T[0] to T[-1] at `per` samples a cycle throughout, its cycles lined up with each other"""
    t=np.arange(int(T[0]*sr),int(T[-1]*sr))/sr; ph=np.cumsum(np.interp(t,T,C))/sr; n=int(ph[-1]-ph[0]); g=np.arange(n*per)/per; base=np.interp(g+ph[0],ph,t*sr)
    f=np.fft.rfftfreq(per*n,1/per); keep=(f>.6)&(f<cyl*6+.5); shift=np.zeros(n)
    for turn in range(5):
        # (each cycle against those round it: what it's early or late by, smoothed, is taken out)
        s=np.interp(np.arange(n*per)/per-.5,np.arange(n),shift); y=cubic(x,np.interp(g+ph[0]+s,ph,t*sr)); b=np.fft.irfft(np.fft.rfft(y)*keep,len(y)).reshape(n,per); b=b-b.mean(1,keepdims=True); F=np.fft.fft(b,axis=1); U=F/(np.sqrt((np.abs(F)**2).sum(1,keepdims=True))+1e-12)
        w=np.exp(-.5*(np.arange(-min(n-1,12),min(n-1,12)+1)/5.)**2); M=np.array([np.convolve(U[:,k],w)[len(w)//2:len(w)//2+n] for k in range(per)]).T-U
        M/=np.sqrt((np.abs(M)**2).sum(1,keepdims=True))+1e-12; c=np.fft.ifft(np.conj(M)*U,axis=1).real*per; lim=max(2,int(per/cyl*.3)); c=np.concatenate([c[:,-lim:],c[:,:lim+1]],1); d=(c.argmax(1)-lim)/per
        shift+=gaussian_filter1d(d,1.2)*.8; shift-=np.linspace(shift[0],shift[-1],n)*0+shift.mean()
    return y.reshape(n,per),float(np.median(c.max(1)))

def join(Y,want,seed=1,run=5):
    """`want` cycles that close on themselves: the recording's own order where there are enough, else short runs of it dealt out so none follows itself; each joint crossed over in a cycle"""
    n,per=Y.shape; r=np.random.default_rng(seed); plan=[]
    if n>=want+3:
        a=(n-want-2)//2; plan=[(a,want)]
    else:
        run=min(run,max(2,(n-1)//2)); m=max(2,round(want/run)); was=-9
        for i in range(m):
            free=[a for a in range(0,n-run) if abs(a-was)>=min(run,(n-run)//3) and (i<m-1 or abs(a-plan[0][0])>=min(run,(n-run)//3))] or list(range(0,n-run)); was=int(r.choice(free)); plan.append((was,run))
    want=sum(k for _,k in plan); out=np.zeros(want*per); at=0; u=np.linspace(0,1,per,endpoint=False); F=np.append(Y.reshape(-1),np.zeros(per))
    for i,(a,k) in enumerate(plan):
        # (the cycle after the last piece's end is crossed into this one's first)
        b,l=plan[i-1]; e=F[(b+l)*per:(b+l+1)*per]; s=F[a*per:(a+1)*per].copy(); c=np.clip((e*s).sum()/np.sqrt((e**2).sum()*(s**2).sum()+1e-12),0,1); p=np.sin(u*np.pi/2)**2; g=1/np.sqrt(p**2+(1-p)**2+2*c*p*(1-p))
        piece=F[a*per:(a+k)*per].copy(); piece[:per]=(e*(1-p)+s*p)*g; out[at:at+k*per]=piece; at+=k*per
    return out,want

def comb(z,N,db,near=.14,low=0):
    """hold what isn't the engine's own (between the multiples of its cycle) down by `db`"""
    Z=np.fft.rfft(z); k=np.arange(len(Z))/N; g=np.exp(-.5*((k-np.round(k))/near)**2); Z*=10**(-db*(1-g)/20); return np.fft.irfft(Z,len(z))
def orders(z,N,gain):
    """re-weigh the half orders: gain(k) dB for the kth multiple of the cycle"""
    Z=np.fft.rfft(z); k=np.arange(len(Z))/N; g=np.exp(-((k-np.round(k))/.3)**4); m=np.round(k).astype(int); t=np.array([gain(int(v)) for v in range(m.max()+1)]); Z*=10**(t[m]*g/20); return np.fft.irfft(Z,len(z))
def tame(z,N,above=30,over=8):
    """hold down a multiple of the cycle that stands far over those round it, high up (an alternator's whine, a pump's): held still in a loop it would sing"""
    Z=np.fft.rfft(z); M=20*np.log10(np.abs(Z[::N])+1e-9); out=Z.copy()
    for k in range(above,len(M)-1):
        r=np.median(np.r_[M[max(1,k-9):k],M[k+1:k+10]]); g=min(0,r+over-M[k])
        if g<0: q=slice(k*N-N//3,k*N+N//3+1); out[q]=Z[q]*10**(g/20)
    return np.fft.irfft(out,len(z))
def turn(a,Na,b,Nb,cycle,lo=35,hi=380):
    """how far round (0 .. 1 of a cycle) b must be turned to lie best over a when both turn at `cycle` Hz, and how alike they are then (their mean cycles against all that's in them: 1, the same wave; 0, nothing in common)"""
    A,B=(np.fft.rfft(z)[::N][:200]/len(z) for z,N in ((a,Na),(b,Nb))); n=min(len(A),len(B)); k=np.arange(n); A,B=A[:n].copy(),B[:n].copy(); A[0]=B[0]=0
    w=1/(1+(lo/np.maximum(k*cycle,.1))**8)/(1+(k*cycle/hi)**8); p=np.arange(4096)/4096; X=np.conj(A)*B*w; j=int((X[None,:]*np.exp(-2j*np.pi*np.outer(p,k))).sum(1).real.argmax())
    return p[j],float((np.conj(A)*B*np.exp(-2j*np.pi*p[j]*k)).sum().real*2/np.sqrt(np.mean(a**2)*np.mean(b**2)))
