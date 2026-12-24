#version 300 es
precision highp float;

layout(location = 0) in vec2 aQuadPos;
layout(location = 1) in vec2 aBasePos;
layout(location = 2) in float aDepthNorm;
layout(location = 3) in float aSeed;

uniform vec2 uWorldSize;
uniform vec2 uCamPos;
uniform vec2 uViewSize;
uniform float uCellRadius;
uniform float uTime;

out vec2 vUV;
out float vAlpha;

void main() {
  float angle = aSeed * 6.2831853;
  vec2 wobbleDrift = vec2(
    cos(angle + uTime * 0.07),
    sin(angle * 1.37 - uTime * 0.05)
  ) * 0.015;
  vec2 linearDrift = vec2(
    0.002 * uTime * (aSeed - 0.5),
    0.0016 * uTime * (fract(aSeed * 7.13) - 0.5)
  );

  vec2 safeWorld = max(uWorldSize, vec2(1.0));
  vec2 safeView = max(uViewSize, vec2(1.0));

  vec2 normPos = fract(aBasePos + wobbleDrift + linearDrift);
  vec2 worldPos = normPos * safeWorld;
  vec2 delta = worldPos - uCamPos * 0.45;
  delta.x -= safeWorld.x * round(delta.x / safeWorld.x);
  delta.y -= safeWorld.y * round(delta.y / safeWorld.y);

  float sizeScale = 0.38 + 0.34 * fract(aSeed * 13.37);
  float depthScale = 0.45 + 1.40 * pow(clamp(aDepthNorm, 0.02, 0.09), 1.15);
  float halfExtent = uCellRadius * depthScale * sizeScale * 3.0;

  vec2 centerNdc = (delta / safeView) * 2.0;
  vec2 offsetNdc = (aQuadPos * halfExtent) * (2.0 / safeView);

  gl_Position = vec4(centerNdc + offsetNdc, 0.0, 1.0);
  vUV = aQuadPos;
  vAlpha = mix(0.22, 0.40, fract(aSeed * 17.31));
}
