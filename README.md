# ParticleLab — Microscopic 3D Particle Life

A real-time **3D top-down Particle Life simulation** rendered as a microscopic fluid slide in a stylized bioluminescent Kurzgesagt aesthetic. Built with TypeScript, React, and custom WebGL2 / GLSL ES 3.00 instanced SDF shaders.

## Phase 1 Features

- **3D Particle Life Physics (`src/sim/`):**
  - Structure-of-Arrays (`Float32Array` / `Uint8Array`) particle buffers up to `8,000` cells.
  - 3D piecewise force law with universal short-range core repulsion ($\beta \in [0.15, 0.45]$) and asymmetric $N \times N$ species attraction/repulsion matrix ($M[t_i][t_j] \in [-1, 1]$).
  - Exponential viscous fluid damping ($\mu = 0.5^{\Delta t / t_{\text{half}}}$) with clamped timesteps ($\Delta t \le 0.033\text{s}$).
  - Toggleable **Wrap X/Y** (toroidal minimum-image interactions) or **Soft Walls** on $X/Y$, paired with strict **Soft Wall** containment on $Z$ (no $Z$-teleportation).
  - Pre-allocated zero-GC 3D uniform spatial hash grid (`SpatialGrid`) supporting smooth 60 FPS simulation at 2,000+ active particles.
- **Procedural Microscopic WebGL2 Renderer (`src/render/`):**
  - Deep midnight indigo fluid background (`#16142B`), radial vignette (`#0E0C1D`), subtle center glow (`#1F1B3A`), and out-of-focus background micro-specks (`#2B2654`).
  - Zero external image or font dependencies — all cell membranes, wobbling cytoplasm, contrasting offset nuclei, and organelle granules are computed analytically in GLSL.
  - Frame-by-frame zero-GC radix Z-sort (`sortParticlesByZ`) and continuous depth-of-field curves for scale, fog, analytical SDF edge blur, and transparent foreground shells revealing internal organelles and deeper layers.
- **Interactive Dark-Glass HUD (`src/ui/`):**
  - Collapsible top-right drawer with an always-visible status pill (`species · cells · FPS`).
  - **Species Management:** Add (`+`, up to 8) and remove (`-`, down to 1) species with clean SoA compaction, per-type count adjustments (`-25` / `+25` / slider), and `Even Split`.
  - **Live Interaction Matrix & Presets:** Drag any matrix cell to scrub values in `[-1, +1]` in real time, click for a precision slider + `Zero`, or use `Randomize`, `Symmetrize`, `Zero All`, and 5 curated presets (*Symbiosis*, *Predator-Prey*, *Cellular Chains*, *Mitosis Clusters*, *Micro-Swarm*).
  - **Physics & Microscope Optics:** `Play / Pause`, `Reset Positions`, `Total Particle Count`, `Force Strength`, `Interaction Radius`, `Core Repulsion`, `Fluid Viscosity`, `Boundary Mode`, `Focal Depth`, `Foreground Transparency`, and `Depth Blur Intensity`.

## Commands

```bash
npm install      # Install dependencies
npm run dev      # Start Vite development server
npm run typecheck # Run TypeScript strict typecheck (tsc --noEmit)
npm test         # Run Vitest unit, physics, renderer & benchmark suite
npm run build    # Typecheck and build production bundle into dist/
```

## Architecture

```text
src/
├── main.ts                 # SimController, RAF loop, resize wiring, WebGL2 fallback & HUD mount
├── config/
│   ├── palette.ts          # Background tokens & 8 Kurzgesagt species color triads
│   └── presets.ts          # 5 curated NxN presets & default SimParams / OpticsParams
├── sim/
│   ├── types.ts            # Shared constants & typed contracts
│   ├── spatialGrid.ts      # Pre-allocated 3D uniform spatial hash grid
│   └── engine.ts           # 3D Particle Life engine, boundaries & species compaction
├── render/
│   ├── shaders/            # GLSL ES 3.00 background, speck, and procedural cell shaders
│   └── renderer.ts         # WebGL2 instanced renderer, radix Z-sort & depth curves
└── ui/
    ├── styles.css          # Dark-glass HUD styling & system typography
    ├── SpeciesBar.tsx      # Species chips, +/- management & per-type count controls
    ├── MatrixEditor.tsx    # Interactive NxN matrix scrubbing, precision slider & presets
    ├── ControlPanel.tsx    # Collapsible HUD panel for transport, physics & optics
    └── App.tsx             # React state bridge subscribed to SimController
```

## Scope Boundary (Phase 1)

Phase 1 focuses strictly on classic 3D Particle Life kinematics with a locked top-down microscope camera. Metabolism, energy/hunger, cell death, reproduction/mitosis simulation logic, genetics/mutation, chemical signaling networks, and free-fly 3D orbital camera controls are intentionally out of scope.
