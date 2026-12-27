import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { DEFAULT_OPTICS_PARAMS } from './config/presets';
import {
  createDefaultCamera,
  getViewSize,
  normalizeCameraPosition,
  panCameraByPixels,
  screenToWorld,
  zoomCameraAtPoint,
} from './render/camera';
import { WebGLRenderer } from './render/renderer';
import { SimClient } from './sim/simClient';
import { loadSavedGenomes, persistSavedGenomes, toggleAppFullscreen } from './platform/storage';
import type {
  CameraState,
  GrabState,
  HudSnapshot,
  OpticsParams,
  OrganismArchetypeId,
  OrganismGenome,
  RaceId,
  SimMode,
  SimParams,
  VirusKind,
  WorldSetupConfig,
} from './sim/types';
import { App, type SimControllerApi } from './ui/App';
import './ui/styles.css';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export class SimController implements SimControllerApi {
  private readonly canvas: HTMLCanvasElement;
  private readonly client: SimClient;
  private readonly renderer: WebGLRenderer;
  private readonly optics: OpticsParams;
  private readonly listeners = new Set<(snapshot: HudSnapshot) => void>();

  private camera: CameraState;
  private cssWidth = 1280;
  private cssHeight = 720;
  private dragMode: 'none' | 'pan' | 'grab' | 'left-pending' = 'none';
  private activePointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private downLocalX = 0;
  private downLocalY = 0;
  private downClientX = 0;
  private downClientY = 0;
  private spaceHeld = false;
  private inspectedOrgId: number | null = null;
  private followInspected = false;
  private highlightedRace: RaceId | null = null;
  private grabState: GrabState = {
    active: false,
    count: 0,
    screenX: 0,
    screenY: 0,
    radiusPx: 0,
    zNorm: 0.5,
  };

  private resizeObserver: ResizeObserver | null = null;
  private rafId: number | null = null;
  private startTimeMs = 0;
  private lastFrameMs = 0;
  private lastHudNotifyMs = 0;
  private fps = 60;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const { cssWidth, cssHeight, dpr } = this.measureViewport();
    this.cssWidth = cssWidth;
    this.cssHeight = cssHeight;
    this.optics = { ...DEFAULT_OPTICS_PARAMS };
    this.client = new SimClient(this.optics);
    this.client.setSnapshotListener(() => {
      if (!this.disposed) this.emitSnapshot();
    });

    const world = this.client.getWorldSize();
    this.camera = createDefaultCamera(world.width, world.height);
    this.renderer = new WebGLRenderer(canvas);
    this.renderer.resize(cssWidth, cssHeight, dpr);

    this.bindResizeHandlers();
    this.bindCameraHandlers();
    void loadSavedGenomes().then((saved) => {
      if (this.disposed || saved.length === 0) return;
      for (const g of saved) {
        this.client.saveCustomGenome(g);
      }
      this.notifyNow();
    });
  }

  public start(): void {
    if (this.disposed || this.rafId !== null) return;
    const now = performance.now();
    this.startTimeMs = now;
    this.lastFrameMs = now;
    this.lastHudNotifyMs = now;
    this.rafId = requestAnimationFrame(this.tick);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this.handlePointerUp);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    this.canvas.classList.remove('is-panning', 'is-grabbing');
    this.client.endGrab();
    this.client.dispose();
    this.listeners.clear();
    this.renderer.dispose();
  }

  public getSnapshot(): HudSnapshot {
    return this.client.getSnapshot(
      this.optics,
      this.fps,
      this.camera,
      this.grabState,
      this.inspectedOrgId,
      this.followInspected
    );
  }

  public subscribe(listener: (snapshot: HudSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public setMode(mode: SimMode): void {
    this.inspectedOrgId = null;
    this.followInspected = false;
    this.client.setMode(mode);
    this.notifyNow();
  }

  public setHighlightedRace(race: RaceId | null): void {
    this.highlightedRace = race;
  }

  public getHighlightedRace(): RaceId | null {
    return this.highlightedRace;
  }

  public setPaused(paused: boolean): void {
    this.client.updateParams({ paused });
    this.notifyNow();
  }

  public resetPositions(): void {
    this.inspectedOrgId = null;
    this.followInspected = false;
    this.client.resetPositions();
    this.notifyNow();
  }

  public resetPhysics(): void {
    this.client.resetPhysics();
    const world = this.client.getWorldSize();
    const norm = normalizeCameraPosition(
      this.camera.x,
      this.camera.y,
      world.width,
      world.height,
      this.client.getBoundaryMode()
    );
    this.camera = { x: norm.x, y: norm.y, zoom: this.camera.zoom };
    this.notifyNow();
  }

  public resetOptics(): void {
    Object.assign(this.optics, DEFAULT_OPTICS_PARAMS);
    this.emitSnapshot();
  }

  public resetWorldSettings(): void {
    this.client.resetWorldSettings();
    Object.assign(this.optics, DEFAULT_OPTICS_PARAMS);
    const world = this.client.getWorldSize();
    const norm = normalizeCameraPosition(
      this.camera.x,
      this.camera.y,
      world.width,
      world.height,
      this.client.getBoundaryMode()
    );
    this.camera = { x: norm.x, y: norm.y, zoom: this.camera.zoom };
    this.notifyNow();
  }

  public setMatrixValue(row: number, col: number, value: number): void {
    this.client.setMatrixValue(row, col, value);
    this.notifyNow();
  }

  public randomizeMatrix(): void {
    this.client.randomizeMatrix();
    this.notifyNow();
  }

  public symmetrizeMatrix(): void {
    this.client.symmetrizeMatrix();
    this.notifyNow();
  }

  public zeroMatrix(): void {
    this.client.zeroMatrix();
    this.notifyNow();
  }

  public setRaceDiplomacy(row: number, col: number, value: number): void {
    this.client.setRaceDiplomacy(row, col, value);
    this.notifyNow();
  }

  public loadPreset(presetId: string): void {
    this.inspectedOrgId = null;
    this.followInspected = false;
    this.client.loadPreset(presetId);
    this.notifyNow();
  }

  public launchCustomWorld(config: WorldSetupConfig): void {
    this.inspectedOrgId = null;
    this.followInspected = false;
    this.client.launchCustomWorld(config);
    this.notifyNow();
  }

  public addSpecies(): void {
    this.client.addSpecies();
    this.notifyNow();
  }

  public removeSpecies(typeIdx: number): void {
    this.client.removeSpecies(typeIdx);
    this.notifyNow();
  }

  public setTypeCount(typeIdx: number, count: number): void {
    this.client.setTypeCount(typeIdx, count);
    this.notifyNow();
  }

  public redistributeEvenly(): void {
    this.client.redistributeEvenly();
    this.notifyNow();
  }

  public spawnVirus(kind: VirusKind = 'lytic'): void {
    this.client.spawnVirus(this.camera.x, this.camera.y, undefined, 14, kind);
    this.notifyNow();
  }

  public updateParams(patch: Partial<SimParams>): void {
    this.client.updateParams(patch);
    if (patch.boundaryMode !== undefined) {
      const world = this.client.getWorldSize();
      const norm = normalizeCameraPosition(
        this.camera.x,
        this.camera.y,
        world.width,
        world.height,
        patch.boundaryMode
      );
      this.camera = { x: norm.x, y: norm.y, zoom: this.camera.zoom };
    }
    this.notifyNow();
  }

  public resetView(): void {
    this.followInspected = false;
    const world = this.client.getWorldSize();
    this.camera = createDefaultCamera(world.width, world.height);
    this.emitSnapshot();
  }

  public clearInspect(): void {
    this.inspectedOrgId = null;
    this.followInspected = false;
    this.notifyNow();
  }

  public setFollowInspected(follow: boolean): void {
    this.followInspected = follow && this.inspectedOrgId !== null;
    this.emitSnapshot();
  }

  public zoomBy(factor: number): void {
    const world = this.client.getWorldSize();
    this.camera = zoomCameraAtPoint(
      this.camera,
      factor,
      this.cssWidth * 0.5,
      this.cssHeight * 0.5,
      this.cssWidth,
      this.cssHeight,
      world.width,
      world.height,
      this.client.getBoundaryMode()
    );
    this.emitSnapshot();
  }

  public spawnOrganism(archetype: OrganismArchetypeId): void {
    const jitterX = (Math.random() - 0.5) * 140;
    const jitterY = (Math.random() - 0.5) * 140;
    this.client.spawnOrganism(archetype, this.camera.x + jitterX, this.camera.y + jitterY);
    this.notifyNow();
  }

  public spawnGenome(genome: OrganismGenome, count = 1): void {
    this.client.spawnGenome(genome, this.camera.x, this.camera.y, count);
    this.notifyNow();
  }

  public saveCustomGenome(genome: OrganismGenome): void {
    this.client.saveCustomGenome(genome);
    const list = this.getSnapshot().customGenomes.filter((g) => g.id !== genome.id);
    list.push(genome);
    void persistSavedGenomes(list);
    this.notifyNow();
  }

  public deleteCustomGenome(id: string): void {
    this.client.deleteCustomGenome(id);
    const list = this.getSnapshot().customGenomes.filter((g) => g.id !== id);
    void persistSavedGenomes(list);
    this.notifyNow();
  }

  public updateOptics(patch: Partial<OpticsParams>): void {
    if (patch.focalDepth !== undefined) {
      this.optics.focalDepth = clamp(patch.focalDepth, 0.1, 0.9);
    }
    if (patch.foregroundTransparency !== undefined) {
      this.optics.foregroundTransparency = clamp(patch.foregroundTransparency, 0.0, 1.0);
    }
    if (patch.depthBlurIntensity !== undefined) {
      this.optics.depthBlurIntensity = clamp(patch.depthBlurIntensity, 0.0, 2.0);
    }
    if (patch.cellRadius !== undefined) {
      this.optics.cellRadius = Math.max(1, patch.cellRadius);
    }
    if (patch.showBonds !== undefined) {
      this.optics.showBonds = patch.showBonds;
    }
    this.emitSnapshot();
  }

  private measureViewport(): { cssWidth: number; cssHeight: number; dpr: number } {
    const cssWidth = Math.max(1, this.canvas.clientWidth || window.innerWidth || 1280);
    const cssHeight = Math.max(1, this.canvas.clientHeight || window.innerHeight || 720);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    return { cssWidth, cssHeight, dpr };
  }

  private bindResizeHandlers(): void {
    window.addEventListener('resize', this.handleResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.handleResize();
      });
      this.resizeObserver.observe(this.canvas);
    }
  }

  private bindCameraHandlers(): void {
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointercancel', this.handlePointerUp);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
  }

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (this.disposed) return;
    const rect = this.canvas.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;

    const isPanButton =
      e.button === 1 || e.button === 2 || (e.button === 0 && this.spaceHeld);
    if (isPanButton) {
      this.followInspected = false;
      this.dragMode = 'pan';
      this.activePointerId = e.pointerId;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.canvas.classList.add('is-panning');
    } else if (e.button === 0 || e.pointerType !== 'mouse') {
      this.dragMode = 'left-pending';
      this.activePointerId = e.pointerId;
      this.downLocalX = localX;
      this.downLocalY = localY;
      this.downClientX = e.clientX;
      this.downClientY = e.clientY;
    } else {
      return;
    }

    if (typeof this.canvas.setPointerCapture === 'function') {
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture errors on synthetic events
      }
    }
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (this.disposed || this.activePointerId !== e.pointerId) return;

    if (this.dragMode === 'left-pending') {
      const moved = Math.hypot(e.clientX - this.downClientX, e.clientY - this.downClientY);
      if (moved < 6) return;

      const world = this.client.getWorldSize();
      const boundaryMode = this.client.getBoundaryMode();
      const worldPt = screenToWorld(
        this.camera,
        this.downLocalX,
        this.downLocalY,
        this.cssWidth,
        this.cssHeight,
        world.width,
        world.height,
        boundaryMode
      );
      const grabRadius = clamp(115 / Math.sqrt(this.camera.zoom), 75, 220);
      const { viewHeight } = getViewSize(this.camera.zoom, this.cssWidth, this.cssHeight);
      const radiusPx = grabRadius * (this.cssHeight / Math.max(1, viewHeight));

      this.followInspected = false;
      this.dragMode = 'grab';
      this.grabState = {
        active: true,
        count: 0,
        screenX: this.downLocalX,
        screenY: this.downLocalY,
        radiusPx,
        zNorm: this.optics.focalDepth,
      };
      this.canvas.classList.add('is-grabbing');
      this.client.beginGrab(
        worldPt.x,
        worldPt.y,
        grabRadius,
        this.optics.focalDepth,
        (count, zNorm) => {
          if (this.dragMode !== 'grab') return;
          if (count > 0) {
            this.grabState.count = count;
            this.grabState.zNorm = zNorm;
            this.emitSnapshot();
          } else {
            this.grabState.active = false;
            this.dragMode = 'none';
            this.canvas.classList.remove('is-grabbing');
            this.emitSnapshot();
          }
        }
      );
    }

    if (this.dragMode === 'pan') {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      if (dx === 0 && dy === 0) return;

      const world = this.client.getWorldSize();
      this.camera = panCameraByPixels(
        this.camera,
        dx,
        dy,
        this.cssWidth,
        this.cssHeight,
        world.width,
        world.height,
        this.client.getBoundaryMode()
      );
    } else if (this.dragMode === 'grab') {
      const rect = this.canvas.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const localY = e.clientY - rect.top;
      const world = this.client.getWorldSize();
      const worldPt = screenToWorld(
        this.camera,
        localX,
        localY,
        this.cssWidth,
        this.cssHeight,
        world.width,
        world.height,
        this.client.getBoundaryMode()
      );
      this.client.moveGrab(worldPt.x, worldPt.y);
      this.grabState.screenX = localX;
      this.grabState.screenY = localY;
    }
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (this.activePointerId !== e.pointerId) return;
    if (this.dragMode === 'left-pending') {
      const rect = this.canvas.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const localY = e.clientY - rect.top;
      const world = this.client.getWorldSize();
      const worldPt = screenToWorld(
        this.camera,
        localX,
        localY,
        this.cssWidth,
        this.cssHeight,
        world.width,
        world.height,
        this.client.getBoundaryMode()
      );
      const pickRadius = clamp(85 / Math.sqrt(this.camera.zoom), 55, 160);
      this.client.pickOrganismAt(
        worldPt.x,
        worldPt.y,
        pickRadius,
        this.optics.focalDepth,
        (orgId) => {
          this.inspectedOrgId = orgId > 0 ? orgId : null;
          if (!this.inspectedOrgId) this.followInspected = false;
          this.notifyNow();
        }
      );
    } else if (this.dragMode === 'grab') {
      this.client.endGrab();
      this.grabState = {
        active: false,
        count: 0,
        screenX: 0,
        screenY: 0,
        radiusPx: 0,
        zNorm: 0.5,
      };
    }
    this.dragMode = 'none';
    this.activePointerId = null;
    this.canvas.classList.remove('is-panning', 'is-grabbing');
    if (
      typeof this.canvas.hasPointerCapture === 'function' &&
      this.canvas.hasPointerCapture(e.pointerId)
    ) {
      try {
        this.canvas.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore release errors
      }
    }
    this.emitSnapshot();
  };

  private readonly handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private readonly handleWheel = (e: WheelEvent): void => {
    if (this.disposed) return;
    e.preventDefault();
    const rect = this.canvas.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;
    const factor = Math.exp(-clamp(e.deltaY, -250, 250) * 0.0014);
    const world = this.client.getWorldSize();
    this.camera = zoomCameraAtPoint(
      this.camera,
      factor,
      localX,
      localY,
      this.cssWidth,
      this.cssHeight,
      world.width,
      world.height,
      this.client.getBoundaryMode()
    );
    this.emitSnapshot();
  };

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (this.disposed) return;
    if (e.key === 'F11') {
      e.preventDefault();
      void toggleAppFullscreen();
      return;
    }
    const target = e.target;
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement
    ) {
      return;
    }
    if (e.code === 'Space') {
      this.spaceHeld = true;
      return;
    }
    const world = this.client.getWorldSize();
    const boundaryMode = this.client.getBoundaryMode();
    const panPx = 90;
    if (e.key === 'r' || e.key === 'R' || e.key === '0') {
      this.resetView();
    } else if (e.key === '+' || e.key === '=') {
      this.zoomBy(1.2);
    } else if (e.key === '-' || e.key === '_') {
      this.zoomBy(1 / 1.2);
    } else if (e.key === '[' || e.key === ']') {
      const steps = [0.5, 1, 2, 4, 8];
      const cur = this.getSnapshot().params.simSpeed;
      let bestIdx = 1;
      let bestDiff = Infinity;
      for (let i = 0; i < steps.length; i++) {
        const diff = Math.abs(steps[i] - cur);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = i;
        }
      }
      const nextIdx = e.key === ']' ? Math.min(steps.length - 1, bestIdx + 1) : Math.max(0, bestIdx - 1);
      this.updateParams({ simSpeed: steps[nextIdx] });
    } else if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') {
      this.followInspected = false;
      this.camera = panCameraByPixels(this.camera, 0, panPx, this.cssWidth, this.cssHeight, world.width, world.height, boundaryMode);
    } else if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') {
      this.followInspected = false;
      this.camera = panCameraByPixels(this.camera, 0, -panPx, this.cssWidth, this.cssHeight, world.width, world.height, boundaryMode);
    } else if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') {
      this.followInspected = false;
      this.camera = panCameraByPixels(this.camera, panPx, 0, this.cssWidth, this.cssHeight, world.width, world.height, boundaryMode);
    } else if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') {
      this.followInspected = false;
      this.camera = panCameraByPixels(this.camera, -panPx, 0, this.cssWidth, this.cssHeight, world.width, world.height, boundaryMode);
    }
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'Space') {
      this.spaceHeld = false;
    }
  };

  private readonly handleResize = (): void => {
    if (this.disposed) return;
    const { cssWidth, cssHeight, dpr } = this.measureViewport();
    this.cssWidth = cssWidth;
    this.cssHeight = cssHeight;
    this.renderer.resize(cssWidth, cssHeight, dpr);
  };

  private readonly tick = (now: number): void => {
    if (this.disposed) return;

    const rawDt = (now - this.lastFrameMs) / 1000;
    this.lastFrameMs = now;
    const dt = clamp(rawDt, 0, 0.033);

    if (rawDt > 0.0005 && rawDt < 1.0) {
      const instFps = 1 / rawDt;
      this.fps = this.fps * 0.9 + instFps * 0.1;
    }

    const wantSnapshot = now - this.lastHudNotifyMs >= 90;
    if (wantSnapshot) {
      this.lastHudNotifyMs = now;
    }

    this.client.step(dt, wantSnapshot, this.optics, this.inspectedOrgId);

    const frame = this.client.getRenderState();
    if (frame) {
      if (this.followInspected && this.inspectedOrgId !== null) {
        // Compute live per-frame organism centroid straight from rendered buffers so lunging cells never lag
        const orgIds = frame.buffers.organismId;
        const px = frame.buffers.posX;
        const py = frame.buffers.posY;
        const n = frame.activeCount;
        const targetId = this.inspectedOrgId;
        const isWrap = frame.boundaryMode === 'wrap';
        const W = frame.worldWidth;
        const H = frame.worldHeight;
        const halfW = W * 0.5;
        const halfH = H * 0.5;
        let refX = 0;
        let refY = 0;
        let sumDx = 0;
        let sumDy = 0;
        let hitCount = 0;
        for (let i = 0; i < n; i++) {
          if (orgIds[i] !== targetId) continue;
          if (hitCount === 0) {
            refX = px[i];
            refY = py[i];
          } else {
            let dx = px[i] - refX;
            let dy = py[i] - refY;
            if (isWrap) {
              if (dx > halfW) dx -= W;
              else if (dx < -halfW) dx += W;
              if (dy > halfH) dy -= H;
              else if (dy < -halfH) dy += H;
            }
            sumDx += dx;
            sumDy += dy;
          }
          hitCount++;
        }
        if (hitCount > 0) {
          const cx = refX + sumDx / hitCount;
          const cy = refY + sumDy / hitCount;
          let cdx = cx - this.camera.x;
          let cdy = cy - this.camera.y;
          if (isWrap) {
            if (cdx > halfW) cdx -= W;
            else if (cdx < -halfW) cdx += W;
            if (cdy > halfH) cdy -= H;
            else if (cdy < -halfH) cdy += H;
          }
          const lerp = 1 - Math.exp(-16 * dt);
          const norm = normalizeCameraPosition(
            this.camera.x + cdx * lerp,
            this.camera.y + cdy * lerp,
            W,
            H,
            frame.boundaryMode
          );
          this.camera.x = norm.x;
          this.camera.y = norm.y;
        }
      }

      const timeSeconds = (now - this.startTimeMs) / 1000;
      this.renderer.render(
        frame.buffers,
        frame.activeCount,
        frame.worldWidth,
        frame.worldHeight,
        frame.worldDepth,
        frame.speciesSlots,
        this.optics,
        timeSeconds,
        this.camera,
        frame.boundaryMode,
        this.cssWidth,
        this.cssHeight,
        frame.bonds,
        frame.grabMask,
        frame.biomesEnabled,
        frame.bioEnabled,
        {
          temperature: frame.temperature,
          lightExposure: frame.lightExposure,
          toxicity: frame.toxicity,
          obstaclesEnabled: frame.obstaclesEnabled,
          mapId: frame.mapId,
          highlightedRace: this.highlightedRace ?? -1,
        },
        frame.biteBursts,
        frame.biteBurstCount,
        frame.virions,
        frame.virionCount
      );
    }

    if (wantSnapshot && !this.client.usingWorker) {
      this.emitSnapshot();
    }

    this.rafId = requestAnimationFrame(this.tick);
  };

  private notifyNow(): void {
    this.lastHudNotifyMs = performance.now();
    if (this.client.usingWorker) {
      this.client.requestSnapshot(this.optics, this.inspectedOrgId);
    } else {
      this.emitSnapshot();
    }
  }

  private emitSnapshot(): void {
    if (this.listeners.size === 0) return;
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

function renderWebGLFallback(hudRoot: HTMLElement, reason: string): void {
  const root = createRoot(hudRoot);
  root.render(
    createElement(
      'div',
      { className: 'webgl-fallback', role: 'alert' },
      createElement(
        'div',
        { className: 'webgl-fallback-card' },
        createElement('h1', null, 'WebGL2 Unavailable'),
        createElement(
          'p',
          null,
          `ParticleLab requires a browser and GPU environment with WebGL2 enabled to render the 3D particle simulation. (${reason})`
        )
      )
    )
  );
}

function bootstrap(): void {
  const canvas = document.getElementById('sim-canvas');
  const hudRoot = document.getElementById('hud-root');

  if (!(canvas instanceof HTMLCanvasElement) || !hudRoot) {
    return;
  }

  let controller: SimController;
  try {
    controller = new SimController(canvas);
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Unable to initialize WebGL2 context';
    renderWebGLFallback(hudRoot, reason);
    return;
  }

  const root: Root = createRoot(hudRoot);
  root.render(createElement(App, { controller }));
  controller.start();

  window.addEventListener('beforeunload', () => {
    controller.dispose();
  });
}

bootstrap();
