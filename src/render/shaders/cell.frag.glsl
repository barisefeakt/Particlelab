#version 300 es
precision highp float;

in vec2 vUV;
in float vDepthNorm;
in float vType;
in float vHighlight;

uniform float uFocalDepth;
uniform float uFgTransparency;
uniform float uDepthBlurIntensity;
uniform vec3 uBgBase;
uniform vec3 uMembraneColors[8];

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

  int idx = clamp(int(floor(vType + 0.5)), 0, 7);
  vec3 dotCol = mix(uMembraneColors[idx], uBgBase, fog);

  // Crisp direct circular dot (outer glow halo removed; full vivid color restored)
  float dotInner = max(0.0, 0.92 - edgeSoft);
  float dotOuter = max(dotInner + 1e-4, 0.92 + edgeSoft);
  float dotCov = 1.0 - smoothstep(dotInner, dotOuter, distRaw);
  float centerLift = (1.0 - smoothstep(0.0, 0.72, distRaw)) * 0.12 * (1.0 - fog);
  vec3 finalDotCol = mix(dotCol, vec3(1.0), centerLift);

  // Subtle crisp rim highlight when actively grabbed by left-click drag
  if (vHighlight > 0.5) {
    float rim = smoothstep(0.66, 0.92, distRaw);
    finalDotCol = mix(finalDotCol, vec3(1.0), rim * 0.55);
  }

  float dotA = dotCov * alphaShell * quadMask;

  fragColor = vec4(finalDotCol * dotA, dotA);
}
