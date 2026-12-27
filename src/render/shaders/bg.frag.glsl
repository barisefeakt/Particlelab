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
uniform float uMapId;
uniform float uTime;
uniform float uHighlightRace;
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

float sdBasin(vec2 p, float aspect, vec2 a, vec2 b, float r) {
  return sdSegment(p, vec2(a.x * aspect, a.y), vec2(b.x * aspect, b.y)) - r;
}

float triWave(float x) {
  float f = fract(x);
  return abs(f - 0.5) * 2.0 - 0.5;
}

float evaluateTerrainSdf(vec2 nPos, float aspect, bool includeOuterRim) {
  vec2 p = vec2(nPos.x * aspect, nPos.y);
  bool isGlacier = uMapId > 2.5;
  float d = 10.0;
  for (int i = 0; i < 22; i++) {
    vec4 seg = uTerrainSegA[i];
    float segD = sdSegment(p, vec2(seg.x * aspect, seg.y), vec2(seg.z * aspect, seg.w)) - uTerrainSegR[i];
    d = isGlacier ? min(d, segD) : sminPoly(d, segD, 0.045);
  }
  if (includeOuterRim) {
    float coastWarp =
      sin(p.x * 6.2 + cos(p.y * 5.8) * 1.4) * 0.020 +
      cos(p.y * 9.4 - p.x * 4.8) * 0.014 +
      sin(p.x * 15.0 + p.y * 12.0) * 0.007;

    float dWater = 10.0;
    if (uMapId > 2.5) {
      // Map 4: Glacial Crystal Rift — sharp faceted crystalline corridors matching src/sim/terrain.ts
      coastWarp =
        triWave(p.x * 1.15 + p.y * 0.45) * 0.022 +
        triWave(p.y * 1.85 - p.x * 0.75) * 0.016 +
        triWave(p.x * 3.1 + p.y * 2.2) * 0.008;
      dWater = min(dWater, sdBasin(p, aspect, vec2(0.18, 0.74), vec2(0.46, 0.62), 0.175));
      dWater = min(dWater, sdBasin(p, aspect, vec2(0.44, 0.50), vec2(0.56, 0.50), 0.250));
      dWater = min(dWater, sdBasin(p, aspect, vec2(0.54, 0.62), vec2(0.82, 0.72), 0.175));
      dWater = min(dWater, sdBasin(p, aspect, vec2(0.18, 0.26), vec2(0.46, 0.38), 0.175));
      dWater = min(dWater, sdBasin(p, aspect, vec2(0.54, 0.38), vec2(0.82, 0.26), 0.175));
      dWater = min(dWater, sdBasin(p, aspect, vec2(0.12, 0.50), vec2(0.88, 0.50), 0.155));
    } else if (uMapId > 1.5) {
      // Map 3: Abyssal Caves — negative-space 3-cavern network matching src/sim/terrain.ts verbatim
      coastWarp *= 0.45;
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.29, 0.67), vec2(0.42, 0.70), 0.105), 0.032);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.39, 0.72), vec2(0.46, 0.73), 0.072), 0.032);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.28, 0.62), vec2(0.36, 0.61), 0.068), 0.032);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.11, 0.16), vec2(0.34, 0.17), 0.102), 0.032);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.09, 0.25), vec2(0.10, 0.30), 0.052), 0.032);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.28, 0.40), vec2(0.35, 0.40), 0.052), 0.032);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.73, 0.40), vec2(0.88, 0.38), 0.108), 0.032);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.72, 0.45), vec2(0.78, 0.46), 0.068), 0.032);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.83, 0.20), vec2(0.87, 0.20), 0.050), 0.032);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.84, 0.29), vec2(0.85, 0.22), 0.034), 0.032);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.31, 0.56), vec2(0.31, 0.44), 0.038), 0.032);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.31, 0.36), vec2(0.30, 0.23), 0.038), 0.032);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.41, 0.59), vec2(0.56, 0.54), 0.040), 0.032);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.56, 0.54), vec2(0.70, 0.44), 0.040), 0.032);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.36, 0.17), vec2(0.58, 0.22), 0.040), 0.032);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.58, 0.22), vec2(0.72, 0.34), 0.040), 0.032);
    } else if (uMapId > 0.5) {
      // Map 2: Tidal Atoll & Reef circular ocean basin matching src/sim/terrain.ts verbatim
      vec2 ell = vec2((p.x - 0.5 * aspect) / 1.44, p.y - 0.5);
      dWater = length(ell) - 0.455;
    } else {
      // Map 1: Organic non-rectangular landscape matching src/sim/terrain.ts verbatim
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.44, 0.52), vec2(0.58, 0.47), 0.255), 0.105);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.17, 0.74), vec2(0.24, 0.75), 0.132), 0.105);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.25, 0.70), vec2(0.40, 0.58), 0.092), 0.105);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.48, 0.71), vec2(0.55, 0.80), 0.132), 0.105);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.74, 0.75), vec2(0.84, 0.73), 0.150), 0.105);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.61, 0.66), vec2(0.74, 0.74), 0.098), 0.105);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.12, 0.50), vec2(0.27, 0.49), 0.102), 0.105);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.26, 0.49), vec2(0.41, 0.49), 0.095), 0.105);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.18, 0.25), vec2(0.29, 0.29), 0.142), 0.105);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.29, 0.30), vec2(0.42, 0.42), 0.095), 0.105);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.45, 0.23), vec2(0.54, 0.22), 0.132), 0.105);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.76, 0.23), vec2(0.84, 0.29), 0.148), 0.105);
      dWater = sminPoly(dWater, sdBasin(p, aspect, vec2(0.63, 0.39), vec2(0.75, 0.29), 0.102), 0.105);
    }

    float edgeX = sminPoly(p.x, aspect - p.x, 0.06);
    float edgeY = sminPoly(p.y, 1.0 - p.y, 0.06);
    float edgeMin = sminPoly(edgeX, edgeY, 0.06);
    float outerSdf = isGlacier
      ? min(-dWater + coastWarp, edgeMin - 0.022)
      : sminPoly(-dWater + coastWarp, edgeMin - 0.022, 0.045);
    d = isGlacier ? min(d, outerSdf) : sminPoly(d, outerSdf, 0.055);
  }
  float rough = isGlacier
    ? triWave(p.x * 4.5 + p.y * 2.1) * 0.0045 + triWave(p.x * 8.2 - p.y * 6.4) * 0.0025
    : sin(p.x * 19.0 + cos(p.y * 17.0)) * 0.0055 +
      cos(p.x * 37.0 - p.y * 31.0) * 0.0028;
  return d + rough;
}

float depthGauss(vec2 nPos, vec2 center, float radius, float amp) {
  vec2 d = (nPos - center) / radius;
  return amp * exp(-dot(d, d) * 1.65);
}

// Exact match to evaluateWaterDepthNorm in src/sim/terrain.ts
float evaluateWaterDepth(vec2 nPos, float aspect, float sdfNorm) {
  float px = nPos.x * aspect;
  float py = nPos.y;
  if (uMapId > 2.5) {
    float depth = 0.50;
    depth += depthGauss(nPos, vec2(0.22, 0.76), 0.18, -0.28);
    depth += depthGauss(nPos, vec2(0.78, 0.24), 0.18, -0.28);
    depth += depthGauss(nPos, vec2(0.22, 0.24), 0.19, 0.36);
    depth += depthGauss(nPos, vec2(0.50, 0.48), 0.20, 0.34);
    depth += depthGauss(nPos, vec2(0.78, 0.76), 0.19, 0.36);
    depth +=
      triWave(px * 2.2 + py * 1.3) * 0.045 +
      triWave(py * 2.9 - px * 1.9) * 0.030;
    if (sdfNorm > 0.0) {
      depth -= 0.20 * exp(-sdfNorm * 28.0) * clamp(1.15 - depth, 0.2, 1.0);
    }
    return clamp(depth, 0.05, 1.0);
  }
  if (uMapId > 1.5) {
    float depth = 0.78;
    depth += depthGauss(nPos, vec2(0.36, 0.69), 0.16, -0.32);
    depth += depthGauss(nPos, vec2(0.22, 0.17), 0.16, 0.14);
    depth += depthGauss(nPos, vec2(0.80, 0.39), 0.16, 0.12);
    depth += depthGauss(nPos, vec2(0.85, 0.20), 0.10, 0.16);
    depth +=
      sin(px * 6.5 + cos(py * 5.2) * 1.2) * 0.04 +
      cos(py * 7.8 - px * 4.4) * 0.03;
    if (sdfNorm > 0.0) {
      depth -= 0.18 * exp(-sdfNorm * 28.0) * clamp(1.15 - depth, 0.2, 1.0);
    }
    return clamp(depth, 0.05, 1.0);
  }
  if (uMapId > 0.5) {
    float rad = length(vec2((nPos.x - 0.5) * 1.05, nPos.y - 0.5));
    float ringDrop = smoothstep(0.22, 0.38, rad);
    float depth = 0.15 + ringDrop * 0.69;
    depth += depthGauss(nPos, vec2(0.76, 0.50), 0.16, -0.28);
    depth += depthGauss(nPos, vec2(0.16, 0.19), 0.17, 0.14);
    depth +=
      sin(px * 6.5 + cos(py * 5.2) * 1.2) * 0.045 +
      cos(py * 7.8 - px * 4.4) * 0.032;
    if (sdfNorm > 0.0) {
      depth -= 0.22 * exp(-sdfNorm * 28.0) * clamp(1.15 - depth, 0.2, 1.0);
    }
    return clamp(depth, 0.05, 1.0);
  }
  float depth = 0.56;

  // Shallow sunlit ponds, coral cove & reef terraces
  depth += depthGauss(nPos, vec2(0.20, 0.76), 0.20, -0.44); // NW Sunlit Tidal Pond
  depth += depthGauss(nPos, vec2(0.79, 0.24), 0.20, -0.42); // SE Coral Lagoon
  depth += depthGauss(nPos, vec2(0.15, 0.50), 0.14, -0.32); // West Coral Cove
  depth += depthGauss(nPos, vec2(0.38, 0.63), 0.12, -0.22); // Mid-West Seamount Shoal

  // Deep abyssal dark trenches
  depth += depthGauss(nPos, vec2(0.78, 0.75), 0.21, 0.40);  // NE Abyssal Cavern
  depth += depthGauss(nPos, vec2(0.21, 0.24), 0.20, 0.36);  // SW Sunken Abyss

  // Gentle organic seafloor relief
  depth +=
    sin(px * 6.5 + cos(py * 5.2) * 1.2) * 0.055 +
    cos(py * 7.8 - px * 4.4) * 0.04;

  // Submerged coastal apron around rock islands & cave walls
  if (sdfNorm > 0.0) {
    depth -= 0.24 * exp(-sdfNorm * 28.0) * clamp(1.15 - depth, 0.2, 1.0);
  }

  return clamp(depth, 0.05, 1.0);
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
        // 2.5D bathymetry: low-luminance shallow reef ponds & deep abyssal basins (high particle contrast)
        float waterDepth = evaluateWaterDepth(nPosT, aspect, sdf);
        float shallowFactor = 1.0 - smoothstep(0.08, 0.52, waterDepth);
        float abyssFactor = smoothstep(0.58, 0.96, waterDepth);

        vec3 shallowFloor = vec3(0.068, 0.148, 0.172);
        col = mix(col, shallowFloor, shallowFactor * 0.42);
        float sandGrain = sin(nPosT.x * aspect * 54.0) * cos(nPosT.y * 49.0);
        col += vec3(0.010, 0.016, 0.014) * sandGrain * shallowFactor;

        col *= 1.0 - abyssFactor * 0.24;
        col = mix(col, vec3(0.025, 0.022, 0.065), abyssFactor * 0.22);

        // Submerged coastal ledge apron right outside rock walls
        float ledge = 1.0 - smoothstep(0.0, 0.032, sdf);
        col = mix(col, vec3(0.086, 0.158, 0.180), ledge * (0.28 + 0.18 * shallowFactor));

        // Terraced isobath contour steps (sharpest on shallow-to-mid drop-off)
        float contourWidth = 0.012 * clamp(safeView.y / 9000.0, 0.25, 1.0);
        float c18 = 1.0 - smoothstep(0.0, contourWidth, abs(waterDepth - 0.18));
        float c32 = 1.0 - smoothstep(0.0, contourWidth * 1.15, abs(waterDepth - 0.32));
        float c48 = 1.0 - smoothstep(0.0, contourWidth * 1.1, abs(waterDepth - 0.48));
        float c66 = 1.0 - smoothstep(0.0, contourWidth * 1.0, abs(waterDepth - 0.66));
        float c82 = 1.0 - smoothstep(0.0, contourWidth * 1.0, abs(waterDepth - 0.82));
        vec3 shallowContourCol = vec3(0.16, 0.34, 0.38);
        vec3 deepContourCol = vec3(0.10, 0.14, 0.26);
        col = mix(col, shallowContourCol, (c18 * 0.11 + c32 * 0.14 + c48 * 0.10));
        col = mix(col, deepContourCol, (c66 * 0.08 + c82 * 0.07));

        // Sunlit shallow pond caustics (modulate independently of dark abyssal basins)
        float causticS1 = sin(nPosT.x * 58.0 + uTime * 0.50 + cos(nPosT.y * 42.0 - uTime * 0.32) * 1.1);
        float causticS2 = sin(nPosT.y * 52.0 - uTime * 0.38 + sin(nPosT.x * 38.0 + uTime * 0.28) * 1.1);
        float shallowCaustics = smoothstep(0.50, 0.95, causticS1 * causticS2);
        col += vec3(0.07, 0.16, 0.19) * shallowCaustics * shallowFactor * clamp(uEnvParams.y, 0.15, 2.0) * 0.16;

        // Subtle multi-scale seafloor bathymetry contour waves in open water
        float bathy =
          sin(nPosT.x * 16.0 * aspect + cos(nPosT.y * 12.0) * 1.3) * 0.5 +
          cos(nPosT.y * 21.0 - nPosT.x * 11.0 * aspect) * 0.5;
        float shelfLine = 1.0 - smoothstep(0.0, 0.06, abs(fract(sdf * 14.0 + bathy * 0.18) - 0.5));
        col = mix(col, col + vec3(0.032, 0.048, 0.072), shelfLine * 0.28 * smoothstep(0.02, 0.22, sdf));

        // Clean ambient occlusion & crisp neutral contact edge — zero glow spilling into water
        float ao = 1.0 - 0.34 * exp(-sdf * 62.0);
        col *= ao;
        float contactEdge = exp(-sdf * 340.0);
        col += vec3(0.08, 0.10, 0.13) * contactEdge * 0.28;
      } else if (uMapId > 2.5) {
        // Sharp faceted glacial ice-crystal walls & dendritic frost spires
        float depthIn = -sdf;
        float facetA = abs(fract(nPosT.x * 11.0 * aspect + nPosT.y * 7.0) - 0.5) * 2.0;
        float facetB = abs(fract(nPosT.x * 8.0 * aspect - nPosT.y * 13.0) - 0.5) * 2.0;
        vec3 iceBase = mix(vec3(0.065, 0.105, 0.185), vec3(0.145, 0.235, 0.345), facetA * 0.58 + facetB * 0.32);
        float ridge = smoothstep(0.76, 0.98, abs(triWave(depthIn * 18.0 + nPosT.x * 6.0) * 2.0));
        iceBase = mix(iceBase, vec3(0.24, 0.42, 0.56), ridge * 0.32 * (1.0 - smoothstep(0.04, 0.22, depthIn)));

        // Mineral veins strictly inside ice rock (zero outer glow)
        float mineralRichI = clamp(
          1.0 + 0.45 * sin(nPosT.x * 24.0 + nPosT.y * 18.0) * cos(nPosT.y * 22.0 - nPosT.x * 16.0),
          0.55,
          1.65
        );
        float veinAmtI = smoothstep(1.06, 1.48, mineralRichI);
        float veinFaceI = 1.0 - smoothstep(0.0, 0.055, depthIn);
        vec3 crystalOre = mix(vec3(0.18, 0.54, 0.62), vec3(0.46, 0.32, 0.64), facetB);
        iceBase = mix(iceBase, crystalOre, veinAmtI * veinFaceI * 0.48);

        float deepIce = smoothstep(0.04, 0.28, depthIn);
        iceBase = mix(iceBase, vec3(0.032, 0.052, 0.112), deepIce * 0.72);
        float edgeLit = smoothstep(-0.0040, 0.0, sdf);
        col = mix(iceBase, vec3(0.56, 0.78, 0.90), edgeLit * 0.85);
      } else {
        // Organic geological landmass, coastal shoreline terrace & elevation contour bands
        float depthIn = -sdf;
        float rockWaterDepth = evaluateWaterDepth(nPosT, aspect, 0.0);
        float shallowRock = 1.0 - smoothstep(0.10, 0.52, rockWaterDepth);
        float strataA = 0.5 + 0.5 * sin(depthIn * 220.0 + sin(nPosT.x * 24.0 * aspect) * 0.9);
        float strataB = 0.5 + 0.5 * cos(depthIn * 410.0 - nPosT.y * 32.0 + cos(nPosT.x * 16.0 * aspect) * 0.7);
        vec3 rockBase = mix(vec3(0.072, 0.084, 0.128), vec3(0.126, 0.134, 0.186), strataA * 0.54 + strataB * 0.22);

        // Subtle warm limestone coastal shelf vs dark volcanic basalt cliffs
        float coastTerrace = 1.0 - smoothstep(0.0, 0.015, depthIn);
        vec3 terraceCol = mix(vec3(0.112, 0.116, 0.160), vec3(0.195, 0.205, 0.185), shallowRock * 0.78);
        rockBase = mix(rockBase, terraceCol, coastTerrace * 0.58);

        // Subtle topographic elevation contour bands stepping inland
        float topoLine = 1.0 - smoothstep(0.0, 0.08, abs(fract(depthIn * 14.0 + sin(nPosT.x * 9.0 * aspect + nPosT.y * 7.0) * 0.25) - 0.5));
        float topoFade = smoothstep(0.008, 0.045, depthIn) * (1.0 - smoothstep(0.14, 0.34, depthIn));
        rockBase += vec3(0.026, 0.030, 0.042) * topoLine * topoFade;

        // Visible nutrient / mineral-rich ore veins strictly inside rock walls (no glow spill into water)
        float caveBoostR = uMapId > 1.5 && uMapId <= 2.5 ? 0.12 : 0.0;
        float mineralRichR = clamp(
          1.0 + 0.45 * sin(nPosT.x * 24.0 + nPosT.y * 18.0) * cos(nPosT.y * 22.0 - nPosT.x * 16.0) + caveBoostR,
          0.55,
          1.65
        );
        float veinAmtR = smoothstep(1.06, 1.48, mineralRichR);
        float veinFace = 1.0 - smoothstep(0.0, 0.055, depthIn);
        float veinWave = abs(sin(nPosT.x * 58.0 * aspect + sin(nPosT.y * 44.0) * 1.4 + depthIn * 90.0));
        float veinStreak = 1.0 - smoothstep(0.02, 0.24, veinWave);
        float veinSpeck = smoothstep(0.76, 0.98, sin(nPosT.x * 120.0 * aspect) * cos(nPosT.y * 114.0));
        vec3 oreCol = mix(vec3(0.56, 0.40, 0.14), vec3(0.16, 0.52, 0.36), clamp(strataB * 0.72, 0.0, 1.0));
        rockBase = mix(rockBase, oreCol, veinAmtR * veinFace * (0.28 + 0.46 * veinStreak + 0.24 * veinSpeck));

        // Subtle warm/cool mineral sheen across rock ridges
        vec3 mineralTint = mix(vec3(0.095, 0.122, 0.172), vec3(0.148, 0.112, 0.132), 0.5 + 0.5 * sin(nPosT.x * 7.0 + nPosT.y * 5.0));
        rockBase = mix(rockBase, mineralTint, 0.18 * strataA);

        // Deepen highland bedrock smoothly further inland so the carved basin pops cleanly
        float deepOutside = smoothstep(0.035, 0.26, depthIn);
        rockBase = mix(rockBase, vec3(0.040, 0.044, 0.070), deepOutside * 0.74);

        float edgeLit = smoothstep(-0.0042, 0.0, sdf);
        vec3 edgeBase = mix(vec3(0.28, 0.32, 0.42), vec3(0.42, 0.44, 0.38), shallowRock * 0.68);
        vec3 edgeCol = mix(edgeBase, vec3(0.68, 0.54, 0.22), veinAmtR * 0.65);
        col = mix(rockBase, edgeCol, edgeLit * 0.78);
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

  if (uHighlightRace >= -0.5) {
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(col, vec3(luma), 0.75) * 0.36;
  }

  fragColor = vec4(col, 1.0);
}
