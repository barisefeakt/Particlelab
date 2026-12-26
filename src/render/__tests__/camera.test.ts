import { describe, expect, it } from 'vitest';
import {
  BASE_VIEW_HEIGHT,
  DEFAULT_ZOOM,
  MAX_ZOOM,
  MIN_ZOOM,
  createDefaultCamera,
  getViewSize,
  normalizeCameraPosition,
  panCameraByPixels,
  screenToWorld,
  zoomCameraAtPoint,
} from '../camera';

describe('Camera math', () => {
  it('centers default camera at (W/2, H/2) with DEFAULT_ZOOM', () => {
    const cam = createDefaultCamera(3600, 2400);
    expect(cam).toEqual({ x: 1800, y: 1200, zoom: DEFAULT_ZOOM });
  });

  it('computes view dimensions proportional to aspect ratio and inverse zoom', () => {
    const v1 = getViewSize(1, 1280, 720);
    expect(v1.viewHeight).toBeCloseTo(BASE_VIEW_HEIGHT, 5);
    expect(v1.viewWidth).toBeCloseTo((BASE_VIEW_HEIGHT * 1280) / 720, 5);

    const v2 = getViewSize(2, 1280, 720);
    expect(v2.viewHeight).toBeCloseTo(BASE_VIEW_HEIGHT / 2, 5);
    expect(v2.viewWidth).toBeCloseTo(v1.viewWidth / 2, 5);

    const vMin = getViewSize(0.01, 1280, 720);
    expect(vMin.viewHeight).toBeCloseTo(BASE_VIEW_HEIGHT / MIN_ZOOM, 5);
    const vMax = getViewSize(99, 1280, 720);
    expect(vMax.viewHeight).toBeCloseTo(BASE_VIEW_HEIGHT / MAX_ZOOM, 5);
  });

  it('pans right -> camera left, down -> camera up (Y-up NDC), wrapping or clamping by mode', () => {
    const cssW = 1000;
    const cssH = 1000;
    const worldW = 3600;
    const worldH = 2400;
    const start = { x: 1800, y: 1200, zoom: 1.0 };

    // At zoom 1 and square 1000x1000 viewport, 1px === 1 world unit
    const panned = panCameraByPixels(start, 120, 80, cssW, cssH, worldW, worldH, 'wrap');
    expect(panned.x).toBeCloseTo(1680, 5);
    expect(panned.y).toBeCloseTo(1280, 5);
    expect(panned.zoom).toBe(1.0);

    // Wrap mode wraps past edges
    const wrapped = panCameraByPixels(
      { x: 50, y: 2350, zoom: 1.0 },
      200,
      200,
      cssW,
      cssH,
      worldW,
      worldH,
      'wrap'
    );
    expect(wrapped.x).toBeCloseTo(3450, 5);
    expect(wrapped.y).toBeCloseTo(150, 5);

    // Wall mode clamps to [0, W] x [0, H]
    const clamped = panCameraByPixels(
      { x: 50, y: 2350, zoom: 1.0 },
      200,
      200,
      cssW,
      cssH,
      worldW,
      worldH,
      'wall'
    );
    expect(clamped.x).toBe(0);
    expect(clamped.y).toBe(2400);
  });

  it('keeps the world coordinate under the cursor invariant when zooming', () => {
    const cssW = 1280;
    const cssH = 720;
    const worldW = 3600;
    const worldH = 2400;
    const start = { x: 1800, y: 1200, zoom: 1.0 };
    const localX = 320;
    const localY = 180;

    const cursorNdcX = (localX / cssW) * 2 - 1;
    const cursorNdcY = 1 - (localY / cssH) * 2;

    const beforeView = getViewSize(start.zoom, cssW, cssH);
    const worldBeforeX = start.x + cursorNdcX * beforeView.viewWidth * 0.5;
    const worldBeforeY = start.y + cursorNdcY * beforeView.viewHeight * 0.5;

    const zoomed = zoomCameraAtPoint(
      start,
      1.8,
      localX,
      localY,
      cssW,
      cssH,
      worldW,
      worldH,
      'wall'
    );

    const afterView = getViewSize(zoomed.zoom, cssW, cssH);
    const worldAfterX = zoomed.x + cursorNdcX * afterView.viewWidth * 0.5;
    const worldAfterY = zoomed.y + cursorNdcY * afterView.viewHeight * 0.5;

    expect(zoomed.zoom).toBeCloseTo(1.8, 5);
    expect(worldAfterX).toBeCloseTo(worldBeforeX, 4);
    expect(worldAfterY).toBeCloseTo(worldBeforeY, 4);

    // Clamping zoom bounds
    const tooClose = zoomCameraAtPoint(start, 100, localX, localY, cssW, cssH, worldW, worldH, 'wrap');
    expect(tooClose.zoom).toBe(MAX_ZOOM);
    const tooFar = zoomCameraAtPoint(start, 0.001, localX, localY, cssW, cssH, worldW, worldH, 'wrap');
    expect(tooFar.zoom).toBe(MIN_ZOOM);
    expect(MIN_ZOOM).toBeCloseTo(0.10, 5);
  });

  it('normalizes camera position according to boundary mode', () => {
    expect(normalizeCameraPosition(-100, 2500, 3600, 2400, 'wrap')).toEqual({
      x: 3500,
      y: 100,
    });
    expect(normalizeCameraPosition(-100, 2500, 3600, 2400, 'wall')).toEqual({
      x: 0,
      y: 2400,
    });
  });

  it('converts screen coordinates accurately to world space', () => {
    const cam = { x: 3000, y: 2000, zoom: 1.0 };
    const center = screenToWorld(cam, 640, 360, 1280, 720, 6000, 4000, 'wall');
    expect(center.x).toBeCloseTo(3000, 5);
    expect(center.y).toBeCloseTo(2000, 5);

    const view = getViewSize(1.0, 1280, 720);
    const topLeft = screenToWorld(cam, 0, 0, 1280, 720, 6000, 4000, 'wall');
    expect(topLeft.x).toBeCloseTo(3000 - view.viewWidth * 0.5, 4);
    expect(topLeft.y).toBeCloseTo(2000 + view.viewHeight * 0.5, 4);

    // Wrap mode wraps out-of-bounds world picks into [0, W) x [0, H)
    const wrapped = screenToWorld({ x: 50, y: 3950, zoom: 1.0 }, 0, 0, 1280, 720, 6000, 4000, 'wrap');
    expect(wrapped.x).toBeGreaterThanOrEqual(0);
    expect(wrapped.x).toBeLessThan(6000);
    expect(wrapped.y).toBeGreaterThanOrEqual(0);
    expect(wrapped.y).toBeLessThan(4000);
  });
});
