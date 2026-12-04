# Studio contract

Use this when creating or changing a studio's architecture. The Neon Sign implementation is a reference for decisions, not a mandatory feature list.

## Document versus session

A saved document includes a schema version, project identity, canvas/world units, ordered authored objects with stable IDs, transforms, source data, styles, scene settings, explicit saved camera, and assets needed to reopen it. Selection, active tool, hover, drag drafts, undo stack, current playback, and startup effects are session state.

Keep editable source and generated geometry distinguishable. Neon Sign keeps text with font/spacing/alignment and regenerates contours; conversion to editable points is explicit. Reference images remain references until tracing produces paths. For another editor, retain the equivalent authoring source rather than saving only render output.

Validate imports before replacing a working project. Bound expensive inputs and report unsupported features. Preserve shapes, contours/holes, transforms, and colors when normalizing geometry. Move expensive tracing or conversion to a worker and define cancellation and empty-result behavior.

Defaults deserve separate handling:

- A shipped starter is versioned source and creates new project, object, and group IDs.
- A named preset is an independent snapshot, including assets and the current orbit camera when captured. Applying one must not mutate its saved source.
- A personal default chooses the starting scene for a new project or Reset. It does not replace the last-opened project on every reload.
- A handoff is a separate snapshot with an opaque ID, opened as a new project. It never writes into an existing studio project as a side effect of preview editing.

If changing a live reference into a default, export the document first. Camera orbit may not yet be in the saved document. Preserve the live framing explicitly and avoid replacing the browser's current work just to approximate it from an image.

## Gesture and geometry boundaries

Treat each completed stroke, drag, slider gesture, or typing session as one history entry. Pointer movement can update a draft repeatedly; pointer-up commits once. Escape/cancel restores the pre-gesture document. Undo should restore both geometry and associated saved view when a whole scene is replaced.

Keep hit targets legible at different canvas zoom levels. For corner resizing, anchor the opposite corner and make proportional/non-proportional behavior explicit. Bound curves using their visible extrema, not just off-curve handles. Locking and visibility apply consistently to selection, manipulation, rendering, and exports.

## Runtime interface

A host adapter needs a narrow lifecycle, conceptually:

```ts
interface Runtime<Document> {
  update(document: Document): void;
  resize(width: number, height: number): void;
  render(deltaSeconds: number, playing: boolean): void;
  dispose(): void;
}
```

Add camera, export, input, or power controls only when the product needs them. The runtime must not depend on a particular React panel layout. Let the host drive visibility and animation. Render edits even when animation is paused. Reset elapsed-time bookkeeping when returning from a hidden tab, and honor reduced motion.

Cache geometry by its actual dependencies. Brightness, playback, or camera orbit should not rebuild tube meshes. Release geometries, materials, textures, render targets, observers, event listeners, and animation loops. Keep the 2D/editor/save path usable if WebGL fails.

One-shot effects belong to explicit scene-open or replay events, not every document update. Randomize a fixed envelope once per replay, then sample it each frame. Power off must survive ordinary edits and paused renders. A whole-scene load can power back on if that is the established experience.

## Physical appearance and exports

A glow pass is not geometry or wall illumination. In Neon Sign, rounded tubes provide volume, shaded/tinted materials and reflections make them readable unlit, directional shadows show wall distance, and a separate blurred emission texture supplies wall spill. These are rendering choices for luminous objects, not universal requirements for a visual editor.

Verify on/off and oblique views. A white inner line can look convincing with bloom but flat when off. Material opacity, highlights, tube cross-section, shadow softness, and mounting geometry should be judged together. Keep the user's actual artistic dimensions intact while improving lighting and shading.

Document export differences honestly. A project file preserves editability; a vector export preserves paths; a raster captures appearance; a 3D model preserves geometry/materials but may omit preview-only postprocessing. Settle transient startup effects before exporting and decide explicitly whether exports follow the power state. Reopen exported files in an independent reader/viewer when changing those paths.
