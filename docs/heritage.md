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

## Not done yet

- The Ahmadi "roundabouts" are green islands in the oil town's turning circles. Traffic doesn't
  yet drive real roundabouts.
- No boat to ride out to Kubbar: teleport there, then walk, wade and swim round it.
- The Sha'ab and Yacht clubs stand on the city's Gulf Road, which is laid out to fit its rings
  rather than surveyed, so they're at the stretches nearest their real places.
- Festive lighting, highway driving culture and street decals are for later.
