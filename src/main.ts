import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { DEFAULT_OPTICS_PARAMS } from './config/presets';
import {
  createDefaultCamera,
  normalizeCameraPosition,
  panCameraByPixels,
  zoomCameraAtPoint,
} from './render/camera';
import { WebGLRenderer } from './render/renderer';
import { ParticleEngine } from './sim/engine';
import type { CameraState, HudSnapshot, OpticsParams, SimParams } from './sim/types';
import { App, type SimControllerApi } from './ui/App';
import './ui/styles.css';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export class SimController implements SimControllerApi {
  private readonly canvas: HTMLCanvasElement;
  private readonly engine: ParticleEngine;
  private readonly renderer: WebGLRenderer;
  private readonly optics: OpticsParams;
  private readonly listeners = new Set<(snapshot: HudSnapshot) => void>();

  private camera: CameraState;
  private cssWidth = 1280;
  private cssHeight = 720;
  private panPointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;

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
    this.engine = new ParticleEngine();
    const world = this.engine.getWorldSize();
    this.camera = createDefaultCamera(world.width, world.height);
    this.optics = { ...DEFAULT_OPTICS_PARAMS };
    this.renderer = new WebGLRenderer(canvas);

    this.renderer.resize(cssWidth, cssHeight, dpr);

    this.bindResizeHandlers();
    this.bindCameraHandlers();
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
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this.handlePointerUp);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    this.canvas.removeEventListener('dblclick', this.handleDoubleClick);
    this.canvas.classList.remove('is-panning');
    this.listeners.clear();
    this.renderer.dispose();
  }

  public getSnapshot(): HudSnapshot {
    return this.engine.getSnapshot(this.optics, this.fps, this.camera);
  }

  public subscribe(listener: (snapshot: HudSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public setPaused(paused: boolean): void {
    this.engine.updateParams({ paused });
    this.notifyNow();
  }

  public resetPositions(): void {
    this.engine.resetPositions();
    this.notifyNow();
  }

  public setMatrixValue(row: number, col: number, value: number): void {
    this.engine.setMatrixValue(row, col, value);
    this.notifyNow();
  }

  public randomizeMatrix(): void {
    this.engine.randomizeMatrix();
    this.notifyNow();
  }

  public symmetrizeMatrix(): void {
    this.engine.symmetrizeMatrix();
    this.notifyNow();
  }

  public zeroMatrix(): void {
    this.engine.zeroMatrix();
    this.notifyNow();
  }

  public loadPreset(presetId: string): void {
    this.engine.loadPreset(presetId);
    this.notifyNow();
  }

  public addSpecies(): void {
    this.engine.addSpecies();
    this.notifyNow();
  }

  public removeSpecies(typeIdx: number): void {
    this.engine.removeSpecies(typeIdx);
    this.notifyNow();
  }

  public setTypeCount(typeIdx: number, count: number): void {
    this.engine.setTypeCount(typeIdx, count);
    this.notifyNow();
  }

  public redistributeEvenly(): void {
    this.engine.redistributeEvenly();
    this.notifyNow();
  }

  public updateParams(patch: Partial<SimParams>): void {
    this.engine.updateParams(patch);
    if (patch.boundaryMode !== undefined) {
      const world = this.engine.getWorldSize();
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
    const world = this.engine.getWorldSize();
    this.camera = createDefaultCamera(world.width, world.height);
    this.notifyNow();
  }

  public zoomBy(factor: number): void {
    const world = this.engine.getWorldSize();
    const boundaryMode = this.engine.getParams().boundaryMode;
    this.camera = zoomCameraAtPoint(
      this.camera,
      factor,
      this.cssWidth * 0.5,
      this.cssHeight * 0.5,
      this.cssWidth,
      this.cssHeight,
      world.width,
      world.height,
      boundaryMode
    );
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
    this.notifyNow();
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
    this.canvas.addEventListener('dblclick', this.handleDoubleClick);
    window.addEventListener('keydown', this.handleKeyDown);
  }

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (this.disposed) return;
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1 && e.button !== 2) {
      return;
    }
    this.panPointerId = e.pointerId;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.canvas.classList.add('is-panning');
    if (typeof this.canvas.setPointerCapture === 'function') {
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture errors on synthetic pointer events
      }
    }
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (this.disposed || this.panPointerId !== e.pointerId) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    if (dx === 0 && dy === 0) return;

    const world = this.engine.getWorldSize();
    const boundaryMode = this.engine.getParams().boundaryMode;
    this.camera = panCameraByPixels(
      this.camera,
      dx,
      dy,
      this.cssWidth,
      this.cssHeight,
      world.width,
      world.height,
      boundaryMode
    );
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (this.panPointerId !== e.pointerId) return;
    this.panPointerId = null;
    this.canvas.classList.remove('is-panning');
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
    this.notifyNow();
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
    const world = this.engine.getWorldSize();
    const boundaryMode = this.engine.getParams().boundaryMode;
    this.camera = zoomCameraAtPoint(
      this.camera,
      factor,
      localX,
      localY,
      this.cssWidth,
      this.cssHeight,
      world.width,
      world.height,
      boundaryMode
    );
    this.notifyNow();
  };

  private readonly handleDoubleClick = (): void => {
    if (this.disposed) return;
    this.resetView();
  };

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (this.disposed) return;
    const target = e.target;
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement
    ) {
      return;
    }
    if (e.key === 'r' || e.key === 'R' || e.key === '0') {
      this.resetView();
    } else if (e.key === '+' || e.key === '=') {
      this.zoomBy(1.2);
    } else if (e.key === '-' || e.key === '_') {
      this.zoomBy(1 / 1.2);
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

    this.engine.step(dt);

    const world = this.engine.getWorldSize();
    const timeSeconds = (now - this.startTimeMs) / 1000;
    this.renderer.render(
      this.engine.getBuffers(),
      this.engine.getActiveCount(),
      world.width,
      world.height,
      world.depth,
      this.engine.getSpeciesSlots(),
      this.optics,
      timeSeconds,
      this.camera,
      this.engine.getParams().boundaryMode,
      this.cssWidth,
      this.cssHeight
    );

    if (now - this.lastHudNotifyMs >= 66) {
      this.lastHudNotifyMs = now;
      this.emitSnapshot();
    }

    this.rafId = requestAnimationFrame(this.tick);
  };

  private notifyNow(): void {
    this.lastHudNotifyMs = performance.now();
    this.emitSnapshot();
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
          `ParticleLab requires a browser and GPU environment with WebGL2 enabled to render the 3D microscopic fluid simulation. (${reason})`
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
