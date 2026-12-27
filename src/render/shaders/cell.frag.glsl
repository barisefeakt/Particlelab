#version 300 es
precision highp float;

in vec2 vUV;
in float vDepthNorm;
in float vType;
in float vHighlight;
in float vRaceTint;

uniform float uFocalDepth;
uniform float uFgTransparency;
uniform float uDepthBlurIntensity;
uniform float uHighlightRace;
uniform vec3 uBgBase;
uniform vec3 uMembraneColors[27];
uniform vec3 uRaceColors[6];

out vec4 fragColor;

void main() {
  float distRaw = length(vUV);
  float quadMask = 1.0 - smoothstep(1.30, 1.65, distRaw);
  if (quadMask <= 0.0001) {
    discard;
  }

  float z = clamp(vDepthNorm, 0.0, 1.0);
  float fog = 0.65 * (1.0 - smoothstep(0.0, uFocalDepth + 0.05, z));
  float bNear = smoothstep(uFocalDepth + 0.08, 1.0, z);
  float bFar = 0.15 * (1.0 - smoothstep(0.0, max(0.05, uFocalDepth - 0.12), z));
  float dofBlur = clamp((bNear * 0.65 + bFar) * uDepthBlurIntensity, 0.0, 0.90);
  float edgeSoft = 0.03 + dofBlur * 0.30;

  float alphaShell = clamp(
    mix(0.85, 0.95, smoothstep(0.0, uFocalDepth, z)) -
      0.68 * uFgTransparency * smoothstep(uFocalDepth + 0.05, 1.0, z),
    0.18,
    0.96
  );

  int idx = clamp(int(floor(vType + 0.5)), 0, 26);
  vec3 baseCol = uMembraneColors[idx];
  int dotRace = -1;
  if (vRaceTint >= 9.5) {
    dotRace = clamp(int(floor(vRaceTint - 10.0 + 0.5)), 0, 5);
    baseCol = mix(baseCol, uRaceColors[dotRace], 0.38);
  } else if (vRaceTint >= -0.5) {
    dotRace = clamp(int(floor(vRaceTint + 0.5)), 0, 5);
  }
  vec3 dotCol = mix(baseCol, uBgBase, fog);

  // Crisp direct circular dot (outer glow halo removed; full vivid color restored)
  float aaSoft = max(edgeSoft, fwidth(distRaw) * 0.75);
  float dotInner = max(0.0, 0.92 - aaSoft);
  float dotOuter = max(dotInner + 1e-4, 0.92 + aaSoft);
  float dotCov = 1.0 - smoothstep(dotInner, dotOuter, distRaw);
  float centerLift = (1.0 - smoothstep(0.0, 0.72, distRaw)) * 0.12 * (1.0 - fog);
  vec3 finalDotCol = mix(dotCol, vec3(1.0), centerLift);

  // Full-dot bite flash (vHighlight > 1.5) or subtle grab rim (vHighlight > 0.5)
  if (vHighlight > 1.5) {
    vec3 flashCol = mix(vec3(1.0, 0.96, 0.82), vec3(1.0, 0.24, 0.38), smoothstep(0.20, 0.92, distRaw));
    finalDotCol = mix(finalDotCol, flashCol, 0.92);
    alphaShell = max(alphaShell, 0.96);
  } else if (vHighlight > 0.5) {
    float rim = smoothstep(0.66, 0.92, distRaw);
    finalDotCol = mix(finalDotCol, vec3(1.0), rim * 0.55);
  }

  if (uHighlightRace >= -0.5) {
    int hRace = int(floor(uHighlightRace + 0.5));
    if (dotRace != hRace) {
      float luma = dot(finalDotCol, vec3(0.299, 0.587, 0.114));
      finalDotCol = mix(finalDotCol, vec3(luma), 0.82) * 0.42;
      alphaShell *= 0.24;
    } else {
      finalDotCol = mix(finalDotCol, vec3(1.0), 0.08);
      alphaShell = max(alphaShell, 0.92);
    }
  }

  float dotA = dotCov * alphaShell * quadMask;

  fragColor = vec4(finalDotCol * dotA, dotA);
}
