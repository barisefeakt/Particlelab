#version 300 es
precision highp float;

layout(location = 0) in vec2 aQuadPos;
layout(location = 1) in vec3 aVirionPos;
layout(location = 2) in vec2 aVirionMeta; // targetRace, age

uniform vec2 uWorldSize;
uniform float uWorldDepth;
uniform vec2 uCamPos;
uniform vec2 uViewSize;
uniform float uIsWrap;
uniform float uTime;

out vec2 vUV;
out float vRace;
out float vDepthNorm;
out float vAngle;

void main() {
  float z = clamp(aVirionPos.z / max(uWorldDepth, 1e-5), 0.0, 1.0);
  float scale = 0.55 + 1.15 * pow(max(z, 1e-6), 1.15);
  float worldRadius = 11.5 * scale;
  vec2 safeView = max(uViewSize, vec2(1.0));
  float minRadius = clamp(safeView.y * 0.0046, 0.0, 26.0);
  float halfExtent = max(worldRadius, minRadius) * 1.25;

  vec2 safeWorld = max(uWorldSize, vec2(1.0));
  vec2 delta = aVirionPos.xy - uCamPos;
  if (uIsWrap > 0.5) {
    delta.x -= safeWorld.x * round(delta.x / safeWorld.x);
    delta.y -= safeWorld.y * round(delta.y / safeWorld.y);
  }

  vec2 centerNdc = (delta / safeView) * 2.0;
  vec2 offsetNdc = (aQuadPos * halfExtent) * (2.0 / safeView);

  gl_Position = vec4(centerNdc + offsetNdc, 0.0, 1.0);
  vUV = aQuadPos * 1.25;
  vRace = aVirionMeta.x;
  vDepthNorm = z;
  vAngle = aVirionMeta.y * 1.6 + uTime * 1.3;
}
