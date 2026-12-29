# Fishing

With a rod, anywhere the sea's within a cast: piers, the corniche, beaches, breakwaters, and the deck of your own boat.

| | |
| --- | --- |
| `src/game/fishing/fish.ts` | the eleven kinds: how heavy, how long, where, when, in which months, how hard they pull, what they fetch |
| `src/game/fishing/Tackle.ts` | the line: the cast, the float on the waves, the bite, the pull, pure and tested |
| `src/game/fishing/Rod.ts`, `fishShape.ts`, `Coolbox.ts` | how the rod (it bends by its load), each fish and the box of ice look |
| `src/game/fishing/Angler.ts` | his arms: how the rod's held for each thing done with it |
| `src/game/fishing/Fishing.ts` | all of it together: where it's offered, the buttons, what's felt, heard and said |
| `src/game/fishing/FishStall.ts` | the stalls by the fish markets at Sharq and Fahaheel |
| `src/engine/audio/TackleSound.ts` | its sounds |
| `src/playground/sea/Boats.ts` (`goFish`, `deck`), `Skipper.ts` (`toFish`) | from the helm to the deck and back |

A rod's 7.5 KD at a stall, or a little more from Baitna Supplies on the phone; a boat has one aboard. Stand at the edge facing the
water and "Fish here" comes up. One button does it: held, the rod goes back, the further the longer the cast; let go, it's cast.
In 8 to 25 seconds, fewer at dawn and dusk, something nibbles, then takes the float under. Strike, then wind it in. A small fish
comes however it's wound; a big one has to be let run, or the line parts. There's no meter: how hard it's pulling is in the rod's
bend, the line's colour, the reel, its hum and the controller's.

What's caught is held up, then kept on the ice (the box holds ten) or let go. A stall buys the whole box; what a kilo fetches changes a
little by the day and the kind, and is best towards the weekend. Zubaidi aren't about in June and early July, when the real season's closed.

A new kind is an entry in `FISH` and one in `fishShape.ts`.
