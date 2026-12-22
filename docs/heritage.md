# Heritage, the outer regions and places to go out

The museums and forts, the southern coast, the islands and the places people go out in the
evening. The pieces are in `src/world/kit/lib/heritage.ts` (each one also opens on its own in
`kit.html?item=heritage.<name>`). Where they go is in `src/world/kuwait/heritage.ts`, and Kubbar's
ground is in `src/world/kuwait/isles.ts`. Every place below has a teleport spot (the map screen,
or the left and right buttons on a pad).

## Where they go

Each real place is put in by its latitude and longitude:

- **In the city's ground** (4 times smaller than life) the projection is
  `tools/kuwait/build_city.py`'s (`cityAt`). The three in the old town are added to the
  landmark marks and settled with them (`landmarkSites.ts`): each goes on the nearest ground
  that's clear of every street, of the sea and of the landmarks already settled. The fish
  market's front faces the sea.
- **In the country** (surveyed 40 times smaller, laid out 10 times larger) the projection is
  `countryAt`. Each one is a `CountrySite`, put down before the towns so they grow round it.
  Inland ones are tried at the real point and then in rings further out, facing their nearest
  road. Waterfront ones are tried along the shore, either way, with the sea side of the lot about
  8 m in from the coast, and further in where the ground at the coast is still under the sea.
  Their ground is made level (`KuwaitMap.pads`). A site goes on flat ground first if it can.
  Where the ground still rises over its lot, it stands on a low bank of sand. The waterfront
  ones stand on a stone quay over the water's edge.
- **Kubbar** is too small for the country's survey grid (one cell there is 71 m), so it has an
  analytic shape (`isles.ts`). This is a sandy mound with a wandering shore on a reef shelf
  150 m out. The map raises its sea floor to the shelf (so the water there is shallow and
  turquoise) and clears the sea walls over it. The island's ground has its own fine physics
  height field and its own mesh.

Coordinates come from OpenStreetMap / Nominatim. Where OSM had no point, the place is
approximated from its district and the descriptions below (the Ahmadi exhibition, the Sha'ab Sea
Club and the Yacht Club).

## The pieces

| Place | Where in the game | What's built | Sources |
|---|---|---|---|
| **Red Fort (Al-Qasr Al-Ahmar)**, Jahra | country, 29.348 N 47.680 E | Red mud-brick walls 4.6 m high with stepped Najdi crenellations and palm-trunk beam ends. A round tower at each corner, studded wooden gate doors standing open, and rooms round courtyards with a well and the little mosque. Palms round it. (Walls about 88 × 63 m in life, built about 1897/1914; the 1920 Battle of Jahra was fought here.) | [Wikipedia: Kuwait Red Fort](https://en.wikipedia.org/wiki/Kuwait_Red_Fort), [Battle of Jahra](https://en.wikipedia.org/wiki/Battle_of_Jahra), [Lonely Planet](https://www.lonelyplanet.com/points-of-interest/red-fort/1035346) |
| **Sadu House** | old town, Gulf Road beside the museum | A white gypsum courtyard house with a carved teak door and wooden grilles. Bands of red, black and white Sadu weaving (triangles, diamonds) run along its face. Inside: a tree in the courtyard, rugs hung up, and a ground loom with weaving on it. | [Wikipedia: Sadu House](https://en.wikipedia.org/wiki/Sadu_House) |
| **Kuwait National Museum** | old town, Gulf Road | Michel Écochard's Brutalist concrete halls round a garden courtyard: Heritage and Archaeology either side, the Planetarium's white dome at the back, and the entrance block. Raised walkways cross the garden, and the dhow *Al-Muhallab* stands on its cradle in the courtyard. | [Wikipedia: Kuwait National Museum](https://en.wikipedia.org/wiki/Kuwait_National_Museum) |
| **Sharq fish market** | old town, on the harbour by Souq Sharq | A hall under three white vaults with stalls tiled white and blue, fish on crushed ice, stacked ice crates and the auctioneer's stand. A pier runs out until the water is deep, with fishing boats and a dhow tied up and crates going ashore. A karak stall stands at its end. | Souq Sharq / Sharq fish market (OSM) |
| **Tareq Rajab Museum**, Jabriya | the city's Jabriya district (its first block's civic lot) | A villa behind a high garden wall with trees growing over it. Carved wooden gate, arched windows, a lantern over the door. | [Lonely Planet](https://www.lonelyplanet.com/points-of-interest/tareq-rajab-museum-of-islamic-art/1607547) |
| **Al-Qurain Martyrs Museum** | country, 29.197 N 48.071 E | The 1980s two-storey villa where the Al-Messilah group held out on 24 February 1991. Beige render pocked with bullet holes, a blown-in corner with the rubble left, scorch marks, the plaque and flag at the gate, and the tank left in the forecourt. | [Lonely Planet](https://www.lonelyplanet.com/points-of-interest/al-qurain-martyrs-museum/451603), [TracesOfWar](https://www.tracesofwar.com/sights/97212/Al-Qurain-Martyrs-Museum.htm) |
| **Al Kout waterfront**, Fahaheel | country, on the shore at 29.080 N 48.142 E | Al Kout Mall built like the fort it's named for (beige crenellated walls, round towers, a glass gateway). Out front: the dancing fountains (lit at night), palms and benches, and the seafront boardwalk with shawarma and karak stands facing the water. | Al Kout Mall (OSM) |
| **Fahaheel fish market and dhow marina** | country, along the shore beside Al Kout | The fish market hall and its pier (out to deep water), with a karak stall and dhows riding at anchor off the pier. The town's own seafront adds more dhows and boats on the sand. | Fahaheel fish market (OSM) |
| **Khiran canals** (Sabah Al-Ahmad Sea City) | country, on the shore near 28.668 N 48.385 E | A main channel and branches cut in from the shore, lined with white two-storey chalets, each with its own dock. Yachts and jet skis are tied up, with a public jet-ski ramp and white-railed quays. The water is drawn at ground level and the quays have rails, so you can't fall in. | Sabah Al-Ahmad Sea City (OSM) |
| **Ahmadi** (oil town) | the country's Ahmadi | Brick KOC company bungalows instead of walled villas: low hedges, lawns, tile roofs and verandas. Trees line its back streets, its turning circles have green islands, and palms line the main road. The **Ahmad Al-Jaber Oil & Gas Exhibition** (KOC, 2015) has sandstone halls either side of a glass atrium, a viewing tower, and a drilling derrick, nodding donkey, wellhead and tank outside. | [Lonely Planet](https://www.lonelyplanet.com/points-of-interest/koc-ahmad-al-jaber-oil-gas-exhibition/1607789), [kocexhibit.com](https://www.kocexhibit.com), [Gulf Construction](https://www.gulfconstructiononline.com/Article/160548/Kuwait_oil_showcase_nears_completion) |
| **Kubbar Island** | country, 29.072 N 48.493 E, out at sea | A low ring of pale sand about 95 m across (375 m in life) with scrub on its crown and the skeletal steel lighthouse. A jetty sticks out on the west side, with pleasure boats at anchor in the turquoise shallows, coral heads under the water and gulls circling. You can walk and wade it. | [Wikipedia: Kubbar Island](https://en.wikipedia.org/wiki/Kubbar_Island) |
| **Jahra Pools Reserve** | country, 29.363 N 47.696 E | Shallow pools on the coastal flats ringed with reeds and mud. Raised wooden boardwalks (walkable) lead to a bird hide, with the visitors' centre at the gate. Static flamingos and herons stand in the shallows and gulls fly over the water. | Jahra Pools Nature Reserve (OSM) |
| **Boulevard Park**, Salmiya | country, 29.332 N 48.074 E | A lake with a promenade round it, family lawns with trees and a playground, the dining village's pavilions round their square, and the shopping hall. | Boulevard Park (OSM) |
| **Murouj** and **Sahara Golf** | country, 29.260 N 48.022 E | Two rows of timber-and-glass restaurants facing each other across a lawn lane under strings of lights, with a fountain and terrace seating. The fairways, bunkers, green and clubhouse are beside it. | Murouj, Sahara Kuwait Golf & Country Club (OSM) |
| **Sea clubs** | Al-Sha'ab Sea Club and the Yacht Club on the city's Gulf Road; Ras Al-Ard Sea Club on the country's Salmiya shore | A white clubhouse with its name over the gate, a pool, palms, shade sails over the beach, a jet-ski slipway and a jetty out over the water with boats moored. | [mapsofworld: yachting in Kuwait](https://www.mapsofworld.com/kuwait/tourism/yachting.html) |
| **Karak stalls** | every few hundred metres along the Gulf Road's beach, at the Sharq and Fahaheel fish markets, on Al Kout's boardwalk, and on the shoulder of the road out to Mutla Ridge (Route 80) | A small bright kiosk with a lit hatch and a neon "Karak" sign, the steel urn, paper cups, and plastic stools and tables out front. On Route 80 there are cars pulled up at it. | |

In real-size Kuwait (the default world) Al Kout, its fish market, the oil and gas exhibition and
Ahmadi's company houses are other models, at their real places and sizes: see
[places.md](places.md#in-real-size-kuwait).

## Two museums in real-size Kuwait

The table above is the old small world's (`?world=small`). In real-size Kuwait, the default, these
two are in `src/world/real/siteMuseums.ts`, at the houses' real places and turned as they stand.

### Al-Qurain Martyrs Museum

On 24 February 1991, two days before Kuwait was freed, nineteen men of the Messilah group held out
in this house for about ten hours against tanks. Twelve of them were killed. The house was kept as it
was left and the place is a memorial, so it's built plainly and nothing is made a game of.

- **Where:** 29.1971 N, 48.0707 E (`qurain`; the tank across the street is `quraintank`). You arrive
  on the paving at the gate, facing the house.
- **What:** three storeys of yellow brick with their corner shot away, floors hanging, blockwork and
  rods bared, holes through the walls; the low range by the gate with a shell hole through it; the
  garden wall with its broken end; on the green before it the memorial, a slab of sandstone on a
  stepped plinth with the verse (Al Imran 169) and a fingerprint, lit from below; the flag; and in its
  own railed court across the street, the T-55.
- **References:** [Atlas Obscura](https://www.atlasobscura.com/places/al-qurain-martyrs-museum),
  [TracesOfWar](https://www.tracesofwar.com/sights/97212/Al-Qurain-Martyrs-Museum.htm),
  [Kuwait Times](https://kuwaittimes.com/article/17334/lifestyle/al-qurain-martyrs-museum-symbol-of-bravery-and-unity/amp)
  and their photographs.
- **Not known:** the sides and back the photographs don't show, and the board with the date by the
  gate, are guesses. No coach was found in any photograph, so there is none; one visitors' guide
  lists a truck and two cars among the exhibits, not where they stand, so they're left out. The rooms
  can't be gone into.

### Tareq Rajab Museum, Jabriya

- **Where:** 29.3170 N, 48.0472 E, on Street 5 (`tareq`). You arrive in the forecourt, facing the door.
- **What:** the white stone entrance built out in front of the villa: five openings under arches,
  bronze lattice in four, the carved Indian door under a pointed arch in the middle, the name over it
  in Arabic and English, lanterns, the flags; and behind it the house, honey-coloured stone under
  green tiles, its tall arched window, its band of lattice and its carved timber oriel. The forecourt is
  paved; a stone garden wall with a lattice top runs round to the side street, old trees over it.
- **References:** [the museum](https://trmkt.org) and [Wikipedia](https://en.wikipedia.org/wiki/Tareq_Rajab_Museum),
  photographs of the entrance; the satellite picture for the roof and the trees.
- **Not known:** the garden wall's pattern and the house's back and sides. The museum's
  rooms, in the basement, can't be gone into here.

## Where people gather

Each piece writes down where people gather (`Hangout`s: the seats at the karak stalls and café
terraces, benches by the fountains and the lake, the lawns, the queues at the hatches, the
boardwalks to stroll on). In the city these join `Metro.hangouts`, which the crowd uses. In the
country they go to `Country.hangouts`. The lamps they light at night join each one's `lamps`
(`NightLights`).

## Cost

All the pieces together come to about 60k triangles, at their nearest level of detail
(`kit.html`): the Red Fort 7.1k, Murouj 7.1k, Boulevard Park 5.9k, Al Kout 5.7k, the Jahra reserve
5.6k, the Khiran canals 4.6k, the fish market 4.0k, the Tareq Rajab Museum 3.2k, the National
Museum 2.2k, the golf 2.2k, the oil exhibition 1.8k, the Qurain museum 1.4k, Sadu House 1.1k, a sea
club 1.0k, a company house 0.56k and a karak stall 0.35k. The small parts (stools, cups, flowers,
coral, birds) are in the far level of detail, which is dropped beyond 150 m, and the middle level
is dropped beyond 420 m. Everything goes into the city's and the country's own kit meshes, so
the pieces add no draw calls of their own.

## Seif Palace's tower: brick or tile

The sources disagree. Wikipedia's page on the palace says its watch tower is "covered in blue tiles", and
some travel guides repeat it. The clear photographs show something else (the one relied on is Wikimedia
Commons' "Plaza Sief", taken in 2024): the shaft and the palace's walls are plain yellow-brown brick, and
the glazed blue-green tile is only the square round each of the clock's four dials, inside a white frame,
with turquoise eight-pointed stars under the golden dome and green tops to the pinnacles. The government's
own description of the palace speaks of smoked yellow bricks and names no tiles. The model follows the
photographs: brick with real courses close up, tile round the dials and under the dome, and the white-framed
panels of zigzag brick beside the great arch.

## Not done yet

- The Ahmadi "roundabouts" are green islands in the oil town's turning circles. Traffic doesn't
  yet drive real roundabouts.
- No boat to ride out to Kubbar: teleport there, then walk, wade and swim round it.
- The Sha'ab and Yacht clubs stand on the city's Gulf Road, which is laid out to fit its rings
  rather than surveyed, so they're at the stretches nearest their real places.
- Festive lighting, highway driving culture and street decals are for later.

# In real-size Kuwait: Failaka, Kubbar and the Jahra pools

What's above is the small world (`?world=small`). The real-size one has these places at their real
positions and sizes, built again from what's there: the satellite picture for where each thing
stands and OpenStreetMap for the outlines (both looked at, neither copied into the game). Builders:
`src/world/real/siteFailaka.ts`, `siteRuins.ts` (the ancient walls) and `siteNature.ts`; the wild ground's plan
(pools, reeds, scrub, tracks, what's dug out for water) in `wildLand.ts`, the harbour's walls and dredging in
`harbour.ts`; the skins they're drawn in, `siteEarth.ts` (field stones, mud plaster, trodden earth: a block of
space we make ourselves, no photographs) and `siteWater.ts` (standing water you see into); animals in `wildlife.ts`, the standing birds in `birds.ts`, boats in
`boats.ts`; tests in `tests/sitenature.test.ts`.

## Failaka: the harbour (`ferry-failaka`)

- **Real:** the ferry comes into a harbour between two rock breakwaters at Az-Zour, to a concrete
  pier some 110 m long with a narrow roofed walk down it; the terminal (OSM way 1064527499) stands
  inside a loop of road at its root, a quay runs along the inside of the northern breakwater. The basin
  has quay walls from there round the pier's root to the shore road's end; a big asphalt yard lies beside
  the terminal, a concrete hardstanding by the shore road.
- **Built:** those, with bollards, tyres, benches under the roof, a launch at the pier's head and
  boats at the quay and the walls; the yards paved, boats laid up on blocks on the hardstanding, a slipway into
  the water at the road's end. The map has the basin's edge as a sandy shore with a shoal up to the pier's sides:
  `harbour.ts` makes it walled, dredges it beside them and keeps the surf outside the breakwaters. You arrive on the terminal's forecourt looking down the pier. The ferry goes
  in and out by the harbour's mouth (`pierOut` in `sites.ts`, `out` in `ferry.ts`), not over the breakwater.
- **Not known:** the colours of the trim and the terminal's front; whether the road's end is a slipway (it runs
  to the water's edge between the two halves of the hardstanding, and the boats must get in somewhere).

## Failaka: the Heritage Village (`failaka-village`)

- **Real:** the walled ground north of the town (OSM way 1064527505): its car park cut into the west
  side, a group of low courtyard buildings, open yards and animal pens to the south, a basin.
  [Lonely Planet](https://www.lonelyplanet.com) has "a petting zoo, a lake, horse riding, camel rides", crafts "in a living
  heritage village"; [UNESCO's tentative list (6800)](https://whc.unesco.org/en/tentativelists/6800/)
  has the mud-brick houses of Al-Zor and Sheikh Abdullah Al-Salim's house, now a museum.
- **Built:** the wall and its gate, four mud-plastered courtyard houses where the real buildings are
  (you can walk in: a court, a colonnade on palm trunks, beam ends, small high grilles, water spouts,
  worn plaster), a lane from the gate between two rows of open-fronted shops to the shaded end of a
  house, yard walls joining the houses round a court with trees, a boat being built in the yard behind, the tree
  belts where the picture has them, the lake (a metre deep: you wade in) with its bank, rushes and
  boats, the paddock with seven camels, the sheep pens, lamps.
- **Not known:** what the walls look like from the ground. The wind towers, the gate's shape, the
  shops along the lane and the boatyard are ours, after Gulf houses in general; from above the real roofs are plain. The satellite
  picture shows the basin drained; it's drawn full, as the guidebook tells it.

## Failaka: the empty houses

- **Real:** the islanders were made to leave in 1990 and most never came back; the houses are still
  standing, empty, many with the marks of the shooting practised on them
  ([Wikipedia](https://en.wikipedia.org/wiki/Failaka_Island)).
- **Built:** the building files stay as they are. As they're read (`forsaken` in `blocks/decode.ts`), the
  houses the map's gaps were filled with there become one or two storeys and `EMPTY`, but for one in
  nine kept up for weekends; `blocks/ruin.ts` draws those as shells: open windows you see through,
  holes from shells, plaster off the blocks, bullet marks, broken parapets and yard walls, rubble, and
  a doorway you can walk in at. Nobody lives or parks there. The map's own mosques, hotel and stores
  are left alone.

## Failaka: Ikaros, Dilmun and Tell Sa'ad (`ikaros`, `dilmun`, `tell-saad`)

- **Real:** the square Hellenistic fort (Tell Sa'id, F5) with towers at its corners and gates north and south, a
  well, rows of rooms, and in it Temple A (7.5 × 11.5 m; two columns between the ends of its walls,
  Ionic capitals on Persian bell-shaped bases) and the smaller Temple B: the Danish digs in Kuml
  (1960) and later reports. West of it the Bronze Age tell F6: the "Palace" (about 20 × 20 m) and a
  tower temple with walls 2.8 m thick, a temple of 11 × 11 m found in 2024 and another under it in
  2025. By the shore Tell Sa'ad (F3), its rest house, and the first four squares dug.
- **Built:** the walls as rough field stones on the lines they have from above (some ninety in the fort, its small
  rooms with them), their tops broken down in steps, their feet in rubble and sand, loose stones about; the temples
  in dressed blocks, a course or two high, with their column stumps; the altars, the well, the spoil banks,
  the walks and boards. You arrive before the temple, or
  at the end of the walk by the Dilmun walls.
- **Not known:** the walls' heights stone by stone; what's shown is knee high in the temples, knee to waist high in
  the rooms, up to the chest at the fort's outer wall and towers. One column stands
  to a couple of metres, as a guess at how much is there.

## Kubbar Island (`kubbar`)

- **Real:** some 380 m across, low, with a broad beach to the north and north-east; a belt of salt bushes round
  a browner middle with sandy tracks; the light on a square lattice tower, a hut under it, a helipad to
  the south-east; a coral shelf along the south-east shore; pleasure boats at anchor off the west. White-cheeked,
  bridled and lesser crested terns nest under the bushes in summer (BirdLife, the EPA).
- **Built:** all of those. The country's height grid has a step 200 m wide there and nothing else, so
  `islandRise` gives the island a smooth low rise (`TerrainGrid.heightAt`). The reef lies under the
  water and shows through it. The light is white, two flashes every ten seconds, as the published lists give it.
  You arrive on the western track facing the tower.
- **Not known:** the tower's exact pattern of bracing and paint; the coral patches off the north and west
  are placed by us. The small tidal pool on the south-western spit isn't there, and the scrub stops
  some 25 m short on the west side, where the next map tile has no ground cover to carry it on.

## The Jahra Pools Reserve (`reserve`, `reserve-south`, `reserve-east`, `reserve-centre`, `reserve-lodge`)

- **Real:** about 2.5 km² of reed bed (*Phragmites*) and shallow pools fed with treated water at the
  head of the bay ([BirdLife](https://datazone.birdlife.org), kuwaitbirds.org), salt flats and scrub round it; sandy
  tracks; two six-sided hides on posts at the water, two long curved cream screens on stony mounds; the
  visitor centre, its gatehouse, an ochre-roofed office, two tunnel sheds.
- **Built:** the pools on their real outlines with muddy, salty edges and islets, the reeds
  (`tools/build-reeds.mjs`; ours) thick to the water, olive with rusty patches as from above,
  tamarisk and salt bushes beyond; the hides (walk in, look out of the slots), the screens, the centre
  with its yard; flamingos, herons, egrets, stilts, coots and ducks. The pair of banked tracks runs down the height
  of the beds with the ditch between them, its branch to the southern pool's hide, and the white salt pan beside.
  The pools' beds are dug out (`dug`, `wildLand.ts`), so you wade among the birds, not over them.
- **The palm forest** that stood there came from the ground cover: the satellite map calls reed beds
  "trees" and "crop", and `flora/plan.ts` plants date palms on both. `wildClass` (`wildLand.ts`) puts the real
  cover in as a tile's cover is read: "marsh", "bush" and "thicket".
- **Not known:** what the hides are made of and how they look from the side. No source has a long
  boardwalk there, so there's only each hide's own railed walkway.

## Cost

Triangles, all levels of detail together: the village 65 k, Kubbar 30 k, the reserve 29 k, its southern pools
26 k and eastern lagoon 23 k, the visitor centre 8 k and offices 3 k, Ikaros 39 k (a small room's wall is
stones, not boxes), Dilmun 14 k, Tell Sa'ad 12 k, the harbour 17 k. Three to seven draws each: the skins
(earth, water) are materials of their own. The earth's block of texture is made once, a slice a frame.
