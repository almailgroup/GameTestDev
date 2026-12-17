# Player physics: research

How to get Euphoria-style player physics (GTA IV and V, Red Dead Redemption): **buy it, borrow it,
or build it ourselves.** It ends with a research programme we can run in the playground.

Goes with [PLAN.md](PLAN.md).

---

## 1. Can we get the real thing?

**No.** Euphoria belongs to NaturalMotion, which **stopped licensing it (and its other tools) to
other developers in 2017** to focus on its own games. Even before that, almost nobody outside their
own projects got it. NaturalMotion is now part of Zynga, which belongs to Take-Two, Rockstar's
parent company. Euphoria lives on inside Rockstar's engine and nowhere else.

**Mods and game files** (like the GTA V Euphoria mod) are Rockstar's data and only work inside GTA
V. We can't use them (see §6).

## 2. What else exists

| Option | What it is | Can we use it? |
|---|---|---|
| **PuppetMaster** (RootMotion, Unity, about $90) | The best-known Euphoria-style tool for indie games: ragdolls whose "muscles" follow the animation, with a "pin weight" per bone, hit reactions, falls and getting up | Not directly: it's Unity C#, and we run in the browser. Its licence doesn't let us copy its code into our public repo. **Its ideas are well known and match our plan** |
| **Unreal Engine "Physics Control"** | Epic's own system: spring-and-damper "controls" between bodies, profiles per body part. Epic's Game Animation Sample (UE 5.8) has a character with a powered-ragdoll state | Not in a browser. Good to **watch and learn from** |
| **Jolt Physics** (our choice) | A free (MIT) physics engine that has ragdolls with joint motors driven towards an animated pose, with a "Powered Rig" demo in its browser build | **Yes.** This is our foundation |
| **Research code** (DeepMimic, AMP, MimicKit, ProtoMotions) | Open-source projects that *teach* a ragdoll to move by itself with machine learning | Yes for training, under their licences. They run in other simulators and need an NVIDIA GPU (see §4) |

**Conclusion:** there's nothing ready-made for a browser game. Everyone who has this (Rockstar,
Naughty Dog, Ubisoft, Epic, RootMotion) built it on the same core ideas. **We build it ourselves**
on Jolt, using those ideas.

---

## 3. Path A: hand-built, the way Euphoria-style systems work

No machine learning: physics, control maths and behaviours we write ourselves. Proven in shipped
games, fully under our control, and cheap enough to run in a browser.

### 3.1 Muscles that follow the animation ("powered ragdoll")
- Every joint gets a **spring and damper** (a "PD controller") pulling it towards the animated
  pose. The spring pulls towards the target and the damper stops it wobbling.
- **Strength per body part** is the key control. PuppetMaster calls it *pin weight*, Unreal calls it
  *profiles*, and in our plan it's §4.1.
- Common advice from people who built these:
  - keep the pelvis and spine stronger than the limbs so the body stays upright;
  - use angular pinning against spinning;
  - avoid pushing the pelvis around by hand every frame and let the joint motors do the work;
  - jitter usually comes from blending halfway between "animated" and "physical" in the wrong
    order, so we decide that order once and keep it.
- Naughty Dog's GDC 2017 talk on **Uncharted 4's physics animation** is about exactly this: driving
  physics with animation predictably, without distortion, while keeping artistic control.

### 3.2 Balance: where to put the next foot
- **SIMBICON** (Yin, Loken and van de Panne, SIGGRAPH 2007) is the classic. A simple rule places the
  swing foot using the **position and speed of the body's centre of mass**. It produces walking in
  every direction, running, skipping and recovering from pushes, in real time.
- **Generalized Biped Walking Control** (Coros, Beaudoin and van de Panne, SIGGRAPH 2010) improves
  foot placement with an **inverted pendulum model**: the body treated as a stick balanced on the
  foot. It handles different body shapes and pushes better.
- **"Watch Your Step"** (2022) is about real-time adaptive stepping, useful for catch steps on
  uneven ground.
- **What we take from these:**
  - our *catch step* (plan §4.4–4.5) uses the inverted-pendulum rule to choose where the foot goes;
  - the leg's muscles then aim for that spot;
  - more steps are taken while the body is still off balance;
  - when no step can catch it, the body falls.

### 3.3 Behaviours
Small controllers that set the muscle targets and strengths while out of control: brace, protect
head, flail, roll, grab, writhe, get up (plan §4.5). Euphoria's own behaviour names, as seen in mods
of GTA V, cover the same ground. Two ideas worth adding to our list:
- **Go limp on impact:** the body relaxes completely at the moment a hard hit stops it, so it
  "splats" instead of landing stiffly.
- **Loose bail-outs:** lower strength when jumping out of a moving vehicle, so the tumble on the road
  looks natural.

### 3.4 Why Path A first
- It works with **no training, no GPU and no data**.
- Every reaction can be **tuned by hand** with the playground's sliders.
- It's cheap: a 13-part ragdoll with springs is well within a browser's budget.
- **The weak spot:** hand-made balance is never as robust as a learned one. Heavy pushes on uneven
  ground are where it shows. That's what Path B is for.

---

## 4. Path B: learned controllers, the modern way

Teach a small neural network to steer the ragdoll's muscles so it **tracks the animation while
staying balanced**. That covers pushes, slopes, and bodies of different sizes.

### 4.1 The research that fits games
- **DReCon** (Ubisoft La Forge, SIGGRAPH Asia 2019): a game-ready controller. Normal animation
  chooses what the character *wants* to do, and a small learned controller makes the ragdoll do it
  physically, reacting to pushes and hits. It runs in real time.
- **SuperTrack** (Ubisoft La Forge, SIGGRAPH Asia 2021): trains the same kind of tracker with
  ordinary supervised learning. It first learns a "world model" that predicts what the physics will
  do, then trains the controller through that model. That needs far less data and training time
  than trial and error.
- **DeepMimic and AMP** (Peng et al.), with the open frameworks **MimicKit** and NVIDIA's
  **ProtoMotions**: reinforcement learning, where the ragdoll learns from trial and error to imitate
  motion clips. These are powerful, but they train in NVIDIA's simulators.

### 4.2 Running it in the browser
- The trained network is small: a few layers of a few hundred numbers each. Running it for one
  character at 60 steps a second is a tiny amount of maths.
- It can run with **ONNX Runtime Web** (its WebAssembly backend is recommended for very small
  models), or as our **own few dozen lines of TypeScript** doing the matrix maths. We'd measure both.

### 4.3 The hard parts
- **Training needs an NVIDIA GPU.** This session's machine has none (4 CPU cores). Options:
  - rent a cloud GPU for some hours per training run;
  - use your own PC if it has an NVIDIA card;
  - try SuperTrack's supervised approach on CPU first, since it's much cheaper to train.
- **The simulator must match.** A controller trained in NVIDIA's simulator won't behave exactly the
  same in Jolt. Best is to train against **Jolt itself** (it runs in Node.js too), or to fine-tune
  in Jolt afterwards.
- **It's research, not a recipe:** it can take several attempts to get right.

### 4.4 How the two paths fit together
Both produce the same thing each physics step: **target poses and strengths for the muscles.** We
build the ragdoll and behaviours (Path A) with that as the plug-in point, so a learned tracker
(Path B) can later replace the hand-made balance without rewriting anything else.

---

## 5. Recommendation

1. **Build Path A** as planned: Jolt powered ragdoll, inverted-pendulum catch steps, behaviours and
   the get-up system. It gives convincing GTA-style reactions on its own.
2. **Design for Path B from day one**: one place where "muscle targets and strengths" are decided.
3. **Once the playground passes its checklist**, run a **Path B experiment**: a SuperTrack-style
   tracker trained against Jolt, compared side by side with the hand-built one. Keep whichever wins,
   per situation.

---

## 6. Rules for using what we find

- **Learning from talks, papers, videos and documentation: yes.** Ideas and techniques aren't
  owned; that's how the whole industry builds this.
- **Copying code:** only from projects whose licence allows it (MIT, BSD, Apache), with the credit
  they require. Never from paid assets (PuppetMaster) or from games.
- **Game files and mods** (Rockstar's Euphoria data and similar): never, not even numbers out of
  them. They're another company's property, and the repo is public.
- **Reference videos:** fine to watch and compare against (from GTA, Red Dead Redemption, Max Payne
  3, Uncharted, the Unreal sample), as long as they stay out of the repo.

---

## 7. The research programme

Experiments run in the playground, each with something to look at and numbers to compare.

| # | Experiment | Question it answers |
|---|---|---|
| E1 | Jolt's powered ragdoll on our character, in the browser | Does it work with our skeleton? How many milliseconds per ragdoll? How many fit in 4 ms? |
| E2 | Spring strength per body part, with presets | Which settings look natural with no shaking, from stiff to floppy? |
| E3 | Inverted-pendulum catch steps | How big a push can each body size take before falling? Do the steps look human? |
| E4 | Behaviours: brace, roll, go limp on impact, get up | Do falls from each ledge height and car hits look right? |
| E5 | Height and weight changes | Do heavy and light people react clearly differently, without retuning each one? |
| E6 (later) | A learned tracker trained against Jolt | Is it more robust than E3, and can it run within budget in the browser? |

**To read and watch first:**
- *SIMBICON* (2007) and *Generalized Biped Walking Control* (2010): balance and foot placement.
- *Physics Animation in Uncharted 4* (GDC 2017): powered ragdolls in a shipped game.
- *DReCon* (2019) and *SuperTrack* (2021): the learned path, aimed at games.
- Jolt's **Powered Rig** demo in the browser: our starting point.
- Unreal's Game Animation Sample (5.8) powered-ragdoll character: a current, well-made reference.
- *Why we are not using Euphoria* (Wolfire, 2009): an indie team that built their own instead.

## Sources

- [NaturalMotion ending third-party licensing (2017)](https://www.pocketgamer.biz/news/65937/naturalmotion-ends-commercial-tech-licensing-business/)
- [Euphoria (software)](https://en.wikipedia.org/wiki/Euphoria_(software))
- [NaturalMotion](https://en.wikipedia.org/wiki/NaturalMotion)
- [Why we are not using Euphoria (Wolfire, 2009)](http://blog.wolfire.com/2009/11/why-we-are-not-using-euphoria/)
- [PuppetMaster documentation](https://assets-1.gitbook.io/assets/puppetmaster)
- [PuppetMaster forum thread](https://discussions.unity.com/t/puppetmaster-advanced-character-physics-tool-released/599766?page=110)
- [Unity forum: Euphoria-like active ragdoll](https://discussions.unity.com/t/how-do-i-make-an-active-ragdoll-system-that-isnt-super-floppy-but-instead-similar-to-the-euphoria-physics-engine/1721589)
- [Unreal Physics Control plugin API](https://dev.epicgames.com/documentation/unreal-engine/API/Plugins/PhysicsControl)
- [Unreal Game Animation Sample for UE 5.8](https://www.unrealengine.com/tech-blog/download-the-latest-game-animation-sample-project-now-updated-for-ue-5-8)
- [UE5 forum: GTA IV / RDR2-style active ragdoll](https://forums.unrealengine.com/t/how-i-spent-weeks-fighting-ue5-physics-to-create-a-gta-4-rdr2-style-active-ragdoll-and-the-exact-blueprint-to-do-it/2851065)
- [Game Developer: 8 tips for animating active ragdolls](https://gamedeveloper.com/design/8-tips-for-animating-active-ragdolls)
- [GDC Vault: Physics Animation in Uncharted 4](https://gdcvault.com/play/1024087/Physics-Animation-in-Uncharted-4)
- [80.lv: GDC Physics Animation in Uncharted](https://80.lv/articles/gdc-physics-animation-in-uncharted)
- [SIMBICON paper (PDF)](https://www.cs.ubc.ca/~van/papers/2007-siggraph-simbicon.pdf)
- [Biped controllers chapter: SIMBICON and GENBICON (PDF)](https://www2.cs.sfu.ca/~kkyin/papers/BipedController.pdf)
- [Watch Your Step: Real-Time Adaptive Character Stepping](https://arxiv.org/pdf/2210.14730)
- [DReCon (Ubisoft La Forge)](https://montreal.ubisoft.com/en/drecon-data-driven-responsive-control-of-physics-based-characters/)
- [SuperTrack (Ubisoft La Forge)](https://www.ubisoft.com/en-us/studio/laforge/news/7fMzaMaDgnd0gqPsCaJZYb/supertrack-motion-tracking-for-physically-simulated-characters-using-supervised-learning)
- [SuperTrack paper (PDF)](https://www.theorangeduck.com/media/uploads/other_stuff/SuperTrack.pdf)
- [MimicKit paper](https://arxiv.org/html/2510.13794v4)
- [ProtoMotions (NVIDIA)](https://github.com/NVlabs/ProtoMotions)
- [DeepMimic code](https://github.com/xbpeng/DeepMimic)
- [ONNX Runtime Web performance guide](https://onnxruntime.ai/docs/tutorials/web/performance-diagnosis.html)
- [JoltPhysics.js demos (Powered Rig)](https://jrouwe.github.io/JoltPhysics.js)
- [Jolt Physics samples](https://raw.githubusercontent.com/jrouwe/JoltPhysics/master/Docs/Samples.md)
