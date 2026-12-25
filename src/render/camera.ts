import type { BoundaryMode, CameraState } from '../sim/types';

export const BASE_VIEW_HEIGHT = 1000;
export const MIN_ZOOM = 0.16;
export const MAX_ZOOM = 4.5;
export const DEFAULT_ZOOM = 1.0;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function wrapCoord(v: number, span: number): number {
  if (span <= 0) return 0;
  let r = ((v % span) + span) % span;
  if (r >= span) r -= span;
  if (r < 0) r += span;
  return r;
}

export function getViewSize(
  zoom: number,
  cssWidth: number,
  cssHeight: number
): { viewWidth: number; viewHeight: number } {
  const safeZoom = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
  const safeCssW = Math.max(1, cssWidth);
  const safeCssH = Math.max(1, cssHeight);
  const viewHeight = BASE_VIEW_HEIGHT / safeZoom;
  const viewWidth = viewHeight * (safeCssW / safeCssH);
  return { viewWidth, viewHeight };
}

export function normalizeCameraPosition(
  x: number,
  y: number,
  worldWidth: number,
  worldHeight: number,
  boundaryMode: BoundaryMode
): { x: number; y: number } {
  if (boundaryMode === 'wrap') {
    return {
      x: wrapCoord(x, worldWidth),
      y: wrapCoord(y, worldHeight),
    };
  }
  return {
    x: clamp(x, 0, Math.max(0, worldWidth)),
    y: clamp(y, 0, Math.max(0, worldHeight)),
  };
}

export function createDefaultCamera(
  worldWidth: number,
  worldHeight: number
): CameraState {
  return {
    x: worldWidth * 0.5,
    y: worldHeight * 0.5,
    zoom: DEFAULT_ZOOM,
  };
}

export function panCameraByPixels(
  camera: CameraState,
  dxPx: number,
  dyPx: number,
  cssWidth: number,
  cssHeight: number,
  worldWidth: number,
  worldHeight: number,
  boundaryMode: BoundaryMode
): CameraState {
  const safeCssW = Math.max(1, cssWidth);
  const safeCssH = Math.max(1, cssHeight);
  const { viewWidth, viewHeight } = getViewSize(camera.zoom, safeCssW, safeCssH);
  const nextX = camera.x - dxPx * (viewWidth / safeCssW);
  const nextY = camera.y + dyPx * (viewHeight / safeCssH);
  const pos = normalizeCameraPosition(
    nextX,
    nextY,
    worldWidth,
    worldHeight,
    boundaryMode
  );
  return { x: pos.x, y: pos.y, zoom: clamp(camera.zoom, MIN_ZOOM, MAX_ZOOM) };
}

export function zoomCameraAtPoint(
  camera: CameraState,
  zoomFactor: number,
  localX: number,
  localY: number,
  cssWidth: number,
  cssHeight: number,
  worldWidth: number,
  worldHeight: number,
  boundaryMode: BoundaryMode
): CameraState {
  const safeCssW = Math.max(1, cssWidth);
  const safeCssH = Math.max(1, cssHeight);
  const oldZoom = clamp(camera.zoom, MIN_ZOOM, MAX_ZOOM);
  const newZoom = clamp(oldZoom * zoomFactor, MIN_ZOOM, MAX_ZOOM);

  const cursorNdcX = (localX / safeCssW) * 2 - 1;
  const cursorNdcY = 1 - (localY / safeCssH) * 2;

  const oldView = getViewSize(oldZoom, safeCssW, safeCssH);
  const worldUnderX = camera.x + cursorNdcX * oldView.viewWidth * 0.5;
  const worldUnderY = camera.y + cursorNdcY * oldView.viewHeight * 0.5;

  const newView = getViewSize(newZoom, safeCssW, safeCssH);
  const nextX = worldUnderX - cursorNdcX * newView.viewWidth * 0.5;
  const nextY = worldUnderY - cursorNdcY * newView.viewHeight * 0.5;

  const pos = normalizeCameraPosition(
    nextX,
    nextY,
    worldWidth,
    worldHeight,
    boundaryMode
  );
  return { x: pos.x, y: pos.y, zoom: newZoom };
}

export function screenToWorld(
  camera: CameraState,
  localX: number,
  localY: number,
  cssWidth: number,
  cssHeight: number,
  worldWidth: number,
  worldHeight: number,
  boundaryMode: BoundaryMode
): { x: number; y: number } {
  const safeCssW = Math.max(1, cssWidth);
  const safeCssH = Math.max(1, cssHeight);
  const { viewWidth, viewHeight } = getViewSize(camera.zoom, safeCssW, safeCssH);
  const ndcX = (localX / safeCssW) * 2 - 1;
  const ndcY = 1 - (localY / safeCssH) * 2;
  const wx = camera.x + ndcX * viewWidth * 0.5;
  const wy = camera.y + ndcY * viewHeight * 0.5;
  if (boundaryMode === 'wrap') {
    return {
      x: wrapCoord(wx, worldWidth),
      y: wrapCoord(wy, worldHeight),
    };
  }
  return { x: wx, y: wy };
}
