# Nylocas Room Viewer — GitHub Pages (`docs/`)

Configure GitHub Pages as **Deploy from a branch -> `/docs`**.

## Contents
- `.nojekyll` — disables Jekyll processing so all static assets serve verbatim.
- `index.html` — self-contained start page & viewer with bundled sprites, Raid Compendium tab, and eval Web Worker.
- `v7c_eval.bin`, `eval_worker.js`, `eval_runtime.js`, `obs_builder.js`, `eval_tables.json` — Stockfish-style browser eval assets (live relative fetch `./v7c_eval.bin`).
- `compendium/index.json` — compact columnar Raid Compendium index (bootstrapped from the 11 showcase raids in `examples/`; `is_bootstrap: true`, `replays_base_url: "./examples/"`).
- `examples/manifest.json` — ordered 10-bucket boss spawn index (`296t..332t`, step 4) + sample recording(s).
- `examples/*.json` — lazy-loaded replay JSON files fetched on click.

## Raid Compendium (ingest ~1,000+ model-generated raids)

`index.html` fetches `./compendium/index.json` at runtime, so ingesting a full batch of raids requires **zero HTML rebuild**:

```powershell
python -m nylo compendium <raids_dir> `
  --out docs/compendium `
  --gzip-replays `
  --model-label <name>
```

- `--gzip-replays` compresses each replay to `.json.gz` inside `docs/compendium/raids/` (~24x smaller; ~1,000 raids fit in ~52 MB for GitHub Pages) and flips `meta.is_bootstrap` to `false`.
- `--replays-base-url https://...` enables zero-copy mode pointing at an external HTTPS static host (e.g. R2, S3, or GitHub Release assets) instead of storing replays in git.
- `--eval-dir <dir>` joins optional matching `*.eval.json` / `*.eval.json.gz` sidecars for instant Stockfish eval (when omitted, the viewer's browser `v7c_eval.bin` computes live eval on click).
- Held-out test seeds `2_000_000..2_000_499` are rejected/flagged if encountered.

## Populate all 10 `p4v81u-ft-s0` examples once training finishes

```powershell
python -m nylo gh-pages `
  --model runs/p4v7c-ft-s0/best.pt `
  --eval-model runs/p4v7c-ft-s0/best.pt `
  --sample raids/fixtures/raid_b.json `
  --device cpu `
  --workers 16 `
  --seed-start 4000000 `
  --max-seeds 2000 `
  --ranger-takeoffs 2 --mager-takeoffs 0 `
  --ranger-book lunar --mager-book lunar `
  --runes configs/runes_both_lunar.json `
  --out docs
```

Pass `--stochastic` if a greedy checkpoint does not hit extreme buckets (`296t` / `332t`), and pass `--force-recollect` to overwrite previously collected slots (existing ready slots are kept by default). Held-out test seeds `2_000_000..2_000_499` are always rejected/skipped.
