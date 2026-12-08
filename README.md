# Game Save Viewer

View and edit game saves in the browser (an extension for Chrome / Firefox). Everything runs locally; files are never sent anywhere.

Saves are parsed by the **gsr (Game Save Reader)** library, the `@gsrjs/*` packages (one package per game), a separate repository `C:\OSPanel6\home\npm\gsr` (since 28.11.2026; npm and JSR publishing lives there). The format notes below describe what the extension shows; the code and the build of the built-in data packs (`tools/*-pack`) are in gsr.

## Screenshots

| | |
|---|---|
| ![Choosing a game](docs/screenshots/start.png) **Start screen** — pick a game or just drop a save onto the window. | ![Welcome and accessibility](docs/screenshots/welcome-accessibility.png) **First run** — accessibility settings come first, then a tour of the window. |
| ![Tour](docs/screenshots/tour.png) **Window tour** — each part of the window is highlighted and explained (→ / ← / Esc). | ![High contrast](docs/screenshots/accessibility-high-contrast.png) **Accessibility** — larger text, high contrast, readable font, visible focus ring. |
| ![Fallout: New Vegas overview](docs/screenshots/fnv-overview.png) **Fallout: New Vegas — overview**: screenshot from the save, summary, statistics. | ![Fallout: New Vegas character](docs/screenshots/fnv-character.png) **Character**: S.P.E.C.I.A.L., limbs, skills, perks, inventory. |
| ![Fallout: New Vegas quests](docs/screenshots/fnv-quests.png) **Quests** with objectives and the blueprint tree. | ![Mojave map](docs/screenshots/fnv-map.png) **Mojave map**: discovered locations, quest targets, the player. |
| ![Editor](docs/screenshots/fnv-editor.png) **Editor**: changes are written to a copy of the save and verified by reading it back. | ![S.T.A.L.K.E.R. map](docs/screenshots/stalker-soc-map.png) **S.T.A.L.K.E.R.: Shadow of Chernobyl** — the Zone and a level with people, mutants, artefacts, stashes. |
| ![Doom II map](docs/screenshots/doom-map.png) **Doom II** — the automap from the save: seen lines, monsters, items, keys, exits. | ![Quake map](docs/screenshots/quake-map.png) **Quake** — level plan with floors, monsters, items, doors and exits. |
| ![Doom 3 RoE map](docs/screenshots/doom3-roe-map.png) **Doom 3: Resurrection of Evil** — level plan with monsters, items and places. | |

The screenshots are made by `tools/screenshots.mjs` (English interface, test saves; see the comment at the top of the script).

## Accessibility (0.36)

- **⚙ Accessibility** (on the start screen and in the top bar): text size 100–175 %, high contrast, readable font, reduce motion, visible focus ring. Changes apply immediately and are kept in the browser (`localStorage`); the defaults follow the system settings (`prefers-reduced-motion`, `prefers-contrast`, `forced-colors`).
- **First run**: after the extension is installed it opens the viewer with a welcome — the accessibility settings first, then "Window tour" or "Skip the tour".
- **Window tour** (the **?** button): the game list, search, the current game, "Open save", sections, the map, the editor, the file and game-files panels, the string encoding. Keys: → / Enter — next, ← — back, Esc — exit; focus stays inside the tour card; parts that are hidden are skipped.
- The dialog also lists the keyboard shortcuts; the dialog and the tour card are labelled dialogs for screen readers.

## Languages (0.37)

- The interface is available in all 54 Chrome Web Store languages: ar, am, bg, bn, ca, cs, da, de, el, en, en_GB, en_US, es, es_419, et, fa, fi, fil, fr, gu, he, hi, hr, hu, id, it, ja, kn, ko, lt, lv, ml, mr, ms, nl, no, pl, pt_BR, pt_PT, ro, ru, sk, sl, sr, sv, sw, ta, te, th, tr, uk, vi, zh_CN, zh_TW. The language follows the browser (with `pt` → Brazilian, `es-MX` and other Latin-American regions → `es_419`, `zh-Hant`/TW/HK → Traditional Chinese, `en-GB`/AU/IE… → British English) and can be changed in the language list on the start screen and in the top bar.
- Arabic, Persian and Hebrew switch the page to right-to-left.
- Russian and English live in `apps/extension/src/viewer/i18n.ts`; the other languages are `apps/extension/src/viewer/locales/<code>.json` (`store` — the store card, `game` — edition notes and save locations, `ui` — the interface, `lib` — messages of the `@gsrjs/*` library) and are loaded on demand, one chunk per language. The library itself only knows Russian and English: for the other languages its messages are re-registered with the translation in place of the English text. A library message missing from a translation is shown in English.
- `public/_locales/<code>/messages.json` (store name and description) are generated from the `store` sections: `npm run locales -w apps/extension`. `en` and `ru` are edited by hand.
- **All translations except Russian and English were made by AI and have not been reviewed by native speakers.** Game-specific names (Fallout reputation titles, S.T.A.L.K.E.R. mutants, difficulty levels) may differ from official localizations. Quest texts of the blueprint tree are only in Russian and English.
- Tests check that every dictionary has all interface keys and the same placeholders as English.

## What works now (0.37.0, 8.12.2026)

| Game | Format | Status | Viewing | Editing |
|---|---|---|---|---|
| Fallout: New Vegas | `.fos` | beta, main game | full (see below) | full (see below) |
| Fallout 3 | `.fos` | beta | file structure, data, diagnostics | shared with the New Vegas code, not tested on Fallout 3 saves |
| Skyrim LE | `.ess` v9 | stable | overview, statistics, data | header (name, level, location, date, race, sex, experience), Misc Stats |
| Skyrim SE / AE | `.ess` v12 (LZ4 / zlib) | stable | overview, statistics, data | same as Skyrim LE |
| S.T.A.L.K.E.R.: Shadow of Chernobyl | `.sav` (original and OpenXRay) | beta, second main game | full (see below) | money, rank, reputation, health, items, tasks, info portions, stashes (see below) |
| S.T.A.L.K.E.R.: Clear Sky | `.sav` (original and OpenXRay) | beta | overview, character, tasks, map, statistics, data | money, rank, reputation, health, items |
| S.T.A.L.K.E.R.: Call of Pripyat | `.sav` / `.scop` (OpenXRay) | beta | same as Clear Sky; the player from `.player.ltx`; stashes | same as Clear Sky (for saves with `.player.ltx` — through it); giving stashes |
| Vampire: The Masquerade – Bloodlines | `.sav` (original and Unofficial Patch) | beta | overview, character (attributes, abilities, disciplines), quests, inventory, experience, `G` variables, map entities, **maps of all 108 levels** | stats, experience, humanity, blood, item counts, `G` variables |
| Doom 3, Resurrection of Evil | `.save` + `.txt` | beta | overview, weapons, ammo, items, PDAs, object list, **level map** with the player, monsters, people, items, doors, places and the exit (RoE too) | — |
| DOOM 3: BFG Edition | `GAME-…` folder (`gamedata.save`, `gamedata.strings`, `game.details`) | beta | overview, object list, level map with objects | — |
| Penumbra: Overture, Black Plague, Requiem | `.sav` (HPL1 XML) | beta | overview, inventory, notes, tasks, variables, **level map** (Overture: plans of 25 levels) with objects of every visited map | health, power, items, variables, doors, enemies, pick up / add items |
| Amnesia: The Dark Descent, A Machine for Pigs | `.sav` (HPL2 XML) | beta | overview, inventory, journal, variables, **level map** (37 + 16 level plans) with the current map objects | player values, items, variables, doors, enemies, pick up / add items, quests, notes |
| Quake (id1, Scourge of Armagon, Dissolution of Eternity, Dimension of the Past) | `.sav` (text v5) | beta | overview, equipment, ammo, globals, entities, **level map** (79 level plans) with monsters, items, keys, doors, exits | player, items, skill, runes, position; remove monsters / items, pick up, unlock doors |
| Quake II (base game, The Reckoning, Ground Zero) | save slot: `game.ssv`, `server.ssv`, `<map>.sav` | beta | overview, inventory, help computer, entities, **level map** (72 level plans) with objects of every map in the slot | inventory, health, skill, position; remove monsters / items, pick up |
| The Ultimate Doom, Doom II, Final Doom, NRFTL, Master Levels | `.dsg` (DOS v1.9, Doom Legacy 1.3x) | beta | overview, weapons, ammo, keys, monsters, things, **level map** like the automap (seen lines, monsters, items, keys, key doors, exits) | player, weapons, ammo, keys, skill, position; remove monsters / items, pick up, unlock key doors |

### Fallout: New Vegas

Tested on 38 real saves (all DLC). The counters match the game's own statistics: discovered locations, completed quests, spent skill points. Names, the map and quest texts are built into the extension; there is no need to point to the game folder (the Data folder is only for mods).

Viewing:
- **Overview:** screenshot, summary, progress.
- **Character:** S.P.E.C.I.A.L., skills, perks and traits, inventory, reputation, karma.
- **Quests:**
  - a list with objectives and challenges;
  - a blueprint tree: links between quests and the stage graph of each quest with its sources (stage, dialogue line, script);
  - every quest in the list has a "Show tree" button that opens its graph in the tree right away (the same in Shadow of Chernobyl, Clear Sky and Call of Pripyat).
- **Mojave map:** vector relief (SVG — sharp at any zoom), buildings when zoomed in, locations (discovered / known), quest targets, the player's position.
- **Location maps:** ~460 plans — interiors (split into floors), towns and DLC worlds (Zion, Big MT, Divide, Strip, Freeside…). A plan is built from the game's objects: walls, doors, furniture, containers, terminals. Doors are clickable and lead to the neighbouring location; "Where is the player" opens the plan of the place where the character is now.
- **Chronicle** between saves, **Statistics**, **Data** (changeForms with search and a hex dump), **Diagnostics**.

Editing — after the build the file is read again and every change is verified:
- **Character:** S.P.E.C.I.A.L., skills, karma, experience, reputation (sliders); name (Cyrillic too) and sex; Misc Stats.
- **Items:** counts; adding items to the player and companions, DLC items included (search, several at once).
- **Map:** discovering locations.
- **Quests:**
  - the "completed" mark;
  - playing a quest through by stages with a choice of branch or ending — the stages' result scripts run on the save's data: stages, objectives, variables, other quests, experience, karma, reputation, items;
  - resetting a quest.
- Not carried over (listed in the report): commands that change the world — Enable/Disable of objects, MoveTo, Kill, factions.
- Loading edited saves in the game itself still needs to be confirmed; keep a copy of the original save.

Not yet: hiring and switching companions, the character's appearance, tagged skills (+15).

### S.T.A.L.K.E.R.: Shadow of Chernobyl

Tested on 6 real saves: the original game (object version 118) and OpenXRay (128). Each of the ~103 thousand objects and the game registries are read to the last byte. Names, quest texts, characters, factions, levels and map relief are built in (the game's Russian texts); the game folder is not needed.

- **Overview:** screenshot (the .dds next to the .sav), name, location, money, rank, reputation, tasks, kills, carried weight; people in the Zone by faction.
- **Character:** faction, health, rank with thresholds, reputation; inventory by kind with weight, price, condition and ammo; kill statistics from the PDA; encyclopedia; difficulty, weather (in Clear Sky and Call of Pripyat — the weather state and the emission effect) and script variables on the player — task counters and flags (in the "Editor" numbers and flags are edited in place; the same in Clear Sky and Call of Pripyat).
- **Tasks:**
  - list: all tasks with their objectives and state, the active task, dates; PDA messages; info portions (story marks);
  - blueprint tree (the [`blueprintsjs`](https://www.npmjs.com/package/blueprintsjs) library from npm): an overview of which task leads to which and the graph of each task — who gives it (dialogue with an NPC, a script, level logic), the objectives in order and the info portions that complete them.
- **Map of the Zone** (the same in Clear Sky and Call of Pripyat): a global map with the relief of every level and the player's mark; levels (underground ones included) — vector relief (SVG) from the AI navigation grid: heights as contour lines and shading, outlines of buildings and obstacles, sharp at any zoom; wheel — zoom, drag — pan, buttons "+ / − / whole map / to the player". Multi-storey undergrounds (X-18, X-16, the Sarcophagus, the bunker at the Radar, the hospital in Clear Sky, X8 in Call of Pripyat) are split into floors: the floor is chosen above the map, the player's floor (or the largest one) opens first, markers from other floors are pale. Markers do not grow with zoom: people by faction, the dead (and who was killed by the player), mutants, artefacts, PDA marks (stashes, task targets), level changers; clicking an NPC shows what it is doing now (the active logic scheme: walking a route, at a campfire, in ambush…), its gulag/smart terrain and logic file.
- **Stashes** (on the "Map" tab): all 215 stashes of the stash manager — not given / given, items in place / emptied; boxes on the level map, what a stash gives and what lies in the box now, whose corpses give it out.
- **Editing:** money, rank, reputation, health (sliders); item counts of the player (fewer — extra ones are removed, more — copies are added); adding any item of the game (search, several at once) — a copy of the same item or of an item of the same class with the right model, condition 100 %, full ammo boxes; condition and magazine of weapons and armour; time speed; **tasks** — give, complete, fail, reset, complete / fail / restore a single objective, add or remove an info portion; **stashes** — give one, all on the level or all in the Zone, the way the game does it: items into the box (ammo in boxes), a PDA mark, a flag in the stash manager. Tasks are edited the way the game does it: an info portion gives a task and completes objectives, cancels other info portions (`disable`), a task is completed when all its objectives are; a "what will change" report is shown before the build. Level scripts (spawning, NPC deaths, rewards) do not run. After the build the file is read again and every change is verified. Loading in the game still needs to be confirmed.

### S.T.A.L.K.E.R.: Clear Sky and Call of Pripyat

The shared X-Ray engine — code in `@gsrjs/stalker-soc`, each game with its own built-in data pack (`cs.gsvpack`, `cop.gsvpack`: names, characters, factions, levels, map relief).

- Tested: Clear Sky — 8 saves (original 1.5.10, objects 124, and OpenXRay, 128), Call of Pripyat — 17 OpenXRay saves (objects 128 and 129). All ~368 thousand objects and the registries are read to the last byte (except 4 objects whose section has no class in the configs).
- The game is recognised from the save: the object version and the levels the level changers lead to.
- Objects 129 — an OpenXRay build that does not write into the save what comes from the configs and the spawn (the format was recovered from saves). It keeps the player and the inventory in `<save>.player.ltx` — open it together with the save. Editing the character (money, health, rank, reputation) and the inventory (counts, new items) for such saves writes a new `<save>_edited.player.ltx` next to the save (both files are downloaded; the save itself does not change if nothing in it was edited). The file is written the way the engine writes it — without edits it matches the original byte for byte.
- Call of Pripyat stashes ("Map" tab): 141 stashes from `secrets.ltx` — state from the stash manager, the items in them, place on the map; giving — a flag in the manager and a PDA mark (in the game the items already lie in place).
- Clear Sky stashes ("Map" tab, view only): 301 stashes from `treasure_manager.ltx` — what a stash gives, what lies in the box now, place on the map; a given stash is recognised by the mark on its box. The Clear Sky stash manager writes into the save only flags, in the iteration order of a Lua table and without names; the order is reproduced exactly, but the list of stashes in the saves differs from the configs, so the flags cannot be tied to stashes — an emptied stash cannot be told from one not given, and stashes cannot be given.
- Clear Sky PDA statistics: mutants and people are labelled in Russian ("Blind dog, weak", "Bandit · novice").
- Tasks — from the save's registry (title, description, state, dates) and from `task_manager.ltx` / `tm_*.ltx`: on which info portions a task is completed or failed, who gives it (level logic, a script). Tree: an overview of which task leads to which and the task graph — where it is given, the ways to complete and to fail it.
- Editing Clear Sky and Call of Pripyat tasks is done with info portions, the way the game itself checks them: "Complete" / "Fail" or any variant in the graph adds the needed info portions (to the save's registry or to `.player.ltx`), and the game closes the task on load — with the reward. Variants with script conditions (`=function`) cannot be completed this way.
- Giving Call of Pripyat tasks (0.28): any task from `task_manager.ltx` that is not in the save — the same way the game gives it: an entry in the script task manager (player data) and a game task in the PDA (icon, priority, story/side); the info portions from the task's `on_init` are added, script actions on giving (tips, spawning) are listed in the report — the game will not run them. The game updates the title, description and map mark itself after loading. In Clear Sky tasks are dynamic (another manager) — there is no giving.

### Vampire: The Masquerade – Bloodlines (0.29)

Code — `@gsrjs/vtmb`, built-in pack `vtmb.gsvpack` (75 quests with stage texts, 211 items, the experience table, names of maps and stats; English from `Vampire/pack101.vpk`, Russian from `Unofficial_Patch/vdata`). Build: `tools/vtmb-pack/build.ts <game folder>`.

- Format: `.sav` — a `JSAV` container (symbol table, header with the map and time, then the map files `<map>.HL1/.HL2/.HL3`, zlib-compressed in 512 KB chunks). The state of the current map (`.HL1`) is shown: the symbol table — a Source hash table of 16383 slots, the entity table `ETABLE`, the sections Entities / EventQueue / Physics / AI / Python. Entity fields are datamap blocks by class (`CBaseEntity` → … → `CHL2_Player`); the game does not write fields whose value is 0.
- Character: attributes, abilities and disciplines (`m_iV…Base/Current[ v_… ]`), clan, experience (free points), humanity, blood, health; quests (`m_QuestList`: title and stage number in the order of `quests_*.txt`), experience gained, feats (clan, background); inventory — items owned by the player. Money was not found in the tested saves (a field with zero is not written) — it will show up once present.
- **Maps (0.30)**: a plan of each of the 108 levels (`vtmb-maps.gsvpack`, 0.4 MB) built from the game's BSP (`tools/vtmb-pack/maps.py` — Python + numpy, on a computer with the game): faces with an upward normal are rasterised into a 16–32 unit grid, floors are slices at the peaks of floor area by height (a layer = the topmost floor not above the slice, lower floors dimmed), walls are vertical faces near the slice; the 3D sky is cut off by the entities. The map shows objects from the save (the player, NPCs, animals, items on the ground, doors, computers) with details on click and `trigger_changelevel` transitions (click — open the neighbouring map). The map list is grouped by district: maps from the save or all of them.
- **From the game resources (0.31)**: item descriptions; clan and background with descriptions (`clandoc000.txt`, `histories000.txt`); read e-mail — terminal letters (`vdata/hackterminals`) by the `m_GlobalEmailFlags` flags (the Unofficial Patch has its own letter order, so the original and UP texts are kept separately); on the map, an NPC's dialogue (`m_iDialog`) and stat template. The plans show model footprints (static props from the `prps` lump and `prop_physics`/`prop_dynamic`; sizes — the bbox from the MDL v2531 header, @180/@192) and uneven ground from displacement grids (map pack 0.74 MB).
- Story variables `G.*` — a Python 2 dictionary (pickle protocol 0) in the Python section; read and written byte for byte.
- Editing changes only the `.HL1` of the current map: values in place; a missing field (a stat with zero) is appended to the player's block with the entity table, section offsets and sizes recalculated (the symbol is added to the hash table the same way the game does it); `G` variables — by rewriting the pickle. The other maps are copied without recompression. Tested by reading 7 saves (original and Unofficial Patch); loading in the game still needs to be confirmed.

### Doom 3 / DOOM 3: BFG Edition (0.32)

Code — `@gsrjs/doom3` (≥ 0.1.4), built-in plans `doom3-maps.gsvpack` (0.8 MB, 47 maps: Doom 3, Resurrection of Evil, The Lost Mission), built by `tools/doom3-pack/maps.py` in gsr from the `.bproc` levels of DOOM 3: BFG Edition (Python + numpy, on a computer with the game; the rasteriser is the VTMB one).

- **Map tab**: a list of all maps (the save's map marked ●), floors as height cuts, walls; zoom and pan like the VTMB maps.
- Objects come from the save's object stream: each entity record is found by its spawnArgs dictionary, then `idEntity::Save` is read up to `renderEntity` — the current position, view direction, health and the hidden flag. Layers: monsters (alive / killed / not spawned yet), people, items, doors, places (`info_location`), the level exit with a link to the next map. A click shows the class, name, health and model.
- Checked on 3 real Doom 3 saves (Mars City, Mars City Underground). BFG Edition stores numbers big-endian and strings as offsets into `gamedata.strings`; this path is covered by synthetic tests only — a real BFG save is needed to confirm it.

### Penumbra and Amnesia (0.33)

Code — `@gsrjs/hpl` ≥ 0.1.4, `@gsrjs/penumbra-overture`, `@gsrjs/amnesia-tdd` ≥ 0.1.4. Built-in level plans: `amnesia-tdd-maps.gsvpack` (37 levels incl. Justine), `amnesia-amfp-maps.gsvpack` (16), `penumbra-overture-maps.gsvpack` (25); the geometry is loaded with the gmv loaders (`gmv/tools/hpl-plan.ts`) and rasterised by `gsr/tools/hpl-pack/maps.py`. The data packs carry an item catalog (`.ent` files and their placements on the maps) and, for Amnesia, the notes picked up on the maps.

- **Map tab**: visited maps and every map of the game, floors as height cuts, walls; the player with the view direction, enemies, items, supplies, keys, notes, doors (locked in red), exits with a link to the next map. A click shows the object and its edits.
- **Editing**: unlock / lock doors, disable enemies, pick up an item from the map into the inventory, add items from the catalog (Amnesia stacks potions and oil, tinderboxes and coins go to the player counters, like the game; Penumbra puts a new item into the first free slot), Amnesia quests "completed", missing journal notes; plus the player values, item counts and script variables as before. A structural edit inserts or removes XML nodes; the rest of the file stays byte for byte.
- Checked on real saves: Amnesia TDD (5), A Machine for Pigs (4), Penumbra Overture (4), Black Plague (2), Requiem (1) — all open, the unchanged file is rebuilt byte for byte, door unlocking re-read correctly. Loading an edited save in the game itself is not confirmed yet.
- Penumbra `mfGameTime` is garbage in many saves (5·10¹⁶, −0.000003) and is shown only when plausible. Black Plague and Requiem have no level plans or item catalog (the game is not installed).
- DOOM 3 BFG: the state stream starts with the object count (no build number); checked on a real save — 1896 objects with the player, monsters and items on the plan.

### Doom, Doom II and Doom 3: Resurrection of Evil (0.35)

Code — `@gsrjs/doom` / `@gsrjs/doom2` ≥ 0.1.4, `@gsrjs/doom3` ≥ 0.1.6. Built-in `doom-maps.gsvpack` (1.9 MB, 162 maps): the geometry of DOOM.WAD, DOOM2.WAD, TNT.WAD, PLUTONIA.WAD, NERVE.WAD and the 20 Master Levels WADs, taken by `gsr/tools/doom-maps/maps.py`.

- **Map tab** (new `tabs/doommap.ts`, vector): the map lines as in the game automap — walls, steps, ceiling changes, key doors in their key colour, exits; the lines the player has seen (ML_MAPPED in the save) are bright, the rest dim (can be hidden). The player with the view direction, monsters (killed ones greyed), items, supplies, keys, key doors and exits; a click gives the edits.
- **Editing**: remove a monster or an item, "remove all living monsters", pick an item up (it is put where the player stands — the game picks it up on the first step), unlock a key door (the line becomes the same door without a key), move the player to an item or a teleport destination.
- **Doom Legacy 1.3x saves** (the test saves from pcsavegames are Legacy 1.32, «version 132»): read and edited — health, armor, weapons, backpack, ammo and limits, skill, objects. The format was worked out from those saves (all three parse to the end marker and rebuild byte for byte); moving doors, lifts and floors in a Legacy save are not decoded yet (such a save will not open).
- **Doom 3: Resurrection of Evil**: level objects now load (RoE writes the _D3XP fields in idEntity::Save, like BFG): Phobos Labs Sector 1 — 2014 objects, 53 monsters, 46 items; the RoE level plans were already in the set.
- The DOOM + DOOM II re-release (KEX, `rerelease/`) and the Unity DOOM II use other save formats and are not supported.

### Quake and Quake II (0.34)

Code — `@gsrjs/quake`, `@gsrjs/quake2` ≥ 0.1.4 (the map tab is shared with Penumbra and Amnesia: `doc.extra.quakeMap` has the same shape with Z up). Built-in plans: `quake-maps.gsvpack` (0.9 MB, 79 maps: id1 from the 2021 re-release, hipnotic, rogue, dopa) and `quake2-maps.gsvpack` (0.9 MB, 72 maps: baseq2, xatrix, rogue), built by `gsr/tools/quake-pack/maps.py` straight from the `.pak` files (BSP v29 / BSP2 / IBSP v38, the VTMB rasteriser). Deathmatch maps are left out; maps sharing a name (`start` of id1, hipnotic, rogue, dopa) are told apart by the level title.

- **Map tab**: the player with the view direction, monsters (dead ones greyed), items, supplies, keys, doors (key-locked in red), exits with a link to the target map, teleports. Quake II shows every map of the slot (`<map>.sav`) as a visited map; the current one comes from `server.ssv`.
- **Editing** (from the map or the editor's "Flags & actions"): remove a monster or an item; *pick up* — the item is moved into the player and the game itself applies it on the first frame (ammo limits, keys, messages, triggers); unlock a key door (Quake); "remove all living monsters"; *move the player here* for items and teleport destinations. Quake II keeps these in different slot files: the editor saves every changed file under its own name (`game.ssv`, `<map>.sav`) — put them into the slot folder together; open the whole slot (all files) so the map and the position edit work.
- The editor's checkbox section is now called "Flags & actions" for every game except Fallout (it was always "Quests" with the Fallout warning).
- Checked on real saves: Quake `e4m4` (315 objects), Quake II slot `mine1…mine3, mintro` (4 maps): all read, the unchanged Quake file is rebuilt byte for byte. Loading the edited saves in the games is not confirmed yet. The Quake II 2023 re-release (`rerelease/`) uses another save format and is not supported; Dimension of the Machine (`mg1`, pak 497 MB) has no plans yet.

## Quick start

The save parsing library is the `@gsrjs/*` packages from npm (sources — the gsr repository). To try an unpublished change of the library, install the package from a working copy: `npm i ../gsr/packages/<package>` (after `npm run build` in gsr) or `npm pack`.

```
npm install
npm run check        # types, extension tests, build
npm run dev          # apps/extension/dist/dev-chrome — load as an unpacked extension
```

Ready archives — `apps/extension/dist/gsv-chrome-<version>.zip` and `gsv-firefox-<version>.zip`.

## Documents

- [docs/PLAN.md](docs/PLAN.md) — the development plan: from a viewer to a save versioning platform.
- In the gsr repository: `docs/ARCHITECTURE.md` — packages, the game module interface, the document model, how to add a game; `docs/VERSIONING.md` — storage and versioning.
