# ADR 0007 — The 3D hero

**Date:** 2026-12-02
**Status:** Accepted
**Milestone:** M4

## Context

The PRD's defining feature is a cinematic 3D homepage: one reusable scene with
a camera, lighting and golden rings that stay mounted while the featured
garment changes (§9.1, §22.4). M5 then drives that scene from scheduled
campaigns.

No garment model exists. CAELENS has photographs, not GLBs, and the PRD is
explicit that free models need licence vetting before use (§10.1).

## Decision

Build the scene now, and let the garment be the only part that is still a
photograph.

### A plane is not a placeholder here

The garment renders as a transparent cutout standing at a real depth in the
scene, lit by nothing — a photograph is already lit, and re-lighting one is
what makes composites look fake.

What makes it read as three-dimensional is everything around it. The orbit
ring is geometry centred on the garment, so its far half is genuinely hidden
behind the sleeve and its near half passes in front. The camera parallax moves
the garment against the backdrop photograph. The plane tilts a few degrees
towards the pointer.

A ring in CSS can only ever be wholly in front of or wholly behind the
subject. That single difference is most of what the 3D is for.

The depth trick is small but load-bearing: the garment material writes depth
and draws first (`renderOrder` 0); the rings test depth but do not write it.
Without that the rings would either always draw on top or sort unpredictably,
because both are transparent and their centres are the same distance away.

### `GarmentModel` exists with nothing to render

It loads a GLB, measures it, and scales it to the hero's slot — so a model
from any exporter fits, rather than relying on every supplier honouring the
PRD's shared-scale convention. Nothing renders it yet.

Writing it now is the point: the scene was designed around a swappable
garment, and the alternative is discovering at asset-delivery time that
everything quietly assumed a flat plane.

### Four reasons to fall back, checked honestly

No WebGL2, reduced motion, a low-powered device, or `Save-Data`. WebGL is
tested by _creating_ a context, not by checking for the API: a browser can
expose it and still fail on a blocklisted driver, and that failure would
otherwise surface as a blank hero.

Capability is read through `useSyncExternalStore` rather than
setState-in-an-effect, so the server snapshot is always "no 3D" and the markup
React sends matches the markup it hydrates.

The poster is not a loading state. It renders first, always, and stays mounted
underneath the canvas — the slot keeps its size and the page never shifts.

### Three.js is not in the bundle

~976KB, dynamically imported, absent from the homepage HTML, and never
downloaded on a device that will fall back. The storefront's job is to sell
clothes; the scene is decoration and is funded accordingly.

The render loop stops when the hero scrolls out of view, textures and cloned
model graphs are disposed, and the device pixel ratio is clamped to 2.

### Pointer tracking is on the window

The canvas is `pointer-events: none` so the hero's buttons stay clickable,
which means React Three Fiber's own pointer — fed by canvas events — never
updates. A single window listener writes to a mutable module-level object that
the render loop reads. Routing that through React state would re-render the
tree on every mouse move.

### `showRings` is a setting, not a guess

The bundled overshirt artwork has gold rings painted into it. Drawing the
scene's rings on top gives two sets. Whether artwork already contains them is
not reliably detectable, so it is answered at upload and defaults to on for a
bare cutout.

## Consequences

- The hero is genuinely 3D on desktop today, without a single modelled
  garment.
- A ringless transparent cutout is the one asset that most improves it, and
  needs no code.
- M5 swaps the garment inside a scene whose camera, lights and rings never
  unmount, which is exactly the transition the PRD describes (§9.4).
- Phones get the poster. That is a deliberate trade, not an omission: two lit
  garment models on a mid-range handset cost battery and frame rate for
  decoration.
