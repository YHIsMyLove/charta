**English** | [简体中文](README.zh-CN.md)

# Charta

A minimal knowledge-graph mind map: infinite canvas, force-directed and radial auto layout. Nodes are ideas, edges are relationships. Everything stays in your browser — no account, no backend, no network requests.

Repository: <https://github.com/YHIsMyLove/charta>

## What it is

Think on a canvas you can pan and zoom. Double-click empty space or press `Tab` to create a node, drag with the right mouse button from one node to another to connect them, and the graph settles into place with a force simulation.

Branching follows a tree: a node's children are placed evenly on a ring around it (`360°/N`, starting due east, counter-clockwise). A child that has children of its own is pushed outward along the root→child direction as its BFS depth grows, so branches spread away from the root and never pile up on top of each other.

Graphs are stored as a tiny plain-text DSL in `.charta` files. The **Chat** panel on the right shows the current graph as DSL text: edit it and press **Apply** to rebuild the graph, copy it, or export it.

## Why

- **Text is durable.** A `.charta` file is a few lines you can read, diff, review and version in git.
- **AI can write it.** The DSL is small enough to be generated or edited by a language model without a schema round-trip.
- **Zero infrastructure.** No sign-up, no server, no telemetry. It works offline, and your data never leaves the machine.

## Tech stack

- **Bun** for package management and tests
- **Vite** for the dev server and production build
- **Vue 3** with `<script setup>` and TypeScript
- **Tailwind CSS 4** via `@tailwindcss/vite`
- Native SVG for the canvas — no graphics library

## Getting started

```bash
bun install      # install dependencies
bun run dev      # dev server (http://localhost:5173 by default)
bun test         # unit tests
bun run build    # type-check + production build into dist/
bun run preview  # preview the build
```

Requires Bun ≥ 1.1.

## Desktop app (Windows)

The web build is unchanged; the desktop app is the same build packaged as one executable.

```bash
bun run package:win
```

- Output: `release/charta.exe` (~110 MB — Bun runtime and the whole `dist/` are embedded, nothing else to ship).
- Double-click it: it serves the app offline at `http://127.0.0.1:3210` and opens your default browser. Close the console window to quit.
- The port is fixed so `localStorage` (your saved graph) stays on one origin. If the port is already in use, the exe just opens that address, assuming an earlier instance is running.
- The exe needs nothing installed. Only packaging requires Bun.

## DSL

A graph is described by a Mermaid-style plain-text DSL. Coordinates are computed by the layout at runtime and are never written to the file.

```text
graph LR
A[节点一]
B[节点二]
A --- B
B --- C[节点三]
```

Rules:

- The first line `graph LR|TD|BT|RL` is optional. The direction only mirrors Mermaid habit and does not affect layout.
- One node declaration or one edge per line. Lines starting with `#` are comments; blank lines and CRLF line endings are fine.
- A node can be written as `id`, `id[label]`, or `[label]`:
  - `id` uses the id as its label;
  - `id[label]` gives an explicit id plus a label that may contain Chinese characters, spaces and common punctuation;
  - `[label]` allocates a stable short id (`n1`, `n2`, …) in order of first appearance; the same label reuses the same node.
- Ids cannot contain spaces, `[`, `]` or `#`.
- Edges are undirected (`---`). Duplicate edges are merged and self-loops are ignored.
- The parser never throws. Invalid lines are returned with their line numbers, and the panel reports which line failed; a graph with errors is not applied.

## Interactions

| Action | Effect |
| --- | --- |
| Double-click empty space | Create a node there and start naming it |
| `Tab` with a node selected | Create a connected node extending from the selection |
| Double-click a node / `F2` | Rename the node |
| Right-drag from one node to another | Create an undirected edge (dashed preview while dragging) |
| Left/middle drag | Pan the canvas |
| Wheel | Zoom around the pointer (0.2x – 3x) |
| Click a node | Select; `Shift` + click to multi-select |
| `Delete` / `Backspace` | Delete selected nodes and their edges |
| `Ctrl/Cmd + Z` / `Ctrl/Cmd + Y` | Undo / redo |
| `Ctrl/Cmd + C` / `Ctrl/Cmd + V` | Copy / paste selected nodes (pasted near the pointer) |
| `Ctrl/Cmd + A` | Select all |
| `Enter` / `Esc` while naming | Confirm / cancel; `Tab` confirms and extends |

Node radius grows with degree: `16 + √degree × 6`. A newly opened graph is laid out by a continuously decaying force simulation that stops once it settles. Structural edits (adding a child, renaming, deleting) instead re-run a radial layout on the affected component: children share a ring around their parent with a radius large enough that siblings never overlap, and any child that has children is pushed out to `R₀ × (1 + 1.1 × depth)` from the root.

## Files and persistence

- Toolbar **Save** downloads `charta-YYYY-MM-DD.charta`.
- Toolbar **Open** imports a `.charta` text file, replacing the current graph. Coordinates are recomputed by the layout.
- **Chat** panel: view and edit the DSL live, **Apply**, **Copy DSL**, **Export file**.
- The graph is written to `localStorage` (key `charta.dsl.v1`) 400 ms after it changes, and restored on reload. Nameless draft nodes are never persisted.
- Older builds stored data under `localStorage` key `charta.graph.v1`. The current version neither reads nor migrates it, so that data is invisible after upgrade. Before release, confirm no user still depends on it — otherwise ship a one-time migration or an in-app notice.
- Charta makes no network requests and works offline. Export a `.charta` file before switching devices or clearing browser data.

## Examples

- `examples/charta-self.charta` — a graph of Charta's own modules, responsibilities and data flow (14 nodes / 25 edges). Start the app, click **Open** and pick the file.
- `examples/charta-project-map.charta` — the runtime call chain from canvas/toolbar actions through `store.ts` down to the pure `lib/` functions, `localStorage` and download (25 nodes / 34 edges). Rendered copy: `docs/charta-project-map.png`; regenerate with `bun run scripts/render-map.ts`.

## AI skill

`skills/charta/SKILL.md` teaches an AI agent how to build this kind of knowledge-graph mind map from scratch (stack, data model, force-layout parameters, interaction mapping, coordinate math, pitfalls).

Install it for all projects:

```bash
# macOS / Linux
mkdir -p ~/.claude/skills && cp -r skills/charta ~/.claude/skills/charta

# Windows PowerShell
New-Item -ItemType Directory -Force "$HOME/.claude/skills" | Out-Null
Copy-Item -Recurse -Force skills/charta "$HOME/.claude/skills/charta"
```

Or copy `skills/charta` into `.claude/skills/charta` for the current project only. In Claude Code, ask "use the charta skill to build a knowledge-graph mind map"; the skill is named `charta`.

## Project structure

```text
src/
  App.vue                 App shell: toolbar, global shortcuts, file open
  components/
    GraphCanvas.vue       SVG canvas, pointer interactions, naming input
    DslPanel.vue          Chat panel: view/edit DSL, apply, copy, export
  lib/
    types.ts              Graph / GraphNode / GraphEdge / Camera types
    graph.ts              Pure graph helpers (add/remove, degree, clone)
    layout.ts             Force layout and node radius
    viewport.ts           World/screen coordinate math, zoom clamping
    history.ts            Undo/redo snapshot stack (limit 200)
    dsl.ts                DSL parser and serializer (pure, no Vue)
    io.ts                 Local-date file naming
  store.ts                Reactive state and commands
test/                     bun test unit tests
examples/                 Ready-to-open example graphs
skills/charta/            AI skill
```

## Contributing

1. `bun install`
2. Make a focused change; keep `src/lib/dsl.ts` free of Vue imports.
3. Add or update tests for parser and data changes.
4. Run `bun test` and `bun run build` before opening a pull request.

Bug reports and pull requests are welcome at <https://github.com/YHIsMyLove/charta/issues>.

## License

MIT
