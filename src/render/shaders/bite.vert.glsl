#version 300 es
precision highp float;

layout(location = 0) in vec2 aQuadPos;
layout(location = 1) in vec3 aBurstPos;
layout(location = 2) in vec3 aBurstMeta; // age, duration, kind (1=bite, 2=kill, 3=armor)

uniform vec2 uWorldSize;
uniform float uWorldDepth;
uniform vec2 uCamPos;
uniform vec2 uViewSize;
uniform float uIsWrap;

out vec2 vUV;
out float vProgress;
out float vKind;
out float vDepthNorm;

void main() {
  float z = clamp(aBurstPos.z / max(uWorldDepth, 1e-5), 0.0, 1.0);
  float t = clamp(aBurstMeta.x / max(aBurstMeta.y, 1e-4), 0.0, 1.0);
  float e = 1.0 - pow(1.0 - t, 2.2);
  float kind = aBurstMeta.z;

  // Tight, capped zoom readability floor so wide-view battles stay crisp and uncluttered
  float minSpan = clamp(uViewSize.y * 0.0068, 10.0, 38.0);
  float radius = kind > 4.5
    ? mix(10.0, max(44.0, minSpan * 1.48), e)
    : kind > 3.5
      ? mix(9.0, max(40.0, minSpan * 1.38), e)
      : kind > 2.5
        ? mix(6.0, max(20.0, minSpan * 0.85), e)
        : kind > 1.5
          ? mix(9.0, max(40.0, minSpan * 1.35), e)
          : mix(7.0, max(26.0, minSpan * 1.05), e);
  float halfExtent = radius * 1.15;

  vec2 safeWorld = max(uWorldSize, vec2(1.0));
  vec2 safeView = max(uViewSize, vec2(1.0));

  vec2 delta = aBurstPos.xy - uCamPos;
  if (uIsWrap > 0.5) {
    delta.x -= safeWorld.x * round(delta.x / safeWorld.x);
    delta.y -= safeWorld.y * round(delta.y / safeWorld.y);
  }

  vec2 centerNdc = (delta / safeView) * 2.0;
  vec2 offsetNdc = (aQuadPos * halfExtent) * (2.0 / safeView);

  gl_Position = vec4(centerNdc + offsetNdc, 0.0, 1.0);
  vUV = aQuadPos * 1.15;
  vProgress = t;
  vKind = kind;
  vDepthNorm = z;
}
