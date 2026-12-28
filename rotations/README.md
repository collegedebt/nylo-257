# Duo Nylo AI (`p4v7c-ft-s0`) Waves Guide & Playbook

*(Derived from all 10 `p4v7c-ft-s0` showcase recordings [`2:57.6`–`3:19.2`] plus tick-exact breakdowns of four featured runs: `2:57.6`, `3:02.4`, `3:07.2`, and `3:16.8`.)*

---

## Featured Run Guides

| Run | Boss Spawn | Room Clear | Stalls | Exact MILP Ceiling (Gap) | Min Pillar HP | Guide |
|---|---:|---:|---:|---|---:|---|
| **`257`** | **`2:57.6`** (`296t`) | `280t` | `3` (all late) | `296t` (`0` cyc — exact optimal!) | `142` (SW) | [2:57.6 (`296t`) — Routine vs. Textbook Execution](./257_2m57s6_296t.md) |
| **`302`** | **`3:02.4`** (`304t`) | `288t` | `5` (all late) | `296t` (`+2` cyc: `2` W28 holds) | `100` (SE) | [3:02.4 (`304t`) — Triple-BIG Bulwark & W28 Holds](./302_3m02s4_304t.md) |
| **`307`** | **`3:07.2`** (`312t`) | `295t` | `4` (all late) | `304t` (`+2` cyc over `2`-hold MILP) | `73` (NW) | [3:07.2 (`312t`) — Mid-Room Noodles & W23 Bulwark](./307_3m07s2_312t.md) |
| **`316`** | **`3:16.8`** (`328t`) | `311t` | `9` (`1` W12 + `8` late) | `296t` (`+8` cyc: `1` early, `3` holds, `4` end) | `77` (NW) | [3:16.8 (`328t`) — Early Stall, Bad RNG & Recovery](./316_3m16s8_328t.md) |

---

## Key Differences From Human Flash Meta

- **No Tbow or Ice Barrage opener:** Both players enter on the **Lunar spellbook** with an active pre-room Spellbook Swap to Arceuus, and **both roles carry Zorya's Tome** (`3t` standard magic; Ranger also fires `3` Zorya specs = `9` empowered `2t` magic shots, while Mage uses Zorya's Tome purely as its `3t` primary mage weapon).
- **Ranger's kit:** Blowpipe + Zorya's Tome (`3` specs across W2–W14, then locks on Lightbearer to rebuild `60–70%` boss spec) + Black Chinchompas + non-spec Dragon Claws for quick melee scratches. Ranger never spends spec after Wave 14 and never touches Scythe in these 10 runs.
- **Mage's kit:** Zorya's Tome (`3t`) + **Obligator** (`3t` single-target Smash / `5t` 3-tile cardinal line Thrust with `+20%` max hit on bigs) + **3 Dinh's Bulwark specs** (`W14`, `W22–23`, `W25`) + Dragon Darts for `2t` off-style range snipes. Mage wears Amulet of Blood Fury to heal passively off Bulwark splashes (`+2` to `+6 HP` per spec).
- **Zero-cost utility tricks:** Both players fire opt-in `t=0` pre-barrier Death Charge (`10/10` runs), trade **Heal Other** back and forth at `t=2` and `t=12` so Ranger keeps a full `99 HP` buffer while Mage heals off Blood Fury, and Mage hides every mid-room Spellbook Swap (`3t` attack lock) directly inside the `5t` weapon cooldown of Dinh's Bulwark or Obligator Thrust (`0` attack ticks lost!).

---

## Room Coordinate Reference

Use these landmarks for every positional callout in the four run guides:

- **Center Box (sweet spot):** `(3293..3296, 4247..4249)` — within `d <= 5` tiles of **all four pillars**, so Rapid Blowpipe (`5`-tile range) hits every pillar with zero drag ticks, while Zorya's Tome (`9`-tile range) and Chinchompas (`9`-tile range) reach deep into all three lanes.
- **First-Tick Lane Edges:**
  - **West edge:** `(3290, 4248..4249)` — required to first-tick W1/W2/W5/W8/W10/W13 west spawns at `d = 7–9`.
  - **South edge:** `(3295..3296, 4243..4245)` — required to first-tick W1/W4/W7 south spawns (`d = 8–9`) and to line up the W22 Bulwark #2 cleave.
  - **East edge:** `(3300..3301, 4248..4249)` — where Mage clears W1/W3/W4/W6/W7 east spawns and casts Heal Other back onto Ranger at `t=12`.
- **Pillars:** `NW ~(3290, 4252)` | `NE ~(3301, 4252)` | `SW ~(3292, 4243)` | `SE ~(3299, 4243)`.
- **Dinh's Bulwark Splash Square:** Every melee nylo inside Chebyshev distance `d <= 5` from Mage's tile (up to `8` splash targets + `1` primary = `9` hits max). Shifting even 2 tiles East/North can drop West bigs and splits completely out of range!

---

## Universal Bot Playbook (Routine Across All 10 Showcase Runs)

### Pre-Room & Waves 1–3 (`t=0..15`) — Locked Script

- **`t=0` Dual Pre-Room Death Charge (`10/10`):** Both roles trigger opt-in pre-barrier Death Charge (`2` charges each, preserving the pre-room Arceuus swap with `0` stall).
- **`t=1..2` Dual Thralls + Opening Heal Other (`10/10`):** Ranger summons a **Skeleton Thrall** at `t=1` (`3292,4252`) and casts **Heal Other** on Mage at `t=2` (`Mage 69/70 -> 99 HP`, `Ranger -> 69/70 HP`). Mage summons a **Ghost Thrall** at `t=2` (`3293,4248`) and sprints south to `(3296,4243)` to first-tick Tome the `W1 S` small mage at `t=5` (`d=9`).
- **Long-Range Chin Opener (`10/10`):** Ranger throws single-target Black Chinchompas at `W1 W` (`t=6` from `3290,4248`, `d=7`) and `W2 E` (`t=13–14` from `3295..3296,4248..4249`, `d=9`) purely for Chins' long range while moving across the room, tagging crabs before they reach Blowpipe range.
- **Zorya Spec #1 (`10/10` at exact `t=9`):** Ranger opens W2 with **Zorya's Tome SPEC** on `W2 W` small mage (`100% -> 50%`, instantly rebounding to `80%` from pre-room Death Charge procs by `t=12..14`) and banks **3 empowered `2t` magic shots** for Waves 5–11.
- **Return Heal Other (`9/10` at `t=12`):** Mage runs to the east edge `(3301,4249)`, casts **Heal Other** back onto Ranger (`Ranger -> 99 HP`, `Mage -> 69/70 HP`) on the exact same tick it Tomes `W3 E` small mage (`d=9`), then Obligator Smashes `W1 E` small melee at `t=15` (`8/10`).
- **Why swap HP both ways?** Neither Heal Other costs attack ticks or hurt penalty. Ranger has no passive healing and gets a full `99 HP` safety net against late aggro/pop damage, while Mage recovers back to `77–80 HP` for free from Blood Fury procs on its three Dinh's Bulwark specs.

### Waves 4–9 (`t=16..67`) — Lane Discipline & Early Tempo

- **Ranger:** Opens W4 with a non-spec **Claws** scratch on `W2 S` small melee aggro (`10/10`), then sweeps `W3 S`, `W4 W`, and `W5 W BIG` (`10/10` each) with Rapid Blowpipe from the west-center edge `(3290..3294, 4245..4248)`. On W6–W9, Ranger always prioritizes `W6 S`, `W7 S BIG`, `W8 E`, and `W9 W BIG` (`9–10/10`) while weaving empowered `2t` Tomes onto `W8 W BIG` (`9/10`) and mage splits. Depending on early splits, Ranger either drops **Zorya Spec #2** on W8–W9 (`5/10`, like `257` & `307`) to enter W10 already reloaded, or holds `100%` spec into W11 (`5/10`, like `302` & `316`).
- **Mage:** Handles `W4 S BIG` mage (`10/10`), `W5 E` small mage (`10/10`), `W4 E` small melee (`9/10`), solos `W6 E BIG` melee with `3t` Obligator Smash (`10/10`), and clears `W7 E` (`8/10`) and `W8 S` (`9/10`) melees. Both players routinely let **`W3 W` small melee expire naturally at `t=64`** (`8/10` runs) rather than dragging NW for a single harmless crab.

### Waves 10–16 (`t=68..119`) — Triple-Chin, Zorya Burst & W14 Dinh's #1

- **Wave 10 Triple-Chin Sweep (`8/10` exact W -> E -> S):** Ranger fires three consecutive `3t` Chins from the center box (`t=69` W pair -> `t=72` E big+small -> `t=75` S pair), hitting `2x` splash on every lane.
- **Wave 11–14 Zorya `2t` Machine Gun:** Ranger finishes **Zorya Spec #2** (if held) and fires its final **Zorya Spec #3** on W12–W14 (`10/10`, draining to `0–10%` spec), shredding the all-mage Wave 11 and W13–14 mages at `2t` speed before locking on Lightbearer for the rest of the room to regenerate `60–70%` boss spec.
- **Holding W12 Melees for W14 Dinh's Bulwark #1 (`10/10` on `W13 E BIG`):** Instead of chasing the five Wave 12 melees around the pillars, Mage clears W11 mages and lets the W12 melees walk inward. The moment **`W13 E BIG` melee aggro** reaches Center (`t=104–105` nominal), Mage stands at **`(3295..3296, 4248)`** and drops **Dinh's Bulwark #1** (`100% -> 50%`), deleting `6–7` melees in one swing (including `W13 E BIG`, and even `W12 S BIG` if left untouched!).
- **Free SBS-Glide #1 (`10/10` at `t+1` after Bulwark #1):** One tick after Bulwark #1 (`t=105–106`), Mage casts **Spellbook Swap (Arceuus)**. Because Bulwark has a `5t` weapon cooldown, the `3t` SBS attack lock is completely buried inside the cooldown (`0` attack ticks lost). At `t+5`, Mage casts **Death Charge #1** on the exact tick its weapon unlocks, swaps to Lightbearer, rebounds `50% -> 80%` off two melee kills, and hits **`100%` spec** right on time for W20–W22!

### Waves 17–21 (`t=120..175`) — Navigating the 12-Cap Big Marathon

Four consecutive all-big waves (`W17`–`W20`, `12` bigs total) spawn while the room cap is still **`12`**. The bot solves this cleanly with three habits:

1. **Deliberate Natural Pops on `W17` Big Mages:** Rather than popping every W17 big and flooding the tight `12`-cap room with extra splits (`+1` net crab per big killed!), the duo routinely **ignores `W17 W BIG` (`9/10` runs) and `W17 S BIG` (`7/10` runs)** so both expire at `t=175` (age `55`) — *after* Wave 21 (`t=168`) has raised the cap from `12 -> 24`!
2. **Center-Box Anchor & Style-Flash Snipes:** Ranger holds `(3295..3299, 4247..4249)` mowing down W16 smalls as they flash range (`9–10/10`), clearing W18 big ranges, and **first-tick sniping `W20 E BIG` when it flashes melee -> range (`10/10`)**. Mage clears W19 big mages, Obligator-Smashes `W20 W BIG` (`10/10`) and **`W20 S BIG` after it flashes mage -> melee (`9/10`)**, and swaps back to Ultor Ring once spec hits `100%`.
3. **Wave 21 East Chin (`10/10`):** As soon as Wave 21 doubles the cap to `24`, Ranger throws a `2x` splash Chin onto the `W21 E` range pair (`t=170–177`) while both players clear leftover W18–W20 splits ahead of Bulwark #2.

### Waves 22–26 (`t=176..215`) — The Double-Bulwark Core

Mage spends all three room specs on **Dinh's Bulwark** (`10/10` runs) — never Claws, never Zorya spec. Waves 22–25 are where the fastest runs separate from the slower ones:

| Run | Bulwark #1 (W14) | Bulwark #2 (W22–23) | Bulwark #3 (W25) |
|---|---|---|---|
| **`257`** (`296t`) | `t=104` `(3296,4248)` -> `W13 E BIG` · **6 kills (1 BIG), 58 dmg, +2 HP** | `t=186` **`(3295,4245)`** -> `W21 S sm` · **7 kills (2 BIGs: `W22 E + W22 W`), 80 dmg, +4 HP** | `t=208` `(3296,4247)` -> `W24 E BIG` · **6 kills (2 BIGs: `W24 E + W24 W`), 60 dmg, +2 HP** |
| **`302`** (`304t`) | `t=104` `(3296,4248)` -> `W13 E BIG` · **7/7 kills (2 BIGs: `W13 E + W12 S`), 72 dmg, +4 HP** | `t=186` **`(3295,4246)`** -> `W21 S sm` · **7 kills (1 BIG: `W22 W`; `W22 E` left 8 HP), 72 dmg** | `t=207` `(3295,4248)` -> `W23 S BIG` · **8/8 kills (3 BIGs: `W23 S + W24 E + W24 W`), 86 dmg, +6 HP** |
| **`307`** (`312t`) | `t=105` `(3295,4248)` -> `W13 E BIG` · **6/6 kills (1 BIG), 56 dmg, +2 HP** | `t=188` `(3296,4246)` -> `W22 E BIG` · **7 kills (0 BIGs — `W22 E` left 6 HP), 70 dmg, +5 HP** | `t=206` `(3295,4249)` -> `W23 S BIG` · **5 kills (2 BIGs; `W24 W` left 5 HP), 66 dmg, +3 HP** |
| **`316`** (`328t`) | `t=109` `(3295,4248)` -> `W13 E BIG` · **6/6 kills (1 BIG), 55 dmg, +4 HP** | `t=191` `(3297,4247)` -> `W22 E BIG` · **Only 3 kills (1 BIG; `W22 W` out of range at `d=7`!), 42 dmg** | `t=211` `(3295,4248)` -> `W23 S BIG` · **5 kills (1 BIG; `W24 E` 2 HP, `W24 W` 0-miss), 62 dmg, +6 HP** |

- **Why South-Center `(3295, 4245..4246)` on `W21 S sm` (`8/10` runs) is the gold-standard Bulwark #2:** By `t=186` (`+10t` after W22 spawn), `W22 E BIG` has flashed mage -> melee and walked to `d=4`, `W22 W BIG` is inside the room at `d=5`, and `W22 S` smalls have flashed melee right at `d=2–3`. Standing at `(3295, 4245..4246)` reaches **both W22 BIGs and the entire south/SE split pile simultaneously**. Stepping too far East/North (`316` at `(3297, 4247)`) drops `W22 W BIG` (`d=7`) and western splits right out of the `d <= 5` box!
- **Why Center `(3295..3296, 4247..4249)` on W25 (`t=206–211`) is Bulwark #3:** Five ticks after W24 spawns, `W24 W BIG` flashes range -> melee while `W23 S BIG` has also flashed to melee right at Center alongside `W24 E BIG`. One swing from Center (`50% -> 0%`) can one-shot **up to three aggro BIGs at once** (`302` `t=207`: `86` dmg, `+6` BF HP!), and is immediately followed (`10/10` runs) by **Free SBS-Glide #2 (`t+1`) -> Death Charge #2 (`t+5`)** to rebuild `50–60%` boss spec on Lightbearer!

### Waves 27–31 & Cleanup (`t=216..Clear`) — Natural Pops, Thrusts & 2nd Thrall

- **Intentional Late Natural Pops:** Across all 10 runs, the duo **always lets `W27 W BIG` (`10/10`), `W28 E` range (`10/10`), `W28 W` melee (`10/10`), and `W29 E` mage (`10/10`) expire on pillars**, and usually skips `W26 E BIG` (`8/10`) and `W27 E BIG` (`8/10`) too. Leaving those pillar crabs alone prevents late split floods during the W28–W31 crunch while focusing every attack on aggros, W29–W31 spawns, and `W27 S BIG` (`9/10` Ranger BP on its range flash) / `W30 W BIG` (`10/10` Ranger BP).
- **Selective 2nd Ghost Thrall (`7/10` runs):** Whenever Mage gets a free `5t` cooldown window (usually by burying a third SBS under an **Obligator Thrust** at W26 or W29, as in `257` and `316`), Mage recasts **Ghost Thrall #2** shortly after the `t=2` thrall expires at `t=226`.
- **Obligator Thrust Line Snipes:** Used opportunistically on W26–W31 (`21` casts across 10 runs) either to one-shot a `16`-HP big with Thrust's `+20%` big-nylo max hit or to cleave `2–3` melees lined up on a cardinal ray (peaking in `316` at `t=250`: `3` instant kills including **2 BIGs** in a single swing!).

---

## Why These Four Seeds Diverged (`296t` -> `304t` -> `312t` -> `328t`)

1. **`257` (`2:57.6` / `296t`, `0` cycles over Exact MILP):** Textbook execution of every macro piece — early W8 Zorya Spec #2, 0 early stalls, clean W17 big skips, **both W22 BIGs one-shot by Bulwark #2 (`t=186`)**, **both W24 BIGs one-shot by Bulwark #3 (`t=208`)**, a free `t=230` SBS under Thrust for a `t=240` 2nd Ghost Thrall, and cleanup finishing on the exact tick (`t=280`) the final two ignored nylos pop.
2. **`302` (`3:02.4` / `304t`, `+2` cycles over MILP):** Actually had the **strongest Bulwark AoE of all four raids** (`22` kills incl. `6` BIGs — highlighted by an 8-for-8, 3-BIG Bulwark #3 at `t=207` and a 7-for-7, 2-BIG Bulwark #1 at `t=104`), with `0` early stalls and `0` end cycles lost. It only lost `+2` cycles on Wave 28 (`28/24` spawn -> two `24/24` holds at `t=228, 232`) after `W22 E BIG` survived Bulwark #2 at `8 HP`, Ranger popped `W26 E BIG` (dropping 2 splits right onto W28 spawn), and `W27 S BIG` took 3 Blowpipe hits.
3. **`307` (`3:07.2` / `312t`, only `+2` cycles over its `304t` MILP ceiling!):** Looks 4 cycles slower than `257`, but the Exact MILP oracle proves **half of that gap (`+2` cycles) was pure mid-room bad RNG** (`W9 W BIG` 3 BPs, `W15 S BIG` 3 Tomes, **`W18 W BIG` 4 straight BPs**, `W24 S BIG` 3 Tomes). The duo still cleared W1–W28 with **zero stalls**, then lost `+2` execution cycles after a late `t=188` Bulwark #2 rolled `10/16` on `W22 E BIG` (`0` BIG kills) and left 7 NW melee splits outside `d <= 5`, hammering NW pillar to `73 HP` and stretching W31 cleanup to `43` ticks (`30` natural pops).
4. **`316` (`3:16.8` / `328t`, `+8` cycles over MILP):** Compounded by **two clear breakpoints plus heavy late RNG**: (1) three of six W10 Chin targets survived (`W10 W` + both `W10 S` smalls), backing up W11–W12 into a **`t=92` Wave 12 stall (`12/12`)** that shifted every wave W13–W27 by `+4t`; and (2) after recovering to a spotless `17/24` into W21, Mage fired Bulwark #2 from `(3297, 4247)` — leaving `W22 W BIG` out of range (`d=7`) and catching just `3` kills (`42` dmg), followed by a `0`-miss on `W24 W BIG` during Bulwark #3 (`t=211`). Eight late stalls pushed W31 to `t=272`, yet a **double SBS-glide (`t=212, 217`)**, a `t=241` 2nd Ghost Thrall, and a **3-kill / 2-BIG Obligator Thrust (`t=250`)** kept all four pillars standing (`NW 77 HP`) with zero HP lost!
