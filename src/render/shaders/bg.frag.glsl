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
uniform float uObstaclesEnabled;
uniform float uTime;
uniform vec3 uEnvParams;
uniform vec4 uBiomeZones[8];
uniform vec4 uTerrainSegA[22];
uniform float uTerrainSegR[22];

out vec4 fragColor;

float sminPoly(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-10), 0.0, 1.0);
  return length(pa - ba * h);
}

float evaluateTerrainSdf(vec2 nPos, float aspect, bool includeOuterRim) {
  vec2 p = vec2(nPos.x * aspect, nPos.y);
  float d = 10.0;
  for (int i = 0; i < 22; i++) {
    vec4 seg = uTerrainSegA[i];
    float segD = sdSegment(p, vec2(seg.x * aspect, seg.y), vec2(seg.z * aspect, seg.w)) - uTerrainSegR[i];
    d = sminPoly(d, segD, 0.045);
  }
  if (includeOuterRim) {
    float edgeX = sminPoly(p.x, aspect - p.x, 0.08);
    float edgeY = sminPoly(p.y, 1.0 - p.y, 0.08);
    float edgeMin = sminPoly(edgeX, edgeY, 0.08);
    float coveWave =
      sin(p.x * 9.5 + cos(p.y * 8.0) * 1.1) * 0.014 +
      cos(p.y * 13.0 - p.x * 6.5) * 0.011;
    float outerSdf = edgeMin - (0.034 + coveWave);
    d = sminPoly(d, outerSdf, 0.055);
  }
  float rough =
    sin(p.x * 19.0 + cos(p.y * 17.0)) * 0.0055 +
    cos(p.x * 37.0 - p.y * 31.0) * 0.0028;
  return d + rough;
}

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

    // Subtle warm thermal vent core pulse + glowing volcanic fissure veins
    float ventPulse = 0.85 + 0.15 * sin(uTime * 1.4);
    col += vec3(0.16, 0.045, 0.09) * ventCore * ventPulse * 0.55;
    float fWave = abs(sin(nPos.x * 46.0 + sin(nPos.y * 28.0) * 1.4) * cos(nPos.y * 39.0 - nPos.x * 22.0));
    float fissure = (1.0 - smoothstep(0.0, 0.09, fWave)) * smoothstep(0.12, 0.85, ventCore);
    col += vec3(0.42, 0.12, 0.05) * fissure * (0.65 + 0.35 * ventPulse) * 0.65;

    // Gentle animated sunlit caustic shimmer ribbons in Sunlit Shallows
    float causticA = sin(nPos.x * 52.0 + uTime * 0.55 + sin(nPos.y * 34.0 - uTime * 0.35) * 1.2);
    float causticB = sin(nPos.y * 48.0 - uTime * 0.42 + cos(nPos.x * 32.0 + uTime * 0.3) * 1.2);
    float caustics = smoothstep(0.55, 0.96, causticA * causticB);
    float lightScale = clamp(uEnvParams.y, 0.15, 2.0);
    col += vec3(0.08, 0.18, 0.24) * caustics * w0 * lightScale * 0.22;

    // Subtle drifting current streamlines in Jet Stream zones
    float flowWave = sin(nPos.x * 38.0 - uTime * 1.1 + sin(nPos.y * 14.0) * 1.5) *
                     sin(nPos.y * 30.0 + uTime * 0.45);
    float streamline = smoothstep(0.72, 0.98, flowWave);
    col += vec3(0.14, 0.34, 0.44) * streamline * w3 * 0.11;

    // Brighten Sunlit Shallows subtly when light exposure increases
    if (uEnvParams.y > 1.0) {
      col += vec3(0.05, 0.09, 0.12) * w0 * clamp(uEnvParams.y - 1.0, 0.0, 1.5) * 0.55;
    }
  }

  // Global environment ambient tint (temperature, light exposure, toxicity)
  float envBright = clamp(0.45 + uEnvParams.y * 0.55, 0.38, 1.42);
  col *= envBright;
  if (uEnvParams.x < 20.0) {
    float coldAmt = clamp((20.0 - uEnvParams.x) / 20.0, 0.0, 1.0);
    col = mix(col, col * vec3(0.78, 1.02, 1.24) + vec3(0.0, 0.02, 0.06), coldAmt * 0.55);
  } else if (uEnvParams.x > 32.0) {
    float hotAmt = clamp((uEnvParams.x - 32.0) / 48.0, 0.0, 1.0);
    col = mix(col, col * vec3(1.22, 0.88, 0.78) + vec3(0.09, 0.025, 0.01), hotAmt * 0.55);
  }
  if (uEnvParams.z > 0.01) {
    col += vec3(0.08, 0.16, 0.05) * uEnvParams.z * 0.55;
  }

  // World-space subtle grid (invisible when zoomed far out, gently visible zoomed in)
  float lineW = max(safeView.x, safeView.y) * 0.0012;
  float gridFade = smoothstep(2600.0, 900.0, safeView.y);
  if (gridFade > 0.001) {
    float gridSpacing = 200.0;
    vec2 gCoord = worldPos / gridSpacing;
    vec2 gDist = abs(fract(gCoord - 0.5) - 0.5) * gridSpacing;
    float gridLine = 1.0 - smoothstep(lineW * 0.5, lineW * 1.5, min(gDist.x, gDist.y));
    col = mix(col, vec3(0.45, 0.42, 0.72), gridLine * 0.042 * gridFade);
  }

  // Organic cave walls, overhangs, outer canyon basin & rock obstacles (exact match to src/sim/terrain.ts)
  bool includeOuterRim = uIsWrap < 0.5;
  if (uObstaclesEnabled > 0.5) {
    bool inBounds =
      worldPos.x >= 0.0 && worldPos.x <= safeWorld.x &&
      worldPos.y >= 0.0 && worldPos.y <= safeWorld.y;
    if (includeOuterRim || inBounds) {
      vec2 nPosT = worldPos / safeWorld;
      float aspect = safeWorld.x / safeWorld.y;
      float sdf = evaluateTerrainSdf(nPosT, aspect, includeOuterRim);
      if (sdf >= 0.0) {
        // Subtle multi-scale seafloor bathymetry contour waves in open water
        float bathy =
          sin(nPosT.x * 16.0 * aspect + cos(nPosT.y * 12.0) * 1.3) * 0.5 +
          cos(nPosT.y * 21.0 - nPosT.x * 11.0 * aspect) * 0.5;
        float shelfLine = 1.0 - smoothstep(0.0, 0.06, abs(fract(sdf * 14.0 + bathy * 0.18) - 0.5));
        col = mix(col, col + vec3(0.032, 0.048, 0.072), shelfLine * 0.35 * smoothstep(0.02, 0.22, sdf));

        // Subtle ambient occlusion & mineral biofilm edge along cave surfaces
        float ao = 1.0 - 0.40 * exp(-sdf * 62.0);
        col *= ao;
        float rimGlow = exp(-sdf * 260.0);
        col += vec3(0.11, 0.13, 0.16) * rimGlow * 0.45;
      } else {
        // Layered dark volcanic/limestone rock with richer geological strata & mineral rim shading
        float depthIn = -sdf;
        float strataA = 0.5 + 0.5 * sin(depthIn * 240.0 + sin(nPosT.x * 26.0 * aspect) * 0.9);
        float strataB = 0.5 + 0.5 * cos(depthIn * 430.0 - nPosT.y * 34.0 + cos(nPosT.x * 18.0 * aspect) * 0.7);
        vec3 rockBase = mix(vec3(0.076, 0.088, 0.134), vec3(0.132, 0.138, 0.192), strataA * 0.58 + strataB * 0.22);
        // Subtle warm/cool mineral sheen across rock ridges
        vec3 mineralTint = mix(vec3(0.10, 0.125, 0.175), vec3(0.155, 0.115, 0.135), 0.5 + 0.5 * sin(nPosT.x * 7.0 + nPosT.y * 5.0));
        rockBase = mix(rockBase, mineralTint, 0.22 * strataA);
        // Slightly deepen bedrock far outside the carved basin
        float deepOutside = smoothstep(0.04, 0.28, depthIn);
        rockBase = mix(rockBase, vec3(0.048, 0.052, 0.084), deepOutside * 0.68);
        float edgeLit = smoothstep(-0.0040, 0.0, sdf);
        col = mix(rockBase, vec3(0.34, 0.36, 0.45), edgeLit * 0.76);
      }
    }
  }

  // World boundary outline (wrap seam, or classic box only when organic cave walls are off)
  float borderW = lineW * 1.9;
  if (uIsWrap > 0.5) {
    vec2 tileCoord = worldPos / safeWorld;
    vec2 tileDist = abs(fract(tileCoord - 0.5) - 0.5) * safeWorld;
    float wrapLine = 1.0 - smoothstep(borderW * 0.5, borderW * 1.5, min(tileDist.x, tileDist.y));
    col = mix(col, vec3(0.35, 0.75, 0.95), wrapLine * 0.12);
  } else if (uObstaclesEnabled < 0.5) {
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
