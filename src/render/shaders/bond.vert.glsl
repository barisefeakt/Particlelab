#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aColor;

uniform vec2 uWorldSize;
uniform float uWorldDepth;
uniform vec2 uCamPos;
uniform vec2 uViewSize;
uniform float uIsWrap;

out vec3 vColor;
out float vDepthNorm;

void main() {
  vec2 safeWorld = max(uWorldSize, vec2(1.0));
  vec2 safeView = max(uViewSize, vec2(1.0));
  vec2 delta = aPos.xy - uCamPos;
  if (uIsWrap > 0.5) {
    delta.x -= safeWorld.x * round(delta.x / safeWorld.x);
    delta.y -= safeWorld.y * round(delta.y / safeWorld.y);
  }
  vec2 ndc = (delta / safeView) * 2.0;
  gl_Position = vec4(ndc, 0.0, 1.0);
  vColor = aColor;
  vDepthNorm = clamp(aPos.z / max(uWorldDepth, 1e-5), 0.0, 1.0);
}
