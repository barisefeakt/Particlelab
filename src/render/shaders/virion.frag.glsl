#version 300 es
precision highp float;

in vec2 vUV;
in float vRace;
in float vDepthNorm;
in float vAngle;

uniform vec3 uRaceColors[6];
uniform float uFocalDepth;
uniform float uHighlightRace;

out vec4 fragColor;

void main() {
  float c = cos(vAngle);
  float s = sin(vAngle);
  vec2 p = vec2(c * vUV.x - s * vUV.y, s * vUV.x + c * vUV.y);

  float r = length(p);
  if (r > 1.22) {
    discard;
  }

  // Distinct spiky 6-point hexagonal bacteriophage capsid silhouette
  float ang = atan(p.y, p.x);
  float hexWave = cos(ang * 6.0);
  float capsidEdge = 0.54 + 0.12 * hexWave;
  float spikeRadius = 0.58 + 0.50 * pow(max(0.0, hexWave), 6.0);

  float aa = max(0.055, fwidth(r) * 1.4);
  float capsid = 1.0 - smoothstep(capsidEdge - aa, capsidEdge + aa, r);
  float spikes = (1.0 - smoothstep(spikeRadius - aa, spikeRadius + aa, r)) *
                 smoothstep(0.42, 0.56, r) *
                 smoothstep(0.55, 0.92, max(0.0, hexWave));
  float bodyMask = clamp(max(capsid, spikes * 0.95), 0.0, 1.0);
  if (bodyMask <= 0.002) {
    discard;
  }

  float isTemp = step(7.5, vRace);
  int rIdx = clamp(int(floor(mod(vRace, 8.0) + 0.5)), 0, 5);
  vec3 targetCol = uRaceColors[rIdx];
  vec3 spikeCol = mix(vec3(0.74, 1.0, 0.22), vec3(0.56, 0.34, 1.0), isTemp); // acid-lime (lytic) vs violet (temperate)
  vec3 rimCol = mix(vec3(0.95, 0.28, 0.72), vec3(0.22, 0.90, 1.0), isTemp);  // magenta vs icy-cyan rim accent

  float coreMask = 1.0 - smoothstep(0.24 - aa, 0.34 + aa, r);
  float rimMask = smoothstep(capsidEdge - 0.16, capsidEdge + 0.04, r) * capsid;

  vec3 col = mix(spikeCol, rimCol, rimMask * 0.65);
  col = mix(col, targetCol, coreMask * 0.92);

  float z = clamp(vDepthNorm, 0.0, 1.0);
  float fog = 0.55 * (1.0 - smoothstep(0.0, uFocalDepth + 0.05, z));
  float alpha = clamp(bodyMask * mix(0.96, 0.55, fog), 0.0, 0.96);

  if (uHighlightRace >= -0.5) {
    int hRace = int(floor(uHighlightRace + 0.5));
    if (rIdx != hRace) {
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, vec3(luma), 0.80) * 0.35;
      alpha *= 0.25;
    } else {
      alpha *= 0.65;
    }
  }

  fragColor = vec4(col * alpha, alpha);
}
