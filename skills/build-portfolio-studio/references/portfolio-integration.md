# Portfolio integration

Use this for preparing a simplified gallery experience or a portable ingestion kit. Inspect the destination repo before editing: these paths describe joelhoke.me's established structure, which may evolve.

## Work safely in the right checkout

Locate the actual portfolio from the user's context or Git remotes; do not bake a developer's home directory into scripts. Inspect its status and instructions. When it has unrelated changes, use an isolated worktree or clone based on its current branch. Preserve those unrelated changes and avoid a stale prepared checkout as the sole source of truth.

Studio publication and portfolio deployment are separate tasks. Prepare a reviewable local integration when requested; run the destination's review/push workflow only when shipping that repo is authorized. Do not treat the skill invocation as blanket permission to publish elsewhere.

## Entry points and shared host behavior

For a native playground, use the current equivalents of:

- `content/galleryPlaygrounds.ts`: stable ID, title, first publication date, summary, canonical href, thumbnail. `components/gallery/galleryCatalog.ts` feeds gallery and homepage; avoid a second manual carousel registration if it is already derived.
- `app/gallery/<slug>/page.tsx`: direct static route and metadata.
- `components/gallery/playground/`: `PlaygroundShell`, `Preview`, shared controls, `usePlayground`, and undo hook.
- `content/projectPreviews.ts`: canonical href to poster/video and theme variants.
- `public/sitemap.xml`: public route registration.

Hosted experiences may use `content/galleryHighlights.ts`; follow the current host pattern instead of forcing them into a native engine. Preserve any original access restrictions.

A lightweight drawing preview should start in Draw, with an editable example and a short gesture hint. Keep essential actions visible and secondary tuning compact. Match host light/dark themes, preserve explicit visitor color choices, and support mobile controls and keyboard focus.

Always keep the full editor reachable when the preview omits capabilities. Use the host's visible **Open full studio** link, normally the shared Preview's `studioHref` or `FullStudioLink`, opening a new tab. Test it from the direct route and the gallery dialog.

## Carry the visitor's current design

For same-origin static hosting, store a separate handoff record and link to the full studio with its ID. After fonts/assets are ready, validate the handoff and instantiate a fresh project. Do not send the gallery's editing state into a user's existing studio project or rely on localStorage's last-project pointer for transfer.

A separate GitHub repository is compatible with same-origin deployment. Host the built client under the portfolio, such as `/assets/gallery/neon-sign-studio/`; it does not need to run on github.io. If hosting is cross-origin, IndexedDB cannot transfer the design: choose an explicit file/share mechanism instead.

Wait for the handoff write before enabling the link. Handle unavailable storage with a clear message and keep editing usable. Reusing or reopening a link should have a deliberate, tested behavior.

## Reproducible package

Build for the nested deployment prefix. Verify Vite's base, dynamically imported modules, workers, font paths, and browser refresh at the actual nested URL. An app that works at `/` is not proof that its static subdirectory works.

Include every transitive source dependency copied into the host. Neon Sign's `model.ts` now imports `defaultScene.ts`; copying only the former breaks the host typecheck. Keep model, defaults, importer, renderer, and adapter revisions coordinated.

A practical source repo contains:

- The full standalone studio and lockfile.
- A small gallery runtime entry point built independently from the full UI.
- The host adapter, with imports relative to the expected host shell.
- Project-owned posters/videos and licenses for bundled assets.
- A target-aware integration helper with dry-run output and preflight validation.

Do not silently overwrite shared host components or modify unrelated catalog entries. Limit cleanup to this project's generated output directory. Preserve an existing `publishedAt` on later refreshes; choose the actual first gallery publication date when registering new work.

Neon Sign's concrete commands are:

```sh
npm ci
npm run build:gallery
npm run integrate -- --portfolio /path/to/isolated-portfolio --dry-run
npm run integrate -- --portfolio /path/to/isolated-portfolio
```

Its helper registers the route, catalog, sitemap, and revisioned promotional assets. It stops if the expected host schema is absent. Adapt the helper when the host evolves rather than disabling its checks. The standalone build and gallery build share `dist/`; run the gallery build immediately before integration.

## Media and validation

Use a WebP poster that reads at 4:3 tile size and a 4–8 second silent H.264 interaction clip. Capture the actual defining gesture, not just a passive beauty shot. Supply matching light/dark media when the scene changes with theme. After the final capture, use content hashes in asset URLs and check ordinary refresh plus hover/focus playback. Keep private or restricted material out of public teasers.

Run the studio's checks, round-trip/handoff tests, and the host's typecheck/build using its `.nvmrc`. On joelhoke.me, inspect and run the applicable `verify-spherical-gallery.cjs` and `verify-gallery-playgrounds.cjs` scripts. Serve the static build with the host's documented local preview command.

Exercise direct navigation, gallery dialog open/close and focus return, homepage carousel entry, primary gesture, Undo, Reset then edit, themes, reduced motion, and mobile controls. Follow **Open full studio** after a visible edit and verify it carries that edit without replacing another project. Test an editor-only capability there.

Separate a reproduced baseline failure from a regression introduced by this package. Report unverified host behavior explicitly. A successful packaging dry run proves the file plan, not the browser integration or production deployment.
