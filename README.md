# Neon Sign

A desktop-first neon design studio with an editable 2D canvas and an orbitable Three.js preview. The full studio supports text, SVG, image tracing, freehand drawing, Bézier paths, layers, grouping, alignment, and local projects.

## Run locally

```sh
npm ci
npm run dev
```

Open **http://127.0.0.1:5173/**. Vite prints another port if this one is occupied. The UI is optimized for desktop; phones provide the preview and selected-object adjustments.

- Draw with **D**, select with **V**, edit points with **A**, or create Bézier paths with **P**. Drag a pen point to create handles; press Enter to finish.
- Drag selected objects to move them. Drag any corner handle to resize proportionally with the opposite corner fixed; the grab areas stay the same size while zooming. Use the upper round handle to rotate. Fine-tune individual transforms in **Position & shape**.
- Shift-select multiple layers to group, align, or style them together. Use **⌘/Ctrl Z** and **Shift ⌘/Ctrl Z** for undo and redo.
- **Add text** starts typing on the canvas. Double-click existing text to edit it again (or select it and press Enter while the canvas is focused). Enter adds a line; Cmd/Ctrl+Enter or clicking away finishes; Escape restores the text from before the session. The side panel stays in sync, and each typing session is one undo step. Text stays editable until **Convert to editable paths**. Once converted, each outline can be edited with point handles. Glyph outlines include counters (the holes in O, P, etc.).
- Drop in an SVG or image. Images are references until **Trace image** creates editable contour tubes. Threshold, invert, and simplification affect tracing. This is outline tracing, not an automatic reconstruction of physical tubing from a photograph.
- Use **Scene** for wall material, ambient light, bloom, wall distance, backing, and clips.
- Scenes flicker on when opened, created, imported, or reset, including presets. Each opening picks a double-pause-single, quick-double, hesitant, or sputtering rhythm with varied timing and brightness, settling fully lit in 0.5–1 second. Tubes and wall spill light together; ordinary edits do not restart it. Reduced motion and paused previews skip ignition, and exports skip startup flickers.

Projects autosave to this browser's IndexedDB. **My projects** manages local projects. Export a complete `.neon.json` file for backup or another browser. Clearing browser data removes local projects. External images and fonts are not requested during normal use; three licensed font files are bundled.

**My presets → Save preset** saves an independent snapshot of your design, imported images, scene settings, and current camera view. Apply it from **Starting point** or **My presets**. **Save as default** (or **Use as default** on a saved preset) sets the starting scene for new projects and **Reset scene**; reload still restores your last project. Presets are stored separately from projects, in this browser. Export an applied preset as a complete project for a portable backup. Deleting the default preset restores the built-in OPEN default.

The built-in OPEN scene in `src/core/defaultScene.ts` captures Joel's resized lettering, adjusted arcs, and camera from the Safari scene. Every new project gets fresh object and group IDs.

Use **Light on / Light off** in the preview toolbar to switch the tubes and wall glow off or back on. **Relight** turns the sign on with a fresh flicker variation. Power is a preview control: editing keeps its current state, and opening a scene turns it back on. PNG and GLB exports respect the on/off state; startup flickers settle before export.

Unlit tubes retain a tinted, rounded surface with studio reflections and soft cast shadows. Brick and plaster have surface relief; optional mounting clips include collars and wall standoffs that follow the wall distance. Orbit the preview to inspect depth, or adjust **Tube diameter**, **Ambient light**, and **Distance from wall**. Reflections are generated locally, and shadow maps update when the scene changes rather than on every animation frame.

## Export

| Format       | Includes                                                                                                                                 |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| PNG          | Current preview framing, glow, selectable 1024/2048/4096 px width, optional transparent background.                                      |
| SVG          | Visible neon paths with transforms flattened and tube colors/widths preserved. Reference images and glow are omitted.                    |
| GLB          | Visible tube meshes, emissive materials, and enabled backing/clips. Bloom and simulated wall spill are specific to the studio.           |
| Project JSON | Editable text, Bézier geometry, tube and scene settings, camera, and embedded reference images. Selection and undo history are excluded. |

Camera orbit is exploratory. **Scene → Save current camera angle** stores it in the local project; project export also captures the current view.

## Portfolio integration

The repo includes a small adapter for joelhoke.me's gallery and a separate static build of the full studio. The portfolio itself is not included. Prepare an isolated checkout of the current portfolio before integrating, especially if the original checkout has unrelated edits.

```sh
npm run build:gallery
npm run integrate -- --portfolio /path/to/isolated-portfolio --dry-run
npm run integrate -- --portfolio /path/to/isolated-portfolio
```

The helper copies the adapter, shared model and default scene, complete studio build, fonts, engine, and card media. It registers the route, gallery/homepage catalog entry, sitemap, and content-hashed preview URLs. It validates the expected host layout before writing, is safe to rerun, and stops if registry schemas have changed. With no `--portfolio`, it uses an existing `portfolio/` directory in this repo, which is ignored by Git.

In the portfolio checkout, use its `.nvmrc`, install dependencies, run `npm run typecheck` and `npm run build`, and use its documented static preview command (currently `wrangler pages dev out --port 8788`). Review the destination diff before publishing.

- Quick playground: `/gallery/neon-sign`
- Full studio: `/assets/gallery/neon-sign-studio/`
- **Open full studio** carries the edited design through a separate same-origin IndexedDB handoff record and creates a new project. Existing projects are preserved.
- `integration/NeonPlayground.tsx` uses the host shell, controls, undo, themes, and reduced-motion lifecycle. It starts in Draw mode.
- `integration/media/` contains project-owned WebP posters and six-second silent H.264 interaction previews. Recapture media when the opening experience changes; `scripts/capture-gallery.mjs` operates on the local `portfolio/` preview, after which updated assets can be copied into this folder.

The gallery build replaces `dist/` with a nested-base build. Run it immediately before integration. For standalone hosting, run `npm run build` and serve that output instead. Edit source files, not generated bundles. This package prepares a local integration; it does not deploy the site.

## Reusable Codex skill

[`skills/build-portfolio-studio/SKILL.md`](skills/build-portfolio-studio/SKILL.md) turns the architecture and integration workflow into a reusable skill for future creative tools. Its references cover document/session boundaries, history, presets and defaults, rendering lifecycle, handoff, host conventions, media, and validation.

Install the `build-portfolio-studio` folder into your Codex skills directory (normally `~/.codex/skills/`). Then ask: “Use $build-portfolio-studio to build a creative studio and prepare its gallery integration.” The skill complements the personal site's `add-gallery-project` workflow and does not require Neon-specific features for other projects.

## Where to change things

| Source                        | Role and useful changes                                                                                                                                                                                                                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/core/model.ts`           | Document version, starter composition, default colors, tube style, scene, and camera. The starter snapshot lives in `src/core/defaultScene.ts`. Defaults: 1000 × 700 design units; tube diameter 6; brightness 2.4; wall distance 24; glow 0.95. These are visual design units, not fabrication measurements. |
| `src/core/importers.ts`       | Bundled fonts, glyph contours, SVG normalization, and image references. SVG imports fit within 720 × 460 design units. Images are downsampled to at most 1600 px on the long edge.                                                                                                                            |
| `src/core/renderer.ts`        | Tube/core materials, cap geometry, mounting clips, procedural walls, bloom, wall spill, orbit controls, and image/model exports. Tube diameter controls geometry; bloom is a separate screen-space effect; wall spill is a blurred emission texture.                                                          |
| `src/components/Editor.tsx`   | Canvas gestures, selection, transforms, point editing, pen, and drawing. `src/App.tsx` connects history, layers, panels, exports, and project management.                                                                                                                                                     |
| `src/core/storage.ts`         | IndexedDB projects and handoff snapshots. `src/core/history.ts` groups completed gestures into undo entries.                                                                                                                                                                                                  |
| `src/workers/trace.worker.ts` | Off-main-thread monochrome tracing. `src/core/trace.ts` handles cancellation, image downsampling, and the 20-second tracing timeout.                                                                                                                                                                          |
| `src/style.css`               | Studio layout, typography, panel widths, colors, and mobile behavior.                                                                                                                                                                                                                                         |

For example, thicker newly created objects can use a diameter of **8 instead of 6** in `tube()` in `model.ts`. Change node styles in `defaultScene.ts` separately to alter the starter sign. Existing saved projects retain their own diameter. To also change the gallery's new-stroke default, update `initial().diameter` in `integration/NeonPlayground.tsx`, then run the gallery build and integration scripts.

UI ranges are artistic choices: diameter 2–22, brightness 0–5, depth 0–100, and wall distance 15–120. Import safety limits are separate: SVG 5 MB/12,000 anchors, images 20 MB, project files 40 MB, and project validation up to 500 objects/60,000 anchors. Increase limits only after checking interaction and GPU performance. Changing the project format, tracing algorithm, or coordinate conventions requires coordinated importer, editor, renderer, and export changes.

## Verification

```sh
npm run typecheck
npm test
npm run build
npm run build:gallery
npm run test:integration
# With the studio at port 5173:
node scripts/browser-tests.mjs
node scripts/power-on-tests.mjs
node scripts/preset-tests.mjs
node scripts/depth-preview.mjs
node scripts/editor-tests.mjs
node scripts/canvas-text-tests.mjs
node scripts/failure-tests.mjs
# With the portfolio at port 8788:
node scripts/gallery-tests.mjs
node scripts/verify-neon-media.mjs
```

Browser scripts use a locally installed Google Chrome through Playwright. They write screenshots and sample exports under ignored `qa/`. Avoid changing source or running dependency installation while checking the development server: hot reload can interrupt an active gesture or dialog.

The core suite covers SVG transforms/holes, font contours, project validation, history, and handoff isolation. Browser checks cover drawing, point and transform handles, text, tracing, persistence, transparent PNG, SVG reimport, GLB reopening in a separate viewer, mobile layout, and error recovery. Gallery checks cover quick drawing, theme behavior, handoff, dialogs, and carousel focus.

The package tests verify dry-run behavior, copied model dependencies, nested assets, preserved host entries, repeatable registration, and failure before writes when the host schema differs. Browser checks of the full host still require a working portfolio checkout. Investigate any host-wide failures against its starting revision before attributing them to this studio.

Font licenses are included in `public/fonts/`. No deployment, account, backend, API key, or external service is needed for the studio.
