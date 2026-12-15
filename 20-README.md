# First-Person Pack Previewer

> Unofficial fan-made tool. Not an official Minecraft website; not affiliated with, endorsed by or associated with Mojang Studios or Microsoft. See DISCLAIMER.md.

A static website that opens a Minecraft **Bedrock resource pack** (`.mcpack`, `.mcaddon`, `.zip`) and shows the held item in a first-person view, with sliders, an animation timeline and a live JSON editor, so first-person item positions can be fixed without Blockbench.

No server, no build step, no paid service. Everything runs in the browser tab; nothing is uploaded.

## Run it

- Double-click `index.html` (works from `file://`, including on an Android phone's browser).
- Or serve the folder: `python3 -m http.server 8000` and open `http://localhost:8000`.

## Host it (free)

**Cloudflare Pages** (his site is already on Cloudflare): create a Pages project, drag this folder in, or connect a Git repo. Static, no build command, output directory `/`. Free tier covers it, custom domain optional.
Alternatives: GitHub Pages, Netlify drop.

## What is in the box

```
index.html                 the app shell
assets/app.css             UI
js/molang.js               Molang expression engine (math.*, query.*, variable.*, c.is_first_person, ternary)
js/pack.js                 .mcpack/.mcaddon/.zip reader, manifest + content indexing, textures
js/geometry.js             Bedrock geometry -> meshes: bones, pivots, cubes, box UV, per-face UV, inflate, rotation
js/anim.js                 animation sampling: keyframes, lerp/catmullrom, loop, animation_length
js/viewer.js               first-person scene: hand mount, rightitem/leftitem bone, placeholder arm
js/app.js                  panels: items, transform, animations, code, export
sample/sample-pack.js      bundled sample pack (authored assets, no Mojang content)
sample/sample-pack.mcpack  the same sample pack as an installable file
test/                      pack builders and the headless browser test
vendor/                    three.js r128 + JSZip 3.10.1 (local copies, no CDN needed)
```

## The reference background

The viewport uses the first-person screenshot as its background by default, and takes the image's aspect ratio, so the 3D frame and the screenshot share one coordinate space: the item sits where it would on that screen. The **Reference** button in the top bar turns it on and off; the ⚙ button opens opacity and lets you load a different screenshot. With the reference off, the viewport fills the stage and shows a plain gradient.

## The sample pack

Authored for this site: three items (sword, pickaxe, torch), hand-made 32×32 textures, geometry with box UV, and animations for hold / attack / use / break / select. **No Mojang textures or models are included.** It exists so the site works with zero uploads and so every code path (attachables, geometry, textures, animations) has something to render.

## Exact vs approximate

Exact: geometry (bones, pivots, cubes, box UV, per-face UV, inflate, cube rotation), the animation curves (keyframes, `lerp_mode`, `loop`, `animation_length`, Molang), the item placement by the `rightitem` / `leftitem` bone, and the units written back to the pack (1/16 block, degrees).

Approximate, and said so in the UI:
- The **hand**. Bedrock's built-in first-person hand transform and arm mesh are not published and are not in the resource pack, so the site uses an authored placeholder arm and a calibrated hand base transform. Calibrate it once against a screenshot (Transform → View calibration); edits are relative to that hand afterwards.
- The **arm** is hidden by default because the game hides it while an item is held; it is a prop.
- Blending several animations adds rotations/positions and multiplies scale; the game's weights can differ.
- Render controllers: only plain `part_visibility` true/false is applied.
- Glint, enchant layers, world lighting and shading are not drawn.
- Animation controllers are not simulated; you pick a state to preview.

## Workflow

1. Open the pack (or the sample).
2. Pick the item.
3. Tick the animation to fix (attack, use/place, break, select, hold) and scrub the timeline. If the pack animates nothing, nothing is applied: the item is drawn exactly as the pack says, fault included.
4. Drag position / rotation / scale. Values are 1/16 block units and degrees. Each item keeps its own offsets and active animation when you switch between items.
5. Copy the values, or edit the JSON in Code → Apply, then Export → download the changed files or a rebuilt `.mcpack`.

## Tests

```
python3 test/build_sample.py     # rebuilds sample/ + sample/sample-pack.mcpack
python3 test/make_test_pack.py   # builds test/test-pack.mcpack (independent pack)
node test/e2e.js                 # headless Chrome: loads, renders, uploads the test pack, applies a JSON edit
```
