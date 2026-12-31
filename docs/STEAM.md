# Nation 965 on Steam

The program: `desktop/` (Electron), the website's own build in a window; built and tried once on Windows by
`.github/workflows/windows.yml` (started by hand; the program is on the run's page).

The game in it keeps itself up to date (`desktop/update.cjs`): the website's `files.json` says what's new, it's fetched while you
play and there from the next start. The program round it (Electron, `desktop/`) isn't: that takes a new download. On Steam, Steam
updates it all, and this is to be switched off.

## What can't ship as it is

Found in `ASSETS.md` and the `CREDITS.md` files on 31 Dec 2026. Not legal advice. **The owner chose a free game on 31 Dec 2026.**

| What | Licence | A free game | A paid game |
|---|---|---|---|
| 48 car models (`vehicles/`, all but the Cybertruck, the van and the Silverado) | CC BY-NC(-SA) | ask the author (Ddiaz Design): Steam's copy may be locked to an account, which the licence forbids | permission or a bought licence, else replace |
| F-15E, F-16, F/A-18F, A-10, E-767, the weapons if so marked (`military/`) | CC BY-NC-SA | ask the author (bohmerang) | permission, else replace |
| Walking, running, jumping, climbing (`characters/ue/`) and the orange mannequin | Epic's Game Animation Sample; reported as for Unreal Engine only, its own page not read | replace, or Epic's written yes | the same |
| The sea's shader (`src/world/kuwait/water.ts`), rewritten from a Unity package; its pictures and the sand are our own or CC0 since 31 Dec | Unity Asset Store | ask the author, or write our own | the same |
| Airlines' names and liveries, FedEx, DHL; car makers' names | trademarks | make up our own | make up our own |
| YouTube on the car's screen | YouTube's terms | check, or leave out | check, or leave out |

Fine with credit (CC0, CC BY, CC BY-SA, ODbL, OFL): the map, people, trees, props, signs, sounds, B-52, Patriot, HIMARS, rifles, fonts.

Free means no sales, adverts, paid extras or donations for as long as the NonCommercial models are in it.

## Taking the place of Epic's clips

Walking, running, sidestepping and walking backwards, in a hundred manners: **The 100STYLE Dataset** by Ian Mason, motion capture,
CC BY 4.0, "for creative or commercial work please credit" (https://www.ianxmason.com/100style/, read 31 Dec 2026). Starts, stops, turns,
jumping, climbing and sitting are to be found still (it has none), or made in code.
