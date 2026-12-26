# Painterly shader performance profile

Arcane post pass (`src/arcane.js`): Kuwahara brush-smear, depth AO, volumetric height fog,
chromatic fringe, posterise/ink/grain, plus quarter-res bloom. Profiled 2026-12-26.

## Environment and method — read this first

This sandbox has **no GPU** (`/dev/dri` absent, 2 vCPU, 4 GB RAM). All numbers below were taken
in headless Chromium on **SwiftShader** (ANGLE/Vulkan software rasterizer,
`ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)…))`). Absolute milliseconds are
therefore *not* representative of an integrated GPU — a 1080p frame that takes ~13 s here takes
single-digit ms on real hardware. What transfers is the **relative cost structure**: which
passes/features dominate, how cost scales with resolution and quality level, and the per-pixel
fetch/ALU inventory (Section 4), which is hardware-independent.

Two measurement traps were found and avoided:

- `gl.finish()` does **not** synchronize SwiftShader's deferred pipeline (reported 6 ms for a
  frame that actually takes ~13–28 s of shading). All timings here use a 1×1 `readPixels`
  barrier after each frame/segment, which forces completion.
- `EXT_disjoint_timer_query_webgl2` is exposed but its results never become available under
  SwiftShader, so timer-query timings are unusable here (they will work on a real GPU).

Scene: Monsoon mood, Main Gate view (`x50 y14 z7 yaw92`), **381,539 tris / 157 calls**,
flora density per quality level. Quality levels are the game's `Q`/`LV` ladders:
lv0–3 = painterly post at pixel-ratio caps 2/1.5/1/0.8, lv4–6 = direct rendering at 0.62/0.48/0.36.

Re-run on real hardware (integrated GPU included): `npm run dev`, serve the repo root statically
(e.g. `python3 -m http.server 8000`), open `dev.html`, then in the console:

```js
await prof({ w: 1920, h: 1080 })                 // all levels + segment split
await prof({ w: 1920, h: 1080, ablate: true })   // + per-feature ablations
await prof({ w: 1280, h: 720, levels: [2, 6] })  // spot checks
```

`window.prof` (in `src/dev.js`) uses the same readPixels sync, so it works on real GPUs too.

## 1. Frame time per quality level (SwiftShader, synced)

At 854×480 drawing buffer (lv0–3 all render at this size at DPR 1; only FX/flora differ):

| Level | Mode | Buffer | Median frame |
|---|---|---|---|
| lv0 | post, rad 1.5 paint .80 AO .8 | 854×480 | 3606 ms |
| lv1 | post, rad 1.3 paint .75 AO .8 | 854×480 | 3321 ms |
| lv2 | post, rad 1.15 paint .68 AO .5 (default) | 854×480 | 3535 ms |
| lv3 | post, rad 1.1 paint .55 AO .3 | 854×480 | 2826 ms |
| lv4 | direct | 529×298 | 2216 ms |
| lv5 | direct | 410×230 | 1652 ms |
| lv6 | direct | 307×173 | 1276 ms |

Resolution scaling (lv2 post): 640×360 → 1903 ms · 854×480 → ~3200 ms · 1280×720 → 5815 ms ·
1920×1080 lv0 anchor → 12914 ms (single rep; a 10-rep lv2 1080p run on this shared 2-vCPU box
averaged 28178 ms — treat 1080p anchors as order-of-magnitude, ±2× noise).

CPU issue time (no sync, lv2): ~3 ms/frame — JS encode + flora update + 157 draw calls is healthy.

## 2. Where the frame goes (segment split, lv2, 640×360)

| Segment | Median | Share |
|---|---|---|
| Scene render into HDR target | 1634 ms | ~89% |
| Bloom build (extract + 4 blur passes @ ¼ res) | 8 ms | ~0.4% |
| Painterly main pass | 183 ms | ~10% |

Cross-check: segment sum 1825 ms vs whole-shot 1903 ms (difference = flora update + JS).

**On this software renderer the scene dominates** because vertex processing and triangle
rasterization are exceptionally slow in CPU emulation. On a real integrated GPU that flips:
381k tris is trivial for hardware vertex units, while the main pass's ~37 texture fetches/pixel
(Section 4) become the bottleneck. Do not use the 89/10 split to budget a GPU — use `prof()` there.

## 3. Per-feature ablations (lv2, 854×480, base 2969 ms)

| Ablation | Frame | Δ vs base |
|---|---|---|
| base | 2969 ms | — |
| no Kuwahara (`uRad=0`) | 2908 ms | −2.0% |
| no AO (`uAO=0`) | 2936 ms | −1.1% |
| no fog (`uFogK=0`) | 3156 ms | +6.3% (noise) |
| no bloom (passes + composite off) | 2988 ms | +0.6% (noise) |
| no grade FX (poster+ink+CA off) | 2907 ms | −2.1% |
| main pass minimal (all of the above) | 2785 ms | −6.2% |

Noise band on this shared CPU is ±~6%, so individual features are 0–3% of frame here.
Within the main pass itself (~300 ms at 480p), the shares are approximately:
Kuwahara ~60 ms (20%), grade FX ~60 ms (20%), AO ~35 ms (12%), fog/bloom ≈ within noise,
and the irreducible remainder (curve/encode/split-tone/grain/depth reads) ~150 ms.
A repeat run at 640×360 (`profcheck`) gave mainMinimal −17% — same conclusion, wider error bars.

## 4. Per-pixel cost inventory (hardware-independent)

Worst-case path (lv2, monsoon, AO+fog on), counted from `src/arcane.js`:

- **Texture fetches ≈ 37/px**: colour 21 (raw 1 + Kuwahara 16 + CA 2 + ink 2),
  depth 13 (centre 1 + AO neighbours/taps 10 + ink 2), bloom 3 (composite 1 + CA 2)
- **Kuwahara**: the 4×4/quadrant loop keeps 4 taps per quadrant at every LV radius
  (1.1–1.5) = 16 fetches + mean/variance ALU per quadrant, every pixel
- **AO**: 6 hemisphere taps, each with a depth fetch, inverse-depth division and
  view-space reconstruction; plus 4 neighbour depth fetches and cross products
- **Fog**: 6 ray steps with `exp()` per step, plus `pow(sd,5)`/`pow(sd,48)` Mie terms
- **Encode**: `enc()` runs 3× per pixel (main + 2 CA taps) = **9 `pow()`/pixel**, plus 3 ACES curves
- At 1080p that is ~77M fetches/frame; uncached half-float reads alone would be ~620 MB/frame.
  On integrated GPUs (shared memory, ~30–50 GB/s, weak transcendental throughput) this pass —
  not the scene — is the expected bottleneck at 1080p, which matches the original concern.

## 5. Bloom is not the problem

Extract + 2×(H,V) separable blur at quarter resolution measured 8 ms at 360p (0.4% of frame)
and scales down with pixel count. Keep it.

## 6. Recommendations (in priority order)

1. **Measure on the target integrated GPU first** with `prof({w:1920,h:1080,ablate:true})` —
   five minutes, and it replaces Sections 1–3's software proportions with true GPU ones.
2. **Half-res Kuwahara**: compute quadrant mean/variance at 50% res and upsample — removes
   ~12 of 16 full-res taps. The effect is a brush smear; half-res is visually near-identical.
3. **Cut `pow()` in `enc()`**: 9/pixel is the single most expensive ALU item on integrated
   GPUs. Cheaper sRGB approximation, or do CA taps in display space from the already-encoded
   main sample instead of re-curving two extra HDR samples.
4. **AO**: 6 taps → 4 at lv2/lv3, or drop depth AO entirely at lv≥2 (vertex AO is already
   baked into `ao.bin` and applied to geometry). AO is also a prime half-res candidate.
5. **Fog**: scale steps per LV (6/5/4/3) and/or compute at half res — fog is smooth by nature.
6. **Pixel-ratio ceilings**: lv0 at DPR 2 renders 3840×2160 through this shader. Cap the
   drawing-buffer ratio at 1.5 for integrated GPUs, or let the auto-tuner start lower
   (it starts at lv2, which is fine).
7. Scene-side (only dominant under software rendering): 381k tris/157 calls is light for real
   GPUs; no action needed.

## Data files

Raw results: `/tmp/prof-results.json` (session scratch). Reproduce anytime with `window.prof()`.

## 7. Optimizations applied (controlled pass, 2026-12-23)

Each change was applied one at a time, with before/after screenshots at the Monsoon gate
and bus yard and segment timings at 854×480 (SwiftShader; main-pass segment shown).
Kept only where the look was unchanged.

| # | Change | Main segment | Verdict |
|---|--------|--------------|---------|
| 1 | Half-res Kuwahara pre-pass (16-tap quadrant filter at ½ res, sampled once in main pass) | 344 → 206 ms (−40%) | Kept — screenshots identical |
| 2 | Single sRGB encode (CA blended in linear HDR before one `enc(curve(c))`; 9→3 `pow()`/px, bloom still in CA taps) | 206 → 200 ms | Kept — identical; real saving expected on GPU (MUFU-bound) |
| 3 | AO taps by quality (6 at lv0/lv1, 4 at lv2/lv3) | 200 → 195 ms | Kept — contact shadows unchanged |
| 4 | Fog steps by quality (6/6/4/3 per lv0–lv3) | 195 → 204 ms (noise) | Kept — visually identical; fewer loop iterations on real hardware |
| 5 | lv0 DPR cap 2.0 → 1.5 | n/a (testbed DPR=1) | Kept — 2560×1440 vs 1920×1080 renders visually indistinguishable through the painterly post; −44% fill on Retina-class displays |

Net main-pass cost at lv2: **344 → ~200 ms (−42%)** on the software testbed, with no visible
change to the Arcane look in gate/bus/evening comparisons. Post-optimization totals at
854×480 (scene-dominated on SwiftShader, so noisy): lv0 3309, lv1 3372, lv2 3292, lv3 3220 ms.

Not done: on-hardware re-benchmark (still required before any FPS claim — see §6.1),
half-res AO/fog (unneeded until hardware data says so).

**Status: NOT pushed.** These are local, uncommitted changes on `arena/5c5b837e-fps`
(`src/arcane.js`, `src/game.js`, `src/dev.js` profiler hooks, this report) pending
real-hardware validation.
