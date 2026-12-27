# ParticleLab

**ParticleLab** is a real-time **3D cellular evolution and microbiology ecosystem simulator**. Watch thousands of individual functional particles bond into living cells, form multicellular colonies, hunt, adapt to harsh climates, battle viruses, and speciate across sculpted 3D aquatic landscapes — all rendered with zero external textures via custom WebGL2 / GLSL ES 3.00 shaders and a multi-threaded simulation worker.

Available both in the **browser** and as a lightweight, **100% offline desktop app for Windows & Linux** packaged with **Tauri v2**. Supports **English & Turkish (`EN` / `TR`)** via the language menu in the top-right header.

---

## Key Features

### 6 Biological Races & 23+ Starter Species
- **Plants**, **Archaea**, **Fungi**, **Bacteria**, **Protists**, and **Fauna** — each with distinct colors, innate resistances, and a live **6×6 Race Diplomacy** matrix.
- **9 Universal Roles:** `Core`, `Membrane`, `Muscle`, `Mouth`, `Sensor`, `Armor`, `Anchor` (Root), `Link`, and free `Nutrient`.
- **6 Race-Exclusive Organelles:** `Chloroplast` (Plants), `Chemosynth` (Archaea), `Hypha` (Fungi), `Toxin` (Bacteria), `Vacuole` (Protists), and `Synapse` (Fauna). Foreign organelles are inert on other races and act as bonus nutrition — unless assimilated through **endosymbiosis**.
- **Race Spotlight Mode:** Click any race card in *Biology & Evolution* to desaturate and dim the rest of the world while highlighting that race.

### True Evolution, Genetics & Multicellularity
- **Heritable Mutations:** Offspring inherit drifting body geometry, bond stiffness, thrust/wave speed, neural steering instincts (`food`, `prey`, `threat`, `trail`, `light`, `wall`), viral resistance, preferred temperature (`optTemp`), and toxin resistance (`toxResist`).
- **Sexual Crossover & Speciation:** Nearby kin exchange traits; evolved lineages automatically receive procedural names (e.g., *Acid-Armored Swimmer*, *Frost Colony Plant*, *Thermo-Venom Hunter*).
- **Patterned Multicellularity:** Budding in place produces connected **`chain`**, **`branch`**, and polarity-matched **`ring`** colonies with interior/tip specialization and shared energy flow.
- **Endosymbiosis:** Predators/grazers can permanently assimilate functional exclusive organelles from engulfed cells.

### 4 Playable Procedural Maps
Every map includes sculpted SDF terrain, 2.5D bathymetry, biomes, currents, and mineral-rich rock veins that anchored roots can harvest:
1. **Archipelago Basin** — Caves, sunlit shallow ponds, thermal rifts, and abyssal trenches.
2. **Tidal Atoll & Reef** — Circular sunlit lagoon ringed by barrier coral arcs, 4 tidal nutrient gates, and deep outer ocean.
3. **Abyssal Caves** — Tight negative-space rock tunnels linking 3 large underground caverns, dim light, and mild toxicity.
4. **Glacial Crystal Rift** — Sub-zero faceted ice-crystal spires, branched frost clusters, and brisk meltwater channels.

### Cell & Genome Designer
- Interactive pan/zoom canvas with draggable dots, **`Place`**, **`Bond`**, **`Cut`**, and **`Delete`** tools, **`Auto-Brace`**, and live dot-role hover badges.
- Tune physiological, climate (`Preferred Temp`, `Toxin Resistance`), and neural brain sliders directly.
- **Persistent Save Slots:** Custom cells save automatically to `custom_genomes.json` in your OS app-data folder under Tauri (or `localStorage` in the browser).
- **`PLAB1:` Share Codes:** Export and import custom cells as compact copy-paste strings.

### Acellular Viruses & Living Environment
- Toggleable **Lytic Phages** (kill-the-winner outbreaks that lyse dominant hosts into nutrients) and **Temperate Viruses** (dormant prophages passed down vertically until triggered by stress).
- Configurable **`Max Viruses`** cap, starting species counts, and nutrient load inside the **New World Planner**.
- Real-time **Day/Night & Seasonal Cycles** plus manual **Temperature**, **Light Exposure**, **Nutrient Richness**, **Toxicity**, and **Current Strength** sliders.

### Offline & Privacy-First
- **Zero network requests, zero telemetry, zero external fonts/images.**
- Strict local-only Content Security Policy (CSP) and stripped Tauri v2 release binaries with a 2 MB JSON-validated save cap.

---

## Download Prebuilt Installers

Download the latest release from [GitHub Releases](https://github.com/barisefeakt/Particlelab/releases/latest):

### Windows
- **`ParticleLab_*_x64-setup.exe`** (NSIS installer — recommended) or **`*.msi`**.

### Linux
- **AppImage (any distro):**
  ```bash
  chmod +x ParticleLab_*_amd64.AppImage
  ./ParticleLab_*_amd64.AppImage
  ```
- **Debian / Ubuntu (`.deb`):**
  ```bash
  sudo apt install ./ParticleLab_*_amd64.deb
  ```
- **Fedora / openSUSE (`.rpm`):**
  ```bash
  sudo dnf install ./ParticleLab-*.x86_64.rpm
  ```

---

## Installation & Setup (Build from Source)

### Prerequisites
- **Node.js 18+** (includes `npm`)
- **For the Windows desktop app (Tauri v2):**
  - [Rustup](https://rustup.rs/) (`winget install Rustlang.Rustup`)
  - Microsoft Visual Studio 2022 C++ Build Tools (*Desktop development with C++* + Windows SDK):
    ```powershell
    winget install Microsoft.VisualStudio.2022.BuildTools --override "--passive --wait --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
    ```
- **For the Linux desktop app (Tauri v2):**
  - [Rustup](https://rustup.rs/)
  - **Debian / Ubuntu:**
    ```bash
    sudo apt update && sudo apt install -y libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf libssl-dev build-essential
    ```
  - **Fedora:**
    ```bash
    sudo dnf install -y webkit2gtk4.1-devel libappindicator-gtk3-devel librsvg2-devel openssl-devel
    ```
  - **Arch Linux:**
    ```bash
    sudo pacman -S --needed webkit2gtk-4.1 libappindicator-gtk3 librsvg base-devel openssl
    ```

### 1. Clone & Install Dependencies
```powershell
git clone https://github.com/barisefeakt/Particlelab.git
cd Particlelab
npm.cmd install
```
> **PowerShell tip:** If Windows blocks `npm.ps1`, use `npm.cmd` and `npx.cmd` instead (or run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once).

### 2. Run in the Browser (Development)
```powershell
npm.cmd run dev
```
Open **http://localhost:5173/** in a WebGL2-capable browser.

### 3. Build or Run the Desktop App (Tauri v2)
Open a fresh terminal inside the `Particlelab` folder after installing Rustup and platform build tools:
```powershell
# Live desktop window (dev mode)
npm.cmd run tauri:dev

# Production installers (.exe/.msi on Windows; .AppImage/.deb/.rpm on Linux)
npm.cmd run tauri:build
```
Compiled installers are output to:
- **Windows:** `src-tauri/target/release/bundle/nsis/` (`*-setup.exe`), `msi/` (`*.msi`), and `particlelab.exe`
- **Linux:** `src-tauri/target/release/bundle/appimage/` (`*.AppImage`), `deb/` (`*.deb`), `rpm/` (`*.rpm`), and `particlelab`

*(Optional for public releases so panic strings omit your local Windows user path:)*
```powershell
$env:RUSTFLAGS="--remap-path-prefix=$env:USERPROFILE=/src"
npm.cmd run tauri:build
```

---

## Controls & Shortcuts

| Action | Control |
| :--- | :--- |
| **Inspect Organism** | Left-click a cell *(toggle `Follow` in the inspector card)* |
| **Grab & Carry 3D Region** | Left-drag in the viewport |
| **Pan Camera** | Right-drag, Middle-drag, or `WASD` / Arrow keys |
| **Zoom** | Mouse wheel or `+` / `-` |
| **Reset View** | `R` or `0` |
| **Simulation Speed (`0.5×` – `8×`)** | `[` / `]` |
| **Toggle Fullscreen** | `F11` |
| **Spotlight a Race** | Click any race card in *Biology & Evolution* (click again to clear) |

---

## Development Commands

```powershell
npm.cmd run dev          # Start Vite dev server
npm.cmd run typecheck    # Run strict TypeScript check (tsc --noEmit)
npm.cmd test             # Run Vitest unit, physics, shader & benchmark suites
npm.cmd run build        # Typecheck & build production bundle into dist/
npm.cmd run tauri:dev    # Launch Tauri desktop window in dev mode
npm.cmd run tauri:build  # Compile native Tauri release installers
```

---

## Architecture

```text
src/
├── main.ts                 # SimController, camera/grab loop, F11 fullscreen & persistence wiring
├── platform/storage.ts     # Tauri IPC / localStorage save slots, PLAB1 share codes & fullscreen
├── config/                 # Palette tokens & balanced ecosystem presets
├── sim/                    # SoA engine, spatial grid, terrain SDFs, biomes, genomes, races & Web Worker
├── render/                 # WebGL2 instanced renderer & GLSL ES 3.00 shaders (zero textures)
└── ui/                     # ControlPanel, CellDesignerModal, WorldSetupModal, InfoTip & PopulationChart
src-tauri/
├── src/lib.rs              # Hardened Tauri commands (load/save custom genomes, toggle_fullscreen)
├── icons/                  # Multi-resolution centered "P" cell logo (.png / .ico)
└── tauri.conf.json         # Strict CSP, window config & bundle metadata
```
