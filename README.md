# Nation 965

An open-world game set in Kuwait, played in the browser. It began as this repo's test bed for
character physics and animation (everything below), and is now in full game development. The aim
is the weighty, grounded feel of a modern open-world crime game: real gravity, momentum, feet that
stay planted. Built with three.js, Jolt Physics (WebAssembly), TypeScript and Vite.

Live build: <https://almailgroup.github.io/Nation965/> (every push to `main` redeploys it).

The plan and the research behind it are in [`docs/PLAN.md`](docs/PLAN.md) and
[`docs/RESEARCH.md`](docs/RESEARCH.md).

## What's in it

**Milestone 1, the characters.** One skeleton, two bodies. Every person is made from a seed: height
(1.55 to 1.95 m), build, muscle, proportions, skin tone and clothes. Mass comes from height and build.

**Milestone 2, physics and walking around.**

- **Jolt Physics** at a fixed 60 Hz, with Earth gravity (9.81 m/s²). You are a Jolt
  `CharacterVirtual` capsule sized from your body. It walks up stairs and kerbs up to 36 cm, slopes
  up to 45°, is stopped by walls, and falls at the speed physics says (an 8 m drop lands at 12.4 m/s).
- **Movement with weight.** You speed up, slow down and turn by your mass, lean into turns and
  starts, slow down climbing, and stumble after a hard landing. Jumps reach their height from
  `v = √(2gh)`.
- **Feet on the ground.** Two-bone leg IK puts each foot on the ground under it (stairs, kerbs,
  slopes), the hips drop to reach a lower foot, and feet tilt to the slope. **Foot locking** holds a
  planted foot where it landed. A foot counts as planted only when it is low and nearly still, on
  its heel or on its ball. A sprint runs on the balls of the feet, so the heel lifts around the
  planted ball. When you stand or turn on the spot and the body gets too far from a
  locked foot, the foot takes a short step instead of sliding. The clips' own foot-contact marks
  (from the Unreal sample) say which foot is down, so a foot never locks mid-swing. The readout
  measures foot slide in cm/s, so it can be checked rather than guessed.
- **Upright walk under the hips.** The sample's walk has long strides and stoops about 10°, so the
  legs looked thrown out ahead of the body. You walk at a natural 1.5 m/s on a shorter stride: the
  clip is picked as if you were bigger and the feet are pulled in under the hips to match (the
  planted foot still doesn't move), and the upper body is straightened back about 6° while walking
  (not standing or running). People in the crowd walk the same way, and never play the Relaxed
  set's slope clips on flat ground.
- **Animation speed matches movement speed.** Each clip's real speed is measured from how fast its
  planted foot moves, and the clip plays at the rate that matches how fast you're going.
- **Moving, crouching and jumping by motion matching** on the Unreal Game Animation Sample's clips:
  walk, run, starts, stops, pivots, turns on the spot, crouching, and jumps with landings for each
  pace (light or heavy by how hard you land).
- **Fist fighting.** Click to punch: each click throws the next punch of a jab → cross combo, made
  from the arm's bones (the Unreal sample has no punches, and no Mixamo clips are used), and between punches
  you hold a guard. The punch squares up to the nearest person in front and the fist is pulled onto
  their face (or chest, if the face is out of reach) at the moment the clip lands. A hit pushes them
  with the punch's momentum (35 N·s jab, 60 N·s cross, 55 N·s hook) and costs them balance by that
  impulse against their mass (head hits count more, heavier people take more). A light hit plays a
  reaction to a blow from that side (cut from the Unreal sample's shoves); a heavier one,
  or too many, hands the body to physics. Some people fight back with the same punch clips, and you
  react to their hits the same way.
- **The crowd uses the same clips:** the sample's walk, run, hit reactions and get-ups, and the
  punches.
- **Animation quality** (for you and everyone in the crowd):
  - **Smooth transitions** (`Character.transition`): changing clip uses *dead blending*, a form of
    inertialization. The old pose carries on the way it was moving, slowing down, while the new
    clip blends in over it, so nothing snaps or freezes. `PoseBlender` does the same for layers
    drawn over the animation (a punch starting, a hit's flinch).
  - **Feet that stay put:** people near the camera get foot placement and locking too, and they
    speed up and slow down like a person, with their walk or run playing at the rate that matches
    their speed. Foot placement runs last, after punches and hit reactions.
  - **Standing at ease** (`StandPose`): standing still, the idle's wide, knees-bent ready stance is
    turned into a relaxed one, with the feet about hip-width apart and nearly level and the knees nearly
    straight (two-bone IK, the hips raised to suit). When you stop, the feet settle into it with a small
    step or two, one foot at a time, instead of sliding.
  - **Setting off cleanly:** speeding up or slowing down leans the body from the hips, so the legs and
    feet stay where the animation has them (tipping the whole body over pushed the swinging foot into
    the floor). The first step starts with one foot planted under you and the other swinging through,
    and a planted foot is held until the animation lifts it. You reach running speed in about 0.4 s.
  - **Nothing through the floor:** the physics body's capsules are sized from each person's own
    skin, hands are physics parts, and feet start at the heel. `GroundClamp` lifts the body and
    bends an arm or leg off the floor when a clip (a get-up, say) would put it through.
- **Bodies that react with physics** (our own active ragdoll, the same idea as the euphoria
  technology behind GTA's reactions, built from scratch; `src/engine/ragdoll/ActiveRagdoll.ts`).
  Hit, barged into or tripped, a body becomes physics all the way through: a 14-part Jolt ragdoll
  (jointed capsules sized and weighted from that person) whose joints have muscles, motors pulling
  towards a target pose with a strength per body region. On top, behaviours decide the target pose
  and the strength from what's happening to the body:
  - **Balance:** holds a stance with the torso over the hips, tracks the centre of mass and the
    "capture point" (where a foot must go to stop the body) and steps there to catch itself.
  - **Fall:** once balance is lost the legs give, the arms reach for the floor where the body is
    going, and the head is held up.
  - **Flail:** falling from a height, arms wheel and legs pedal until just before landing.
  - **Down:** a hard landing makes the muscles give out at once; then they let go bit by bit until
    the body lies still, then it gets up with the Unreal sample's get-up for how it lies: on the
    back, on the front, or on either side.
  - **Knocked out:** a hard blow to the head switches every muscle off.

  A light punch makes someone stagger a step or two and recover; a few in a row, or one big one,
  puts them down. Running into people at a run barges them. Falling faster than 7.5 m/s (about a 3 m
  drop) or pressing `G` (trip, with `?dev=1`) does the same to you, and you get control back once you're up. A
  "balance assist" (forces standing reflexes would make: the hips held up, the body drawn over the
  feet) helps it stand; it fades with how stunned the body is, so a big enough hit beats it.
  The panel's "Body reactions" group tunes all of it.
- **Reacting to what's around** (`Awareness`, for you and the crowd): something flying at you is
  noticed after a human reaction time (about 0.2 s) and the head and upper body turn to follow it.
  If it's about to hit the head or chest, the forearms come up in front of the face, the head turns
  away and ducks, and the shoulders hunch.
- **Hit by thrown things:** balls strike the body itself (they pass the movement capsule) and the part
  they hit is worked out from their path. A hit to the head or body plays the face or body hit clip, as
  strongly as the knock was hard (a football is a quick flinch, a harder hit the full recoil), and the
  upper body rocks away and springs back; arms and legs give and come back. People in the crowd react
  the same way. Enough knocks, or a heavy ball, and the body goes down with physics.
- **Your body is always physical.** While you're in control, your ragdoll follows the animation
  every physics step (each part steered to where the animation has its bone), so it pushes things
  and gets pushed. Something that touches a part and changes its speed knocks it: that part (and,
  a little, the ones joined to it) gives, the drawn bone shows it, and it comes back over about
  0.6 s. A knock is measured as the whole body's change of momentum (the joints' pulls between
  parts cancel out in it, so it's only what came from outside). A football makes your head or
  torso flinch; a 6 kg medicine ball (about 1 m/s to the whole body) takes you off your feet and
  your balance reflexes take over. The following body doesn't touch the floor or walls (the
  animation keeps it out of them), only loose objects and other bodies. Press `F` to have a ball
  thrown at you, and see "Knocked" in the readout.
- **A flag with cloth physics.** Kuwait's flag flies on a 7 m pole beside the start. The cloth is
  simulated in real time (Verlet particles joined by stretch, shear and bend links, pinned to the
  pole): gravity pulls it and the wind pushes on each small piece of it by how squarely the air
  meets it, so it streams out, ripples and flaps by itself. The wind gusts and has turbulence that
  travels down the flag. Wind speed, gusts and direction are sliders in the panel's "Wind (flag)"
  group (the default is a gentle 3.5 m/s breeze); at 0 m/s it hangs down the pole.
- **One map of all Kuwait.** Kuwait City is set into the whole country (73 km across, its relief
  and coast from the survey), and you can walk, fly or drive from one to the other: there are no
  separate areas. Highways leave the city's edge and carry on to the borders at Abdali, Salmi and
  Nuwaiseeb, joined by main roads; the causeway lands at Subiya. Along them are the towns of Jahra,
  Fahaheel, Ahmadi, Salmiya's seafront, Wafra, Khiran, Abdali and Subiya, each a grid of streets with
  shops, a co-op, a mosque, a fuel station and rows of villas behind. Highway crossings have working
  traffic lights, and the medians have U-turn openings that traffic uses (`src/world/kuwait/country`).
- **Kuwait City** (`src/world/kuwait/City.ts`), a quarter of its real size, from OpenStreetMap
  (`tools/kuwait/build_city.py`): its real coastline and real roads (the motorways, ring roads, Gulf
  Road and the main streets, at game widths, with lane markings), buildings lining them (sand-coloured
  blocks with water tanks and mashrabiya screens, glass towers round Al Hamra), palms along Gulf
  Road, street lamps, and the landmarks where they really are: the Kuwait Towers, Al Hamra Tower,
  Liberation Tower, the Grand Mosque, Seif Palace, the National Assembly and Safat Square (the flag
  and the crowd). Every building is solid: you can bump into it and climb onto low ones.
- **The rest of the city, the desert, and the sky** (the details are in [`docs/WORLD.md`](docs/WORLD.md)):
  - **Greater Kuwait City** round the old town: the Ring Roads (1st to 7th) crossed by the radial
    highways (Fahaheel Expressway 30, King Fahd Road 40, Riyadh Street 50, Airport Road 55, Ghazali
    Road 60), with gantry signs in Arabic and English, roundabouts, footbridges, speed cameras and
    bus shelters. Between them: numbered blocks of walled villas (each with a mosque, a pocket park
    and a corner grocery), a co-op centre per district, the apartment streets of Hawalli and
    Salmiya, Shuwaikh's industrial grid, Souk Al-Mubarakiya's alleys, malls, fuel stations, the
    Gulf Road's corniche and the causeway across the bay.
  - **Traffic:** white SUVs and pickups, big luxury 4×4s, saloons and vans, each a real model on its
    own wheels, drive the roads, keep their lanes and distance, and stop for you.
  - **People** with somewhere to go: to work, the shops, the co-op, cafés, the souq, the park, the
    corniche of an evening, home, and at the five prayer times the mosque. They walk there along the
    pavements at their own pace, wait for the lights, go in at the door and come out later, some with
    a shopping bag or a coffee. Friends stop, shake hands or greet nose to nose and talk; couples and
    families walk together; some ask the way. The traffic lets them cross. How it works is in
    [`docs/WORLD.md`](docs/WORLD.md). They look
    like the people of Kuwait: dishdashas with a ghutra, shemagh or gahfiya, abayas and hijabs,
    and the clothes of everyone else who lives here, by the kind of place and the weather (the mix is a
    table in `src/engine/character/people/look.ts`; `people.html` lines them all up). Robes hang as
    cloth from the hips: yours always, and those of the people nearest you; the legs push them from
    inside and don't come through (`src/engine/character/people/cloak.ts`).
  - **The desert:** gravel plains, dune fields, the Mutla escarpment and coastal salt flats, with
    winter camps, farms, camel pens, oil fields (flares burning at night), pylon lines, pipelines
    and beach chalets.
  - **A 24-hour day and weather:** one clock moves the sun and moon, the sky's colours, raymarched
    clouds and their shadows on the ground, and every light in the city. Weather is clear summer,
    and ten kinds of weather, clear to a thunderstorm, fog and a dust storm (toz). The panel's "Sky and weather" section sets the hour,
    the day's length and the weather; so does the address: `?time=18.2&weather=toz&day=0`.
  - **Planes at the airport** (`src/world/real/airfield/`): a FedEx freighter and five airlines' jets, parked, pushed back,
    taxiing, taking off and landing by themselves all day and night (docs/airport.md). Walk up to one and fly it: a real
    flight model with help for the thumbs, six views with a working flight deck, the whole country from 10 km up
    ([docs/flying.md](docs/flying.md)).
  - **Boats** (`src/engine/boat/`, `src/playground/sea/`, `src/world/real/sea/`): speedboats, jet skis, fishing boats and wooden
    dhows at the marinas, the harbours, Failaka, Kubbar and Khiran: step aboard, drive them on the sea as it moves, and get off
    onto a pier, a beach or into the water ([docs/boats.md](docs/boats.md)).
  - **Fishing** (`src/game/fishing/`): with a rod, from piers, the corniche, beaches and your own boat, for eleven kinds of the Gulf's
    fish by place, hour and month; keep them on ice and sell them by the fish markets, or let them go ([docs/fishing.md](docs/fishing.md)).
  - **Ramadan** (`src/world/life/season.ts`; the menu's World page, `Season`: by the real calendar, off, or on): lit
    arches with crescents and lanterns over the main streets, strings of bulbs, tin lanterns and crescents on
    some of the balconies; the streets all but empty at sunset, when people break the fast with dates and
    water at tables by some of the mosques (there's a place for you), then lively till long after midnight.
    Nobody in the street eats or drinks by day; you do as you like. On the three evenings in the middle of it,
    **Gergean**: children with cloth bags go along the houses with their mother or father, to doors lit and laid
    with nuts and sweets for them, and for you. They're off the road, and nothing anybody does can harm them.
  - **Sound** (`src/engine/audio/`): a soundscape that follows the place, the hour and the weather.
    Desert wind over the sand (with a thin whistle over the dunes, and a roar in a dust storm),
    softer in the city; the ring roads' distant hum, heaviest in the morning and afternoon rushes;
    a busy street; people talking where there's a crowd of them, on foot (never in a car); Souq
    Al-Mubarakiya's talk and its grill; the sea, and gulls over it; birds at first light, crickets
    after dark; and at the winter camps a diesel generator now and then and the fire pits. The cars
    going by each have an engine and tyres of their own, their pitch dropping as they pass. Your own
    has its engine (a V8, a six, a four, a diesel or an electric motor, by what it really has), its
    starter, its door, a horn, tyres that crunch on gravel and squeal when they slide; and on foot
    your steps sound on paving or sand. At the day's five prayer times, worked out for Kuwait City from
    the date (`src/world/life/prayer.ts`: the mosques' boards and the phone's weather app say the same),
    and the men near a mosque go in to pray. The call itself is built and waits for its recordings
    (`CallToPrayer.ts`, `RECORDINGS`: with none, there's no call and no slider for it). Nearly all of it is recordings, built into loops by
    `tools/audio/build.py`. Each is heard from its side. `N` (or the speaker in a phone's top bar,
    or the menu's Sound page) turns it off and on; it starts with your first click, tap or key
    (browsers ask for one), fades down while the game is paused and stops while the tab is hidden.
- **Driveable vehicles** (`src/engine/vehicle/`, `src/playground/drive/`): every vehicle in the
  catalog (`src/world/traffic/catalog.json`: SUVs, luxury SUVs, pickups, saloons, a van, each made
  from a Sketchfab model with its own cabin), parked by the start, in car parks and at the desert
  camps; `B` brings one alongside anywhere. They're Jolt's own wheeled vehicles (sprung
  wheels feeling for the ground, an engine, gears and differentials), so they take kerbs, dunes,
  highways and the causeway, bump into buildings, barriers and traffic, knock people over, and stop
  at the water's edge. The traffic brakes for you; headlights light the road at night; a chase
  camera follows, swinging round late into a corner, so the car shows its side, and back behind it after.
  Some winter camps hire out dune buggies and quad bikes (`src/game/camp/SandHire.ts`), and two have a
  field of real dunes beside them (`src/world/real/dunes.ts`): deep sand that wheels sink in, that
  takes a run to climb, and that keeps tracks for some minutes; a car dug in can be dug out.
- **Kuwaiti number plates** (`src/world/traffic/plates.ts`) on every vehicle, front and back: the real
  ones' design, sizes and codes, each with a random number of its own that it keeps when it's taken,
  and a lamp over the back one at night. One draw call for a whole street's.
- **Developer tools** in a side panel (`?dev=1`): jump to any place in the city, throw balls, pause, step one frame,
  slow motion, a physics view (capsules, velocity, ground normal, feet, and for bodies that are physics their parts, centre of mass, capture point and where they step and reach), a readout with a speed graph,
  and a slider for every number. Settings are kept in the browser, and you can copy them out or paste
  them back as JSON.

### Settings

`P` (or `Esc`, Menu on a controller, **Menu** along the top of a phone's screen) pauses the game and opens its menu over the whole screen: a row of tabs (Map, Viewpoints, Photo mode, Settings, Controls, Credits), under them the tab's entries at the left, the chosen one's options in the middle and what the chosen option does at the right. `Q`/`E` (LB/RB) turn the tabs, the arrows pick and change, `Enter` goes in, `Esc` comes back out. What's in it is in [menuModel.ts](src/playground/ui/menuModel.ts) and [settingsModel.ts](src/playground/ui/settingsModel.ts). The settings' pages:

| Page | What's on it |
| --- | --- |
| Graphics | Quality (Automatic, Low, Medium, High; Custom once a row under it is changed), shadows, clouds, trees, traffic, people, view distance, haze, depth of field, motion blur, the frame rate. What only a restart can change says so, with a button for it |
| Display | Brightness, field of view, full screen, keeping the screen on |
| Sound | On or off, volume |
| Controls | Every control; sensitivity for the mouse, a finger and a stick, the stick's dead zone, inverted look, vibration, the hints |
| Gameplay | km/h or mph (the dial in the bottom right), the mini map, each area's name (in English and Arabic) as you come into it, the names over the map while flying |
| World | The hour, how long a day lasts, the weather |
| Accessibility | How much the road, the corners and knocks move the camera (not at all where the device asks for less movement, nor is there motion blur then), the wider view at speed |

They're kept on the device ([options.ts](src/engine/core/options.ts)), only what was changed. If the game fails to start twice running, the third start leaves the saved picture out; `?safe=1` in the address does so at once.

### Controls

<!-- controls: from src/playground/ui/controls.ts (UPDATE_README=1 npx vitest run tests/controls.test.ts) -->

#### Keyboard

| On foot | |
| --- | --- |
| `WASD`, `Arrows` | Walk |
| `Shift` | Run (hold); tap it twice and hold to sprint |
| `Space` | Jump, or climb what's in front; hanging from an edge, pull up |
| `C` | Crouch, or stand up; at a run, slide |
| `Drag` | Look round; double-click for mouse look, Esc lets go |
| `Scroll` | Camera nearer or further |
| `Click` | Punch |
| `Q`, `Right mouse` | Aim (hold); the right button with mouse look on |
| `E` | Open a door, use a lift, get in a vehicle, push one from behind, pick things up, read a menu or a plaque, sit down, take the coffee or tea you're offered (shake the cup when you've had enough), put wood on a camp's fire, hire a buggy, dig a stuck car out of the sand, lean on a wall or a rail, board the ferry |
| `V` | First person, or from behind |
| `B` | Bring a vehicle |
| `M` | Phone |
| `X` | Use what's to hand from your pocket; held, see what there is (1 to 4 use one at once) |
| `U` | Your last gesture (a wave to start with); held, choose one |
| `Z` | Guard: up just as a punch comes, it's turned aside; with a way to go, a step aside; held near the police, hands up; tapped by a wall, keep close along it; carrying something, put it down; hanging from an edge, let go |
| `L` | Push whoever's in front of you |
| `G` | Greet whoever's in front of you, or a whole diwaniya as you come in |
| `I` | Ask them the way |
| `H` | Say sorry, or goodbye |

| In the water | |
| --- | --- |
| `WASD`, `Arrows` | Swim (walk in from a beach, or jump in) |
| `Shift` | Swim faster, a crawl (hold); tap it twice and hold, flat out |
| `Space` | Climb out at a wall, a pier or rocks; from under water, come up |
| `C` | Dive, or come up |
| `Drag` | Look round |

| At the wheel | |
| --- | --- |
| `W`, `↑` | Accelerate |
| `S`, `↓` | Brake; stopped, reverse |
| `W`, `S` | Both held, standing still: a burnout; steer to swing the tail round, let go of S to launch |
| `A`, `D`, `←`, `→` | Steer |
| `Space` | Handbrake |
| `E` | Get out |
| `B` | Horn |
| `F` | Double flash the headlamps |
| `Z` | Left turn signal |
| `C` | Right turn signal |
| `X` | Hazard lights |
| `V` | View from the driver's seat, or behind the car |
| `U` | YouTube on the car's screen |
| `Drag` | Look round |
| `Scroll` | Camera nearer or further |

| Flying a plane | |
| --- | --- |
| `↑`, `↓`, `←`, `→` | Fly: nose down or up; bank left or right; it holds what you leave |
| `W` | More power; in the air it stays where you leave it; a fighter's at full, kept held: the afterburner |
| `S` | Less power; on the ground brake, then reverse; at the gate, held, pushed back |
| `A`, `D` | Rudder, and the nose wheel |
| `Space` | Wheel brakes; a fighter with its wheels up: fire (hold, for the cannon) |
| `C` | A fighter's next weapon: cannon, missile, bomb |
| `G` | Gear up or down |
| `R`, `F` | Flaps in or out |
| `B` | Spoilers |
| `X` | Autopilot; before a runway it lands; on the ground, to the runway |
| `Drag` | Look round |
| `V` | The view: behind, closer, flight deck, wing, tail, fly-by |
| `L` | Lights |
| `H` | Landing cross on or off |
| `I` | A fighter's list of controls on or off |
| `E` | Enter Plane; stopped, get out |

| Driving a boat | |
| --- | --- |
| `W` | Go |
| `S` | Slow down; astern |
| `A`, `D` | Steer |
| `Drag` | Look round |
| `Scroll` | Camera nearer or further |
| `V` | The view: behind, at the helm, over the bow |
| `L` | Lights |
| `F` | Stopped out on the water: fish from the deck |
| `E` | Get on, by a boat or in the water beside it; get off, onto a pier, a beach or into the water |

| Fishing | |
| --- | --- |
| `Space`, `Click` | Hold to draw back, let go to cast; strike when the float goes under; hold to reel in, ease off when it pulls hard |
| `A`, `D` | Lean the rod against a fish |
| `E` | By the water with a rod, fish; with a catch held up, keep it |
| `Z` | Let the catch go; with the line in, put the rod away |
| `Drag` | Look round |

| The ferry | |
| --- | --- |
| `E` | At the end of its pier, get on it, to Failaka or back; aboard, hurry the crossing along |

| Anywhere | |
| --- | --- |
| `P`, `Esc` | Menu: settings, viewpoints, controls |
| `Tab` | Map |
| `O` | Fly over the map |
| `K` | Photo mode |
| `N` | Sound on or off |
| `0` | Playing online: who's in the session, and their ping |
| `T` | Playing online: write to everybody |
| `J` | The command centre: declare war, choose targets, jets and the HIMARS |
| `Y` | The launch panel: the air base's Patriots, and the HIMARS at a target you pick on the map |

| Map | |
| --- | --- |
| `WASD`, `Drag` | Move |
| `+`, `−`, `Scroll` | Zoom |
| `Enter`, `Click` | Set destination |
| `G` | Hold: go there |
| `Q`, `E` | Filter |
| `L` | Legend |
| `C` | Where am I |
| `O` | Fly over |
| `Tab` | Close |

| Flying | |
| --- | --- |
| `WASD` | Fly |
| `Drag` | Look round |
| `Space`, `E` | Up |
| `C`, `Q` | Down |
| `Shift` | Faster |
| `Scroll` | Speed |
| `L` | Place names on or off |
| `Enter` | Land here |
| `O`, `Esc` | Back to where you were |

| Photo mode | |
| --- | --- |
| `WASD` | Move the camera |
| `Drag` | Look round |
| `Space`, `E` | Up |
| `C`, `Q` | Down |
| `Shift` | Faster |
| `Scroll`, `[`, `]` | Zoom |
| `Z`, `X` | The hour, back or on |
| `F` | Next look |
| `B` | Blur |
| `Enter` | Save the photo |
| `H` | Hide the panel |
| `R` | Start again |
| `K`, `Esc` | Back to the game |

| Phone | |
| --- | --- |
| `Click`, `Drag` | Press, scroll and swipe on its screen |
| `Arrows` | Move about |
| `Enter` | Choose |
| `Esc`, `Backspace` | Back |
| `X` | The page's second button |
| `Q`, `E` | Tabs, and the home screen's pages |
| `R` | Apps that are open |
| `T` | Quick settings |
| `+`, `−` | Zoom a map or the camera |
| `M` | Put it away |
| `WASD` | Walk with it in your hand |

#### Controller

By an Xbox controller's names; a PlayStation one's Cross, Circle, Square and Triangle are A, B, X and Y, its L1, R1, L2 and R2 are LB, RB, LT and RT, and Create and Options are View and Menu.

| On foot | |
| --- | --- |
| Left stick | Walk |
| RT | Run (hold) |
| Left stick pressed | Crouch, or stand up; running, sprint; sprinting, slide |
| Right stick | Look round |
| Right stick pressed | Camera behind you; held, bring a vehicle |
| A | Jump, or climb what's in front; hanging from an edge, pull up |
| X | Punch; held, a heavy one |
| RB | Push whoever's in front of you |
| B | Guard: up just as a punch comes, it's turned aside; with the stick, a step out of the way; held near the police, hands up; tapped by a wall, keep close along it; carrying something, put it down; hanging from an edge, let go |
| LT | Aim (hold) |
| Touchpad, LB | First person, or from behind |
| Y | Open a door, use a lift, get in a vehicle, push one from behind, pick things up, read a menu or a plaque, sit down, take the coffee or tea you're offered (shake the cup when you've had enough), put wood on a camp's fire, hire a buggy, dig a stuck car out of the sand, lean on a wall or a rail, board the ferry |
| D-pad up | Phone; in a lift, a floor up |
| D-pad left | Use what's to hand from your pocket; held, choose with the right stick |
| D-pad right | Your last gesture (a wave to start with); held, choose with the right stick |
| LT, X | Both held, somebody in front of you: greet them (or a whole diwaniya, coming in) |
| LT, Y | Both held: ask them the way |
| LT, B | Both held: say sorry, or goodbye |
| D-pad down | Camera nearer or further; in a lift, a floor down |

| In the water | |
| --- | --- |
| Left stick | Swim (walk in from a beach, or jump in) |
| RT | Swim faster, a crawl (hold); L3 with it, flat out |
| A | Climb out at a wall, a pier or rocks; from under water, come up |
| Left stick pressed | Dive, or come up |
| Right stick | Look round |

| At the wheel | |
| --- | --- |
| RT | Accelerate |
| LT | Brake; stopped, reverse |
| RT, LT | Both held, standing still: a burnout; steer to swing the tail round, let go of LT to launch |
| Left stick | Steer |
| A | Handbrake |
| Y | Get out |
| Right stick | Look round |
| Left stick pressed | Horn |
| Right stick pressed | Double flash the headlamps |
| D-pad left | Left turn signal |
| D-pad right | Right turn signal |
| D-pad down | Hazard lights |
| Touchpad, LB | View from the driver's seat, or behind the car |
| D-pad up | YouTube on the car's screen; with it up, the D-pad moves about it, A plays, B closes |
| RB | Camera nearer or further |

| Flying a plane | |
| --- | --- |
| Left stick | Fly: nose down or up; bank left or right; it holds what you leave |
| RT | More power; in the air it stays where you leave it; a fighter's at full, kept held: the afterburner |
| LT | Less power; on the ground brake, then reverse; at the gate, held, pushed back |
| LB, RB | Rudder, and the nose wheel |
| A | Wheel brakes; a fighter with its wheels up: fire (hold, for the cannon) |
| D-pad up | Gear up or down |
| D-pad left, right | Flaps in or out |
| D-pad down | Spoilers |
| X | Autopilot; before a runway it lands; on the ground, to the runway |
| Right stick | Look round |
| Touchpad, Right stick pressed | The view: behind, closer, flight deck, wing, tail, fly-by |
| Left stick pressed | Lights |
| B | Landing cross on or off; a fighter with its wheels up: the next weapon |
| Y | Enter Plane; stopped, get out |

| Driving a boat | |
| --- | --- |
| RT | Go |
| LT | Slow down; astern |
| Left stick | Steer |
| Right stick | Look round |
| RB | Camera nearer or further |
| Touchpad, Right stick pressed | The view: behind, at the helm, over the bow |
| Left stick pressed | Lights |
| X | Stopped out on the water: fish from the deck |
| Y | Get on, by a boat or in the water beside it; get off, onto a pier, a beach or into the water |

| Fishing | |
| --- | --- |
| RT | Hold to draw back, let go to cast; strike when the float goes under; hold to reel in, ease off when it pulls hard |
| Left stick | Lean the rod against a fish |
| Y | By the water with a rod, fish; with a catch held up, keep it |
| B | Let the catch go; with the line in, put the rod away |
| Right stick | Look round |

| The ferry | |
| --- | --- |
| Y | At the end of its pier, get on it, to Failaka or back; aboard, hurry the crossing along |

| Anywhere | |
| --- | --- |
| Menu | Menu: settings, viewpoints, controls, photo mode, flying, the command centre, the chat (Profile), the Patriots' and the HIMARS' launches |
| View | Map |

| Map | |
| --- | --- |
| Left stick | Move |
| LT, RT | Zoom |
| A | Set destination |
| X | Hold: go there |
| D-pad left, right | Places |
| LB, RB | Filter |
| Left stick pressed | Legend |
| Right stick pressed | Where am I |
| Y | Fly over |
| B | Close |

| Flying | |
| --- | --- |
| Left stick | Fly |
| Right stick | Look round |
| RT | Up |
| LT | Down |
| Left stick pressed | Faster (hold) |
| LB, RB | Speed |
| X | Place names on or off |
| A | Land here |
| B | Back to where you were |

| Photo mode | |
| --- | --- |
| Left stick | Move the camera |
| Right stick | Look round |
| RT | Up |
| LT | Down |
| Left stick pressed | Faster (hold) |
| LB, RB | Zoom |
| D-pad left, right | The hour, back or on |
| D-pad up, D-pad down | Look |
| Right stick pressed | Blur |
| A | Save the photo |
| Y | Hide the panel |
| X | Start again |
| B | Back to the game |

| Phone | |
| --- | --- |
| D-pad up, D-pad down, D-pad left, right | Move about |
| A | Choose |
| B | Back; held, the home screen |
| X | The page's second button |
| LB, RB | Tabs, and the home screen's pages |
| Right stick | Scroll, or move a map |
| LT, RT | Zoom a map or the camera |
| View | Apps that are open |
| Menu | Quick settings |
| Left stick | Walk with it in your hand |

#### Touch

| On foot | |
| --- | --- |
| Left side | Touch and push: walk; to the edge, run |
| Right side | Drag to look round |
| Jump | Jump, or climb what's in front; hanging from an edge, pull up |
| Punch | Punch |
| Crouch | Crouch, or stand up; by a wall, keep close along it; at a run, slide; hanging from an edge, let go |
| Pocket | Use what's to hand; held, choose |
| Gesture | Wave, thumbs up, one moment, and others |
| Greet, Ask, Sorry | By whoever you walk up to; coming into a diwaniya, Greet is for all of them |
| Block, Push | In a fight; Block held near the police, hands up |
| Get in, Open | There when a vehicle, a door, a seat, a glass held out to you, a fire or a rail is |

| In the water | |
| --- | --- |
| Left side | Touch and push: swim; to the edge, a crawl |
| Jump | Climb out at a wall, a pier or rocks; from under water, come up |
| Crouch | Dive, or come up |

| At the wheel | |
| --- | --- |
| Wheel | Turn it with your left thumb; it straightens when you let go |
| Gas | Accelerate |
| Brake | Brake; stopped, reverse |
| Gas, Brake | Both held, standing still: a burnout; let go of Brake to launch |
| Handbrake | Handbrake |
| Get out | Get out |
| Right side | Drag to look round |

| Flying a plane | |
| --- | --- |
| Left side | Touch and pull down: nose up; to the sides, bank |
| Power | More power (hold); in the air it stays where you leave it; a fighter's at full, kept held: the afterburner |
| Brake | Less power; on the ground brake, then reverse; at the gate, held, pushed back |
| ◀, ▶ | Rudder, and the nose wheel (hold) |
| Gear | Gear up or down |
| Flaps −, Flaps + | Flaps in or out |
| Spoilers | Spoilers |
| Auto, Runway | The autopilot; on the ground, to the runway |
| Fire, Weapon | In a fighter with its wheels up: fire (hold, for the cannon); the next weapon |
| Right side | Drag to look round |
| Enter Plane, Get out | There by a plane's nose, and once it's stopped |

| Driving a boat | |
| --- | --- |
| Left side | Touch and move sideways: steer |
| Gas | Go (hold) |
| Astern | Slow down; astern (hold) |
| Lights | Lights |
| Fish | Stopped out on the water: fish from the deck |
| Get on, Get off | By a boat or in the water beside it; off onto a pier, a beach or into the water |
| Right side | Drag to look round |

| Fishing | |
| --- | --- |
| Cast | Hold to draw back, let go to cast |
| Strike | When the float goes under |
| Reel | Hold to reel in, ease off when it pulls hard |
| Left side | Touch and move sideways: lean the rod against a fish |
| Keep, Let go | With a catch held up |
| Put away | Put the rod away |
| Right side | Drag to look round |

| The ferry | |
| --- | --- |
| Get in | At the end of its pier, get on it, to Failaka or back |
| Hurry | Aboard, hurry the crossing along |

| Along the top | |
| --- | --- |
| Map | Drag to move, pinch to zoom; tap a place to make it your destination |
| Phone | Your phone: use its screen as your own; Phone again puts it away |
| Car | Bring a vehicle |
| View | First person, or from behind (walking and driving); flying a plane or in a boat, the next view |
| Fly | Fly over the map: the stick, Up, Down, Fast, Land |
| Photo | Photo mode: the stick, Up and Down; tap the screen to bring the panel back |
| Menu | Map, viewpoints, settings, controls, the command centre, the chat (Profile), the Patriots' and the HIMARS' launches |
| Speaker | Sound on or off |
| ⛶ | Full screen, where the browser has it |

| Photo mode | |
| --- | --- |
| Left side | Touch and push: move the camera |
| Right side | Drag to look round |
| Up, Down | The camera up or down (hold) |
| Panel | The zoom, the hour, the look; save the photo, or leave |
| Hide | Puts the panel away; tap the screen to bring it back |

<!-- /controls -->

You stay visible in the seat through the tinted glass, hands on the wheel as people have them: turning with it, hand over hand in a big turn, changing their hold now and then, one resting on a thigh. Headlamps, brake lights that fade on, reverse lights and indicators work on your car and the traffic. Suspension settings come from real vehicles' published figures; the sources and graphs are in [docs/suspension.md](docs/suspension.md). Each car drives on its own real data (weight, tyres, steering, brakes, differentials) and is road-tested against its published figures: [docs/car-physics.md](docs/car-physics.md). Tyres stand on the road as it's drawn, flatten under load, and mark, dust, smoke or squeal only when they're really slipping.

At the wheel you look through a lens ([lens.ts](src/engine/core/lens.ts)): the far city and what's right by the camera go softly out of focus, what rushes by is drawn out (as long at 30 frames a second as at 120), and at midday in summer the air wavers over the road. Your car, the road ahead, its signs and its traffic stay sharp. It reads the picture and its depth once they're drawn, at half size where that doesn't show; on foot it isn't there at all.

### Developer mode

`?dev=1` in the address, on the development server or the published game, brings back the tools: the side panel (`⚙` along the top of a phone's screen), the readouts, the physics view and a line with every key. Without it none of them are there, and their code isn't downloaded. Its keys, besides the game's own:

| | |
| --- | --- |
| `R`, `1`–`9` | Back to the start; go to a place |
| `;` | Physics view (D-pad down) |
| `.` | Pause, and step one frame |
| `G` | Trip: stumble at a walk, go down at a run (B) |
| `H`, `J` | Hide the line of keys; the haze |
| `F`, `T`, right-click | In the small world: a ball at you (LB; with `Shift` the medicine ball), a ball where you look (Y), choose someone to edit. D-pad left and right go round its places |

The address's other options (`world`, `time`, `day`, `season` (`auto`, `off`, `ramadan`), `weather`, `clouds`, `fog`, `dof`, `blur`, `sound`, `graphics`, `mobile`, `people`, `player`, `cars`, `carseed`, and the real world's `fixture`, `sites`, `flora`, `life`, `rooms`, `signs`, `infra`) work on the development server as they are, and on the published game together with `dev=1`. `window.playground` is there in both.

### On a phone

Phones time the screen's refresh before loading (120 Hz on a ProMotion iPhone, when the browser allows it) and aim the frame rate at it: they start at the screen's own full resolution and, if the game can't keep up, draw fewer pixels, never fewer than two thirds of them each way (anti-aliasing is on for screens under 2× pixel density). Safari on iPhone holds web pages to 60 fps unless **Prefer Page Rendering Updates near 60fps** is turned off (Settings › Apps › Safari › Advanced › Feature Flags), and Low Power Mode lowers it further. They save elsewhere too: smaller shadows, cheaper clouds, a shorter view and fog distance, fewer people (16), cars (50), trees and night lights, and plainer buildings sooner. Add `?mobile=1` to the address to try the phone version on a computer, or `?mobile=0` to get the full desktop version on a tablet.

## How well it's drawn

The game finds this by itself, on a computer as on a phone ([graphics.ts](src/engine/core/graphics.ts)). It times its frames against the screen's refresh and, when they fall short, goes down one ladder in a few large steps: fewer pixels, cheaper clouds, smaller shadows and a simpler lens (then none), then detail nearer and fewer cars. If fewer pixels don't help (the slow part isn't the picture) it takes them back. With time to spare it goes back up a step at a time, and a step that doesn't hold isn't tried again for a while. A fast screen it can't fill is drawn every second or third refresh instead (an even 60 on a 120 Hz screen). Where it settles is remembered for the next visit.

The menu's **Graphics** page chooses instead: Automatic, High, Medium or Low, or each part by itself. `?graphics=high` (or `auto`, `medium`, `low`) in the address sets it for one visit, which is what a script taking pictures wants.

Only what you can see is drawn. Before each frame the buildings round you are turned into a skyline ([skyline.ts](src/engine/core/skyline.ts)): for every direction, how high the walls hide the world, and from how far off. Whatever lies wholly behind it is left out: ground, streets and buildings [a square at a time](src/engine/core/cells.ts), cars, people, trees, street lamps and signs ([sight.ts](src/engine/core/sight.ts)). In a street of villas that's most of what's in front of the camera. It never hides anything a straight line could reach (the tests check it against the real streets' own walls), nothing within 80 m whose shadow might show loses it, and from high up or with the phone's camera out it's all drawn.

## Unreal's Game Animation Sample

Epic's Game Animation Sample (about 1,900 motion-capture clips: locomotion, starts, stops, pivots,
crouching, jumps, mantles, vaults and hurdles) is brought in on a Windows PC with Unreal Engine 5.9:

1. Put the sample project in `unreal-sample/` (git-ignored, and skipped by the dev server).
2. Export it (Unreal runs with no window; about 45 minutes for everything):

   ```powershell
   .\tools\unreal\run-export.ps1 -Steps meshes,anims,data
   ```

   That writes `unreal-sample/export/`: the mannequins, every clip as `.fbx` with a `.json` of its
   root motion, foot sync markers, contact curves and notifies, and the motion-matching databases
   and traversal montages (with their warp windows) as `data/*.json`.
3. Convert a group of clips onto the game's skeleton:

   ```bash
   npm run ue -- --out traversal Traversal/Mantle Traversal/Vault
   ```

   That writes `public/assets/characters/ue/<group>.glb` and lists it in `ue/index.json`, which
   the game loads. Each clip plays in place; its root motion is kept as a trajectory in
   `clip.userData.root`, with its foot contacts and warp windows.

Browse every clip the game has at `animations.html` (<http://localhost:5181/animations.html>):
scrub, slow down, follow the root motion, see the foot contacts, with a 1 m ledge for the
traversal moves.

## Running it

Needs Node 20.19 or later.

```bash
npm install
```

```bash
npm run dev
```

Then open <http://localhost:5181>. That's Kuwait at its real size (1:1), streamed round you
(`src/world/real/`). The older quarter-size map is still there at <http://localhost:5181/?world=small>.
Its villas, blocks of flats, shops, mosques, offices, schools and sheds can be walked into: **E** (Y on a pad, the
Open button on a phone) opens the door in front of you and works the lift; shops' glass doors slide open by
themselves. How they're made, and how to find a door or a counter from code, is in [`docs/interiors.md`](docs/interiors.md);
<http://localhost:5181/real-rooms.html> shows one building on its own.

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on port 5181 |
| `npm test` | Unit tests (Vitest): physics, movement, foot IK, body parameters |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Typecheck and build into `dist/` |
| `npm run check` | Typecheck, tests and build |
| `npm run ue -- --out <group> <folders>` | Move Unreal sample clips onto the skeleton |
| `npm run characters -- <folder>` | Rebuild the character files from the Quaternius packs (see [`ASSETS.md`](ASSETS.md)) |

## Layout

| Path | What's in it |
| --- | --- |
| `src/engine/physics/` | `PhysicsWorld` (Jolt setup, bodies) and `CharacterBody` (the player's capsule) |
| `src/engine/player/` | `Player` (physics, movement and animation together) and `locomotion.ts` (the movement maths, no dependencies) |
| `src/engine/animation/FootIK.ts` | Feet on the ground: leg IK, hip drop, foot tilt, foot locking, catch-up steps |
| `src/engine/combat/Punch.ts` | The punch: timing, shoulders, arm IK, the guard |
| `src/engine/ragdoll/Ragdoll.ts` | The ragdoll: parts and joints from the skeleton, the muscles (joint motors), and the bones following it |
| `src/engine/ragdoll/ActiveRagdoll.ts` | The body's behaviours: following the animation (and feeling knocks), balance and catch steps, falling and bracing, flailing, lying down, rolling over |
| `src/engine/ragdoll/handBack.ts` | From physics back to animation: standing up straight away, or the get-up clip from how the body lies |
| `src/engine/character/` | Bodies, clips, seeded parameters and mass, clothes, `Character` |
| `src/engine/core/` | Input (keyboard, mouse, gamepad) and the follow camera |
| `src/engine/audio/` | The soundscape: what's heard where and when (`mix.ts`, `places.ts`, pure), played in Web Audio (`Soundscape.ts`; the cars in `engineNote.ts`, pure, `CarSounds.ts` and `TyreSound.ts`; the recordings fetched by `bank.ts`); the builders write down where the fires, generators, grills and the souq's talk are (`src/world/env/soundSpots.ts`) |
| `src/world/env/` | The clock, sun and moon, the sky's scattering, clouds, weather, night lights, the trees close by (`Trees.ts`, `treeSpots.ts`) and the breeze in them (`breeze.ts`), the props close by (`Props.ts`, `propSpots.ts`) |
| `src/world/kit/` | The building kit (`Kit.ts`) and the pieces made with it (`lib/`): homes, shops, landmarks, props, industry, desert |
| `src/world/kuwait/` | The country map, the old town (`City.ts`), the ring-road city (`metro/`), the desert's places (`Outskirts.ts`) |
| `src/world/traffic/` | Vehicles and the traffic that drives the roads |
| `kit.html` | In development: every kit piece on a turntable (`kit.html?item=homes.villa&night=1`) |
| `src/playground/crowd/` | The people: `CityLife.ts` (what each does), `agenda.ts` (what for), `routes.ts`, `walks.ts` and `footmap.ts` (the way there), `steer.ts` (getting by each other), `social.ts` (greeting, talking), `Crowd.ts` (their bodies); `src/world/life/prayer.ts` has the prayer times |
| `src/playground/` | The crowd, the HUD, the physics view, the panel and its tools, and saved settings |
| `src/main.ts` | Puts the playground together and runs the loop |
| `tests/` | Headless tests (Jolt runs in Node) |
| `tools/` | The character build, the Unreal sample import, the tree build (`build-trees.mjs`), the prop build (`build-props.mjs`), the vehicle model builds (`build-model-cars.mjs`: `node tools/build-model-cars.mjs add <sketchfab link>` adds a car to the catalog; `build-vehicles.mjs` the Cybertruck), the road-sign bake (`build-signs.mjs`) |
| `tools/kuwait/build_streets.py` | Real-size Kuwait's street tiles from OpenStreetMap (`python3 tools/kuwait/build_streets.py --check`; needs numpy and Pillow): every street in Kuwait as 1 km tiles of road pieces between junctions, with real widths, one-ways, roundabouts, bridges and underpasses at real heights (every crossing at least 5 m apart), traffic lights, lamps, bus stops, land use and the coast; read by `src/world/real/tiles.ts` |
| `tools/kuwait/build_buildings.py` | Real-size Kuwait's buildings (`python3 -I tools/kuwait/build_buildings.py`; numpy and Pillow): OSM's outlines, and generated lots fronting the streets where OSM has none, only on land ESA WorldCover 2021 (and, for the newer suburbs, the 2024 land cover) has built on, sized like the mapped neighbours (downloads both into `assets-src/maps/.cache/` the first time); read by `src/world/real/blocks.ts` |
| `tools/kuwait/housing.py` | Used by it: which street blocks are villas and which are blocks of flats, and how high, from the EU's building-height map (GHS-BUILT-H, CC BY 4.0), the outlines' sizes, OSM's suburbs and blocks (`osm-blocks.json.gz`; `--fetch` downloads it again) and the table of suburbs with investment land, with its sources (`assets-src/maps/real/housing.json`) |
| `tools/kuwait/build_cover.py` | Real-size Kuwait's land cover from ESA WorldCover (10 m) and OpenStreetMap (`python3 tools/kuwait/build_cover.py`, after `build_streets.py`): what each 7.8 m of ground is (paved, a car park, an empty lot, green, crops, wet, bare sand), for the ground's shader; read by `src/world/real/cover.ts` |
| `public/assets/real/` | Those tiles (`tiles/{i}_{j}.bin`), their `index.json`, the height grid (`terrain.bin`), the main roads for the map (`overview.bin`) and the land cover (`cover/`): © OpenStreetMap contributors, ODbL 1.0; the land cover also © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium, CC BY 4.0 (see [`ASSETS.md`](ASSETS.md)) |
| `public/assets/characters/` | Bodies and clips (CC0, see [`ASSETS.md`](ASSETS.md)); the people and their clothes in `people/` are CC0 and CC BY (see its `CREDITS.md`) |
| `public/assets/trees/` | Date palms, fan palms, a Canary palm, tamarisks, garden trees and shrubs (CC BY 4.0, see its `CREDITS.md`) |
| `public/assets/props/` | Desert scrub, rocks, camels, tents, rooftop tanks and ACs, barriers and other small things (CC BY 4.0, see its `CREDITS.md`) |
| `public/assets/vehicles/` | The vehicles (most CC BY-NC or CC BY-NC-SA: non-commercial only), see its `CREDITS.md`; the catalog that lists them is `src/world/traffic/catalog.json` |
| `public/assets/signs/` | Kuwait's road signs, baked from Wikimedia Commons SVGs (public domain, CC0, CC BY-SA 4.0, see its `CREDITS.md`) |
| `public/assets/audio/` | The sound recordings: engines, tyres, horns, doors, steps, water, the city, the sea, the desert (CC0, see its `CREDITS.md`) |

Started from `games/open-world` in [she1bys/J-web](https://github.com/she1bys/J-web).

## Credits

The trees (`public/assets/trees/`) are made from models by
[PlantCatalog](https://sketchfab.com/PlantCatalog) on Sketchfab, licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified: mesh simplified, textures resized.

- "Realistic HD Date palm" [(9/78)](https://sketchfab.com/3d-models/30722ba1ab6e4373bdf2d68e7f263279), [(10/78)](https://sketchfab.com/3d-models/18be79cb272f42aab63d2f816efcbf00), [(12/78)](https://sketchfab.com/3d-models/28fb3114ae82495e859ae3cfda213d19), [(16/78)](https://sketchfab.com/3d-models/2f34e3f54bef40eb8d94ca6507c2f822), [(71/78)](https://sketchfab.com/3d-models/36c4347320fc4ab88ce47505e4f9eb86)
- "Realistic HD California fan palm" [(17/25)](https://sketchfab.com/3d-models/3a7986af93024e7c927369883e061851), [(18/25)](https://sketchfab.com/3d-models/34e9f5f3a4f14381aa0c8a2b94216160), [(20/25)](https://sketchfab.com/3d-models/17d6502be5df4fe5aa074e071f4a25e0)
- "Realistic HD French tamarisk" [(16/20)](https://sketchfab.com/3d-models/b290cf50d8cb4cd1a479520cf063e9e7), [(18/20)](https://sketchfab.com/3d-models/9f728a36facb4c6eabbc67e010d03555), [(20/20)](https://sketchfab.com/3d-models/22a1d762dbb048b6b8d2221d6635b298)
- "Realistic HD Frangipani tree (48/50)" (<https://sketchfab.com/3d-models/ecbf9e24b5414fcda33ffc821925aae3>)
- "Realistic HD Hong Kong orchid tree (28/40)" (<https://sketchfab.com/3d-models/38c85e1273ba4ab3b91c543541a19e6a>)
- "Realistic HD Bottlebrush rigidus (12/20)" (<https://sketchfab.com/3d-models/5fa741bcda4c4c269f7fc1374e5fa544>)
- "Realistic HD Common fig tree (23/30)" (<https://sketchfab.com/3d-models/d4bf107f273c414cb7dc4b6c934f62a9>)
- "Realistic HD Canary Island date palm (19/40)" (<https://sketchfab.com/3d-models/d8c5c6c23fb64d22928539cad2270bec>)
- "Realistic HD Chinese hibiscus (4/20)" (<https://sketchfab.com/3d-models/ef986d46d304495ca8b262901d6d58e8>)
- "Realistic HD Golden dewberry (3/20)" (<https://sketchfab.com/3d-models/e45a6783fecd40f9acef109022df263a>)
- "Realistic HD Rosemary willow (45/99)" (<https://sketchfab.com/3d-models/9ce85f7d511c4e59a303f7bc4f9e8abc>)

All by [PlantCatalog](https://sketchfab.com/PlantCatalog), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/);
the full credit line for each file is in [`public/assets/trees/CREDITS.md`](public/assets/trees/CREDITS.md).

The people (`public/assets/characters/people/`) have bodies, faces and much of their clothing from
[MakeHuman](https://static.makehumancommunity.org) (CC0), and these pieces licensed under
[CC BY](https://creativecommons.org/licenses/by/4.0/), refitted, re-draped and simplified:

- A hijab, by [JMUHIST (witmerad)](https://sketchfab.com/witmerad), on Sketchfab
- Trousers, a [cardigan](http://www.makehumancommunity.org/node/1528) and [dress](http://www.makehumancommunity.org/node/620) [shoes](http://www.makehumancommunity.org/node/619) by [Mindfront](http://www.makehumancommunity.org/node/1497), [trousers](http://www.makehumancommunity.org/node/1796), a [shirt and tie](http://www.makehumancommunity.org/node/1799) and an [open shirt](http://www.makehumancommunity.org/node/1800) by Elvaerwyn, a long tunic by [janexx](http://www.makehumancommunity.org/node/2767), and running shoes, [slip-ons](http://www.makehumancommunity.org/node/438) and [jeans](http://www.makehumancommunity.org/node/1655) by [punkduck](http://www.makehumancommunity.org/node/570), from the MakeHuman Community

Each piece's own page, maker and licence is in
[`public/assets/characters/people/CREDITS.md`](public/assets/characters/people/CREDITS.md).

The props close by (`public/assets/props/`: desert scrub, dry grass and rocks, camels, Bedouin tents,
a generator, gas cylinders, old tyres, plastic chairs, jersey barriers, AC condensers, rooftop water
tanks, satellite dishes, dumpsters, traffic cones, a bench, a bus shelter, a beach umbrella, a fishing boat) are made from these models on Sketchfab, all licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified: mesh simplified and rescaled, textures resized.

- "Dried-up-Bush" (<https://sketchfab.com/3d-models/5a5419c67770470586025bb2f2666397>) by [sx-y-za](https://sketchfab.com/sxyza)
- "Dry grass" (<https://sketchfab.com/3d-models/d1484537470441b999d37077aeb9b47a>) by [Pixel-bit](https://sketchfab.com/Pixel-bit)
- "Granite stone brown 02" (<https://sketchfab.com/3d-models/585b09b796e745be960f80fdb6bcd4a0>) by [3dhdscan](https://sketchfab.com/3dhdscan)
- "Rock Stone 14 .::RAWscan::." (<https://sketchfab.com/3d-models/3b8de09bc6344f46a493d86e4e4d9678>) by [Andrea Spognetta (Spogna)](https://sketchfab.com/spogna)
- "Rock Stone 11 .::RAWscan::." (<https://sketchfab.com/3d-models/98cfb014188245a984d174c294a494b7>) by [Andrea Spognetta (Spogna)](https://sketchfab.com/spogna)
- "Dromedary" (<https://sketchfab.com/3d-models/3e1ddd35d0f045ab84177f6f68678ef3>) by [planeta-elefante](https://sketchfab.com/planeta-elefante)
- "Camel" (<https://sketchfab.com/3d-models/4431e22e592c4cf1a126c11c3771a811>) by [local.yany](https://sketchfab.com/local.yany)
- "Modern Bedouin Tent - Type 1 ( High Poly )" (<https://sketchfab.com/3d-models/7116751ea8244385ac9837bc919db50b>) by [Jamil_Khalili](https://sketchfab.com/Jamil_Khalili)
- "Power Generator thing" (<https://sketchfab.com/3d-models/0fd0fdbd068d45ff9fd076ba5bf36a9f>) by [tboiston](https://sketchfab.com/tboiston)
- "Gas Cylinder_10MB" (<https://sketchfab.com/3d-models/8b34f343620a446db693ffe9eb93449c>) by [Mehdi Shahsavan](https://sketchfab.com/ahmagh2e)
- "Low-Poly Tires" (<https://sketchfab.com/3d-models/ee5c23e22d754841ab101fa3f6f55a9e>) by [CommonSpence](https://sketchfab.com/commonspence)
- "Simple Jersey Barrier" (<https://sketchfab.com/3d-models/3064d9fb498c459e8f94e621dc7e9936>) by [Blender3D](https://sketchfab.com/Blender3D)
- "Realistic Air Conditioning Unit" (<https://sketchfab.com/3d-models/842688f07aa44a3e8af07181848569d2>) by [LukeModels75](https://sketchfab.com/lucss_3d)
- "Overhead Water tank" (<https://sketchfab.com/3d-models/1745c92e50b441c6bf6588e11cdba538>) by [Nodeaxis Interactive](https://sketchfab.com/ar.jethin)
- "Home TV Satellite Dish" (<https://sketchfab.com/3d-models/65437bb826e1494d83e0e396fe798877>) by [Lane Wallace](https://sketchfab.com/lanewallace2623)
- "Trash can" (<https://sketchfab.com/3d-models/3836ff67877248c2a820e6a969984aac>) by [bazz4r](https://sketchfab.com/bazz4r)
- "Aged Plastic Garden Chair" (<https://sketchfab.com/3d-models/4a92b3b9964c446cb5ec9eff053d830c>) by [Nikoleta.Zhecheva](https://sketchfab.com/Nikoleta.Zhecheva)
- "Traffic cone (Game ready)" (<https://sketchfab.com/3d-models/8cdac192abd044988c314eeb6377a3a0>) by [PT34](https://sketchfab.com/PT34)
- "Classic Park Bench (Low Poly)" (<https://sketchfab.com/3d-models/01a5b64427984632bb44242da3813bb1>) by [Berk Gedik](https://sketchfab.com/berkgedik)
- "Standard Bus Stop" (<https://sketchfab.com/3d-models/32cc4c5f6aa147acabdb173e2d2373fa>) by [Pukka Films](https://sketchfab.com/pukkafilms)
- "Beach umbrella" (<https://sketchfab.com/3d-models/bc2b553cf87142ada6a721e73d3d96b8>) by [damien59492](https://sketchfab.com/damien59492)
- "Fishing boat" (<https://sketchfab.com/3d-models/2f894eb760ca49eca14c38c2d49058a1>) by [Aurélien Duval](https://sketchfab.com/aurelien.d)

The full credit line for each file, with what was changed, is in [`public/assets/props/CREDITS.md`](public/assets/props/CREDITS.md).

Every vehicle (`public/assets/vehicles/`) is made from a model published on Sketchfab, listed in the
vehicle catalog (`src/world/traffic/catalog.json`; their pages, authors and licences in
`tools/model-cars/models.json`). Each model was changed: rescaled to its real
size and turned into the game's frame, simplified, the faces never seen left out, the makers'
badges, logos and lettering taken out, its pictures made smaller, the driver's door, the steering
wheel and a wheel made separate pieces, and cheaper versions of its outside added for the traffic
far off. **Most of them are licensed for non-commercial use only** (CC BY-NC or CC BY-NC-SA): if the
game is ever sold, carries ads or earns money any other way, those have to come out. Our modified
copies of the ShareAlike ones are shared under the same licence. The full credit line for each file,
with its licence and what was changed, is in [`public/assets/vehicles/CREDITS.md`](public/assets/vehicles/CREDITS.md).

- `lc250.glb`: "2025 Toyota Land Cruiser 250" (<https://sketchfab.com/3d-models/b53e78d5e3474474a788e7ef4deccda0>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `lc300.glb`: "2022 Toyota Land Cruiser 300 VX.R" (<https://sketchfab.com/3d-models/3dfcd7904cdb4e52afa3ce59fa59e1a5>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `rav4.glb`: "2023 Toyota RAV4 Hybrid" (<https://sketchfab.com/3d-models/ed155ad0cb7d447085a519eaff9aa2df>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `escalade.glb`: "2021 Cadillac Escalade Premium" (<https://sketchfab.com/3d-models/54a2bdd83bb048fb8ef5b539c1b82346>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `g63.glb`: "2025 Mercedes-Benz G-Class AMG G 63" (<https://sketchfab.com/3d-models/f583b5bfc17346c08573dc4f1edebefe>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `lx700h.glb`: "2025 Lexus LX700h" (<https://sketchfab.com/3d-models/1dd2df7c68e74ca3a3ea83fb6c4bd1a2>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `qx80.glb`: "2021 Infiniti QX80" (<https://sketchfab.com/3d-models/ed9cdb2c7fc04459bd51e316b7928fb5>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `cybertruck.glb`: "Tesla Cybertruck" (<https://sketchfab.com/3d-models/f12e67159f75486bb21213e573520612>) by [Lexyc16](https://sketchfab.com/Lexyc16), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- `f150.glb`: "2009 Ford F-150 XLT" (<https://sketchfab.com/3d-models/04bf160284ff4eb89f937954d6a859fd>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `gladiator.glb`: "2020 Jeep Gladiator" (<https://sketchfab.com/3d-models/98bc399af1e948eda5db6d75c5bb649d>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `ram-trx.glb`: "2021 Ram 1500 TRX" (<https://sketchfab.com/3d-models/372fbf37230c46eca1997841bfaf0758>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `raptor.glb`: "2017 Ford F-150 Raptor" (<https://sketchfab.com/3d-models/2be278ef4dc94d9fa00fae8b33da8273>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `raptor-r.glb`: "2024 Ford F-150 Raptor R" (<https://sketchfab.com/3d-models/91aedf1119724f3396dcfe87686545c1>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `silverado.glb`: "2019 Chevrolet Silverado Trail Boss Z71" (<https://sketchfab.com/3d-models/652324cc8a974d3a9869ce2b0f3beaaa>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- `charger-hellcat.glb`: "2015 Dodge Charger SRT Hellcat" (<https://sketchfab.com/3d-models/d3e9b042718c48a99b661d003abdf004>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `maybach.glb`: "2021 Mercedes-Benz S-Class Maybach" (<https://sketchfab.com/3d-models/53c739ff5512413e8d6c373c65b95047>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). **Non-commercial use only.**
- `express-van.glb`: "2003 Chevrolet Express GMC Savana 2500 Cargo Van" (<https://sketchfab.com/3d-models/ed2a0b37a01e4e51ba5b82c35d4a9dae>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- `lc300-tt.glb`: "2024 Toyota Land Cruiser LC300 VXR 409 TT" (<https://sketchfab.com/3d-models/0937e2b405964856a1aac96f54861274>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `es300h.glb`: "2025 Lexus ES 300h" (<https://sketchfab.com/3d-models/71e1a01dd61343cda07cb02fb55bbd9d>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `ct5.glb`: "2020 Cadillac CT5 350T" (<https://sketchfab.com/3d-models/2a95320db9e14714b70714904dd292f7>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `traverse.glb`: "2023 Chevrolet Traverse RS" (<https://sketchfab.com/3d-models/38fcef192b1342449314c5e968542b44>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `mustang-96.glb`: "1996 Jack Roush Edition Ford Mustang GT" (<https://sketchfab.com/3d-models/71e33d42df9143919b554161a5963aca>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `m4.glb`: "2025 BMW M4 Competition" (<https://sketchfab.com/3d-models/f8141ecd755547989c9209784b71ad43>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `panamera.glb`: "2017 Porsche Panamera Turbo" (<https://sketchfab.com/3d-models/f472abb10e07442b80f46ade49a24d64>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `s65-coupe.glb`: "2015 Mercedes-Benz S65 AMG Coupe" (<https://sketchfab.com/3d-models/a9a2e24df28049ce83e9c35cc1a2b3fa>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `cayenne.glb`: "2011 Porsche Cayenne" (<https://sketchfab.com/3d-models/c781eeb2c0e14f6e94d21feef6b5e7b3>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `blazer-k5.glb`: "1978 Chevrolet Blazer K5 Cheyenne" (<https://sketchfab.com/3d-models/419524234c7043679abbb9bf6eb0f869>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `bronco.glb`: "2021 Ford Bronco 2-door" (<https://sketchfab.com/3d-models/98b8590146a8447da52a1fefce064f0b>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `captiva.glb`: "2024 Chevrolet Captiva Premier XL" (<https://sketchfab.com/3d-models/e951a6fb3c8640cf9090cb7974d080ad>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `nx350h.glb`: "2025 Lexus NX 350h Sports Luxury" (<https://sketchfab.com/3d-models/6ec3585436b8434a89e0023d30b877d1>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `q5.glb`: "2023 Audi Q5 45 TFSI Quattro" (<https://sketchfab.com/3d-models/a79c9a6542664da6ad15641d7e2b2b7c>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `x5.glb`: "2024 Bmw X5 xDrive40i" (<https://sketchfab.com/3d-models/b453ba441ff04f9290955d09c3d46b9f>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `hummer-ev.glb`: "2024 GMC Hummer EV SUV" (<https://sketchfab.com/3d-models/7cd584fc9ba54acd9002d4286a08e419>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `range-sport.glb`: "2016 Mansory Range Rover Sport SVR" (<https://sketchfab.com/3d-models/23528a98d95a485faa97ed733122a911>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `canyon.glb`: "2023 GMC Canyon AT4X" (<https://sketchfab.com/3d-models/372b6c66794649499c7bffbb07888609>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `raptor-2010.glb`: "2010 Ford F-150 SVT Raptor R" (<https://sketchfab.com/3d-models/607459e78b8141beb99c9e347aabef9a>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `sierra.glb`: "2024 GMC Sierra 1500 AT4X" (<https://sketchfab.com/3d-models/41d0b29e3d2f4854a9b6349ccf918a1e>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `avalon.glb`: "2023 Toyota Avalon Hybrid Limited" (<https://sketchfab.com/3d-models/f69f35f15ea74b29ae8be8e56751fe58>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `bmw-330i.glb`: "2025 BMW 330i xDrive" (<https://sketchfab.com/3d-models/a587961a125340738ca1c6ba53c57cd8>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `camry.glb`: "2022 Toyota Camry (XV70) Hybrid" (<https://sketchfab.com/3d-models/032e14c718cb4e7e8fbd5b968cb79d04>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `charger-rt.glb`: "2012 Dodge Charger R/T Sedan 4D" (<https://sketchfab.com/3d-models/5ad6db0db9ec44aaa63e1c9f3be54a6e>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `is-f.glb`: "2013 Lexus IS-F" (<https://sketchfab.com/3d-models/9da178e523944b37bf70e2594e430c6d>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `ls500h.glb`: "2023 Lexus LS 500h" (<https://sketchfab.com/3d-models/457847960fd547f7b9e80d4ce6223283>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `malibu.glb`: "2019 Chevrolet Malibu LS Sedan" (<https://sketchfab.com/3d-models/c689df3e4b6a4df1b0b409309d00a728>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `mini-jcw.glb`: "2018 Mini John Cooper Works" (<https://sketchfab.com/3d-models/512f4b36c4204ebc99670c936bdf7566>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `polo.glb`: "2021 Volkswagen Polo Comfortline Plus" (<https://sketchfab.com/3d-models/72ed92061c4c4b3fb4fa8244913a80f9>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `c63-507.glb`: "2014 Mercedes-Benz C63 AMG Edition 507" (<https://sketchfab.com/3d-models/f3b3da1832294845be7b05a21b5ad8fd>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `c63s-coupe.glb`: "2019 Mercedes-Benz C63 S AMG Coupe" (<https://sketchfab.com/3d-models/07f1e84892384aa08891b1f4cf266dd0>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `continental.glb`: "2010 Bentley Continental Supersports" (<https://sketchfab.com/3d-models/6abdf1c602ad4f9d8dc64dc84d2cc702>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `mustang-boss.glb`: "2012 Ford Mustang Boss 302" (<https://sketchfab.com/3d-models/e15676ce063f41d4aeffde06f36087b2>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**
- `s63-coupe.glb`: "2018 Mercedes-Benz S63 AMG Coupe" (<https://sketchfab.com/3d-models/3a6de17e394c489391608279354d2bee>) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **Non-commercial use only.**

The road signs (`public/assets/signs/road-signs.webp`: stop, give way, the speed limits, keep right,
no U-turn, the U-turn, roundabout, crossing and warning signs) are drawn from the SVGs in Wikimedia
Commons' [Category:SVG road signs in Kuwait](https://commons.wikimedia.org/wiki/Category:SVG_road_signs_in_Kuwait):
Kuwait's own signs from its 1988 Traffic Signs Manual (public domain), and redrawings by
[มองโกเลีย๔๔](https://commons.wikimedia.org/wiki/User:%E0%B8%A1%E0%B8%AD%E0%B8%87%E0%B9%82%E0%B8%81%E0%B9%80%E0%B8%A5%E0%B8%B5%E0%B8%A2%E0%B9%94%E0%B9%94)
(CC0, public domain, and the filling-station sign under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/))
and Fry1989 (public domain). Modified: drawn into one strip of pictures; and the public domain and CC0 ones into distance fields
(`sign-fields.webp`). The credit line for each file is in
[`public/assets/signs/CREDITS.md`](public/assets/signs/CREDITS.md). The real-size world's road signs are
lettered in **Almarai** (© 2019 Almarai) and **Overpass** (© 2021 The Overpass Project Authors), both under
the SIL Open Font License 1.1. The phone's screen is lettered in **Figtree** (© 2022 The Figtree Project Authors)
and **Readex Pro** (© 2019 The Readex Pro Project Authors), under the same licence.

The sounds (`public/assets/audio/`) are cut from field recordings on [Freesound](https://freesound.org),
all released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) (no attribution needed; given
anyway), and modified: mixed to mono, levelled, cut to loops, re-encoded (the calls to prayer aren't cut: each is whole, at its own pace and pitch). Every one is listed in
[`public/assets/audio/CREDITS.md`](public/assets/audio/CREDITS.md).
