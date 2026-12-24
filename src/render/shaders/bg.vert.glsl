#version 300 es
precision highp float;

layout(location = 0) in vec2 aQuadPos;

out vec2 vUv;

void main() {
  vUv = aQuadPos * 0.5 + 0.5;
  gl_Position = vec4(aQuadPos, 0.0, 1.0);
}
