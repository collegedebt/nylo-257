# Human Dimming vs. the Bot: What's Different and Why

In high-level duo Nylocas speedruns, **dimming** is how players decide which crabs to ignore. Because every small Nylocas expires naturally after **52 ticks (`31.2s`)** (and every big pops at 52 ticks and drops its splits at **55 ticks**), you don't need to kill crabs that will die on their own before the next critical wave cap or before cleanup ends. Every attack you *don't* spend on a doomed crab goes into preventing stalls or finishing cleanup earlier.

We compared the written human dim rotations from the *Advanced Nylos* guides (and 23 recorded human duo raids, including three `3:09–3:12` speedruns) against 200 validation raids of our best bot (`p4v7c-ft-s0`, averaging **`3:07.8` / `313.0t`** boss spawn, vs. **`3:10.4` / `317.3t`** for the top-3 human replays).

---

## The Short Version: Where Humans and the Bot Differ

The bot was never given human dim presets or rules — it only sees each crab's age, remaining lifetime, and how many wave checks it blocks. Even so, it independently learned almost every major post-Wave-20 human dim (`92–100%` adherence) and even invented two plays that beat the written human rotation. At the same time, it still leaves roughly **2.3 to 3.8 ticks per room** on the table in two specific spots.

### 1. Where the Bot Matches Human Dimming
- **Late-room cleanup (`W29+`) is essentially solved:** Once Wave 31 spawns, the bot ignores doomed Wave 1–29 non-aggro crabs **`99.1%`** of the time (`0.27–0.28` stray hits per raid) and routinely walks past closer dimmed crabs (`41.7%` of the time) to snipe fresher ones.
- **Wave 7, Wave 20, Wave 22, and Wave 25 dims are mastered (`92–100%`):** Just like the *Advanced Nylos* `wave-22` guide prescribes, the bot's **Mager** is stricter than the **Ranger** about ignoring dimmed W20–22 crabs, while the Ranger still cleans a few dimmed rangers to push Wave 29–31.
- **Wave 17 big-skipping emerged on its own:** During late training (`it600 → it1200`), the bot ramped up skipping `W17 South` (`5.5% → 69%`) and `W17 West` (`10% → 90%`) bigs so they pop at tick 172 and split at tick 175 — **after** Wave 21 (tick 168) doubles the room cap from `12` to `24`.

### 2. Two Plays Where the Bot Beats the Written Human Rotation
- **Skipping `W27 West` big (`98%` bot vs. `0%` human) to enter Wave 29 much earlier:** Humans kill `W27 West` every raid. Our bot (which runs dual Lunar + dual Zorya's Tome + Mage Obligator, without Ice Barrage or Shadow) skips `W27 West` **`97.5–98.5%`** of the time alongside `W26 East` (`94–96%`) and `W27 East` (`89–95%`). Saving those late mage-big ticks lets the bot enter Wave 29 **`2.5` stalls earlier** (`0.84` Wave 29 holds vs. `3.33` for top-3 humans = **`-10` ticks**), while only adding `+1.4` extra cleanup cycles (`+5.6` ticks) to clean the late splits — netting **~4 ticks faster clears**.
- **A dynamic "Wave 30 Dim":** Humans almost always kill Wave 30 smalls. The bot selectively leaves `W30 South-East` and `W30 South-West` smalls to expire naturally (`15–17%` of raids) whenever late splits from `W26/27/30` bigs already guarantee cleanup won't finish any earlier. On **`96%` (`46/48`)** of raids where it does this, those Wave 30 smalls expire **completely for free** (average cost across all 200 raids: just **`0.04` ticks/raid**).

### 3. Two Places Where the Bot Still Loses Time to Human Dimming
- **Early pre-cap waves (`W11–W17`, ~`1.3–1.8` ticks of headroom):**
  - Over half of all early stalls (**`54.7%`**) happen on **Wave 13 or Wave 14**, costing **`+5.4` ticks** whenever they trigger (`67/200` raids).
  - The bot's weakest dims are **`W11/+4`** (`31%` leak onto dimmed non-aggro crabs) and **`W12/+4`** (`21–31%` leak), and it still kills **`W12 South`** (`88–91%`), **`W15 South`** (`98.5–100%`), and **`W17 East`** (`99.5–100%`) bigs that top humans skip `100%` of the time.
  - **Why:** During training, the bot's replay sampler (`PLR`) focuses heavily on mid/late waves (`75–84%` on W23–W25, **`0%` before W14**), and credit assignment over a 52-tick dim window is heavily diluted (`0.96^52 ≈ 12%` direct credit).
- **Over-skipping `W25 East` and crowding Wave 30–31 (`~1.0–2.0` ticks of headroom):**
  - Entering Wave 29 aggressively triggers `2.77–2.92` stalls on Wave 30–31. When the bot also skips **`W25 East`** (`37% → 49%` of raids), its splits drop right into that Wave 30–31 crunch — making clean pre-W25 raids **`+0.8` to `+2.2` ticks slower**.
  - The bot also ignores the **Wave 31 North Mage age-26 flip rule** on the `11–12%` of raids where Wave 31 spawns late enough that waiting for the age-26 range flip misses Wave 29's expiry (`0%` adaptation). Today this costs almost nothing (`0.00–0.02` ticks/raid) because late splits already extend cleanup, but it is a genuine blind spot in what the bot sees.

---

## The Data Behind the Story

### 1. Overall Comparison: Bot Progression vs. Human Speedruns

Comparing the base 600-iteration bot (`p3v7c_base`), the polished bot (`p4v7c_ft_best` and `ft_final`), and recorded human duo raids shows that **late training polish was largely about learning to dim and skip bigs**:

| Metric (average per raid) | Base Bot (`it600`) | **Polished Bot (`best`)** | Polished Bot (`final`) | Top-3 Human Speedruns | Human `raid_b` | All 23 Human Duos |
|---|---:|---:|---:|---:|---:|---:|
| **Boss Spawn (IQM / mean)** | `318.4t` / `318.5t` | **`313.0t` / `313.3t`** | `312.2t` / `312.6t` | — / `317.3t` | `320t` | `341.9t` / `345.6t` |
| Early stalls (`W1–W28`) | `1.18` | **`0.74`** | `0.58` | `0.67` | `0.00` | `5.78` |
| **Wave 29 holds (`W28 → W29`)** | `1.92` | **`0.84`** | `0.80` | `3.33` | `5.00` | `3.04` |
| Late stalls (`W30 + W31`) | `3.58` | **`2.77`** | `2.92` | `2.00` | `3.00` | `3.26` |
| **Cleanup cycles past W29 expiry** | `+2.53` | **`+2.73`** | `+2.77` | `+1.33` | `+1.00` | `+3.52` |
| **Total crabs left to expire (`/206`)** | `22.36` (`10.9%`) | **`26.16` (`12.7%`)** | `26.71` (`13.0%`) | `38.67` (`18.8%`) | `40` (`19.4%`) | `42.39` (`20.6%`) |
| — Wave smalls (`/77`) / Splits (`/86`) | `6.35` / `14.65` | **`8.60` / `12.71`** | `8.71` / `12.72` | `8.67` / `20.00` | `7` / `23` | `10.04` / `21.57` |
| — **Wave bigs left to pop (`/43`)** | `1.35` | **`4.84`** | **`5.28`** | `10.00` | `10` | `10.78` |
| Wasted attacks on crabs that still expire | `2.83` | **`3.00`** | `3.03` | `3.33` | `5` | `7.87` |
| Pop explosions tanked (`Ranger / Mager`) | `0.15 / 0.39` | **`0.15 / 0.27`** | `0.07 / 0.27` | — | — | — |
| Post-W31 hits on dimmed non-aggro crabs | `0.62` | **`0.28`** | `0.27` | — | — | — |

*Note on alternate strategies:* While this training seed (`s0`) converged to an aggressive **Push-W29 / Skip-Late-Bigs** style (`0.84` W29 holds, `+2.73` cleanup cycles), another independent training seed (`p3v7c-base-s1`, `316.8t`) converged to a **Hold-29 / Clean-Finish** style (`3.27` W29 holds, `+0.65` cleanup cycles) very close to the top-3 human replays (`3.33` holds, `+1.33` cleanup cycles). Both styles sit near the same speed frontier.

---

### 2. Wave-by-Wave Dim Adherence

Whenever **both** a dimmed small crab and an undimmed same-style crab were attackable on the same tick, how often did the bot still click the dimmed crab? (**Lower % = stricter adherence to the human dim.** Shown as `All targets / Non-aggro smalls only`.)

| Human Dim Rule (and Target) | Base Bot | **Polished Bot (`best`)** | Polished Bot (`final`) | How the Bot Compares to Humans |
|---|---:|---:|---:|---|
| **W7/+0** *(expires at W13)* | `9.9% / 6.9%` | **`10.2% / 7.6%`** | `9.9% / 6.2%` | **Matched (`92–94%` obeyed).** `<= W7` crabs almost never appear on W13/14 stalls (`0.04–0.12` crabs/stall). |
| **W11/+4** *(expires at W18)* | `38.2% / 28.6%` | **`33.9% / 31.4%`** | `32.8% / 21.0%` | **Weakest dim:** `21–31%` non-aggro leak onto expiring crabs instead of W12–16 threats. |
| **W12/+4** *(expires at W19)* | `25.1% / 11.0%` | **`23.4% / 21.3%`** | `28.3% / 30.6%` | **Moderate leak:** `21–31%` non-aggro hits on expiring crabs during W13–18. |
| **W14/+0** *(expires at W20)* | `52.6% / 34.8%` | **`51.9% / 34.4%`** *(W18: `6.6%`, W19: `5.3%`)* | `57.0% / 39.5%` *(W19: `0.0%`)* | **Matches intent:** clears W14 on W15–16 to pass the 12-cap, then ignores `93–100%` on W18–19 (exactly when humans turn W14 dim on). |
| **W20/+0** *(expires at W25)* | `3.3% / 9.3%` | **`1.0% / 2.4%`** | `0.3% / 0.7%` | **Matched (`98–99%` obeyed).** |
| **W20/+8** *(expires at W26)* | `11.5% / 21.8%` | **`7.5% / 16.0%`** | `7.1% / 14.1%` | **Strong (`84–93%` obeyed).** |
| **W21/+4** *(expires at W28)* | `35.6% / 45.2%` | **`23.3% / 26.5%`** | `19.6% / 21.9%` | **Steady gain (`45% → 22%`).** |
| **W22/+0** *(expires at insta-29)* | `14.3% / 25.2%` | **`7.8% / 16.1%`** *(R: `11.7%`, M: `5.4%`)* | `7.2% / 11.7%` *(R: `8.1%`, M: `6.6%`)* | **Matched (`92–93%` obeyed):** Mager stricter than Ranger, echoing the `wave-22` guide. |
| **W25/+0** *(W30–31 push)* | `3.9%` / `2.8%` | **`1.4%` / `0.0%`** (`0/596`) | `1.7%` / `0.6%` | **Matched (`98–100%` obeyed):** distinguishes `<= W25` vs `W26–28` smalls **`97.5–100%`** from raw crab age alone. |
| **W29/+0 during W29–30 push** | `41.1% / 24.5%` | **`49.6% / 18.0%`** *(R: `28.5%`, M: `5.1%`)* | `48.4% / 15.0%` *(R: `24.4%`, M: `3.9%`)* | **Valid cap-24 push:** `99.1%` of these hits happen when the room is at `22+` alive, mostly Ranger pushing W30/31 on W28–29 rangers & aggros. |
| **W29/+0 during W31+ cleanup** | `9.7% / 3.9%` | **`2.9% / 0.9%`** *(R: `1.4%`, M: `0.3%`)* | `3.1% / 1.0%` *(R: `1.5%`, M: `0.4%`)* | **Solved (`99.0–99.1%` non-aggro adherence).** |

---

### 3. Which Big Crabs Humans Skip vs. Which Big Crabs the Bot Skips

Natural pop rate (`%` of raids where the big crab is left to expire on its own rather than killed):

| Big Crab | Top-3 Humans | Base Bot | **Polished Bot (`best`)** | Polished Bot (`final`) | Takeaway |
|---|---:|---:|---:|---:|---|
| **`W12 South`** (melee) | `100%` | `0.5%` | **`9.0%`** | `12.0%` | **Diverges:** bot still Obligator-kills `88–91%` of the time; only rarely skipped or caught in Bulwark. |
| **`W15 South`** (mage) | `100%` | `0.0%` | **`0.0%`** | `1.5%` | **Diverges:** bot kills it early, feeding W17–20 12-cap congestion. |
| **`W17 East`** (mage) | `100%` | `1.0%` | **`0.0%`** | `0.5%` | **Diverges:** bot kills it early with Tome. |
| **`W17 South` / `W17 West`** | `100% / 100%` | `5.5% / 10.0%` | **`60.5% / 79.5%`** | **`69.0% / 90.0%`** | **Converged to humans:** pops at `t=172`, splits at `t=175` *after* W21 raises cap `12 → 24`. |
| **`W20 East` / `W23 East`** | `100% / 100%` | `0.0% / 0.0%` | **`0.0% / 0.0%`** | `0.0% / 0.0%` | **Valid kit difference:** fast dual-Tome/Obligator kills produce near-zero W21–28 stalls (`0.025–0.055/ep`). |
| **`W25 East`** (mage→melee) | `100%` | `5.5%` | **`37.0%`** | `49.0%` | **Over-skipped by bot:** on clean pre-W25 raids, skipping `W25 East` costs **`+0.76t` to `+2.17t`** because its splits land inside the W30–31 crunch. |
| **`W26 East`** (perm mage) | `100%` | `16.5%` | **`94.0%`** | **`95.5%`** | **Converged to humans:** cuts W29 holds (`0.78 vs 1.11` in `final`, `-1.2t` boss). |
| **`W27 East`** (mage→melee) | `66.7%` | `6.5%` | **`89.0%`** | **`94.5%`** | **Converged to humans:** cuts W29 holds `1.86 → 0.72` (`-2.9t` boss in `best`). |
| **`W27 West`** (perm mage) | **`0.0%`** | `72.5%` | **`97.5%`** | **`98.5%`** | **Superhuman bot play:** drives the `-2.5` W29-hold advantage over top humans (`-2.1t` in `final`). |

---

### 4. Concrete Raid Examples (from `val200`)

- **Textbook `300t` (`3:00.0`) exact-expiry clear (`seed 1000038`):** Kills `W25 East` early, skips `W26 East`, `W27 East`, and `W27 West`, and clears all 6 late splits plus `W30 S-E` by tick 283 — hitting exact Wave 29 expiry (`t=284`) as `W29 E-N` expires naturally. `16` ticks faster than the fastest human fixture.
- **Superhuman `W27 West` skip (`seed 1000092`, `300t`):** Enters **insta-29** (`t=228`), skips `W26 East`, `W27 East`, and `W27 West`, makes **zero** post-W31 hits on dimmed crabs, and finishes cleanup on `W27 W` split at `t=284` (`+1` cycle past expiry, still `300t` boss).
- **When over-skipping backfires (`seed 1000171`, `328t`, and `seed 1000004`, `316t → 304t`):** In `1000171`, carrying all four of `W25 East, W26 East, W27 East, W27 West` into Wave 29 triggers a **4× W30 + 2× W31 stall cascade** (`+7` cleanup cycles). In `1000004`, skipping **5** late bigs (`10` cleanup splits!) drags `best` to `316t`, whereas `final` fixes the big-skip selection on the exact same seed and cuts **12 ticks (`304t`)**.
- **Dynamic Wave 30 Dim in action (`seed 1000025` vs. `seed 1000024`):** In `1000025`, `W30 S-E` expires naturally at `t=296` right alongside the final `W30 E` split dying at `t=295` (`0` ticks lost). In `1000024` (one of only `2/200` misses), three late Tome snipes roll `6/8` on `W30 S-W` before it pops at `t=296`, costing 1 cycle (`+4t`).

---

## Myths We Tested and Ruled Out

1. **"The bot can't tell `<= W25` smalls from `W26–28` smalls because `checks_blocked` saturates."** — **False.** Even when comparing pairs of smalls with *identical* `checks_blocked` and `dim_safe == 1`, the bot still avoids `<= W25` crabs **`97.5%`** on W26–28 and **`100.0%`** on W29–30 by reading continuous crab age directly. Hardcoding human dim presets or masks would actually *hurt* the bot by breaking its `W27 West` skip and Dynamic W30 Dim.
2. **"The HP-loss penalty forces the bot to waste attacks killing crabs right before they pop."** — **False.** Only `0.3–1.4%` of pillar kills happen at age `46–54` (and `0.0%` of aggro kills; `85%` of aggros die by age 20). Instead, the bot dodges explosions almost purely with movement — taking just `0.07` (Ranger) and `0.27` (Mager) pop hits out of `26.9` pops per raid (`0.26% / 0.98%` hit rate!).
3. **"Early W13–W14 stalls happen because the bot ignores the Wave 7 dim."** — **False.** The Wave 7 dim is `92.5%` obeyed. W13–W14 stalls happen because all five Wave 12 crabs plus W11/W13 crabs clog the 12-cap while single-target Obligator clearing lags behind human W12 Dinhs + W11/W12 dimming.

---

## What Would Close the Remaining Gap?

1. **Fix pre-cap training coverage (`~1.3–1.8t/ep` target, no simulator changes needed):** Add a pre-Wave-13 snapshot point (`W12`) and per-wave replay floors to the prioritized replay sampler (`PLR`) so Waves 11–14 get the same training focus as Waves 23–25.
2. **Two small observation upgrades for the next model version (`~1.0–2.0t/ep` target):**
   - Include a living big crab's **natural-pop split lifetime (`+52t`)** in its room-blocking feature so the bot can accurately price the cleanup cost of skipping `W25 East` or `W29 South`.
   - Keep a live **Wave 29 expiry countdown (`wave_tick[29] + 52 - t`)** visible after Wave 29 spawns (that slot currently zeroes out once W29 starts), unlocking the Wave 31 North Mage age-26 flip rule and sharper late-cleanup decisions.
