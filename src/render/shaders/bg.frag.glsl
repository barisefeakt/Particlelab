#version 300 es
precision highp float;

in vec2 vUv;

uniform vec3 uBgBase;
uniform vec3 uBgVignette;
uniform vec3 uBgCenterGlow;
uniform vec2 uCamPos;
uniform vec2 uViewSize;
uniform vec2 uWorldSize;
uniform float uIsWrap;

out vec4 fragColor;

void main() {
  vec2 centered = (vUv - 0.5) * 2.0;
  float dist = length(centered);

  float centerMix = 1.0 - smoothstep(0.0, 0.65, dist);
  float vignetteMix = smoothstep(0.35, 1.05, dist);

  vec3 col = mix(uBgBase, uBgCenterGlow, centerMix);
  col = mix(col, uBgVignette, vignetteMix);

  // World-space subtle grid for spatial orientation while panning & zooming
  vec2 safeWorld = max(uWorldSize, vec2(1.0));
  vec2 safeView = max(uViewSize, vec2(1.0));
  vec2 worldPos = uCamPos + (vUv - 0.5) * safeView;

  float lineW = max(safeView.x, safeView.y) * 0.0012;
  float gridSpacing = 200.0;
  vec2 gCoord = worldPos / gridSpacing;
  vec2 gDist = abs(fract(gCoord - 0.5) - 0.5) * gridSpacing;
  float gridLine = 1.0 - smoothstep(lineW * 0.5, lineW * 1.5, min(gDist.x, gDist.y));
  col = mix(col, vec3(0.45, 0.42, 0.72), gridLine * 0.055);

  // World boundary outline
  float borderW = lineW * 1.9;
  if (uIsWrap > 0.5) {
    vec2 tileCoord = worldPos / safeWorld;
    vec2 tileDist = abs(fract(tileCoord - 0.5) - 0.5) * safeWorld;
    float wrapLine = 1.0 - smoothstep(borderW * 0.5, borderW * 1.5, min(tileDist.x, tileDist.y));
    col = mix(col, vec3(0.35, 0.75, 0.95), wrapLine * 0.12);
  } else {
    float outsideX = step(worldPos.x, 0.0) + step(safeWorld.x, worldPos.x);
    float outsideY = step(worldPos.y, 0.0) + step(safeWorld.y, worldPos.y);
    float isOutside = clamp(outsideX + outsideY, 0.0, 1.0);
    col = mix(col, uBgVignette * 0.65, isOutside * 0.62);

    float dxEdge = min(abs(worldPos.x), abs(worldPos.x - safeWorld.x));
    float dyEdge = min(abs(worldPos.y), abs(worldPos.y - safeWorld.y));
    float inY = step(-borderW, worldPos.y) * step(worldPos.y, safeWorld.y + borderW);
    float inX = step(-borderW, worldPos.x) * step(worldPos.x, safeWorld.x + borderW);
    float edgeX = (1.0 - smoothstep(borderW * 0.4, borderW * 1.4, dxEdge)) * inY;
    float edgeY = (1.0 - smoothstep(borderW * 0.4, borderW * 1.4, dyEdge)) * inX;
    float wallLine = max(edgeX, edgeY);
    col = mix(col, vec3(0.28, 0.85, 1.0), wallLine * 0.32);
  }

  fragColor = vec4(col, 1.0);
}
