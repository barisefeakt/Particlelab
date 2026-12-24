#version 300 es
precision highp float;

layout(location = 0) in vec2 aQuadPos;
layout(location = 1) in vec3 aPosition;
layout(location = 2) in float aType;
layout(location = 3) in float aSeed;
layout(location = 4) in vec2 aVelXY;

uniform vec2 uWorldSize;
uniform float uWorldDepth;
uniform float uCellRadius;

out vec2 vUV;
out float vDepthNorm;
out float vType;
out float vSeed;
out vec2 vVelXY;

void main() {
  float z = clamp(aPosition.z / max(uWorldDepth, 1e-5), 0.0, 1.0);
  float scale = 0.45 + 1.40 * pow(max(z, 1e-6), 1.15);
  float halfExtent = uCellRadius * scale * 2.05;

  vec2 safeWorld = max(uWorldSize, vec2(1.0));
  vec2 centerNdc = vec2(
    (aPosition.x / safeWorld.x) * 2.0 - 1.0,
    (aPosition.y / safeWorld.y) * 2.0 - 1.0
  );
  vec2 offsetNdc = (aQuadPos * halfExtent) * (2.0 / safeWorld);

  gl_Position = vec4(centerNdc + offsetNdc, 0.0, 1.0);
  vUV = aQuadPos * 2.05;
  vDepthNorm = z;
  vType = aType;
  vSeed = aSeed;
  vVelXY = aVelXY;
}
