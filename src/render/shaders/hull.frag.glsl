#version 300 es
precision highp float;

in float vDepthNorm;
in float vRace;
in float vEdge;
in float vFlash;

uniform float uFocalDepth;
uniform float uFgTransparency;
uniform float uHighlightRace;
uniform vec3 uBgBase;
uniform vec3 uRaceColors[6];

out vec4 fragColor;

void main() {
  float z = clamp(vDepthNorm, 0.0, 1.0);
  float fog = 0.65 * (1.0 - smoothstep(0.0, uFocalDepth + 0.05, z));
  float fgFade = 1.0 - 0.55 * uFgTransparency * smoothstep(uFocalDepth + 0.06, 1.0, z);
  float depthMul = (1.0 - fog * 0.65) * fgFade;

  int rIdx = clamp(int(floor(vRace + 0.5)), 0, 5);
  vec3 raceCol = mix(uRaceColors[rIdx], uBgBase, fog * 0.85);

  float e = clamp(vEdge, 0.0, 1.0);
  // Smooth translucent polygonal fill bridging space between particles
  float interiorAlpha = mix(0.12, 0.21, smoothstep(0.0, 1.0, e));
  // Subtle crisp contour edge outlining the organism's unique convex shape
  float edgeBand = smoothstep(max(0.72, 0.90 - fwidth(e) * 1.4), 1.0, e);
  float rimAlpha = edgeBand * 0.24;

  vec3 col = mix(raceCol, mix(raceCol, vec3(1.0), 0.20), edgeBand);
  float alpha = interiorAlpha + rimAlpha;

  // Combat flare (vFlash > 0.75), viral infection shimmer (vFlash > 0.50), or pre-division energy rim glow
  if (vFlash > 0.75) {
    col = mix(raceCol, vec3(1.0, 0.38, 0.46), 0.65 + edgeBand * 0.30);
    alpha += 0.10 + edgeBand * 0.22;
    depthMul = max(depthMul, 0.85);
  } else if (vFlash > 0.50) {
    col = mix(raceCol, mix(vec3(0.68, 1.0, 0.20), vec3(0.95, 0.26, 0.74), edgeBand), 0.58 + edgeBand * 0.32);
    alpha += 0.12 + edgeBand * 0.22;
    depthMul = max(depthMul, 0.88);
  } else if (vFlash > 0.02) {
    float charge = clamp(vFlash * 2.2, 0.0, 1.0);
    col = mix(col, mix(raceCol, vec3(1.0), 0.42), charge * (0.26 + edgeBand * 0.46));
    alpha += charge * (0.06 + edgeBand * 0.14);
  }

  alpha = clamp(alpha * depthMul, 0.0, 0.72);
  if (uHighlightRace >= -0.5) {
    int hRace = int(floor(uHighlightRace + 0.5));
    if (rIdx != hRace) {
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, vec3(luma), 0.85) * 0.35;
      alpha *= 0.18;
    } else {
      alpha = clamp(alpha * 1.28, 0.0, 0.78);
      col = mix(col, vec3(1.0), edgeBand * 0.12);
    }
  }
  if (alpha <= 0.001) {
    discard;
  }

  fragColor = vec4(col * alpha, alpha);
}
