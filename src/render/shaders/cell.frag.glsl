#version 300 es
precision highp float;

in vec2 vUV;
in float vDepthNorm;
in float vType;

uniform float uFocalDepth;
uniform float uFgTransparency;
uniform float uDepthBlurIntensity;
uniform vec3 uBgBase;
uniform vec3 uMembraneColors[8];

out vec4 fragColor;

void main() {
  float distRaw = length(vUV);
  float quadMask = 1.0 - smoothstep(1.65, 2.05, distRaw);
  if (quadMask <= 0.0001) {
    discard;
  }

  float z = clamp(vDepthNorm, 0.0, 1.0);
  float fog = 0.65 * (1.0 - smoothstep(0.0, uFocalDepth + 0.05, z));
  float bNear = smoothstep(uFocalDepth + 0.08, 1.0, z);
  float bFar = 0.15 * (1.0 - smoothstep(0.0, max(0.05, uFocalDepth - 0.12), z));
  float dofBlur = clamp((bNear * 0.65 + bFar) * uDepthBlurIntensity, 0.0, 0.90);
  float edgeSoft = 0.04 + dofBlur * 0.34;

  float alphaShell = clamp(
    mix(0.85, 0.95, smoothstep(0.0, uFocalDepth, z)) -
      0.68 * uFgTransparency * smoothstep(uFocalDepth + 0.05, 1.0, z),
    0.18,
    0.96
  );

  int idx = clamp(int(floor(vType + 0.5)), 0, 7);
  vec3 dotCol = mix(uMembraneColors[idx], uBgBase, fog);

  // 1. Subtle outer glow for depth separation
  float glowFalloff = 1.0 - smoothstep(0.80, 1.65, distRaw);
  float glowA = glowFalloff * glowFalloff * 0.24 * (1.0 - fog) * (0.45 + 0.55 * alphaShell);
  vec3 outRgb = dotCol * glowA;
  float outA = glowA;

  // 2. Crisp direct circular dot with gentle center lift for overlap readability
  float dotInner = max(0.0, 0.92 - edgeSoft);
  float dotOuter = max(dotInner + 1e-4, 0.92 + edgeSoft);
  float dotCov = 1.0 - smoothstep(dotInner, dotOuter, distRaw);
  float centerLift = (1.0 - smoothstep(0.0, 0.72, distRaw)) * 0.14 * (1.0 - fog);
  vec3 finalDotCol = mix(dotCol, vec3(1.0), centerLift);
  float dotA = dotCov * alphaShell;

  outRgb = finalDotCol * dotA + outRgb * (1.0 - dotA);
  outA = dotA + outA * (1.0 - dotA);

  fragColor = vec4(outRgb * quadMask, outA * quadMask);
}
