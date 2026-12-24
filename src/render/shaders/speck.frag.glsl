#version 300 es
precision highp float;

in vec2 vUV;
in float vAlpha;

uniform vec3 uSpeckColor;

out vec4 fragColor;

void main() {
  float r = length(vUV);
  float quadMask = 1.0 - smoothstep(0.85, 1.0, r);
  if (quadMask <= 0.0001) {
    discard;
  }

  float softSpot = 1.0 - smoothstep(0.05, 1.0, r);
  float alpha = softSpot * quadMask * vAlpha;

  fragColor = vec4(uSpeckColor * alpha, alpha);
}
