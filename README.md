<p align="center"><img src="https://raw.githubusercontent.com/Hermod-Engine/.github/main/docs/portal/assets/hermod.jpeg" alt="Hermod logo" width="96" height="96"></p>

# dsh-hermod-canvas — Hermod design workspace

[English](README.md) · [中文](README.zh.md) · [Français](README.fr.md) · [Docs portal](https://hermod-engine.github.io/.github/)

> Pre-release: `dsh-hermod@0.1.0` is published on npm as part of the Hermod bundle.

The Hermod canvas is the single workspace where your mechatronic design lives. It shows the product, its domains, functional cards and deliverables on one engineering-drawing graph, and attaches every decision, risk, check result and next action to the node it concerns.

## What you can do

- **Work on one engineering-drawing graph.** Four layers — product → domains → function cards → deliverables — with typed edges (dependency, provides, interface, mechanical, produces), stage lenses, domain grouping, pan/zoom/fit, minimap, keyboard navigation and drag-to-reparent / drag-to-connect.
- **Go from requirement to real artifacts.** The product inspector holds the requirement form, contract editor, design specification and artifact generation (schematic, PCB, STEP, enclosure, firmware), with real check results, layout metrics, connector openings, ventilation slots, optional lid (with vent count), firmware template, USB descriptor details, I²C device table and pin-match status.
- **Review checks and evidence as cards.** Six checkpoints (proposal, selection, electrical, mechanical, cross-domain, debug) produce evidence cards with PASS/FAIL, `library_version`, error codes and details. "Locate" jumps to the offending schematic pins, geometry annotation or PCB point.
- **Inspect drawings in place.** Schematic drawer with network/wire highlighting and violation markers; 3D assembly and PCB top views rendered from the real STEP mesh (WebGL with software-raster fallback), with interference boxes, DRC points, clickable annotations and evidence↔geometry bidirectional selection.
- **Decide with structure.** Decision cards show options, recommendation with tier/confidence/basis/downstream preview, and a free-text escape hatch. Risk hotspots appear sorted by severity. Answers, upgrades (`apply`/`defer`) and selection reviews (`keep`/`switch`/`defer`) all write back to the contract and return the canvas to `Draft`.
- **Manage selection, BOM and purchasing.** 20 selection types, candidate drawer with eligibility reasons, hard-constraint editor, lock/unlock, alternates with promote-to-primary, BOM aggregation with CSV export, completeness checks and simulated supplier quotes.
- **Take it to manufacturing.** Manufacturing package inspector with Gerber/drill/position generation, readiness re-check, DFM results, local-only SHA-256 handoff manifest, simulated board-house quote and simulated order receipt.
- **Debug and improve.** Debug panel with symptom localization, per-card suggestions that require measured evidence, confirmation and silent reflux; upgrade proposal window; selection review queue with batch keep/defer, undo and cross-canvas compare/replay.
- **Stay oriented.** Top bar with canvas switcher, new canvas, diagnostics download, knowledge flywheel panel and selection-review compare; `⌘K` / `Ctrl+K` / `/` search across titles, MPNs, stages, ports, checks, edges and next actions; history drawer; live sync from other sessions over SSE with long-poll fallback and conflict reload.

## Architecture at a glance

[![Hermod canvas workspace flow](https://raw.githubusercontent.com/Hermod-Engine/dsh-hermod-canvas/main/docs/diagrams/workspace-flow.en.svg)](https://raw.githubusercontent.com/Hermod-Engine/dsh-hermod-canvas/main/docs/diagrams/workspace-flow.en.svg)

*How the canvas reads snapshots and workspace projections, sends revision-safe mutations and renders nodes, inspector tabs, drawings and evidence.*

## Open it

The canvas registers a `main` panel and a `sidebar.panellist` entry through the DSH client module loader. Install the bundle, launch `dsh --profile hermod`, and open **Hermod** in the left sidebar. No separate server or build is needed at runtime.

## Data and sync

The canvas never stores design truth in the browser: every mutation goes to Heimdall's authenticated `/hermod/*` bridge with revision CAS (`expectedRevision`). On conflict the canvas reloads the authoritative snapshot and asks you to retry. Live updates arrive through `GET /hermod/events` (SSE) and automatically fall back to `canvas.watch` long polling; disconnected streams retry after 2 seconds. Only UI conveniences such as the selected canvas id and collapsed domains live in local storage (wrapped in try/catch).

The diagnostics bundle is generated in the browser from a local endpoint and downloaded by you; nothing is sent to a remote service.

## Limits

- The canvas requires a running DSH web session with the Hermod plugins mounted; it is not a standalone web app.
- Real schematic, PCB, 3D and manufacturing previews depend on generated files and installed KiCad/CadQuery toolchains.
- Sharing uses the single authenticated DSH identity; per-user permissions are not available yet.
- Scheduling/automation is not built in: "next actions" are recommendations you click, not background jobs.

## Development

```sh
cd dsh-hermod-canvas
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

The client bundle is built with esbuild into the DSH module-loader format (`window.__ModuleLoader__.load`), with React supplied as an external module. Client tests run against the official DSH client test runtime with jsdom. See [Status and limits](https://github.com/Hermod-Engine/.github/blob/main/docs/status.md) and the [documentation portal](https://hermod-engine.github.io/.github/).
