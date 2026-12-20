# Sound recordings: credits

The soundscape's four recordings are cut from field recordings on [Freesound](https://freesound.org),
each released under **CC0 1.0** (<https://creativecommons.org/publicdomain/zero/1.0/>): no attribution
is required, but here is where each comes from. Everything else heard (the wind and its whistle, the
highways' tyre hum, the cars going by, the city's hum, the camps' generators) is synthesised in
`src/engine/audio/Soundscape.ts`.

| File | From | Licence |
|---|---|---|
| `souq-chatter.ogg`, `.m4a` | "SouqWaqif.wav" (<https://freesound.org/people/polymorpheva/sounds/666714/>) by [polymorpheva](https://freesound.org/people/polymorpheva/): Souq Waqif market, Doha, the spice shops, November 2022 | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `grill-sizzle.ogg`, `.m4a` | "Sizzling Steaks on a Gas Grill" (<https://freesound.org/people/Urkki69/sounds/587177/>) by [Urkki69](https://freesound.org/people/Urkki69/) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `waves-seawall.ogg`, `.m4a` | "bubble lapping wave on concrete pier" (<https://freesound.org/people/bruno.auzet/sounds/838025/>) by [bruno.auzet](https://freesound.org/people/bruno.auzet/): Le Conquet, Brittany, 2025 | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `fire-crackle.ogg`, `.m4a` | "Fire Crackling 01.wav" (<https://freesound.org/people/kingsrow/sounds/181563/>) by [kingsrow](https://freesound.org/people/kingsrow/) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |

Modified: taken from Freesound's 128 kbps preview of each, mixed to mono, loudness-normalised
(ffmpeg `loudnorm=I=-20:TP=-2`), cut to a seamless loop (the cut's tail blended over its head with
an equal-power crossfade), and encoded as Opus in Ogg (36 kbps) and AAC in MP4 (48 kbps; for
Safari). The cuts, in seconds from the start of each recording (start, loop length, crossfade):
souq 21.5, 16.5, 1.5; grill 2.0, 14, 1.0; waves 0.5, 29, 2.0; fire 1.0, 23, 1.0.
