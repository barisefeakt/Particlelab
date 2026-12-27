#version 300 es
precision highp float;

layout(location = 0) in vec2 aQuadPos;
layout(location = 1) in vec3 aPosition;
layout(location = 2) in float aType;
layout(location = 3) in float aHighlight;
layout(location = 4) in float aRaceTint;

uniform vec2 uWorldSize;
uniform float uWorldDepth;
uniform vec2 uCamPos;
uniform vec2 uViewSize;
uniform float uIsWrap;
uniform float uCellRadius;

out vec2 vUV;
out float vDepthNorm;
out float vType;
out float vHighlight;
out float vRaceTint;

void main() {
  float z = clamp(aPosition.z / max(uWorldDepth, 1e-5), 0.0, 1.0);
  float scale = 0.45 + 1.40 * pow(max(z, 1e-6), 1.15);
  float worldRadius = uCellRadius * scale;
  float halfExtent = worldRadius * 1.65;

  vec2 safeWorld = max(uWorldSize, vec2(1.0));
  vec2 safeView = max(uViewSize, vec2(1.0));

  vec2 delta = aPosition.xy - uCamPos;
  if (uIsWrap > 0.5) {
    delta.x -= safeWorld.x * round(delta.x / safeWorld.x);
    delta.y -= safeWorld.y * round(delta.y / safeWorld.y);
  }

  vec2 centerNdc = (delta / safeView) * 2.0;
  vec2 offsetNdc = (aQuadPos * halfExtent) * (2.0 / safeView);

  gl_Position = vec4(centerNdc + offsetNdc, 0.0, 1.0);
  vUV = aQuadPos * 1.65;
  vDepthNorm = z;
  vType = aType;
  vHighlight = clamp(aHighlight, 0.0, 2.0);
  vRaceTint = aRaceTint;
}
