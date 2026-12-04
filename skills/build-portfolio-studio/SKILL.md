---
name: build-portfolio-studio
description: Build or evolve a standalone creative editor or visual playground so its document model and rendering can also power a personal-site gallery experience. Use for studio architecture and studio-to-portfolio packaging; use add-gallery-project for catalog-only or thumbnail-only edits.
---

# Build a portfolio-ready studio

Create a useful standalone tool with a small, explicit integration boundary. A portfolio visitor should be able to try the defining interaction and continue that same creation in the full studio when a gallery version is requested.

## Choose the scope

Start from the user's actual creation gesture, reference, and existing workspace. Identify whether this task is building the studio, preparing a gallery adapter, or shipping either one. If the user wants only the studio, keep its core reusable without also modifying the portfolio. A public source repository does not imply deploying the personal site.

Inspect the existing project and host conventions before choosing frameworks. React, TypeScript, Vite, and an imperative Three.js renderer worked for Neon Sign; they are an example, not a requirement for every tool. Preserve the product and framework the user has chosen.

Read [Studio contract](references/studio-contract.md) when designing or changing the document model, editor history, renderer lifecycle, defaults, storage, or exports. It records the boundaries that let a full editor and lightweight gallery share behavior without sharing all their UI.

## Build the standalone experience

Make the primary gesture usable on entry. Provide enough visible feedback to explain selection, tool state, saving, and recovery. Use a desktop precision layout when the task warrants it and make mobile scope explicit rather than shrinking every control.

Keep authored data, editor session state, renderer state, and deployment settings separate. Build a complete vertical slice—create, edit, render, save, reopen—before multiplying tools. Preserve editable sources such as text and reference images until the user explicitly converts them.

When a user asks to adopt what is currently open as a default, capture the actual live document and camera before changing code. Use a project export or supported browser controls rather than estimating geometry from a screenshot. A shipped default, a user-selected preset, and a last-opened project have different lifetimes; keep that distinction visible.

Test the boundaries affected by the change: gesture-level undo, source regeneration, saved document round trips, renderer disposal, and output reopening. For visual work, inspect both the ordinary state and the less flattering states—unlit, paused, zoomed, narrow, or graphics unavailable as applicable. Don't substitute a beautiful default screenshot for interaction checks.

## Prepare the personal-site integration

Read [Portfolio integration](references/portfolio-integration.md) when a gallery entry or a portable integration kit is requested. For joelhoke.me, also use the installed `add-gallery-project` skill if available and follow the current portfolio's own instructions. The reference documents its expected shell and registration points without requiring another skill to exist.

Keep the full studio independent. Make the gallery adapter small: reuse the host's controls, themes, visibility lifecycle, undo conventions, catalog, and dialog. Import the studio's model and renderer through an explicit adapter rather than copying a second engine implementation.

Package reproducibly. Include source dependencies, local assets and their licenses, route metadata, and promotional media. A helper should accept the target checkout, offer a dry run, and stop when the host schema has changed. Never silently claim a successful registration after a string replacement missed its target.

## Review and hand off

Show the working local URL, relevant checks, and any concrete unverified part. Keep a review server running when requested. For source publication, inspect the tracked set, omit private data and unrelated checkouts, preserve third-party notices, and use the user's authorized visibility. Follow the host repo's publishing workflow only when publishing that host is in scope.

The working example is [Neon Sign Studio](https://github.com/joelhoke/neon-sign-studio): `src/core/` is shared state/rendering, `src/gallery.ts` is the engine adapter, `integration/` is the host adapter and card media, and `scripts/integrate.mjs` prepares a local portfolio checkout. Use it to learn the boundaries; do not impose neon-specific controls, paths, or effects on another studio.
