import * as THREE from "three";

// One camera-facing quad for both the floating light and the keepsake reveal.
// Reconstruct a convex surface in view space so its reflected light stays round
// when the player looks down at it. The outer part of the quad holds the halo.
export function orbMaterial(tint: THREE.Color) {
  return new THREE.ShaderMaterial({
    name: "emotion-orb-glass", transparent: true, depthWrite: false, toneMapped: false,
    uniforms: {
      uTint: { value: tint }, uTime: { value: 0 }, uFade: { value: 1 },
      uGlow: { value: 1 }, uRadius: { value: 1 },
    },
    vertexShader: `
      varying vec2 vOrb;
      void main() {
        vOrb = (uv - .5) * 4.6;
        vec4 center = modelViewMatrix[3];
        center.xy += position.xy * length(modelMatrix[0].xyz);
        gl_Position = projectionMatrix * center;
      }
    `,
    fragmentShader: `
      varying vec2 vOrb;
      uniform vec3 uTint;
      uniform float uTime, uFade, uGlow, uRadius;
      float star(vec2 p) {
        p = abs(p);
        return exp(-15. * length(p)) + .88 * exp(-9. * (p.x + p.y) - 86. * min(p.x, p.y));
      }
      void main() {
        vec2 p = vOrb / uRadius;
        float r = length(p);
        float aa = max(.002, fwidth(r));
        float t = uTime * .63;
        float breath = .5 + .5 * sin(t * 2.1);
        float mask = 1. - smoothstep(1. - aa, 1. + aa, r);
        float outer = max(0., r - .98);
        float halo = (.37 * exp(-3.6 * outer) + .14 * exp(-1.45 * outer))
          * (1. - smoothstep(1.65, 2.26, length(vOrb))) * uGlow;
        vec3 pearl = mix(uTint, vec3(1.), .25);
        vec3 color = pearl;
        if (mask > .001) {
          float z = sqrt(max(0., 1. - r*r));
          vec3 n = vec3(p, z);
          float rim = pow(1. - z, 2.);
          // Two travelling caustics behind the glass, curved by its surface.
          float bend = p.y + .46 * z + .09 * sin(p.x * 4. + t) - .14 * p.x;
          float ribbon = exp(-18. * abs(bend - .12 * cos(t)))
                       + .48 * exp(-33. * abs(bend + .09 * cos(p.x * 6. - t) - .15));
          float light = max(0., dot(n, vec3(-.43,.69,.58)));
          float pool = exp(-8. * length((p - vec2(.17, -.69)) * vec2(.55, 1.)));
          vec3 glass = uTint * (.16 + .55 * light + .42 * pool);
          glass += pearl * (.34 * ribbon + .33 * pool + .06 * breath);
          glass += vec3(.10,.27,.32) * (1. - light) * z * (.6 + .4 * sin(5. * bend - t));
          glass = mix(glass, pearl, rim * .86);
          glass += vec3(.68,.92,1.) * exp(-44. * abs(r - .94)) * (.5 - .48 * p.y);
          vec2 gleam = p - vec2(-.36 + .045 * sin(t), .54);
          float reflection = length(mat2(.86,-.5,.5,.86) * gleam * vec2(3.,8.));
          glass += vec3(1.) * (.46 * exp(-reflection*reflection) + .52 * pow(light, 52.));
          glass += pearl * exp(-70. * abs(r - .79)) * smoothstep(.31,.84,p.y);
          color = mix(color, glass, mask);
        }
        float sparkle = star(p - vec2(-.65, .68)) * (.65 + .36 * sin(t * 3.))
                      + star((p - vec2(.77, -.53)) * 1.35) * (.56 + .35 * cos(t * 2.6));
        color += vec3(1.,.99,.94) * sparkle;
        float alpha = mix(halo, .975, mask) + sparkle;
        gl_FragColor = vec4(color, clamp(alpha, 0., 1.) * uFade);
        #include <colorspace_fragment>
      }
    `,
  });
}
