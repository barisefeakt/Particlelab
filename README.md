# ParticleLab

A real-time **3D cellular evolution & microbiology ecosystem simulator** rendered with TypeScript, React, custom WebGL2 / GLSL ES 3.00 procedural shaders, and packaged natively for Windows with **Tauri v2**.

## Features

- **6 Biological Races & 23+ Species:** Plants, Archaea, Fungi, Bacteria, Protists, and Fauna — each with race-exclusive organelles (`Chloroplast`, `Chemosynth`, `Hypha`, `Toxin`, `Vacuole`, `Synapse`), universal structural roles (`Core`, `Membrane`, `Muscle`, `Mouth`, `Sensor`, `Armor`, `Anchor`/Root, `Link`), innate resistances, and a 6×6 race diplomacy matrix.
- **True Evolution & Genetics:** Offspring inherit mutated body layouts, bond stiffness, thrust/wave speed, neural steering instincts (`food`, `prey`, `threat`, `trail`, `light`, `wall`), viral resistance, preferred temperature (`optTemp`), and toxin resistance (`toxResist`) — with sexual crossover, speciation lineages, endosymbiosis, and patterned multicellularity (`chain`, `branch`, `ring`).
- **4 Distinct Playable Maps:**
  - **Archipelago Basin** — caves, sunlit shallow ponds, thermal rifts & abyssal trenches.
  - **Tidal Atoll & Reef** — circular shallow lagoon, 4 tidal nutrient gates & deep outer abyss.
  - **Abyssal Caves** — tight negative-space rock tunnels linking 3 big underground caverns, dim light & mild toxicity.
  - **Glacial Crystal Rift** — sub-zero sharp crystalline spires, branched ice clusters & brisk meltwater channels.
- **Cell & Genome Designer:** Interactive pan/zoom canvas with drag-dots, `Place` / `Bond` / `Cut` / `Delete` tools, `Auto-Brace`, climate/neural trait sliders, **persistent save slots** (`custom_genomes.json` in OS app data under Tauri, `localStorage` in browser), and compact **`PLAB1:` share codes** for exporting and importing cells.
- **Acellular Viruses & Ecology:** Toggleable lytic and temperate (lysogenic) phage viruses with immunity, kill-the-winner outbreaks, Day/Night & seasonal cycles, and rock-mineral root harvesting.
- **100% Procedural & Offline:** Zero external image/font fetches, strict local-only CSP, zero telemetry, and a dedicated Web Worker simulation loop running thousands of dots smoothly.

## Controls

- **Left-click** an organism to inspect (with optional live `Follow` camera).
- **Left-drag** to grab and carry a 3D region of particles at depth.
- **Right-drag** (or `WASD` / Arrow keys) to pan the camera; **Mouse wheel** or `+` / `-` to zoom; `R` / `0` to reset view.
- **`[` / `]`** to adjust simulation speed (`0.5×` – `8×`).
- **`F11`** to toggle fullscreen.
- Click any **Race card** in *Biology & Evolution* to spotlight that race and dim the rest of the world.

## Commands

```powershell
npm.cmd install          # Install frontend dependencies
npm.cmd run dev          # Start Vite dev server (browser)
npm.cmd run typecheck    # Run TypeScript strict check
npm.cmd test             # Run Vitest unit & benchmark suites
npm.cmd run build        # Typecheck and build production bundle into dist/
npm.cmd run tauri:dev    # Run live Tauri desktop window
npm.cmd run tauri:build  # Build native Windows .exe / .msi / NSIS installer
```

> **Desktop build prerequisite (Windows):** Requires [Rustup](https://rustup.rs/) and Microsoft Visual Studio C++ Build Tools (`Desktop development with C++` + Windows SDK). Built installers are written to `src-tauri/target/release/bundle/`.

## Architecture

```text
src/
├── main.ts                 # SimController, camera/grab loop, F11 fullscreen & persistence wiring
├── platform/storage.ts     # Tauri IPC / localStorage save slots, PLAB1 share codes & fullscreen
├── config/                 # Palette tokens & balanced ecosystem presets
├── sim/                    # SoA particle engine, spatial grid, terrain SDFs, biomes, genomes, races & worker
├── render/                 # WebGL2 instanced renderer & GLSL ES 3.00 shaders (zero textures)
└── ui/                     # ControlPanel, CellDesignerModal, WorldSetupModal, InfoTip & PopulationChart
src-tauri/
├── src/lib.rs              # Hardened Tauri commands (load/save custom genomes, toggle_fullscreen)
└── tauri.conf.json         # Strict CSP, window config & bundle metadata
```
