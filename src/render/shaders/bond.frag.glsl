#version 300 es
precision highp float;

in vec3 vColor;
in float vDepthNorm;

uniform float uFocalDepth;
uniform vec3 uBgBase;

out vec4 fragColor;

void main() {
  float z = clamp(vDepthNorm, 0.0, 1.0);
  float fog = 0.65 * (1.0 - smoothstep(0.0, uFocalDepth + 0.05, z));
  float nearFade = 1.0 - 0.35 * smoothstep(uFocalDepth + 0.12, 1.0, z);
  vec3 col = mix(vColor, uBgBase, fog);
  float alpha = 0.32 * (1.0 - fog * 0.65) * nearFade;
  fragColor = vec4(col * alpha, alpha);
}
