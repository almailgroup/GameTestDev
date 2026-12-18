# Assets

Every file this game ships that we did not make ourselves, where it came from and its licence.

## Characters and animations

`public/assets/characters/` (`body-female.glb`, `body-male.glb`, `animations.glb`) are built from
two packs by **Quaternius** (<https://quaternius.com>), both released under **CC0 1.0** (public
domain; credit is not required, but we give it):

| Pack | Download (OpenGameArt, CC0) | Used for |
|---|---|---|
| Universal Animation Library [Standard] | <https://opengameart.org/sites/default/files/universal_animation_librarystandard.zip> | walk, jog, sprint, crouch, jump, roll, hits, sitting, driving and other clips, retargeted onto the second pack's skeleton |
| Universal Animation Library 2 [Standard] | <https://opengameart.org/sites/default/files/universal_animation_library_2standard.zip> | the male and female mannequins, the shared skeleton, and its own clips (T-pose, get up, knockback, climb, idles) |

What we changed: the first pack's clips are retargeted onto the second pack's skeleton, unused clips
are left out, and the files are re-packed. The body shapes (heavy, thin, muscular), proportions,
skin tones and clothes are made in code at run time (`src/character/`), not taken from the packs.

### Rebuilding them

1. Download both zips above and unzip them into one folder (the female mannequin is inside the
   second pack).
2. From the repository root, run:

   ```bash
   npm run characters -- /path/to/that/folder
   ```

The tool (`tools/build-characters.mjs`) lists exactly which clips it takes from each pack.

## Rules for new assets

- CC0 first. Anything else needs its licence checked and written here before it is committed.
- Never commit raw files from paid or restricted sources (for example Mixamo downloads), and nothing
  taken from another game or its mods.

## Mixamo clips (`public/assets/characters/mixamo.glb`)

Animations from [Mixamo](https://www.mixamo.com) (Adobe), downloaded by the project owner and
converted with `tools/import-mixamo.mjs` onto the game's skeleton. Mixamo's terms allow using its
animations in games and projects, royalty-free, but not redistributing the raw files on their own.
So only the converted clips, built into the game's own asset file, are committed. The `.fbx`
downloads are git-ignored. Check Adobe's current terms before the game ships.

| Clip | Mixamo animation |
| --- | --- |
| `Standard_Walk_Loop` | Standard Walk |
| `Running_Loop` | Running |
| `Punching_2` | Punching (the jab) |
| `Cross_Punch` | Cross Punch |
| `Hook_Punch` | Hook Punch |
| `Hit_To_Body` | Hit To Body |
| `Receive_Punch_To_The_Face` | Receive Punch To The Face |
| `Stand_Up` | Stand Up (from lying on the back) |
| `Standing_Up` | Standing Up (from lying face down) |
| `Jumping` | Jumping (down off a ledge; cut into `Drop_Air` and `Drop_Land` in the game) |

## Unreal mannequin (`public/assets/characters/body-mannequin.glb`)

The orange **UEFN Mannequin** from the same Game Animation Sample: its mesh (`UEFN_Mannequin.fbx`,
export step `meshes`) and texture (`T_UEFN_Mannequin_D` and `_N`, step `look`, shrunk to 1024 px
JPEG by `tools/unreal/shrink-look.ps1`), moved onto the game's skeleton by
`tools/build-mannequin.mjs` (`npm run mannequin`). It's the player's default body. The same licence
question as the clips below applies.

## Unreal Game Animation Sample clips (`public/assets/characters/ue/`)

Motion-capture animations from Epic Games' **Game Animation Sample** (Fab), exported from the
project owner's copy with `tools/unreal/export_gasp.py` and moved onto the game's skeleton with
`tools/import-ue.mjs`. Which clips go in which file is in `tools/unreal/groups.json`
(`locomotion`, `crouch`, `jump`, `traversal`). Only the converted clips are committed; the
Unreal project and its raw export (`unreal-sample/`) are git-ignored.

**Licence: to check before the game ships.** Fab content made by Epic comes under the Unreal Engine
EULA / Fab licence, which is written for use in Unreal Engine projects. Whether these clips may be
used in a game made with another engine, and published in a public repository and website as they
are now, isn't settled. Check the licence shown on the sample's Fab page (or ask Epic) before the
game ships, and before making the repository or site more widely known.



`public/assets/props/flag-kuwait.png` is the flag of Kuwait, taken from the texture in the
`Flag.fbx` model supplied for this project (made in Blender) and turned upright. The model's
cloth and wind simulation doesn't export to FBX, so the flag waves with the game's own cloth
physics (`src/playground/world/flag.ts`) instead. The `.fbx` itself isn't committed.
