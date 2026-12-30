# Inside the buildings of real-size Kuwait

Any ordinary building by the player can be walked into: a real door in its real wall, no loading screen.
This is how it's made, and how anything else in the game (the people, say) finds its doors and counters.

## From the map to a room

1. **The plan** (`src/world/real/blocks/plan.ts`). A building's record (its outline, kind, storeys, flags and
   seed) and the ground it stands on give its *plan*: its floors' levels, which side is its front, where its
   doors, shops, stairs and lift are, which walls have which windows (`blocks/specs.ts`), what it's finished in
   (`blocks/look.ts`). Everything after goes by the plan, so the outside and the inside agree.
   *No two alike*: `blocks/styles.ts` has about a hundred styles by kind and age (walls, windows, roof edge, balconies,
   way in, tones). `castTile` goes through a tile's buildings in order and gives each the style, the colour and the
   number (`nth`, 0 to 23) least seen among those within 95 m. `nth` then picks whatever else should differ from
   next door's: who lives there, a lobby's stone, a shop's floor. It costs nothing to draw: the same mesh and shader.
   Shops are named there too, each by the name of its trade least used within 450 m. A neighbouring tile isn't read:
   within 45 m of an edge the tiles on its two sides lean to different halves of the list of styles.
   Sheds have roofs of their own (pitched, a lantern, a saw's teeth: `shedRoof` in `draw.ts`) and lots' walls (`LOTS`); a
   house's balcony is one of five shapes (`Look.balconyAs`). Phones draw the same shapes from fewer pieces.
2. **The outside** (`blocks/draw.ts`, `blocks/material.ts`). All of a tile's buildings are one mesh. Its windows,
   doors and shop fronts are drawn by the shader from the same table of specs, set back in the wall, with a
   room behind the glass worked out along the eye's ray. Cornices, porches, balconies, steps and signs are
   geometry (near tiles only). So are the balconies' glass, bars and blocks, awnings and trade badges, each one
   flat piece the shader draws in (`Geo.panel`). A spec also says how a wall's dressed (`dress`: corner stones,
   piers, panels, frames, a painted foot, by the building's seed), how worn it is (`worn`) and how many of its
   shutters are down (`shut`): `windowHash` and `grilleOf` give the opened building the same ones.
   *Mind the cost*: this shader's most of what's on the screen. One filtered look more at the surfaces' picture, on
   every near wall, made a street half as slow again; the joints' relief takes a plain one, within 28 m, and
   phones go without.
3. **The rooms** (`interiors/layout.ts`). A storey's outline is cut by straight walls, so the rooms always fill
   it and never overlap; the cuts keep off the windows; doors join rooms that belong together, then whatever
   is left out: every room can be reached. What nobody can get to is `void`: shut, its windows only drawn.
   A school and a co-op have only their ground floor to go into: no way up is drawn.
   A flat without a kitchen, a bathroom, a living room or a bedroom is given it (`complete`), or shut. A block
   too shallow for stairs has no way up to offer: its ground floor is all shops, on a street, or it's shut (`planOf`).
   A commercial block the map doesn't give shops has them only where a street runs before its front.
4. **What's in them** (`interiors/furnish.ts`, `items.ts`). Each thing is tried on a grid of where a person can
   walk, and left out if it would cut a door off. A mosque's rows, carpet and mihrab face Mecca: along the wall
   that looks that way if it's within 8° (a mosque's built to it), else across the hall, the mihrab on a pier of
   its own; the minbar's on its right. A home is somebody's (`homes.ts`): one of fourteen kinds of household (a
   traditional one, a formal one, a modern one, a family with children, a bachelor, labourers sharing, …), which
   says what its floors, walls, ceilings, lamps, furniture's makes (`pieces.ts`), what's on its walls and how a room's set out may be;
   `homeFor` gives every flat of a block, and every house by its place in the row, another. Houses are laid out one of
   six ways and flats one of twelve (`GROUND`, `UPPER`, `TOPS`, `flat` in `layout.ts`). A shop (`stores.ts`) picks its floor, walls, ceiling
   and lamps apart from its trade's, carries its sign's colour in, and is set out one of three or four ways; workplaces,
   lobbies, schools, clinics and mosques are in `works.ts`. `tests/variety.test.ts` counts how alike it all is.
   A hall's dressed by its home's number too (`Home.dress`: a wall of colour, a dado, paper), and in a third of the houses it's
   open to the room beside it. No storey of a house has a kind of room more than twice. `tests/realrooms.test.ts` floods
   whole tiles' storeys from their front doors, a body's width wide: every room is reached.
   Carpets and pictures are dyed by a pattern too (`Pat.Blue` …). Floors, papers and quilting are patterns the rooms' shader
   works out (`Pat`, `mesher.ts`; `material.ts`): no textures. What hangs on a wall says so in `high`, so
   nothing's hung over it, a window or a door. A phone's things are plainer (`Mesher.lite`).
5. **The build** (`interiors/build.ts`), in the buildings' worker: the walls again with real holes, frames,
   glass, floors, ceilings, stairs, furniture, all lit once from the room's windows and lamps and carried by
   the vertices; what's solid; the doors; the spots. Plain arrays.
6. **The swap** (`interiors/RealInteriors.ts`), on the game's thread, a step at a time in a budget: when all of
   it is here, the tile's own drawing of the building (a piece of its index), its gates and its solids go
   out and the opened building comes in, in one frame. The storeys either side of yours come and go as you
   climb. Five buildings at once on a desktop, two on a phone. Of the physics only the body a building's in is
   made again (`physicsStream.ts`: a 250 m patch's boxes are in twelve). The lamp by you is the one
   real light the street lamps' layer keeps for it (`env/NightLights.ts`, `lend`).
   A storey that isn't in is one solid block, the lift's shaft and all: with somebody in it the lift waits for the
   next one (`Lift.fixedStep`), and leaves a landing only once its doors are shut. Anybody in a shaft without the
   lift, or in a wall, is put back out (`stuck`).

`real-rooms.html` opens one building on its own, close up, in the game's light (see `src/tools/realRooms.ts`).
`&rooms=0` on the game's address turns the insides off, to compare.

## For the people (and anything else) that would go in

In development it's `playground.real.rooms`; in code, the `RealInteriors` that `game.ts` makes.

```ts
rooms.doorsNear(x, z, r): DoorInfo[]     // every door you could go in by, nearest first, its building opened or not
rooms.spotsNear(x, z, r, kinds?): SpotInfo[]   // places to stand or sit, in the buildings open now
rooms.roomAt(x, y, z)                    // the room at a point (kind, floor, ceiling, outline), or null
rooms.openNear(x, z, r)                  // is any building open within r?
```

A `DoorInfo` has the door's middle at the sill (`x, y, z`), the unit vector out of the building (`nx, nz`), its
`width`, what it goes into (`kind`: "villa", "apartment", "mosque"… or "gate" for a lot's gate; `shop`: what it
sells, or null), `isOpen` (enough to walk through), `ready` (its building's open: there's a floor behind it) and
`open()`: opens it for a few seconds; if its building isn't open yet it's asked for, and opens within a second
or two if the player's near enough for it to be worth it. Shops' glass doors open by themselves for whoever is
passed to `update`'s `people`.

A `SpotInfo` has a `kind`, where (`x, y, z`), which way to face (`yaw`, as three.js turns: 0 faces +z), the `room`'s
kind and its `shop`:

| kind | where |
|---|---|
| `till` | behind a counter or a till (whoever serves) |
| `counter` | before it (whoever's served) |
| `browse` | before a shelf, a rail, a fridge |
| `table`, `seat` | a chair at a table; a sofa's or a diwaniya's seat |
| `prayer` | a place in a mosque's row, facing Mecca (within 8°, square to the wall that looks there) |
| `shoes` | before a mosque's shoe racks, a place on them each (`up`: how high its shelf is) |
| `tap` | a basin, an ablution tap |
| `desk`, `work`, `bed` | a desk; a bench, a barber's side of the chair, a cooker; a bed |

Walking in: go to 0.8 m outside the door, `open()` it, wait for `ready && isOpen`, then through it to 1 m inside.
A lot's gate and a roll-up shutter open for the car you drive up to them, and stay open while one's in them (`update`'s
`cars`): at the wheel, going slowly (`TURN_IN`), the one building whose gate or shutter is just ahead is opened. They're
solid only once nobody and no car's in them. A diwaniya in a house's yard has a way in of its own through the lot's wall, always open.
A shut door is solid; from the moment it starts to open there's nothing solid of it. Rooms' own doorways stand
open. Low furniture is on the physics layer `LAYER_FURNITURE` (it stops people; a ray cast as a wheel looks past
it), walls, floors and tall furniture on the static layer.

The insides are only there by the player: keep whoever's inside a building that's let go (or put them outside
its door: `ready` goes false).

### The crowd's own people

They do all this already. `CityLife` (src/playground/crowd) asks a small interface, `Indoors`
(`crowd/indoors.ts`), which `interiors/visits.ts` answers from the buildings open now:

- `blocks/life.ts` marks the real doors as places to go in (`Hangout` kind `enter`); a shop's window or queue finds
  the real door nearest it (`Indoors.door`).
- `goIn` has the doors on their way opened (`enter`, told the step they start from): each swings or slides as they
  step through, and shuts behind them. Where a villa's gate is a step from its front door that's both.
- Just inside, `visit` gives them somewhere to go for what they came for, and the way there and back between the
  furniture (a grid of where there's room to walk, `walk.ts`, made with the storey in its worker): a shop's shelves and its
  counter, a café's counter and a table, a seat in the majlis (across the yard from the gate), a place in the
  mosque's row (the men: a woman goes on through a room at the back to the women's part, which isn't drawn, out of
  sight), a desk, a bench or a rack in a warehouse; in a block of flats, up the stairs and gone. In a parade it's only
  that shop's own things. Finding the way takes a millisecond or two, but for the first of all in a big hall (10 to
  16 ms, before the browser's compiled it); the grid has its parts numbered, so what can't be got to isn't looked for.
- A spot's kept for whoever's sent to it, by the crowd's own clock (the game paused, it stays theirs) and by where it
  is: whose inside it is and which storey (`Inside`) is a building's key and a number, so let go of and opened again
  it's the same place, with the same people in the same seats.
- Two or more together go in after one another: whoever leads to the counter, the others to the shelves or the seats
  nearest them, and they're done when the first is. The step in front of a door is for going in and coming out by
  (`CityLife.doorstep`, `turn`, `byDoor`): of those who'd go in, whoever's nearest it goes first; whoever isn't about
  to do either (in once already since their leader last went in, `Party.been`, or he's out and waiting for the rest)
  waits beside it, a metre off at least, or if there's nowhere to, goes on by themselves. Whoever was walking at
  their leader's side as he came to the door stops there first (nothing steers them at his side while he's at one),
  and then takes their turn. A party that breaks up with some of them in there leaves each of them to finish and come
  out alone; whoever's out in the street again by then simply goes their own way.
- Every place taken, they stand about a while, behind whoever's at the counter or wherever there's an arm's length of
  room; and where there's not even that, they turn round and go out again by the door.
- On their way they keep to it, and nothing steers them, so `Crowd.giveWay` looks out for whoever's before them
  (you, too): round them where there's floor beside them (`clear`), by another way if they stay there (`round`), else
  they wait, as at a kerb: two seconds for one another, five for you, and then squeeze by slowly, so that nobody holds
  a doorway for good. They stop short of you, not against you, and whoever's behind somebody you hold up waits in line
  there, as long. Once they've begun on squeezing by they finish (`Crowd.squeeze`): past you on the side with more
  floor, solid for the first third of a second they touch you, and not again till they're clear of you; the next to
  come by within twenty seconds aren't solid to you at all, so however many they are you're moved some 20 to 35 cm.
  Somebody else who stands beside their way (a friend waiting for them) is stepped round for four seconds at most,
  to one side and the other: after that they go straight on by.
  Standing about in there they don't sidestep into the shelves:
  they're eased aside only onto clear floor.
- Nobody's gone, or there, before your eyes. What hides somebody is asked of a ray that goes through clear glass (a
  shop's windows, its glass doors: `LAYER_GLASS`, as solid as a wall to everybody else; `LifeProbes.sight`). At the
  half landing in plain view they go on up the second flight and in at a flat's own door (`further`), if that floor's
  open, and are gone once the door's shut on them or you look away; with nowhere to go on to, they come back down.
- Somebody who was out of sight in there comes out from a back room, or out of a flat and down the stairs (`from`), the
  same person as went in; not while you can see the spot, or stand by it. Kept in for 20 s by your watching the door,
  they've left by some other way, and turn up somewhere else.
- Where the building isn't open they go in and are gone, as in any other town. If it's let go with them in it they stay
  at what they're about, and at the height of its floor (`letGo`), for when it's opened again; their time there up while
  it's still shut, they're gone (inside). Open again, the floor under them is looked for as far as a storey down
  (`Crowd.update`: 4 m indoors, 1.5 m in the street), so whoever was on the stairs and has walked on off the flight
  meanwhile comes down to it, and isn't left walking in the air.
- A long parade's opened part moves along with you (`RealInteriors.moveAlong`): the next part's made while this one
  stays as it is, and they're changed over within a frame, doors, people and all; only what's out of reach by then shuts.
  A shop that's open in both parts is the same shop in both, its furniture and whoever's sitting on it where they were:
  a room's furnished from its number on the floor, so the shops out of reach are cut up as they would be open, and
  only then shut (`shops` in `layout.ts`). A storey keeps the places of up to 80 of its lamps (`BuiltStorey.lamps`:
  where the one real light may hang), enough for every shop of the open part to have its own.

## What a mall would take

Malls, souqs and the other landmarks are built by their own builders (`siteBuilders*.ts`, `kit/lib/malls.ts`), not
from the tiles' outlines, so nothing here opens them yet. The parts carry over: `Mesher` and `items.ts` make shops'
insides from any rectangle, `furnish` fills any `Shape` (an inner outline with its doorways and windows), `Doors`
and `Lift` stand anywhere. What's missing is a plan of each mall: its concourse (a polygon with a void and
escalators), its units along it, and its builder leaving its doors and glass open; then each unit is a shop as
here, opened a few at a time as you walk along (as a long parade of shops is now: `PARADE` in `layout.ts`).

## A diwaniya's room (`gatherings.ts`, `gathered.ts`)

The majlis of a house that keeps a diwaniya (docs/WORLD.md) isn't furnished like another house's: its keeper's
number says which of ten sorts of room it is (Sadu cushions round a hearth, sofas under a chandelier, the young
men's with the big television, the poets' books, a seafaring family's dhows and pearl-diving tools, the falconers',
the musicians', a football club's, the old men's, one hung as a tent), and the house's own luck picks the colours,
the weave, the carpets, the pieces and where they stand. There are seats all round the walls and little tables
between them; `Item.spots` says how high each is, whether it's a cushion on the floor (`low`) and what it's for
(`tag`: a card player's, before the coffee). A room that its little tables
would cut up so that the coffee couldn't be brought round is furnished again without them.
