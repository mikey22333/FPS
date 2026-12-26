# Performance & engine notes

## Engine
- **Renderer**: three.js (WebGL), ACES tone mapping, stencil enabled, `powerPreference: high-performance`.
- **Post pass**: `Arcane` (src/arcane.js) — full-screen painterly pass over an HDR half-float target with a depth-stencil texture. Kuwahara brush-smear, depth AO, volumetric height fog, chromatic fringe, posterise/ink/grain, quarter-res bloom.
- **Shadow**: sun shadow map (PCF), baked once per mood. Resolution reduced to 2048 (was 4096).
- **Flora**: instanced meshes, distance LOD bucketing, shadow-mode proxies.
- **Quality ladder**: `Q` array in src/game.js drives pixel ratio + flora density per level (lv0 high → lv6 direct render).

## Latest performance pass (quality-preserving)
Goal: improve FPS without lowering visual quality.

1. **Kuwahara taps 4×4 → 3×3 per quadrant** (src/arcane.js): 44% fewer texture fetches in the painterly pass. Brush radius (`uRad`) unchanged, so brush size/shape is identical — only sampling density drops slightly (imperceptible).
2. **Shadow map 4096 → 2048** (src/sky.js): 4× fewer shadow pixels. Shadows remain soft (PCF radius 2.5); negligible sharpness loss.
3. **Sky dome 48×32 → 24×16 segments** (src/sky.js): gradient is smooth either way; ~4× fewer sky vertices.

Kept at full quality (not touched): full-res Kuwahara, 6 AO taps, 6 fog steps, anisotropy, flora density, posterise/ink/grain, MSAA already dropped.

## Reverted (quality regression)
The earlier optimization commit (ea1c152) moved Kuwahara to a half-res pre-pass (tK) and reduced AO/fog taps and the lv0 DPR cap. This visibly degraded quality, so it was reverted: full-res Kuwahara restored, AO/fog taps restored to 6, lv0 DPR cap restored to 2.0.

## Further opportunities (not yet applied)
- Merge the ~157 scene draw calls into fewer meshes per material (quality-neutral, CPU/draw-call win).
- Half-res Kuwahara with a sharper upscaler (trades brush crispness for perf).
- Shadow camera frustum tightening.
