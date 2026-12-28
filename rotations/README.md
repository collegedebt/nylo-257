# `p4v7c-ft-s0` Nylocas Duo Rotation Sheets (`2:57.6`, `3:02.4`, `3:07.2`, `3:16.8`)

Detailed, tick-verified rotation breakdowns of the `p4v7c-ft-s0` (`v7c` ABI 12, `best.pt`) showcase recordings (`examples/manifest.json`), combining full replay telemetry (`type 4–123`) with Stockfish eval sidecar probabilities, expected-boss-tick (`expBoss`) swings, and move grades (`!`, `?!`, `?`, `??`, `🎲`).

## Individual Rotation Sheets

| Sample | Clock / Boss Tick | Seed | Stalls | Cycles > LB | Min Pillar HP | Rotation Sheet |
|---|---:|---:|---:|---:|---:|---|
| **`257`** | **`2:57.6`** (`296t`) | `4004332` | `3` (all late) | `+0` | `142` (SW) | [2:57.6 (`296t`)](./257_2m57s6_296t.md) |
| **`302`** | **`3:02.4`** (`304t`) | `4000021` | `5` (all late) | `+2` (`2` W29 holds) | `100` (SE) | [3:02.4 (`304t`)](./302_3m02s4_304t.md) |
| **`307`** | **`3:07.2`** (`312t`) | `4000003` | `4` (all late) | `+4` (`+4` end) | `73` (NW) | [3:07.2 (`312t`)](./307_3m07s2_312t.md) |
| **`316`** | **`3:16.8`** (`328t`) | `4000050` | `9` (`1` W12 + `8` late) | `+8` (`1` early, `3` holds, `+4` end) | `77` (NW) | [3:16.8 (`328t`)](./316_3m16s8_328t.md) |

---

## Cross-Sample Scorecard & Divergence Summary

| Metric | `257` (`296t`) | `302` (`304t`) | `307` (`312t`) | `316` (`328t`) |
|---|---:|---:|---:|---:|
| **Room Clear -> Boss Spawn** | `280t -> 296t` | `288t -> 304t` | `295t -> 312t` | `311t -> 328t` |
| **Wave Stalls** | W29 ×2, W30 ×1 | W28 ×2, W29 ×1, W30 ×2 | W29 ×2, W30 ×2 | **W12 ×1**, W28 ×3, W29 ×1, W30 ×4 |
| **Stockfish Accuracy (`R` / `M`)** | `84.4%` / `86.9%` | `83.5%` / `85.2%` | `80.3%` / `82.6%` | `83.7%` / `81.6%` |
| **Eval Grades (`!` / `?!` / `?` / `??` / `🎲`)** | `15 / 1 / 0 / 0 / 1` | `11 / 0 / 1 / 1 / 1` | `19 / 1 / 5 / 1 / 0` | `11 / 9 / 1 / 1 / 2` |
| **Natural Pops (age 52/55, unkilled)** | `24` | `24` | `30` | `27` |
| **Ranged Attacks / Spec / End Spec** | `114` / `3` Zorya / `60%` | `117` / `3` Zorya / `60%` | `121` / `3` Zorya / `70%` | `126` / `3` Zorya / `70%` |
| **Mage Attacks / Spec / End Spec** | `89` / `3` Bulwark / `50%` | `88` / `3` Bulwark / `60%` | `94` / `3` Bulwark / `50%` | `97` / `3` Bulwark / `60%` |
| **Mage 2nd Ghost Thrall?** | **Yes** (`t=240`, SBS under Thrust) | No | No | **Yes** (`t=241`, SBS `t=217`) |
| **Obligator Thrusts (3-tile line)** | `2` (`t=229` BIG, `t=278` 2-kill) | `0` | `1` (`t=292` finish) | `3` (`t=216`, `t=250` **3-kill 2-BIG**, `t=258` 2-kill) |
| **Zero Rags / Zero Wrong Off-Prayer** | `0` / `0.0%` | `0` / `0.0%` | `0` / `0.0%` | `0` / `0.0%` |

### Why These Four Seeds Diverged (`296t` -> `304t` -> `312t` -> `328t`)
1. **`257` (`296t`, `+0` cycles over exact LB):** Textbook execution of every macro pillar — zero early stalls, 7-target W14 Dinh's #1, **9-hit / 2-BIG W22 Dinh's #2** from `S (3295,4245)`, **6-kill / 2-BIG W25 Dinh's #3**, a `-4.3t` favorable style flip on `W25 E` (`t=209`), and an exact cleanup sync where the final natural pops (`t=280`) finish on the same tick as the final kills.
2. **`302` (`304t`, `+2` cycles):** Matches `257`'s pace through Wave 27 (including an **`!` 8-kill / 3-BIG Dinh's #3** at `t=207`), but `ranged` has one `??` idle tick at `t=104` (`+6.8t` transient swing) and W28 spawns at `28/24`, triggering two W28 stalls (`t=228, 232`) and 5 total late stalls (`W31` delayed `+8t` vs `257`).
3. **`307` (`312t`, `+4` cycles):** Zero early stalls, **but** at `t=188` (W23) `mage` fires **Dinh's #2** onto `W22 E BIG` (`??`, `+6.0t` EV loss) instead of the SE split cluster, rolling only `10/16` on the BIG (`0` BIG kills!). That leaves extra bigs alive into W28–31 (`30` natural pops, NW pillar down to `73 HP`), and a late `t=289` duo target mis-pair drags cleanup to `t=295` (`312t` boss).
4. **`316` (`328t`, `+8` cycles):** Compounded by **two major breakpoints**: (a) on `t=91` both players move off-cooldown instead of killing a nylo, causing a **Wave 12 stall (`t=92`, `12/12`)** that shifts every wave from W13 onward by `+4t`; and (b) at `t=191` `mage` fires **Dinh's #2** too far NE at `(3297,4247)` (`??`, `+3.4t` EV loss), catching only **6 melees / 3 kills (`42` dmg)** instead of 10+, leaving `W22 W BIG` untouched and snowballing into **8 late stalls** (`W28 ×3, W29 ×1, W30 ×4`) despite a heroic **3-target / 2-BIG Obligator Thrust** at `t=250`.

---

## General Bot Gameplay Playbook (Universal Across All 4 Runs)

### 1. Pre-Room & Opener (`t=0..15`, Waves 1–3) — Deterministic Script
- **`t=0` Dual Pre-Barrier Death Charge:** Both roles open with opt-in `t=0` pre-room Death Charge (`2` charges each, preserving the pre-room Arceuus swap with `0` stall).
- **`t=1..2` Dual Thralls + Mutual Heal Other Swap (`t=2` & `t=12`):**
  - `ranged` casts **Skeleton Thrall** at `t=1` (`t=1..224`), then casts **Heal Other** on `mage` at `t=2` (`mage 69/70 -> 99 HP`, `ranged -> 69/70 HP`).
  - `mage` casts **Ghost Thrall** at `t=2` (`t=2..225`), opens W1–W3 East/South with Zorya 3t & Obligator Smash, and casts **Heal Other** back onto `ranged` at **`t=12`** (`ranged -> 99 HP`, `mage -> 69/70 HP`).
  - *Why swap HP both ways?* `mage` wears **Amulet of Blood Fury** and heals passively off Dinh's Bulwark splashes (`+2` to `+6 HP` per spec, climbing to `77–80 HP`), while `ranged` has no sustain and gets a full `99 HP` buffer against late aggro/pop damage — and both Heal Other casts incur `0.0` hurt penalty and `0` weapon cooldown.
- **Long-Range Chin Opener (`t=6`, `t=13/14`):** `ranged` throws 1-target Black Chinchompas at `W1 W` and `W2 E` purely for Chins' long attack range while traversing the room, hitting nylos before they reach Blowpipe range.
- **Zorya Spec #1 (`t=9`, W2):** `ranged` immediately spends `50%` spec on `W2 W sm mage` (`100% -> 50%`), instantly collecting `+30%` from pre-room Death Charge (`80%` by `t=12`) while banking **3 empowered 2-tick Zorya shots** for Waves 5–8.

### 2. Early-Mid Setup & Waves 13–14 (Waves 10–16)
- **Wave 10 Triple-Chin Sweep (`t=69, 72, 75`):** Wave 10 spawns 6 ranged nylos (`2 W, 2 E [1 BIG], 2 S`). `ranged` executes the exact same 3-shot sweep in every run: West pair -> East big+small -> South pair (three `2x` splashes in 6 ticks).
- **Wave 11–14 Zorya 2t Machine Gun:** `ranged` fires **Zorya Spec #2** (W8–W12) and **Zorya Spec #3** (W12–W14) to shred the all-mage Wave 11 and W13–14 mages at 2-tick speed (`Zorya 2t`), draining spec to `0–10%` and locking on **Lightbearer** to rebuild to `60–70%` by boss spawn. `ranged` never specs again after Wave 14.
- **Why `mage` Hoards 100% Spec Until Wave 14 — Dinh's Bulwark #1 (`t=104/105/109`):**
  - Wave 12 spawns 5 melees (including `S BIG melee`) and Wave 13 adds `E BIG melee AGGRO` + `S sm melee`. `mage` deliberately lets W12 small melees walk into the room while clearing mages, then steps to **dead Center `(3295/3296, 4248)`** the moment `W13 E BIG melee AGGRO` arrives adjacent.
  - One Bulwark Bash deletes **6–7 melees (`55–72` dmg, 6–7 instant kills incl. `W13 E BIG`)**, drops alive count from `12–14 -> 4–7`, heals Blood Fury (`+2..+4 HP`), and prevents W14/W15 stalls.
- **The Free SBS-Glide Trick (`t+1` after Bulwark):** Exactly **1 tick after Dinh's #1** (`t=105/106/110`), `mage` casts **Spellbook Swap (Arceuus)**. Because Bulwark has a **5-tick weapon cooldown**, the 3-tick SBS attack lock (`t+1..t+3`) is **completely hidden inside Bulwark's cooldown** (`0` lost attack ticks!). At `t+5`, `mage` casts **Death Charge** on the exact tick the weapon unlocks, swaps to **Lightbearer**, grabs `+30%` spec from two quick kills (`50% -> 80%`), and hits **`100%` spec** right before Wave 20–21!

### 3. The Transition: Before & After Waves 19–20 (Waves 17–21)
- **The 12-Cap Big Marathon (`W17–W20`):** Four consecutive all-big waves (`12` bigs total) spawn while the room cap is still **`12`**.
- **Deliberate Natural-Pop Play on W17 Big Mages:** In `257`, `302`, and `307`, the bot deliberately **ignores `W17 S BIG mage` and `W17 W BIG mage`**, letting both naturally pop at **`t=175` (age 55)** — *after* Wave 21 (`t=168`) has raised the cap to `24`. Killing a big at W17–19 spawns 2 splits (`+1` net cap) during the tightest cap window; letting them sit saves 4–6 Zorya ticks and prevents W18–20 stalls!
- **Pre-20 Clearing & Ring Discipline:** `ranged` holds Center/East with Blowpipe (clearing W18 big ranges + splits), `mage` Zorya-clears W19 big mages + Obligator-clears `W20 W BIG melee`, and swaps **`Lightbearer -> Ultor ring`** at `100%` spec (`t=160–171`).
- **Wave 21 Cap Relief (`12 -> 24`):** `ranged` immediately throws a **2-target Chin** at the `W21 E` range pair (`t=170–177`), while `mage` finishes `W20 S BIG melee AGGRO` and prepares the room for the **Waves 22–25 Double-Bulwark**.

### 4. Waves 22–26 — The Dinh's Bulwark Decision Architecture

Across all 4 recordings, **`mage` spends ALL THREE of its room specials on Dinh's Bulwark (`W14`, `W22/23`, `W25`)** — never Claws, never Zorya spec. Look at all 12 casts side-by-side:

| Run | Dinh's #1 (W14) | Dinh's #2 (W22–23) | Dinh's #3 (W25) |
|---|---|---|---|
| **`257`** | `t=104` Center `(3296,4248)` -> `W13 E BIG` \| **7 hits, 6 kills (1 BIG), 58 dmg, +2 HP** (`p=1.00`) | `t=186` **S `(3295,4245)`** -> `W21 S sm` \| **9 hits, 7 kills (2 BIGs), 80 dmg, +4 HP** (`p=1.00`) | `t=208` Center `(3296,4247)` -> `W24 E BIG` \| **6 hits, 6 kills (2 BIGs), 60 dmg, +2 HP** |
| **`302`** | `t=104` Center `(3296,4248)` -> `W13 E BIG` \| **7 hits, 7 kills (2 BIGs), 72 dmg, +4 HP** (`p=1.00`) | `t=186` **S `(3295,4246)`** -> `W21 S sm` \| **8 hits, 7 kills (1 BIG), 72 dmg, +0 HP** (`p=1.00`) | `t=207` Center `(3295,4248)` -> `W23 S BIG` \| **`!` 8 hits, 8 kills (3 BIGs), 86 dmg, +6 HP** (`p=0.93`) |
| **`307`** | `t=105` Center `(3295,4248)` -> `W13 E BIG` \| **6 hits, 6 kills (1 BIG), 56 dmg, +2 HP** (`p=1.00`) | `t=188` S `(3296,4246)` -> `W22 E BIG` \| **`??` (+6.0t)** 8 hits, 6 kills (**0 BIGs**), 62 dmg, +5 HP (`p=0.15`) | `t=206` Center `(3295,4249)` -> `W23 S BIG` \| **7 hits, 5 kills (2 BIGs), 66 dmg, +3 HP** (`p=0.96`) |
| **`316`** | `t=109` Center `(3295,4248)` -> `W13 E BIG` \| **6 hits, 6 kills (1 BIG), 55 dmg, +4 HP** (`p=1.00`) | `t=191` Center `(3297,4247)` -> `W22 E BIG` \| **`??` (+3.4t)** **6 hits, 3 kills (1 BIG), 42 dmg, +0 HP** (`p=0.00`) | `t=211` Center `(3295,4248)` -> `W23 S BIG` \| **6 hits, 5 kills (1 BIG), 62 dmg, +6 HP** (`p=0.94`) |

**The 4 Rules Behind the Bot's Dinh's Decisions in Waves 22–26:**
1. **Timing Dinh's #2 (`W22`, `t=186` nominal) on the Style-Flip Convergence:** At `t=181–186`, `W22 E BIG mage AGGRO` flips to **melee** (`+5t` after `t=176` spawn) just as `W22 W BIG melee`, `W22 S` smalls, `W21 S` melees, and `W17–20` melee splits are all simultaneously melee inside the room. Standing at **South-Center `(3295, 4245–4246)`** and clicking **`W21 S sm melee AGGRO`** keeps both East (`d=4`) and West (`d=5`) W22 BIGs inside the `d_sw <= 5` splash radius while maximizing the `<= 8`-target cap! Standing too far East/North (`316` at `(3297,4247)`) drops West targets out of range and loses 3.4+ ticks.
2. **Immediate Lightbearer Swap (`t+1..t+2` after Dinh's #2):** `mage` swaps `Ultor -> Lightbearer` right after Dinh's #2 (`50%` spec) so passive 25t-cycle spec regen is already ticking while waiting for Wave 25.
3. **Timing Dinh's #3 (`W25`, `t=206–211`) on the W24 Triple-Aggro + W23 S Flip:** Wave 24 spawns `E BIG melee`, `S BIG mage`, and `W BIG range` (all aggro). Five ticks later, `W24 W BIG` flips to **melee** while `W23 S BIG` has ALSO flipped to **melee** right at Center! Dropping Dinh's #3 from **Center `(3295/3296, 4247–4249)`** (`50% -> 0%`) can **one-shot up to THREE aggro BIGs simultaneously** (`302` `t=207`: `W23 S + W24 E + W24 W` + 5 smalls = `86` dmg!).
4. **Free SBS-Glide #2 (`t+1` after Dinh's #3) -> Death Charge #2 (`t+5`):** Exactly like W14, `mage` buries the 3-tick SBS lock inside Bulwark #3's 5-tick cooldown (`t=207/208/209/212`), casts Death Charge #2 at `t+5`, and rides `+30%` DC + Lightbearer regen back to **`50–60%` spec (`60%+` projected at boss spawn)**!

### 5. Waves 27–31 & Cleanup
- **Natural-Pop Synchronization:** Rather than chasing every W26–W29 pillar nylo, the bot prioritizes **new spawns + W29–W31 waves + aggros** and lets `12–16` late pillar/split nylos naturally expire at `t=271–280` (`257`/`302`) or `t=271–296` (`307`/`316`) without creating fresh splits.
- **Selective Second Ghost Thrall (`257` & `316`):** When `mage` gets a free SBS window (e.g., `t=230` under a 5-tick **Obligator Thrust** in `257`, or `t=217` right after DC #2 in `316`), `mage` recasts Ghost Thrall around `t=240–241` right after the `t=2` thrall expires (`t=226`), adding extra passive DPS through cleanup.
- **Obligator Thrust Line Snipes:** Used opportunistically on W26–W31 whenever 2–3 melees align on a 3-tile cardinal ray or a `16-HP` big benefits from Thrust's `+20%` big-nylo max hit (peaking in `316` at `t=250`: 1 swing, **3 kills including 2 BIGs**).
