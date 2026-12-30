# Sound recordings: credits

The game's sounds are cut from field recordings on [Freesound](https://freesound.org), each released
under **CC0 1.0** (<https://creativecommons.org/publicdomain/zero/1.0/>): no attribution is required,
but here is where each comes from. What else is heard (the wind's whistle over the dunes, the air
rushing past at speed, an electric car's and a hybrid's motors, a supercharger's whine, a turbo's rush,
a camera's shutter) is synthesised in `src/engine/audio`.

Which car in the game is played by which engine is in `src/engine/audio/engines.ts`. Few of the cars
themselves have been recorded under CC0: most are played by another car's engine, one with as many cylinders.

| File (`.ogg`, `.m4a`) | What it is | From |
|---|---|---|
| `engine-muscle` | American V8s: the Dodge's idle, lower revs and starter; the hot rod's over 4000 rpm | "Dodge Challenger SRT" (<https://freesound.org/s/760645/>) by JorisDJN; "mustang 3.wav" (<https://freesound.org/s/205508/>) by VacekH (a Ford Mustang GT500); "DynomometerPulls-1700HP-DR0000_0073-cutNamplified.mp3" (<https://freesound.org/s/213665/>) by Ears68 (a tuned hot rod on a dynamometer) |
| `engine-truck` | a big, lazy V8 | "Chevrolet Caprice (motor at different speeds & driving away)" (<https://freesound.org/s/391671/>) by romanholtwick (idle and lower revs); "mustang 5.wav" (<https://freesound.org/s/205506/>) by VacekH (a Ford Mustang GT500); "mustang 3.wav" (<https://freesound.org/s/205508/>) by VacekH (the same); "DynomometerPulls-1700HP-DR0000_0073-cutNamplified.mp3" (<https://freesound.org/s/213665/>) by Ears68 (a tuned hot rod: over 4000 rpm); "Dodge Challenger SRT" (<https://freesound.org/s/760645/>) by JorisDJN (one of its loops off the throttle); "Cadillac Escalade Engine (mp3)" (<https://freesound.org/s/337809/>) by Walking.With.Microphones (starter) |
| `engine-jaguar` | European V8s | "Jaguar XK revs.aif" (<https://freesound.org/s/113204/>) by victormalloy; "2004 Mustang Cobra SVT Staring" (<https://freesound.org/s/186556/>) by mainswor (one loop); "Car Engine: Maserati GranTurismo Switch to Sport Mode and Launch" (<https://freesound.org/s/585215/>) by myeclecticself (over 4000 rpm); "Ford GT Engine.wav" (<https://freesound.org/s/399159/>) by goochiano (starter) |
| `engine-maserati` | a high-revving V8 | "Car Engine: Maserati GranTurismo Switch to Sport Mode and Launch" (<https://freesound.org/s/585215/>) by myeclecticself; "Car Engine: Maserati GranTurismo Drive By 2" (<https://freesound.org/s/585214/>) by myeclecticself; "Maserati short.aif" (<https://freesound.org/s/113212/>) by victormalloy; "Ford GT Engine.wav" (<https://freesound.org/s/399159/>) by goochiano (starter) |
| `engine-v6` | V6s with no turbo (over 3500 rpm from a six-cylinder Toyota, its edge taken off) | "Jeep Wrangler Engine Start up and turn off" (<https://freesound.org/s/822957/>) by IceburgMO (idle); "Inline Six.wav" (<https://freesound.org/s/466715/>) by dudebrobrodude (a Jeep with a straight six: one loop); "Mustang Ehxaust.aif" (<https://freesound.org/s/113213/>) by victormalloy (a V6 Mustang); "Import car revs on Chassis Dyno with Turbo.wav" (<https://freesound.org/s/496171/>) by editboy23 (a Toyota Supra: over 3500 rpm); "BMW 320 1988..wav" (<https://freesound.org/s/173005/>) by ninebilly (one loop off the throttle); "Ford Edge Start" (<https://freesound.org/s/186554/>) by mainswor (starter) |
| `engine-cayenne` | a turbocharged V6 (over 3500 rpm from the same Toyota) | "Porsche Cayenne Idling" (<https://freesound.org/s/840317/>) by Robo9418; "2019 Porsche Cayenne Slowly Revving" (<https://freesound.org/s/840305/>) by Robo9418; "Porsche Cayenne Slowly Revving" (<https://freesound.org/s/840333/>) by Robo9418; "2019 Porsche Cayenne Revving" (<https://freesound.org/s/840306/>) by Robo9418; "Import car revs on Chassis Dyno with Turbo.wav" (<https://freesound.org/s/496171/>) by editboy23 (over 3500 rpm); "BMW 320 1988..wav" (<https://freesound.org/s/173005/>) by ninebilly (one loop off the throttle); "Ford Explorer/Police Interceptor Utility Startup" (<https://freesound.org/s/867093/>) by areniporgen (starter) |
| `engine-straight6` | straight sixes | "BMW 320 1988..wav" (<https://freesound.org/s/173005/>) by ninebilly; "Inline Six.wav" (<https://freesound.org/s/466715/>) by dudebrobrodude (a Jeep: one loop); "Import car revs on Chassis Dyno with Turbo.wav" (<https://freesound.org/s/496171/>) by editboy23 (a turbocharged Toyota Supra: over 3500 rpm) |
| `engine-four` | fours with no turbo | "2018 Nissa Rogue Idle.wav" (<https://freesound.org/s/609825/>) by itinerantmonk108 (idle); "Car Engine Start Up And Driving" (<https://freesound.org/s/135505/>) by Syphon64 (a Rover 620Si); "DynoJet Scion FR-S" (<https://freesound.org/s/183654/>) by dezoris (a flat four: over 2500 rpm); "08 Hyundai Sonata Motor.mp3" (<https://freesound.org/s/432636/>) by DigPro120 (off the throttle); "Car Engine Contact Recording-Mini Cooper S 2019_Gear Shift.wav" (<https://freesound.org/s/669623/>) by TheLittleCrow (one loop off the throttle); "Altima startup 1" (<https://freesound.org/s/760690/>) by imaniv (starter) |
| `engine-mini` | a turbocharged four | "Car Engine Contact Recording-Mini Cooper S 2019_Gear Shift.wav" (<https://freesound.org/s/669623/>) by TheLittleCrow; "toyota camry startup better.wav" (<https://freesound.org/s/322552/>) by vacuumfan7072 (starter) |
| `engine-twelve` | a V12 (over 1500 rpm made from a BMW with, by its sound, ten cylinders: only its firing kept) | "Auston Martin Rapide Start Engine, Engine Revs & Stut Off.wav" (<https://freesound.org/s/320096/>) by Paul368 (idle and starter); "Bmw E60" (<https://freesound.org/s/718130/>) by C-R-I-X-U-S |
| `engine-diesel` | diesels | "bus coach ext diesel truck engine idle throaty.flac" (<https://freesound.org/s/453415/>) by kyles (idle); "3008gtrevving.wav" (<https://freesound.org/s/865222/>) by Mihacappy (a Peugeot 3008) |
| `parts` | doors, by the size of the car | "open and close door from outside RAM 1500" (<https://freesound.org/s/537844/>) by PostProdDog; "Car Volvo-XC40 ext door open close" (<https://freesound.org/s/827291/>) by DangerLaef; "Autotür/ Car door" (<https://freesound.org/s/631839/>) by Musik-Fan; "car door close.wav" (<https://freesound.org/s/208695/>) by monotraum |
| `parts` | an indicator's relay, a car's and a pickup's | "Car Turn Signal Blinker Left and Right.wav" (<https://freesound.org/s/195994/>) by ProductionNow; "Hazard Lights - 2012 Toyota Tacoma.wav" (<https://freesound.org/s/490543/>) by alaskajf |
| `parts` | two horns | "2013 Dodge Charger Car Horn .wav" (<https://freesound.org/s/331542/>) by jmpeeples; "CAR HORN_EU2.wav" (<https://freesound.org/s/563898/>) by ebuzer |
| `parts` | a turbo's sigh, pops in an exhaust | "Turbo Spooling and Blow Off.WAV" (<https://freesound.org/s/659544/>) by EwanPenman11; "S41-25 Car backfires; reverberant.wav" (<https://freesound.org/s/675723/>) by craigsmith |
| `car` | tyres on tarmac (its spectrum only), on gravel, squealing; three horns; a door opening and shutting; a starter; three crashes | "INTERIOR_HIGHWAY_SUV.WAV" (<https://freesound.org/s/403667/>) by peqdavid5; "car driving along gravel road cu blyth 21 6 12.flac" (<https://freesound.org/s/577501/>) by TRP; "AE0090 Volvo 740 GLE handbrake turn 01.flac by audible-edg" (<https://freesound.org/s/76804/>) by audible-edge; "S63 AMG Horn Honking" (<https://freesound.org/s/505322/>) by marcelweiss; "Car Horn" (<https://freesound.org/s/517673/>) by danlucaz; "boedie_alfa_romeo_MiTo_honking_car_horn.wav" (<https://freesound.org/s/457425/>) by boedie; "Car Door open and close 3.wav" (<https://freesound.org/s/556690/>) by NachtmahrTV; "Car_Door_Closing_Dull_04" (<https://freesound.org/s/778421/>) by BlondPanda; "SFX_Car_Engine_Outside_Start.wav" (<https://freesound.org/s/401558/>) by GiocoSound; "Car Crash (with Glass)" (<https://freesound.org/s/592388/>) by magnuswaker; "Car Crash" (<https://freesound.org/s/237375/>) by squareal; "Collision" (<https://freesound.org/s/332058/>) by qubodup |
| `steps` | footsteps on paving and on sand | "Footsteps on concrete" (<https://freesound.org/s/459964/>) by florianreichelt; "Footsteps_Mountain_Boots_Wet_Sand_Sequence_Mono.wav by Nox" (<https://freesound.org/s/564893/>) by Nox_Sound |
| `water` | a splash, strokes, under water | "Water Splash" (<https://freesound.org/s/434978/>) by felix.blume; "POOL SWIMMING R-L" (<https://freesound.org/s/530158/>) by tbsounddesigns; "Underwater Ambience" (<https://freesound.org/s/504641/>) by Fission9 |
| `city` | a busy street by day | "traffic medium Middle East busy street near market throaty" (<https://freesound.org/s/407334/>) by kyles |
| `night` | people talking in a street (where there's a crowd) | "Late Night Street Ambience Conversations and City Atmosphe" (<https://freesound.org/s/823212/>) by sounds_from_palestine |
| `waves` | the sea at the shore | "Calm ocean waves" (<https://freesound.org/s/578524/>) by SamsterBirdies |
| `gulls` | gulls | "Harbour_Seagulls_Day_2.WAV" (<https://freesound.org/s/328807/>) by ivolipa |
| `birds` | birds at dawn | "200530 Late spring, lapping water, evening urban birdsong," (<https://freesound.org/s/567909/>) by TRP |
| `crickets` | crickets at night | "Slight cricket singing with silent breeze recorded at nigh" (<https://freesound.org/s/651241/>) by felix.blume |
| `wind` | desert wind | "Wind blowing into some cactus spine, on the top of the mou" (<https://freesound.org/s/156414/>) by felix.blume |
| `highway` | a highway a way off | "R20-09-Distant Highway.wav" (<https://freesound.org/s/479563/>) by craigsmith |
| `generator` | a small diesel generator | "Small Diesel Generator" (<https://freesound.org/s/516759/>) by jameswrowles |
| `souq-chatter` | Souq Waqif market, Doha | "SouqWaqif.wav" (<https://freesound.org/people/polymorpheva/sounds/666714/>) by polymorpheva |
| `grill-sizzle` | steaks on a grill | "Sizzling Steaks on a Gas Grill" (<https://freesound.org/people/Urkki69/sounds/587177/>) by Urkki69 |
| `fire-crackle` | a fire | "Fire Crackling 01.wav" (<https://freesound.org/people/kingsrow/sounds/181563/>) by kingsrow |
| `rain` | steady rain | "Steady Rainstorm" (<https://freesound.org/s/321885/>) by Talitha5 |
| `rain` | rain on a roof | "Rain on roofs" (<https://freesound.org/s/669487/>) by xkeril |
| `plane` | a jet taxiing | "R02-39-Airplane Taxi In.wav" (<https://freesound.org/s/479506/>) by craigsmith |
| `plane` | a jet with its power on | "Boeing 727-223(F). Flyby" (<https://freesound.org/s/828887/>) by MarioV360 |
| `jet` | a fighter's engine idling (its whine) | "F16 fighter jet start up.aif" (<https://freesound.org/s/322178/>) by ikbenraar (a Belgian F-16) |
| `jet` | a fighter with its power on | "Afterburner sound.wav" (<https://freesound.org/s/104883/>) by StoneyJ (an F-4 Phantom taking off) |
| `jet` | an afterburner: its body, its crackle, and it lighting | "F-15 Launch.flac" (<https://freesound.org/s/187708/>) by qubodup (from a video by a US government agency); "Eurofighter at Dunsfold 2009.wav" (<https://freesound.org/s/78559/>) by tc@guildburys; "Afterburner" (<https://freesound.org/s/413312/>) by TiesWijnen |
| `jet` | a sonic boom (a rocket's coming home; played faster, as a smaller thing's is) | "Sonic boom from Falcon 9 rocket landing" (<https://freesound.org/s/668561/>) by g0ggs |
| `bomber` | a B-52: its whine as it comes, its roar as it goes | "G11-24_B-52 Jet Fly By.wav" (<https://freesound.org/s/437930/>) by craigsmith |
| `cockpit` | a jet from inside | "G10-07-Constant Jet Noise - Interior.wav" (<https://freesound.org/s/437922/>) by craigsmith |
| `thunder` | thunder close by | "Thunderclap" (<https://freesound.org/s/534023/>) by Fission9 |
| `rocket-launch` | a rocket leaving (over the Patriots' and the HIMARS' own noise) | "Rocket Launch.flac" (<https://freesound.org/s/182794/>) by qubodup |
| `rocket-motor` | a large rocket motor burning | "Large Rocket Engine" (<https://freesound.org/s/237974/>) by Zovex |
| `blast` | an explosion | "Real explosions Real gunshots.wav" (<https://freesound.org/s/262436/>) by The_Sound_Side |
| `thunder` | thunder further off | "210828 Thunder, two big claps" (<https://freesound.org/s/585151/>) by TRP |

Modified: taken from Freesound's 128 kbps preview of each, mixed to mono, filtered, levelled, cut and
closed into loops by `tools/audio/build.py` (which says from where in each recording; an engine's pitch is
straightened too, so each loop is at one number of revs), and encoded as Opus in Ogg and AAC in MP4
(for Safari). The souq, the grill and the fire were looped by hand (ffmpeg `loudnorm=I=-20:TP=-2`, the cut's tail blended
over its head), in seconds from each recording's start (start, length, crossfade): souq 21.5, 16.5,
1.5; grill 2.0, 14, 1.0; fire 1.0, 23, 1.0.

## The radio's music

All CC0 1.0 (public domain), from OpenGameArt. Each cut to 2:48 at most, levelled to −18 LUFS and
encoded as MP3 at 80 kbps; fetched only when a station playing it is on.

| File | Piece | By |
|---|---|---|
| `radio-barque.mp3` | "Barque sur le lac" (<https://opengameart.org/content/barque-sur-le-lac>) | Komiku |
| `radio-chill.mp3` | "Chill lofi inspired" (<https://opengameart.org/content/chill-lofi-inspired>) | omfgdude |
| `radio-cider.mp3` | "Apple Cider" (<https://opengameart.org/content/apple-cider>) | Zane Little Music |
| `radio-darbuka.mp3` | "Darbuka Delight" (<https://opengameart.org/content/darbuka-delight>) | Adiutorium |
| `radio-desert.mp3` | "Un désert" (<https://opengameart.org/content/un-d%C3%A9sert>) | Komiku |
| `radio-fire.mp3` | "A Small Fire Will Do (Calming Loop)" (<https://opengameart.org/content/a-small-fire-will-do-calming-loop>) | Trex0n |
| `radio-lights.mp3` | "Lights at Night" (<https://opengameart.org/content/lights-at-night>) | Tsorthan Grove |
| `radio-lofi.mp3` | "Lofi again" (<https://opengameart.org/content/lofi-again>) | omfgdude |
| `radio-loop.mp3` | "Desert Loop (Lo-Fi Remaster)" (<https://opengameart.org/content/desert-loop-lo-fi-remaster>) | iamoneabe |
| `radio-plains.mp3` | "Caught in the Desert Plains" (<https://opengameart.org/content/caught-in-the-desert-plains>) | Tozan |
