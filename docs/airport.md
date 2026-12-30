# Kuwait International Airport

At its real place in real-size Kuwait: three runways, their taxiways and aprons, Terminals 1 to 5, the
state's pavilion, the control tower and the hangars, with planes that come and go by themselves and that the player can fly
([flying.md](flying.md)). Terminal 2 can be walked through, both ways, with the people in it.

## Where it comes from

- **Runways, taxiways, aprons, stands, outlines of the buildings:** OpenStreetMap
  (`assets-src/maps/real/osm-airport.json.gz`), through `tools/kuwait/build_airport.py`.
- **Shapes over the outlines:** satellite pictures (looked at, never shipped), and for Terminal 2 what its
  architects publish. No picture of the fronts of Terminals 1, 3, 4 and 5, the pavilion or the tower was
  found: those fronts are guesses. Terminal 2 is still being built; it stands here finished.

`python tools/kuwait/build_airport.py` writes:

| File | What |
| --- | --- |
| `public/assets/real/airfield.bin` | pavement and paint, in cells |
| `src/world/real/airfield/field.json` | runways, taxiways, stands, holds, lights, masts, where their light is thrown out over the aprons' middles (`aimed`), shades, fence |
| `src/world/real/airfield/near.json` | how far each spot is from the pavement |

## In the game

- `airfield/Airfield.ts` draws the pavement, paint, lights, fence, masts and car park shades.
- `airfield/near.ts` keeps the ground level under the pavement, and streets, buildings and plants off it.
- `sitesAirport.ts` and `siteAirport.ts` are the buildings, streamed like every other landmark.
- `realMap.ts` draws the field on the map and the mini map.
- `?dev=1&airfield=0` leaves the pavement out, to compare.

## For the aeroplanes

`AIRFIELD` (`airfield/data.ts`), world metres, x east, z south:

- `runways`: names, both ends, length, width.
- `taxiways`: centre lines, with their letters where OpenStreetMap has them.
- `holds`: where to stop before a runway.
- `stands`: where the nose wheel stops, the way the plane faces (0 south, 90 east), the longest and widest
  plane that fits (its size: C to F), and whether a jet bridge serves it. 78 of them: Terminal 1's `1` to `9` round its arms and pier and `801`
  to `808` on the apron west of it, Terminal 2's `201` to `239`, Terminal 4's `401` to `412`, Terminal 5's `501` (at a bridge) to `507`
  (the eastern apron), the freighters' `601` to `604`. They lie on OpenStreetMap's own lead-in lines wherever it has them;
  `build_airport.py` tries every type's real outline (`tools/kuwait/fleet.py`, read off `fleet.ts`) on each: on the pavement, 4.5 m
  (the small ones) or 7.5 m clear of the neighbours and the buildings, 3 m at Terminal 2, where `ops.ts` never puts two of the
  widest side by side. `tests/airport.test.ts` checks that nothing solid is in any stand, on a runway or on a taxiway.

Of the terminals only Terminal 2 can be entered; the others are fronts.

## The planes

- **The types** (`fleet.ts`): the 777-300ER, A330-300, A320, 787-8, A350-900, A380-800 and the DC-10-30, each in one table: its published size, wheelbase,
  doors, engines, pilots' eyes, weights and speeds; who flies what (`FLIES`), and which airlines use which terminal (`SHARE` in `ops.ts`:
  Kuwait Airways at Terminal 4, Jazeera at 5, the others at 1, all of them at 2, FedEx and DHL on the cargo apron). `tests/fleet.test.ts` holds
  the models to those sizes within one in a hundred, and flies each type round. `flown.ts` gives the flight model a type's own figures.
- **Their ways** (`routes.json`, from `tools/kuwait/build_planes.py`): for 62 of the 78 stands a way in from runway 33L, a push
  back, and a way out to 33R, all along OpenStreetMap's taxiways with no bend tighter than an airliner can take, each swept with the
  biggest plane that uses it past the biggest at every other stand. Who's at one of the other 16 stays there.
- **Who goes when, and how** (`ops.ts`, no drawing in it): stands, push back, engines started, taxi, hold short, take-off,
  a climb with the gear going up and a gentle turn away; or a 3 degree glide path, flare, touchdown, braking, the
  turn-off and the taxi in. The nose wheel follows the line and the main wheels follow it. A plane isn't let go while
  anybody's way runs against its own; one behind another waits; all of them stop for you, or for a car being driven.
- **What's drawn** (`Planes.ts`, `planeModel.ts`): the nearest few whole, their wheels, flaps and fans moving (up to 7, on a phone 4);
  all the rest one instanced mesh a type, painted from one array of pictures, whatever the airline. Four levels of detail; the finest is a file of its own that phones never
  fetch. A type's files are sent for when one's first seen. Its lamps from miles off, its shadow, its tyres' smoke; solid to walk or drive into when you're beside it.
- **Where two meet:** of two planes whose ways run together, the nearer to where they meet goes first and the other holds
  12 m short of it; so nobody waits for somebody who's waiting for them.
  The gates seen from inside Terminal 2 (its 29 to 32, stands 229 to 232) are filled first and left one at a time, so three or
  four of them always have a plane.
- **What's round them** (`turnround.ts` says where everything is, `Apron.ts` draws it): the jet bridges (`bridges.ts`: the gangways are `siteAirport.ts`'s) run
  out to the front door of whatever type's there and draw back before it goes; generator, catering lorry, container loader or belt, baggage train and fuel lorry wait ahead of the stand on its right, drive in
  once the engines have stopped and back out before the push; steps where there's no bridge; the tug pushes, lets go and comes home by the way it went. A plane that's ready to leave keeps its bridge and its vehicles till it's called (two at a time, only when its way out is clear; it gives its turn back if it still can't go after two minutes). Nobody walks there. Which of them
  there's room for at a stand is worked out from the outlines; `tests/turnround.test.ts` watches them touch nothing.
- **The player's:** any plane on its stand can be taken (docs/flying.md); the others hold, wait or go around for it.
- `tests/planes.test.ts` works through hours of it: nobody touches anybody, nothing jumps or jerks, every landing's soft.
- `&planes=0` on the game's address leaves them out, to compare.
- **What it all costs** (draw calls, thousands of triangles asked for; before: 14 planes, all at Terminal 2 but two; now 57, on a phone 48):

  | seen from | computer | phone |
  | --- | --- | --- |
  | over Terminal 2's apron | 326 → 350, 1121 → 1097 | 296 → 307, 713 → 716 |
  | on foot by a nose there | 375 → 404, 1120 → 1261 | 341 → 347, 697 → 725 |
  | Terminal 1's apron, empty before | 233 → 276, 706 → 911 | 190 → 212, 464 → 534 |
  | Terminal 4's, empty before | 359 → 386, 824 → 1047 | 282 → 306, 527 → 615 |

## Inside the fence: nobody on foot

`src/world/real/airfield/airside.ts` answers `airside(x, z)`: is a point inside the airfield's fence (runways, taxiways,
aprons, stands, the ground between)? Its ring, `airside.json`, is stitched by `tools/kuwait/build_airside.py` from the
fence pieces in `field.json` and the terminals' walls on the town's side. Who asks it:

- `RealLife`: each tile's streets end at the fence (`townOf`) for the traffic, the lights, the pavements, crossings and bus
  stops; no parked car and no place for people inside it.
- `CityLife` (`probes.shut`): nobody spawns, strolls or runs in; anyone who's got there all the same is gone.
- `Extras` (the services' couriers and riders): they don't come to you there.

`airfield/townRoads.ts` also gives the traffic the loop past Terminal 2's doors, so taxis get there; the services' road graph
(`public/assets/real/drive.bin`, `node tools/build-drive-graph.mjs`) follows both. `tests/airside.test.ts` looks over the
whole field and at every hour of the day.

## Inside Terminal 2

Terminal 2, because 32 of the 34 stands the planes use are its own, it has the bridges and the great windows over them,
and its roof is a shell with a hall's height under it. `src/world/real/airport/`:

- `frame.ts`: the terminal's own axes (u along the front, v towards the town), its floors (`G` the ground, `U` the
  floor above), and the shell's underside, so walls and columns end where the roof is.
- `plan.ts` lays it out with what `things.ts` makes, on a `Draft` (`draft.ts`): floors, walls, things, what's solid, signs
  (Arabic over English), boards, the places people have business at, queues, moving stairs. Nothing in it draws.
  - *Leaving:* the kerb and six doors; the hall, three islands of check-in with belts, bag drop, kiosks, tickets, wrapping,
    exchange, a cafe, the hospitality corner; the moving stairs or a lift up; five lanes of security; passport
    control (booths and gates); duty free; the souq (dates, gold, perfume, toys, books, Sadu), the food court, prayer rooms,
    washrooms, a lounge, a play corner; travelators to the gates (29 to 32) and three piers.
  - *Landing:* the corridor from the bridges, the visa desk and passports, down to three belts, the red and green
    channels, the arrivals hall with whoever's meeting you, car hire, SIM cards, exchange, coffee, the taxi rank.
- `pieces.ts` has what furnishes the floors between: round seats under palms, tubs and troughs, clad columns, coffee bars, barrows, the
  gold draw, light boxes (nine invented advertisements, drawn in `signs.ts`), booths and long tables, loungers and a work bar at the glass, hoops and rows of lamps;
  before the doors bollards, shelters, benches. In `plan.ts`, `furnished`, `between`, `kerbside` and `core` (a block of washrooms and rooms that
  breaks up a hall that's too long) put them about. A test keeps any floor inside from being bare for 13 m round.
- `greens.ts`: palms, figs, hedges and flowers are the city's own tree models, instanced, in the halls' light (on the kerb in the sun's).
- `floormap.ts`: the floors seen from above, worked out with the rest: how dark by what stands there, how high that is, where lamps hang low. The floor's
  shader (`materials.ts`) reads it for the shade under things, the warm pools and the feet of things in the polish; the ceiling's lamps, the glass and the shops' fronts
  in the polish are worked out from the hall's own box, so there's no second drawing of anything.
- `worker.ts` does all the sums off the page's thread: the halls' meshes (`build.ts`, merged by hall and place, their light worked
  out at each corner for day and for night), where one can walk (`nav.ts`), the signs' picture, the sounds, and everybody's
  ways while it's in.
- `Terminal.ts` takes it in when you're near (see "What it takes"), a slice a frame (up to 2 ms, 1.2 on a phone), and draws only the
  halls that can be seen from the one you're in. `materials.ts` lights them from the corner light, not from lamps.
- `boards.ts` with `flights.ts`: the boards are the planes of `ops.ts`: what's at a stand leaves, what's on its way lands, at the
  minute it does; the rest of the day's list is made up round them (invented flights of the painted airlines), each in the state its time to go
  gives it (check-in, go to gate, boarding, final call, closed; one now and then late); of those gone only the last two stay up.
- `escalator.ts`, `moving.ts`: stairs and travelators that run and carry you, doors that slide.
- `offers.ts`: a coffee, a sandwich, a meal from the phone's wallet; the hospitality corner's cup and date for nothing.
  The door button does it (E, Y, the button on the screen), as the lifts do.
- `kerb.ts`: the taxi rank and the cars setting down. The taxis are white saloons (`cab` in `bayCars.ts`: the catalogue has no taxi of its own), and
  `rank.ts` puts the lit sign on each one's roof, for as long as the car's there.
- Sitting down is the game's own (`src/game/body/Rest.ts`): it's told the seats here (`Terminal.seatsNear`), nobody else takes the one
  you're in, and while you sit the counters don't ask anything.
- `sound.ts`: the murmur (as much as there are people about you), the chime and the call, the stairs' hum, a scanner, a stamp.
  All worked out, no recordings.

### Its people

- `folk.ts` (no drawing in it) is everybody: 340 at most, 160 on a phone (staff counted), fewer at night. Travellers alone, in pairs, in families
  and groups, crews, staff at their desks, officers, cleaners, people meeting somebody. Each has a list of things to do in order,
  written as a generator (`leaves`, `lands`, `greets`, `crews`, `serves`, `rounds`), and goes from one to the next.
  Queues are places in a line that move up at a walk, with places behind its end for those who don't fit in it yet; people pass each other on their own side, and one who can't get by finds
  another way. Bags come up out of the carousels where there's a gap, and go round till whoever they belong to has them.
  The building is far bigger than there are people for, so parties a long way off and out of sight take up their day in the hall
  you're in (`company`, `scene`), and it has its share; those you're likely to go to next have half of theirs. In the food court that's people at the tables with
  their trays, at check-in the line nearest you kept going (`lines`), in duty free shoppers and assistants, by the gates some asleep, at the kerb goodbyes and people waiting for a taxi. They come and go at the doors, the metro, the car park, the bridges and the piers' ends, not in front of you.
- `cast.ts` says who they are: the people kit's clothes and faces by where they're from and what they do, a party of one people, and nobody dressed as
  anybody else there (staff aside, who wear what they're given).
- `pose.ts` keeps every stance and walk as rows of a picture (the game's own clips, with hands put on handles, phones, desks);
  `Bodies.ts` draws everybody from it in two draws: one has everyone's plainest mesh (about 1,000 triangles each), the other the finer meshes of
  whoever's near (on a computer the two within 3.4 m in full and nine more within 9 m, with the streets' close-up shader; on a phone four within 6 m).
  What the people's material asks of each person comes from a row of a picture instead of uniforms. Every uniform it has is taken for a person's own and gets
  its place there by itself, unless it's in `SHARED`; `tests/terminalbodies.test.ts` compares each with what a `Character` of the same person has.
  They're sewn off the page's thread as you come near, the staff first, and each is there as soon as they're done;
  `luggage.ts` their cases, rucksacks, trolleys, name boards, trays and cups, and the cleaners' carts, instanced.
- `People.ts` runs it while its terminal's inside is there.

`tests/terminal.test.ts` walks the floors, checks every counter and queue can be reached, and lives through some minutes of it: nobody
jumps, stands stuck, goes on the apron or through anybody; queues go through and gates board.

### What it costs

Draw calls and triangles of a frame at 960 by 540, from the same places at 14h unless said: the terminal as first built → furnished and with its people
where you are → with the new characters, cars and planes in the city (where it was taken again); with the camera the game culls by looking the same way as the picture.

| where | computer | phone |
| --- | --- | --- |
| departures hall | 232 → 259 → 251, 779k → 919k → 903k | 195 → 215 → 212, 546k → 637k → 634k |
| check-in | 240 → 260 → 256, 719k → 830k → 826k | 214 → 221 → 220, 523k → 558k → 562k |
| security | 212 → 216 → 216, 784k → 803k → 801k | 155 → 159 → 165, 549k → 537k → 553k |
| passports out | 205 → 217, 708k → 791k | 167 → 173, 526k → 555k |
| duty free | 184 → 181, 664k → 688k | 138 → 138, 534k → 541k |
| souq | 202 → 214 → 217, 729k → 860k → 874k | 157 → 164 → 172, 574k → 627k → 670k |
| food court | 291 → 305 → 297, 767k → 883k → 969k | 254 → 261 → 261, 580k → 648k → 638k |
| gates | 373 → 376 → 379, 807k → 859k → 1044k | 306 → 321 → 321, 643k → 712k → 737k |
| corridor from the bridges | 267 → 270, 744k → 714k | 253 → 252, 530k → 524k |
| passports in | 208 → 212, 677k → 753k | 150 → 150, 568k → 579k |
| baggage hall | 351 → 340, 770k → 821k | 295 → 291, 623k → 638k |
| arrivals, to customs | 393 → 393 → 374, 757k → 798k → 807k | 321 → 326 → 320, 572k → 621k → 600k |
| arrivals, to the doors | 228 → 242 → 247, 776k → 915k → 989k | 176 → 193 → 207, 606k → 684k → 686k |
| departures hall, 21h | 252 → 274 → 272, 804k → 901k → 942k | 209 → 225 → 223, 590k → 700k → 621k |
| arrivals hall, 21h | 261 → 274 → 270, 798k → 970k → 998k | 206 → 218 → 222, 630k → 701k → 707k |
| kerb, at a door | 413 → 432 → 429, 885k → 1190k → 1227k | 339 → 371 → 375, 672k → 934k → 968k |
| along the kerb | 331 → 318 → 325, 834k → 793k → 1097k | 252 → 272 → 271, 591k → 672k → 678k |
| taxi rank | 276 → 283 → 269, 1127k → 933k → 1076k | 251 → 227 → 230, 992k → 771k → 816k |
| forecourt, 21h | 492 → 522 → 481, 1146k → 1390k → 1524k | 366 → 369 → 370, 684k → 733k → 718k |
| apron, by the bridges | 351 → 347, 707k → 712k | 304 → 310, 610k → 652k |

The people are 40 to 90 thousand of a computer's triangles (32 at most on a phone); what has grown since is the cars outside (at the kerb twice what
they were) and the planes by the gates. Parked cars seen through the hall's glass are drawn in full from nearer than in the street (`ParkedCars.behindGlass`).

Most of a frame in here is the world outside (the ground, the streets, the planes, the airfield: 700k triangles and more of what's asked for), and
the cars that happen to be by the kerb make its numbers go up and down by 100k and more. The phone's were taken before the last trims. The halls are 152 pieces: 466,000 triangles, 30 MB of
arrays (a phone 365,000 and 24 MB), put on the card over some seconds as you come near. The people's sums take about 1 ms a frame, placing them 0.1 to 0.4 ms.
Nothing more is downloaded but the city's own tree models, that it has already. Page memory in the terminal: up to 1003 MB against 905 as first built (918 before the new characters). The longest single step while it's
put in was 27 to 70 ms on a machine busy several times over; on a quiet one it's to be measured. All this on a machine without a graphics card, so no
frame rates here: those are for a real computer and phone to say.

To compare: `&terminal=0` (no inside), `&folk=0` (nobody in it).

## Inside Terminal 4

What's each terminal's own is a record in `sites.ts` (`SITES`: its box, which hall is where, which can be seen from which, its light, gates and
airlines, where its people do what); `OPEN` lists those finished inside. `frame.ts` turns to the one that stands (`stand(id)`), and all the rest (people, queues,
boards, counters, sounds, the worker) is the same code for both. `plan4.ts` lays Terminal 4 out, in what it shares with nobody:

- *Leaving:* one hall 286 m long under a white roof folded like paper, its creases lit; the 36 desks in a single row down the back wall, their fronts amber and
  lit from inside, timber cut in diamonds behind them; white ribbons in the air over the middle; stairs up to security (five lanes), passports, a dark duty free with a bright
  path winding through it, the souq and six kitchens, and the gates 41 to 44 along the glass, with bus gates and 45 to 52 behind screens at the ends.
- *Landing:* a white corridor by the glass with moving walks, eight passport booths, then out on a balcony over the three belts, down, customs, and the hall's other half.
- Seven doorways in the building's own front (`T4_DOORS` in `siteAirport.ts`): each shut by a dark pane that isn't there once the inside is (`SHUT` in `glass.ts`).
- The floor's dark slanting lines, the amber and the diamonds are patterns in the shader (`materials.ts`), not pictures: Terminal 4 brings no picture of its own but its signs.

`tests/terminal4.test.ts` walks its floors, checks every queue, counter and hall, lives through some minutes of it, and holds what it takes on a phone.

### What it takes

One terminal's inside exists at a time (`REACH` in `Terminal.ts`): on a phone it's asked for 95 m from the walls and let go of at 170 m, on a computer 260 and 420; not from the air
nor from a car at speed. Letting go is all of it: the worker with its plan, meshes, pictures, solids, people and sounds. On a phone the arrays go as soon as the card has them.

What a phone's build holds, by adding up every texture and buffer given to the card, the same moment before and after letting go, after a walk through every hall:

| | textures | geometry |
| --- | --- | --- |
| Terminal 4 | 35 MB | 25 MB (15 of it the building) |
| Terminal 2 | 52 MB | 32 MB |

The signs' picture is 2048 by 1024 on a phone (11 MB). The rest of the game holds about 375 to 470 MB of textures there meanwhile, by the same count, most of it the city's.

| where, Terminal 4 | computer, 1280 by 720 | phone |
| --- | --- | --- |
| the long hall | 288, 844k | 210, 485k |
| check-in | 272, 800k | 218, 536k |
| security | 268, 777k | 196, 446k |
| gates | 274, 857k | 211, 576k |
| baggage hall | 441, 1233k | 360, 636k |
| the long hall, 21h | | 390, 624k |

## The outsides of Terminals 1, 4 and 5

Built by `src/world/real/siteAirport.ts` over their real outlines (`sitesAirport.ts`), checked against press and travellers' photographs (looked at only, nothing taken from them) and the satellite picture:

- **Terminal 1** (1979): bands of pale marble between ribbons of glass, the landside hall's five crescent shells, the two white wings folded down at
  their edges, the old tower with its radar ball on the waist, the pier's raised tail. Not there: the raised road before departures (the game's streets lie on the ground).
- **Terminal 4** (2018): a dark brow leaning 19 m out over the kerb between end walls of grey punched panels (`mosaic`), dark pillars with its name, the patterned
  footbridge on leaning legs, the gateway at the car parks.
- **Terminal 5** (2018): grey stone, tapering panels in three tones (`panels`), the taller corner block, a glass bridge to its own five-deck car park (`airport5park`).
