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
uniform float uBiomesEnabled;
uniform float uTime;
uniform vec4 uBiomeZones[8];

out vec4 fragColor;

void main() {
  vec2 centered = (vUv - 0.5) * 2.0;
  float dist = length(centered);

  float centerMix = 1.0 - smoothstep(0.0, 0.65, dist);
  float vignetteMix = smoothstep(0.35, 1.05, dist);

  vec3 col = mix(uBgBase, uBgCenterGlow, centerMix);
  col = mix(col, uBgVignette, vignetteMix);

  vec2 safeWorld = max(uWorldSize, vec2(1.0));
  vec2 safeView = max(uViewSize, vec2(1.0));
  vec2 worldPos = uCamPos + (vUv - 0.5) * safeView;

  // Living Biome subtle background regions (matching src/sim/biomes.ts)
  if (uBiomesEnabled > 0.5) {
    vec2 nPos = clamp(worldPos / safeWorld, vec2(0.0), vec2(1.0));
    float w0 = 0.05; // Shallows
    float w1 = 0.05; // Trench
    float w2 = 0.05; // Thermal Vents
    float w3 = 0.05; // Jet Stream
    float ventCore = 0.0;

    for (int i = 0; i < 8; i++) {
      vec4 z = uBiomeZones[i];
      vec2 d = nPos - z.xy;
      float invR = 1.0 / max(0.05, z.z);
      float d2 = dot(d, d) * invR * invR;
      float w = exp(-d2 * 1.45);
      if (z.w < 0.5) {
        w0 += w;
      } else if (z.w < 1.5) {
        w1 += w;
      } else if (z.w < 2.5) {
        w2 += w;
        ventCore = max(ventCore, exp(-d2 * 6.5));
      } else {
        w3 += w;
      }
    }

    float invSum = 1.0 / max(w0 + w1 + w2 + w3, 1e-5);
    w0 *= invSum;
    w1 *= invSum;
    w2 *= invSum;
    w3 *= invSum;

    vec3 shallowsCol = vec3(0.098, 0.165, 0.270);
    vec3 trenchCol   = vec3(0.052, 0.040, 0.118);
    vec3 ventCol     = vec3(0.165, 0.078, 0.180);
    vec3 currentCol  = vec3(0.075, 0.118, 0.228);

    vec3 biomeTint = shallowsCol * w0 + trenchCol * w1 + ventCol * w2 + currentCol * w3;
    col = mix(col, biomeTint, 0.68);

    // Subtle warm thermal vent core pulse
    float ventPulse = 0.85 + 0.15 * sin(uTime * 1.4);
    col += vec3(0.16, 0.045, 0.09) * ventCore * ventPulse * 0.55;

    // Subtle drifting current streamlines in Jet Stream zones
    float flowWave = sin(nPos.x * 38.0 - uTime * 1.1 + sin(nPos.y * 14.0) * 1.5) *
                     sin(nPos.y * 30.0 + uTime * 0.45);
    float streamline = smoothstep(0.72, 0.98, flowWave);
    col += vec3(0.14, 0.34, 0.44) * streamline * w3 * 0.11;
  }

  // World-space subtle grid for spatial orientation while panning & zooming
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
