#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in float aRace;
layout(location = 2) in float aEdge;
layout(location = 3) in float aFlash;

uniform float uWorldDepth;
uniform vec2 uCamPos;
uniform vec2 uViewSize;

out float vDepthNorm;
out float vRace;
out float vEdge;
out float vFlash;

void main() {
  float z = clamp(aPos.z / max(uWorldDepth, 1e-5), 0.0, 1.0);
  vec2 ndc = ((aPos.xy - uCamPos) / max(uViewSize, vec2(1.0))) * 2.0;

  gl_Position = vec4(ndc, 0.0, 1.0);
  vDepthNorm = z;
  vRace = aRace;
  vEdge = aEdge;
  vFlash = aFlash;
}
