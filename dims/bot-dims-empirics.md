# The Data: 600 Bot Raids vs. Human Speedruns

This page backs up the findings in the Joint Audit with the full numbers across **600 deterministic greedy raids** (`200` validation seeds × 3 checkpoints: `p3v7c_base_s0` at `it600`, `p4v7c_ft_s0_best` at `it1080`, and `p4v7c_ft_s0_final` at `it1200`), compared directly against **23 recorded human duo raids** (including `raid_b` at `320t` and the top-3 human speedruns averaging `317.3t`).

---

## The Short Version of the Numbers

- **Polish (`it600 → it1080 → it1200`) cut `-5.44` to `-6.20` ticks mainly by learning to dim and skip bigs:** Natural expiries climbed from `22.36 → 26.16 → 26.71` per raid, **big-crab natural expiries quadrupled (`1.35 → 4.84 → 5.28`)**, Wave 29 holds dropped `58%` (`1.92 → 0.80`), early stalls halved (`1.18 → 0.58`), and post-W31 hits on doomed non-aggro crabs fell to **`0.27/raid` (`99.1%` adherence)**.
- **Post-W20 dims are `92–100%` mastered** — including **`97.5–100%`** separation of `<= W25` vs. `W26–28` smalls even when their `checks_blocked` and `dim_safe` features are identical.
- **Two superhuman innovations stand out:** skipping `W27 West` (`97.5–98.5%` vs. human `0%`) nets **`-4.07t`** against top-3 humans by trading `+1.4` cleanup cycles for `-2.5` Wave 29 holds; and the bot's **Dynamic Wave 30 Dim** (`W30 S-E/S-W` expiring `15–17%`) is free on **`96%`** of triggered raids (`0.04t/raid` sole cost).
- **Two measurable headroom pockets remain:** pre-cap **W13–W14 early stalls (`54.7%` of all early stalls, `+5.38t` when triggered)** + `W11/+4` & `W12/+4` dim leaks (`21–31%`); and post-W29 **W30/W31 stall cascades (`2.77–2.92/raid`)** + over-skipping `W25 East` (`+0.76t` to `+2.17t` slower on clean pre-W25 raids).

---

## 1. Headline Dim & Expiry Progression (`val200` vs. Human Replays)

| Metric (mean per raid unless noted) | Base Bot (`it600`) | **Polished Bot (`best`, `it1080`)** | Polished Bot (`final`, `it1200`) | Top-3 Humans (`raid_a/b/ddbe`) | Human `raid_b` | All 23 Human Duos |
|---|---:|---:|---:|---:|---:|---:|
| Clear Rate | `100.0%` (`200/200`) | **`100.0%`** (`200/200`) | `100.0%` (`200/200`) | `100%` | `100%` | `100%` |
| **Boss Spawn IQM (95% CI)** / mean | `318.44 [317.48, 319.40]` / `318.50` | **`313.00 [312.08, 313.76]`** / `313.26` | `312.24 [311.36, 313.16]` / `312.62` | — / `317.33` | `320` | `341.85` / `345.57` |
| Best / Median / p90 / Worst | `304 / 320 / 328 / 336` | **`300 / 312 / 320 / 328`** | `300 / 312 / 320 / 332` | `316 / 316 / — / 320` | `320` | `316 / 344 / — / 393` |
| Early stalls (`<= W28`) | `1.18` | **`0.74`** | `0.58` | `0.67` | `0.00` | `5.78` |
| **W29 holds (`W28 → W29`)** | `1.92` | **`0.84`** | `0.80` | `3.33` | `5.00` | `3.04` |
| Post-W29 stalls (`W30 + W31`) | `3.58` (`2.16 + 1.43`) | **`2.77`** (`1.88 + 0.90`) | `2.92` (`1.93 + 1.00`) | `2.00` (`1.33 + 0.67`) | `3.00` (`1 + 2`) | `3.26` (`1.61 + 1.65`) |
| **Cleanup cycles past W29 expiry** | `+2.53` (`<= 0: 9.5%`) | **`+2.73`** (`<= 0: 4.5%`) | `+2.77` (`<= 0: 2.5%`) | `+1.33` (`0.0%`) | `+1.00` (`0%`) | `+3.52` (`4.3%`) |
| **Total Expiries / 206 (%)** | `22.36 ± 3.21` (`10.9%`) | **`26.16 ± 3.63`** (`12.7%`) | `26.71 ± 3.15` (`13.0%`) | `38.67` (`18.8%`) | `40` (`19.4%`) | `42.39` (`20.6%`) |
| — Wave smalls (`/77`) / Splits (`/86`) | `6.35` / `14.65` | **`8.60` / `12.71`** | `8.71` / `12.72` | `8.67` / `20.00` | `7` / `23` | `10.04` / `21.57` |
| — **Wave bigs (`/43`)** | `1.35` | **`4.84`** | **`5.28`** | `10.00` | `10` | `10.78` |
| — Aggro (`/35`) / Pillar (`/171`) | `0.01` / `22.35` | **`0.00` / `26.16`** | `0.00` / `26.71` | — | — | — |
| Wasted on expired (crabs / atks / HP) | `3.92` / `2.83` / `15.4` | **`3.88` / `3.00` / `14.9`** | `3.83` / `3.03` / `14.3` | `3.00` / `3.33` / — | `4` / `5` / — | `6.70` / `7.87` / — |
| Pop hits / raid (`Ranger / Mager`) | `0.145 / 0.385` | **`0.150 / 0.270`** | `0.070 / 0.265` | — | — | — |
| Post-W29 `dim_safe==1` atks (`non-aggro`) | `9.01` (`5.71`) | **`8.33`** (`4.78`) | `8.57` (`4.92`) | `5.33` | `7` | `8.00` |
| **Post-W31 `dim_safe==1` atks (`non-aggro`)** | `1.63` (`0.62`) | **`0.76`** (`0.28`) | `0.77` (`0.27`) | — | — | — |

*Paired gain on identical seeds:* `ft_best - base = -5.44t [-6.56, -4.32]`; `ft_final - ft_best = -0.76t [-1.92, +0.48]`. (Single training seed `s0`; CIs reflect validation-seed variance across 200 seeds.)

---

## 2. Targeting Priorities & Wave-by-Wave Dim Adherence

### How the Bot Ranks Targets by Room Phase (`p4v7c_ft_s0_best`, when `>= 2` same-style crabs are legal)

| Phase | Pick undimmed (`dim_safe=0`, all / smalls) | Pick big vs. small | Pick aggro vs. pillar | Pick fresher (`>= 4t` newer) | Pick closest | Override distance (`fresher & farther`) |
|---|---:|---:|---:|---:|---:|---:|
| **ALL** | `55.5%` / **`86.7%`** | `41.0%` | `49.6%` | `66.5%` | `69.3%` | `16.0%` |
| `W1–W11` | `44.8%` / — | `44.8%` | `49.9%` | `54.2%` | `86.5%` | `6.7%` |
| `W12–W20` | `37.8%` / — | `37.8%` | `38.5%` | `53.3%` | `70.0%` | `14.6%` |
| `W21–W28` | `51.0%` / — | `51.0%` | `62.2%` | `62.9%` | `65.6%` | `15.2%` |
| `W29–W30` | `50.4%` / `59.3%` | `21.1%` | `47.6%` | `70.6%` | `70.6%` | `12.8%` |
| **`W31+ cleanup`** | **`97.1%`** / **`96.5%`** | `36.5%` | **`87.2%`** | **`87.9%`** | `54.2%` | **`41.7%`** |

From `base → ft_best`, post-W31 undimmed targeting jumped `90.3% → 97.1%` (Ranger `82.0% → 96.7%`), fresher-target selection jumped `71.0% → 87.9%`, and overriding distance to snipe fresher crabs jumped `25.7% → 41.7%`.

### Exact *Advanced Nylos* Dim-Rule Adherence
Measured as **`%` of attacks choosing a dimmed small** when *both* a dimmed small and an undimmed same-style target were legal (**lower = stricter dim adherence**; `All / Non-aggro smalls`):

| Human Dim Rule (Window) | Base Bot | **Polished Bot (`best`)** | Polished Bot (`final`) | Verdict |
|---|---:|---:|---:|---|
| **W7/+0 → W13** (`W8–W12`) | `9.9% / 6.9%` | **`10.2% / 7.6%`** | `9.9% / 6.2%` | **Mastered (`92–94%` obeyed)** |
| **W11/+4 → W18** (`W12–W17`) | `38.2% / 28.6%` | **`33.9% / 31.4%`** | `32.8% / 21.0%` | **Weakest dim (`21–31%` non-aggro leak)** |
| **W12/+4 → W19** (`W13–W18`) | `25.1% / 11.0%` | **`23.4% / 21.3%`** | `28.3% / 30.6%` | **Moderate leak (`21–31%` non-aggro)** |
| **W14/+0 → W20** (`W15–W19`) | `52.6% / 34.8%` | **`51.9% / 34.4%`** *(W18: `6.6%`, W19: `5.3%`)* | `57.0% / 39.5%` *(W19: `0.0%`)* | **Valid:** clears W14 on W15–16, ignores `93–100%` on W18–19 |
| **W20/+0 → W25** (`W21–W24`) | `3.3% / 9.3%` | **`1.0% / 2.4%`** | `0.3% / 0.7%` | **Mastered (`98–99%`)** |
| **W20/+8 → W26** (`W21–W25`) | `11.5% / 21.8%` | **`7.5% / 16.0%`** | `7.1% / 14.1%` | **Strong (`84–93%`)** |
| **W21/+4 → W28** (`W22–W27`) | `35.6% / 45.2%` | **`23.3% / 26.5%`** | `19.6% / 21.9%` | **Steady gain (`45% → 22%`)** |
| **W22/+0 → insta-29** (`W23–W28`) | `14.3% / 25.2%` | **`7.8% / 16.1%`** *(R: `11.7%`, M: `5.4%`)* | `7.2% / 11.7%` *(R: `8.1%`, M: `6.6%`)* | **Mastered (`92–93%`, Mager stricter than Ranger)** |
| **W25/+0 → W30–31** (`W26–W28`) | `3.9% / 5.3%` | **`1.4% / 1.6%`** | `1.7% / 2.0%` | **Mastered (`98–99%`)** |
| **W25/+0 → W30–31** (`W29–W30`) | `2.8% / 5.8%` | **`0.0% / 0.0%`** (`0/596`) | `0.6% / 0.9%` | **Near-perfect (`99–100%`)** |
| **Saturation stress test** (`<= W25` vs. `W26–28` with identical `checks_blocked` & `dim_safe=1`) | `W26–28: 6.3%`; `W29–30: 10.4%` | **`W26–28: 2.5%` (`11/445`)**; **`W29–30: 0.0%` (`0/114`)** | `W26–28: 2.5%`; `W29–30: 1.7%` | **Overcome:** reads continuous age/expiry directly |
| **W29/+0 push** (`W29–W30`) | `41.1% / 24.5%` | **`49.6% / 18.0%`** *(R: `28.5%`, M: `5.1%`)* | `48.4% / 15.0%` *(R: `24.4%`, M: `3.9%`)* | **Valid cap-24 push:** `99.1%` happen at `22+` alive |
| **W29/+0 cleanup** (`W31+`) | `9.7% / 3.9%` | **`2.9% / 0.9%`** *(R: `1.4%`, M: `0.3%`)* | `3.1% / 1.0%` *(R: `1.5%`, M: `0.4%`)* | **Near-perfect (`99.0–99.1%` non-aggro)** |

---

## 3. Big-Crab Skip Portfolio, Stall Forensics & Cleanup Bottlenecks

### Per-Slot Big Natural Pop Rate (Humans vs. Bot)

| Big Crab (Style) | All 23 Humans | Top-3 Humans (`raid_b`) | Base Bot | **Polished Bot (`best`)** | Polished Bot (`final`) | Conditional Effect in `best` (`Skip` vs. `Kill`) |
|---|---:|---:|---:|---:|---:|---|
| **`W12 South`** (melee) | `73.9%` | `100%` (`100%`) | `0.5%` | **`9.0%`** | `12.0%` | `316.4 vs 312.9` (`final: 312.3 vs 312.7`); killed `88–91%` (`156` Obligator primaries vs `1` Bulwark primary across `182` kills). |
| **`W15 South`** (mage) | `91.3%` | `100%` (`100%`) | `0.0%` | **`0.0%`** | `1.5%` | Killed early by Tome; present in `100%` of W17 stalls. |
| **`W17 East`** (mage) | `95.7%` | `100%` (`100%`) | `1.0%` | **`0.0%`** | `0.5%` | Killed early by Tome. |
| **`W17 South`** (mage) | `91.3%` | `100%` (`100%`) | `5.5%` | **`60.5%`** | **`69.0%`** | Pops `t=172`, splits `175` after W21 cap jump; W17 stalls fell `25 → 19 → 10`. |
| **`W17 West`** (mage) | `91.3%` | `100%` (`100%`) | `10.0%` | **`79.5%`** | **`90.0%`** | **`-1.1t`** (`313.0 vs 314.1`), early stalls `0.70 vs 0.90`. |
| **`W20 East` / `W23 East`** | `78% / 78%` | `100% / 100%` | `0% / 0%` | **`0% / 0%`** | `0% / 0%` | Fast dual-Tome/Obligator kills; W21–28 stalls only `0.055/ep` (`best`), `0.025/ep` (`final`). |
| **`W25 East`** (mage→melee) | `95.7%` | `100%` (`100%`) | `5.5%` | **`37.0%`** | `49.0%` | On `0` pre-W25 stalls: **`+0.76t`** slower in `best` (`310.59 vs 309.83`), **`+2.17t`** slower in `final` (`310.90 vs 308.73`). |
| **`W26 East`** (perm mage) | `91.3%` | `100%` (`100%`) | `16.5%` | **`94.0%`** | **`95.5%`** | Cuts W29 holds (`0.82 vs 1.25` in `best`; `-1.2t` boss in `final`). |
| **`W27 East`** (mage→melee) | `91.3%` | `66.7%` (`0%`) | `6.5%` | **`89.0%`** | **`94.5%`** | Cuts W29 holds `1.86 → 0.72` (**`-2.9t`** boss in `best`). |
| **`W27 West`** (perm mage) | `17.4%` | **`0.0%`** (`0%`) | `72.5%` | **`97.5%`** | **`98.5%`** | **Superhuman innovation:** `-2.5` W29 holds vs. top humans (`-2.1t` boss in `final`). |
| **`W29 South`** (melee) | `13.0%` | `0.0%` (`0%`) | `2.0%` | **`3.5%`** | `5.5%` | Rare pop (`end +3.91 vs +2.71`, offset by `0` W29 holds). |

### Where Stalls & Cleanup Delays Actually Happen
- **Early stalls (`0.74/raid` in `best`, `0.58/raid` in `final`; correlation `r = +0.60..+0.64` with boss time — the #1 predictor of a slow raid):**
  - **W13 (`32`) + W14 (`49`) = `54.7%` of all early stalls in `best`** (`53.4%` in `final`). Raids that stall W13 or W14 finish **`+5.38t`** slower (`+4.53t` in `final`).
  - At W13/14 stalls, all five `W12` crabs (`4.94–5.00`) plus W11/W13 crabs clog the 12-cap (`<= W7` crabs average just `0.04–0.12`).
- **What actually finishes last when cleanup runs past W29 expiry (`191/200` raids in `best`):**
  - **`74.1%` (`141.5/191`)** end on a killed post-W29 split — mostly from naturally popped **`W27 East` (`45.3`)**, killed **`W30` bigs (`37.8`)**, popped **`W26 East` (`26.0`)**, and popped **`W25 East` (`9.0`)**.
  - **`13.4%`** end on a killed `W30` small, **`7.2%`** on an expired `W30` small, **`2.8%`** on an expired post-W29 split, and **`2.5%`** on a killed `W31` small.
- **Dynamic Wave 30 Dim counterfactual:** Across the `48/200` raids (`best`) and `54/200` raids (`final`) where `W30 S-E`/`S-W` expired naturally, they were the sole tick-costing crab on only **`2/200` raids (`0.04t/raid`)** — free on **`96%`** of triggered raids!
- **Wave 31 North Mage (`31:E-N`, `31:W-N`) flip rule:** When `t_31 + 26 < t_29 + 52` (`178/200`), the bot correctly waits for the age-26 range flip `89%/79%`. When `t_31 + 26 >= t_29 + 52` (`22/200`), it shows **`0%` adaptation** (still waits `91%/77%`, missing expiry on `86–94%` of those crabs; masked to `0.00–0.02t/raid` today by late splits).
- **Pop-damage avoidance without late-kill waste:** Age-at-kill drops smoothly with age (`age 46–54` sums to just `1.4%` of wave smalls, `1.0%` of splits, `0.3%` of pillar bigs in `best`, and `0.0%` of aggros), while positional dodging keeps pop hits to **`0.07` (Ranger) / `0.27` (Mager)** out of `26.9` pops per raid (`final`).

---

## 4. Five Concrete Seed Walkthroughs (`p4v7c_ft_s0_best`)

1. **`seed 1000038` — `300t` Exact W29 Expiry (`0` early stalls, `1` W29 hold, `1` late stall, `+0` end):** Kills `W25 East` early (`t=215`), skips `W26 East`, `W27 East`, and `W27 West`, clears all 6 late splits + `W30 S-E` by `t=283`, and finishes on the exact tick `W29 E-N` expires naturally (`t=284`).
2. **`seed 1000092` — `300t` Superhuman `W27 West` Skip (`0` early, `0` W29 holds, `2` late stalls, `+1` end):** Insta-29 (`t=228`), skips `W26 East`, `W27 East`, and `W27 West`, makes **`0`** post-W31 hits on dimmed crabs, and clears the last `W27 W` split at `t=284`.
3. **`seed 1000171` — `328t` Post-W29 Stall Cascade (`1` early, `0` W29 holds, `6` late stalls, `+7` end):** Enters W29 at `t=232` with `W25 East, W26 East, W27 East, W27 West` all alive, triggering **4× W30 + 2× W31 stalls** (`wt30=252, wt31=264`). Even here, `W30 S-E/S-W` expire for free at `t=304` while the final `W30 W` split dies at `t=310`.
4. **`seed 1000004` — `316t` in `best` → `304t` in `final`:** Insta-29 with `0` early stalls, but `best` skips **5** late bigs (`W25 E, W26 E, W26 S, W27 E, W27 W` = 10 cleanup splits!), stretching cleanup to `t=298` (`+5` end). `final` fixes big-skip selection on this exact seed and drops it to **`304t`** (`+2` end).
5. **`seed 1000024` vs. `seed 1000025` — Dynamic Wave 30 Dim Miss vs. Free Expiry:** In `1000024` (one of only `2/200` misses), three late Tome shots (`t=286, 293, 294`) roll `6/8` on `W30 S-W` before it pops at `t=296`, costing `+4t` (`312t` vs. `308t`). In `1000025`, `W30 S-E` expires at `t=296` right alongside `W30 E:s1` dying at `t=295` (`0t` lost).
