#version 300 es
precision highp float;

in vec2 vUV;
in float vDepthNorm;
in float vType;
in float vSeed;
in vec2 vVelXY;

uniform float uTime;
uniform float uFocalDepth;
uniform float uFgTransparency;
uniform float uDepthBlurIntensity;
uniform vec3 uBgBase;
uniform vec3 uMembraneColors[8];
uniform vec3 uCytoplasmColors[8];
uniform vec3 uNucleusColors[8];
uniform vec3 uOrganelleColors[8];

out vec4 fragColor;

void main() {
  vec2 p = vUV;
  float distRaw = length(p);
  float quadMask = 1.0 - smoothstep(1.65, 2.05, distRaw);
  if (quadMask <= 0.0001) {
    discard;
  }

  float z = clamp(vDepthNorm, 0.0, 1.0);
  float fog = 0.65 * (1.0 - smoothstep(0.0, uFocalDepth + 0.05, z));
  float bNear = smoothstep(uFocalDepth + 0.08, 1.0, z);
  float bFar = 0.15 * (1.0 - smoothstep(0.0, max(0.05, uFocalDepth - 0.12), z));
  float dofBlur = clamp((bNear * 0.65 + bFar) * uDepthBlurIntensity, 0.0, 0.90);
  float edgeSoft = 0.02 + dofBlur * 0.28;

  float alphaShell = clamp(
    mix(0.85, 0.95, smoothstep(0.0, uFocalDepth, z)) -
      0.68 * uFgTransparency * smoothstep(uFocalDepth + 0.05, 1.0, z),
    0.18,
    0.96
  );
  float alphaInterior = mix(0.35, 0.85, smoothstep(0.0, uFocalDepth, z)) *
    mix(1.0, 0.894, smoothstep(uFocalDepth + 0.08, 1.0, z) * uFgTransparency);

  int idx = clamp(int(floor(vType + 0.5)), 0, 7);
  vec3 memCol = mix(uMembraneColors[idx], uBgBase, fog);
  vec3 cytoCol = mix(uCytoplasmColors[idx], uBgBase, fog);
  vec3 nucCol = mix(uNucleusColors[idx], uBgBase, fog);
  vec3 orgCol = mix(uOrganelleColors[idx], uBgBase, fog);

  float theta = distRaw > 1e-5 ? atan(p.y, p.x) : 0.0;
  float wobble = 0.024 * sin(4.0 * theta + 6.2831853 * vSeed + 1.8 * uTime)
               + 0.014 * cos(7.0 * theta - 9.424778 * vSeed + 1.1 * uTime);
  float r = distRaw + wobble;

  // 1. Outer bioluminescent glow (r in [0.75, 1.65])
  float glowFalloff = 1.0 - smoothstep(0.75, 1.65, r);
  float glowA = glowFalloff * glowFalloff * 0.34 * (1.0 - fog) * (0.45 + 0.55 * alphaShell);
  vec3 outRgb = memCol * glowA;
  float outA = glowA;

  // 2. Cytoplasm disc (r < 0.88)
  float cytoCov = 1.0 - smoothstep(0.88 - edgeSoft, 0.88 + edgeSoft, r);
  float cytoA = cytoCov * alphaShell * 0.86;
  outRgb = cytoCol * cytoA + outRgb * (1.0 - cytoA);
  outA = cytoA + outA * (1.0 - cytoA);

  // 3. Organelle granules (4 deterministic granules inside cytoplasm)
  float orgEdge = max(0.015, edgeSoft * 0.55);
  for (int k = 0; k < 4; k++) {
    float fk = float(k);
    float h1 = fract(sin(vSeed * 91.37 + fk * 37.19) * 43758.5453);
    float h2 = fract(sin(vSeed * 53.71 + fk * 71.83) * 29431.1731);
    float dirSign = (k & 1) == 0 ? 1.0 : -1.0;
    float ang = h1 * 6.2831853 + uTime * 0.25 * dirSign;
    float rad = mix(0.36, 0.54, h2);
    vec2 orgPos = vec2(cos(ang), sin(ang)) * rad;
    float orgRadius = mix(0.06, 0.08, fract(h1 + h2));
    float orgCov = 1.0 - smoothstep(orgRadius - orgEdge, orgRadius + orgEdge, length(p - orgPos));
    float orgA = orgCov * alphaInterior * 0.90;
    outRgb = orgCol * orgA + outRgb * (1.0 - orgA);
    outA = orgA + outA * (1.0 - orgA);
  }

  // 4. Offset contrasting nucleus + velocity lag + crisp highlight dot
  float nucAngle = fract(vSeed * 17.31) * 6.2831853;
  float nucDist = mix(0.10, 0.22, fract(vSeed * 43.17));
  vec2 nucLag = -clamp(vVelXY * 0.0004, vec2(-0.09), vec2(0.09));
  vec2 nucCenter = vec2(cos(nucAngle), sin(nucAngle)) * nucDist + nucLag;
  float nucEdge = max(0.018, edgeSoft * 0.65);
  float nucCov = 1.0 - smoothstep(0.30 - nucEdge, 0.30 + nucEdge, length(p - nucCenter));
  float nucA = nucCov * alphaInterior;
  outRgb = nucCol * nucA + outRgb * (1.0 - nucA);
  outA = nucA + outA * (1.0 - nucA);

  vec2 hlCenter = nucCenter + vec2(-0.09, 0.09);
  float hlEdge = max(0.012, edgeSoft * 0.45);
  float hlCov = 1.0 - smoothstep(0.065 - hlEdge, 0.065 + hlEdge, length(p - hlCenter));
  vec3 hlCol = mix(nucCol, vec3(1.0), 0.78);
  float hlA = hlCov * alphaInterior * 0.85;
  outRgb = hlCol * hlA + outRgb * (1.0 - hlA);

  // 5. Crisp flat-shaded membrane ring (0.73 < r < 0.90)
  float memOuter = 1.0 - smoothstep(0.90 - edgeSoft, 0.90 + edgeSoft, r);
  float memInner = smoothstep(0.73 - edgeSoft, 0.73 + edgeSoft, r);
  float memCov = clamp(memOuter * memInner, 0.0, 1.0);
  float memA = memCov * alphaShell;
  outRgb = memCol * memA + outRgb * (1.0 - memA);
  outA = memA + outA * (1.0 - memA);

  fragColor = vec4(outRgb * quadMask, outA * quadMask);
}
