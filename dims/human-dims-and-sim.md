# How Human Dims Work (and What the Bot Can Actually See)

To compare human Nylocas dimming against our RL bot fairly, you need two things: the exact **human dim schedule** from *Advanced Nylos*, and a clear picture of **what information the bot actually receives** about crab timers, room caps, and pop damage.

---

## The Short Version

- **Simulator physics are tick-exact:** Smalls/splits pop and despawn at age **52 ticks (`31.2s`)**; bigs pop at age **52** and drop 2 splits at age **55 (`33.0s`)**. Despawns resolve *before* wave cap checks (`12` through W20, `24` from W21 onward), matching OSRS and Nyloer down to the exact tick.
- **Every human dim preset in *Advanced Nylos* checks out to `0` ticks** against the room's wave schedule (`W7 → W13`, `W11/+4 → W18`, `W12/+4 → W19`, `W14 → W20`, `W20–21 4-set → W25–28`, `W22 → insta-29`, `W25 → W30–31`, and `29/0` for cleanup).
- **What the bot sees:** Every alive crab exposes its exact **age**, **ticks until expiry**, **aggro vs. pillar status**, **next style & ticks until style flip**, **number of upcoming wave checks it blocks**, and a **`dim_safe` flag** (which is always `1` for smalls before Wave 29, then turns into an exact dynamic `29/0` cleanup dim once Wave 29 spawns).
- **Three real quirks in what the bot sees & optimizes:**
  1. For living **bigs**, `checks_blocked` only counts until the big itself pops (`+55t`), ignoring the extra **`+52t`** its two splits live if left alone.
  2. Once Wave 29 spawns, the `ticks_to_w29` room timer zeroes out — so the bot no longer has a direct room-level countdown to `t_29 + 52` (needed for the Wave 31 North Mage age-26 flip rule).
  3. Taking a single pop explosion (`15–21` dmg) carries a steep reward penalty equivalent to **`4.1–4.9` ticks of boss time** even at full HP, and standard GAE (`LAMBDA = 0.96`) passes only **`12%`** direct credit across a full 52-tick dim window.

---

## 1. Core Concepts in *Advanced Nylos*

### Natural Lifetimes & Room Cap
- **Small / split Nylocas:** Explodes (`15–18` AoE, $5 \times 5$, ignores prayer) and despawns at **`age = 52` ticks (`31.2s`)**.
- **Big Nylocas:** Explodes (`18–21` AoE, $7 \times 7$, ignores prayer) at **`age = 52` ticks**, then despawns and spawns **2 small splits** at **`age = 55` ticks (`33.0s`)**. Those splits live up to another `52` ticks (`spawn + 107` total).
- **Cap checks:** Run every `4` ticks (`2.4s`, anchored to Wave 1 at tick 4). The cap is **`12`** for Waves 1–20 and **`24`** starting at **Wave 21**. Because despawns happen *before* the cap check on the same tick, a crab spawned at `t_dim` expires on `t_dim + 52` and does **not** block a wave check on `t_dim + 52`.

### Dims, Expiries, Highlights & Nulls
- **Dimming (Nyloer plugin):** Darkens all crabs spawned on or before a `(wave, +offset)` cutoff to signal *"these will expire naturally before the next key wave check or before cleanup ends — spend your attacks on undimmed crabs instead."* Experienced players still break dims selectively (e.g., Ranger cleaning dimmed range splits to push Wave 29 or filling ticks before a prefire).
- **"The Expiry" (Cleanup Deadline):** Cleanup starts on **Wave 29** (not Wave 31). "The expiry" is when Wave 29 smalls naturally expire (`t_29 + 52`), giving boss spawn `B = t_29 + 68`. Every stall before Wave 29 shifts the expiry and boss spawn by `+4` ticks (`2.4s`):

| Stalls before W29 | W29 Spawn | Cleanup Expiry (`t_29 + 52`) | Boss Spawn (`t_29 + 68`) | Human Shorthand / Dim Preset |
|---:|---|---|---|----|
| `0` (`insta 29`) | `228t` (`2:16.8`) | `280t` (`2:48.0`) | **`296t` (`2:57.6`)** | `257` expiry (`29/0` dim) |
| `1` | `232t` (`2:19.2`) | `284t` (`2:50.4`) | **`300t` (`3:00.0`)** | `300` expiry (`28/8` or `29/0`) |
| `2` | `236t` (`2:21.6`) | `288t` (`2:52.8`) | **`304t` (`3:02.4`)** | **`302 dim` (`28/12` = `27/20`)** |
| `3` | `240t` (`2:24.0`) | `292t` (`2:55.2`) | **`308t` (`3:04.8`)** | **`304 dim` (`28/16` = `27/24`)** |
| `4` | `244t` (`2:26.4`) | `296t` (`2:57.6`) | **`312t` (`3:07.2`)** | **`307 dim` (`28/20` = `27/28`)** |
| `5` | `248t` (`2:28.8`) | `300t` (`3:00.0`) | **`316t` (`3:09.6`)** | `309` expiry (learner floor) |
| `6` | `252t` (`2:31.2`) | `304t` (`3:02.4`) | **`320t` (`3:12.0`)** | `312` expiry |
| `7` | `256t` (`2:33.6`) | `308t` (`3:04.8`) | **`324t` (`3:14.4`)** | `314` expiry |
| `8` | `260t` (`2:36.0`) | `312t` (`3:07.2`) | **`328t` (`3:16.8`)** | `316` expiry |
| `9` | `264t` (`2:38.4`) | `316t` (`3:09.6`) | **`332t` (`3:19.2`)** | `319` expiry |

- **Highlights & Nulls:** Highlights mark key decision bigs (such as `E22, S23, W22` before deciding W24 Tbow vs. BP→Tome). **Nulling** (AoE splashing an off-style crab with Bulwark/Chins/Barrage so you can no longer damage it) is used intentionally when your partner will clean that style (e.g., Ranger chinning south during cleanup).

---

## 2. The Complete Wave-by-Wave Human Dim Schedule

Every zero-stall dim below was verified against the room's wave schedule (`wave 1 = tick 4`) and lands on its target wave check with **`0`-tick error**:

| Dim Preset (`wave / +offset`) | Zero-Stall Dim Tick | Small Expiry (`+52`) | Exact Target Event | Tactical Purpose & Exceptions |
|---|---:|---:|---|---|
| **W7 / +0** | `40` | `92` | **W13 spawn (`92`)** | **Push W12–13 without stalling.** One W12 stall usually chains into a second W12 stall and delays W12 Dinhs. Ignore `<= W7` smalls; focus `W8–12`. |
| **W11 / +4** | `80` | `132` | **W18 spawn (`132`)** | **Push W18 (zero-stall pre-cap).** Separates `s12` splits that expire by W18 from later `s12` splits that block W18. |
| **W12 / +4** (`exec-48`) | `88` | `140` | **W19 spawn (`140`)** | **Push W19 & gate W18 prefire.** Shows which `W12/s13` crabs expire before W19 and tells Ranger if `<= 4` undimmed smalls remain to safely prefire W18 W big. (`W12 S` big pops at `136`, splits `139`.) |
| **W14 / +0** (`exec-44`) | `100` | `152` | **W20 spawn (`152`)** | **Push W20 (final 12-cap check).** Turns on once W19 spawns; separates crabs expiring by W20 from W15–16 threats. |
| **W17–W19 Big Discipline** | `120–140` | Big split `175–195` | **W21 cap jump (`168`)** | Killing a big adds `+1` net crab (`-1 big + 2 splits`). Leaving W17 bigs alone lets them pop at `172` and split at `175` — *after* W21 doubles cap `12 → 24`. W19 prefires wait until 1t before flicker so splits land after W20. |
| **W20–21 4-Set:** `20/0`, `20/+8`, `20/+12`, `21/+4` | `152, 160, 164, 172` | `204, 212, 216, 224` | **W25, W26, W27, W28** | **Minimize W24–W27 stalls.** Follow strictly on north crabs; still clear south obstructors for W22 Dinhs. |
| **W22 / +0** | `176` | `228` | **Insta W29 (`228`)** | **Play for insta-29 & avoid baited Dinhs.** Stops Mager from wasting W24/25 Dinhs on expiring `s20–22` melees; Ranger ignores dimmed rangers after W23 prefire. |
| **W25 / +0** *(or W26/0 Mage QoL)* | `204` (`212`) | `256` (`264`) | **Spawn W31 before W25–27 bigs pop** | **Prevent late big-pop chain stalls.** Keeps Ranger ranging (`s24+` dimmed range OK to push W29, ONLY mage `s26+`); Mager focuses `s26/27+`. |
| **Cleanup:** `28/12\|16\|20` (`27/20\|24\|28`) + **`29/0`** | `236/240/244` (`+228`) | `288/292/296` (`+280`) | **Cleanup expiry (`302/304/307` + `insta 29`)** | **Most important dim.** Every attack after W29 goes into undimmed W30/31 spawns, post-W29 splits, and late bigs so cleanup finishes by `t_29 + 52`. |
| **W31 North Mage Flip** | — | Flip at `t_31 + 26` | Compare `t_31 + 26` vs `t_29 + 52` | `W31 E-N` & `W-N` become mage at age 7 and **flip to range at age 26 (`+15.6s`)**. Kill as **range** after age 26 if `t_31 + 26 < t_29 + 52`, else kill as **mage** before age 26. |

### Legitimate Gear Differences Between *Advanced Nylos* Humans and the Bot
Before calling a difference a "mistake," remember the bot's loadout:
- **No Ice Barrage, Shadow, Surge Pot, or Energy Transfer:** Both bot roles enter on Lunar (pre-swapped to Arceuus), both carry **Zorya's Tome** (`3t` magic; Ranger also uses its `2t` spec bursts), and Mager carries **Obligator** (`3t` Smash + `5t` 3-tile line Thrust).
- **Pre-room `t=0` Death Charge & Dual Heal Other:** Both roles use `t=0` pre-barrier DC, trade `Heal Other` at `t=2` and `t=12`, and hide mid-room Spellbook Swaps inside Bulwark/Thrust `5t` cooldowns.
- **Boss-spec target (`60%` on both roles):** The bot is explicitly scored on entering boss with `>= 60%` projected spec.

---

## 3. What the Bot Sees & How Scoring Shapes Its Dim Decisions

### What the Bot Directly Observes on Every Crab
Every alive (or dying) crab gives the model:
- **`age`** (`(t - spawn) / 55`) and **`ticks_to_expire`** (`(expire - t) / 55`) — exact deterministic timers.
- **`chases_me` / `chases_partner`** — exact aggro vs. pillar status from tick 0.
- **`next_style` & `ticks_to_change`** — exact upcoming style flip (including the W31 age-26 flip).
- **`dying` & `incoming`** — whether a crab is dying and how much damage is already in flight.
- **`dim_safe`** — `1.0` for all living smalls before Wave 29 (no pre-W29 signal), then switches on Wave 29 to an **exact dynamic `29/0` cleanup dim** (`1.0` for `spawn <= wave_tick[29]`, `0.0` for W30/31 spawns, post-W29 splits, and bigs).
- **`checks_blocked`** — fraction of upcoming wave checks (`w..31`) blocked before the crab expires. Separates W7 through W22 dims cleanly in `1/13` steps.
- **Room & lookahead state:** Current tick, wave, alive count, cap, stalls, 4-wave spawn lookahead, and boss-time lower bound.

### Observation & Reward Quirks That Matter
1. **Living bigs' split span isn't in `checks_blocked`:** For a living big, `checks_blocked` stops at `expire + 2` (`spawn + 57`), omitting the `+52t` lifetime of its 2 natural-pop splits (`spawn + 107`). That makes skipping late bigs like `W25 East` look cheaper than it really is.
2. **`checks_blocked` saturates on W23–W29 smalls (but the bot overcomes it):** Every small spawned from W23 onward expires past `W31_est`, so on W27 they all share `checks_blocked = 4/13` and `dim_safe = 1.0`. Empirically, the bot still separates `<= W25` from `W26–28` smalls **`97.5–100%`** by reading continuous `age` / `ticks_to_expire` directly.
3. **`wave_tick[29]` disappears from room features after Wave 29:** Once W29 spawns, `ticks_to_w29` drops to `0.0`, removing the direct room-level countdown to `t_29 + 52`. (The bot can only infer it indirectly while `dim_safe == 1` crabs are still alive.)
4. **No dim-based action masks:** Every live non-ragged crab is attackable every tick; all dimming behavior is 100% learned.
5. **Reward & credit assignment:**
   - **Exact room speed (`GAMMA = 1.0`):** Letting a crab expire naturally without causing a stall or extending cleanup has **zero** time penalty. Healthy pillars (`> 100/280 HP`) also have zero chip penalty, aligning cleanly with dimming.
   - **Steep pop-damage penalty (`-0.005/HP`):** Tanking one small pop (`~16.5` dmg) costs **`~4.1` ticks** of boss time in reward (`~4.9` ticks for a big pop), even at `99 HP`. Rather than wasting late attacks to prevent pops, the bot responds with ultra-tight movement avoidance.
   - **52-tick credit horizon (`LAMBDA = 0.96`):** Over a full 52-tick dim lifetime, `0.96^52 = 12%` of credit propagates directly (88% relies on the value critic), and the replay sampler (`PLR`) captures `0%` of snapshots before Wave 14 — explaining why pre-cap dims (`W11/+4`, `W12/+4`) lag behind post-W20 dims.
