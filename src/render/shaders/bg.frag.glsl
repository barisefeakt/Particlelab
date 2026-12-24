#version 300 es
precision highp float;

in vec2 vUv;

uniform vec3 uBgBase;
uniform vec3 uBgVignette;
uniform vec3 uBgCenterGlow;

out vec4 fragColor;

void main() {
  vec2 centered = (vUv - 0.5) * 2.0;
  float dist = length(centered);

  float centerMix = 1.0 - smoothstep(0.0, 0.65, dist);
  float vignetteMix = smoothstep(0.35, 1.05, dist);

  vec3 col = mix(uBgBase, uBgCenterGlow, centerMix);
  col = mix(col, uBgVignette, vignetteMix);

  fragColor = vec4(col, 1.0);
}
