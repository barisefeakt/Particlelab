#version 300 es
precision highp float;

in vec2 vUV;
in float vProgress;
in float vKind;
in float vDepthNorm;

out vec4 fragColor;

void main() {
  float r = length(vUV);
  if (r > 1.1) {
    discard;
  }

  float t = clamp(vProgress, 0.0, 1.0);
  float fade = 1.0 - smoothstep(0.55, 1.0, t);
  if (fade <= 0.001) {
    discard;
  }

  float aa = max(0.045, fwidth(r) * 1.35);
  float ring = 1.0 - smoothstep(0.0, aa, abs(r - 0.84) - 0.042);
  float core = (1.0 - smoothstep(0.0, 0.45, r)) * pow(1.0 - t, 2.4);

  vec3 ringCol;
  vec3 coreCol;
  float alpha;
  if (vKind > 4.5) {
    // Viral lysis / outbreak shockwave (acid-lime & magenta rupturing double ring)
    float innerRing = 1.0 - smoothstep(0.0, aa, abs(r - 0.54) - 0.036);
    ringCol = mix(vec3(0.72, 1.0, 0.22), vec3(0.96, 0.24, 0.72), innerRing);
    coreCol = vec3(0.92, 1.0, 0.75);
    float ringMix = clamp(ring + innerRing * 0.82, 0.0, 1.0);
    alpha = (ringMix * 0.78 + core * 0.65) * fade;
  } else if (vKind > 3.5) {
    // Endosymbiosis assimilation burst (emerald-cyan halo)
    float innerRing = 1.0 - smoothstep(0.0, aa, abs(r - 0.58) - 0.038);
    ringCol = vec3(0.20, 0.96, 0.78);
    coreCol = vec3(0.82, 1.0, 0.96);
    float ringMix = clamp(ring + innerRing * 0.75, 0.0, 1.0);
    alpha = (ringMix * 0.76 + core * 0.70) * fade;
  } else if (vKind > 2.5) {
    // Armor deflect spark
    ringCol = vec3(0.42, 0.86, 1.0);
    coreCol = vec3(1.0);
    alpha = (ring * 0.64 + core * 0.65) * fade;
  } else if (vKind > 1.5) {
    // Kill shockwave (bright crimson-white double ring)
    float innerRing = 1.0 - smoothstep(0.0, aa, abs(r - 0.56) - 0.036);
    ringCol = vec3(1.0, 0.24, 0.38);
    coreCol = vec3(1.0, 0.96, 0.86);
    float ringMix = clamp(ring + innerRing * 0.78, 0.0, 1.0);
    alpha = (ringMix * 0.78 + core * 0.75) * fade;
    ringCol = mix(ringCol, vec3(1.0, 0.92, 0.88), innerRing * 0.40);
  } else {
    // Standard bite shockwave
    ringCol = vec3(1.0, 0.22, 0.36);
    coreCol = vec3(1.0, 0.95, 0.78);
    alpha = (ring * 0.68 + core * 0.62) * fade;
  }

  // Slight depth lift while keeping foreground bursts crisp
  float depthLift = mix(0.82, 1.0, clamp(vDepthNorm, 0.0, 1.0));
  alpha = clamp(alpha * depthLift, 0.0, 0.80);
  if (alpha <= 0.001) {
    discard;
  }

  vec3 col = mix(ringCol, coreCol, clamp(core * 0.9, 0.0, 1.0));
  fragColor = vec4(col * alpha, alpha);
}
