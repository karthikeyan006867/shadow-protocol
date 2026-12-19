import * as THREE from 'three';

/**
 * Custom GLSL volumetric-style vision cone shader with radial distance fade,
 * animated radar sweep arcs, lateral edge rim highlight, and subtle scanlines.
 */
export function createVisionConeShaderMaterial(colorHex: number, opacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec2 aConeUv;
      varying vec2 vConeUv;
      void main() {
        vConeUv = aConeUv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vConeUv;

      void main() {
        // vConeUv.x = normalized radial distance [0..1], vConeUv.y = normalized angle [0..1]
        float dist = clamp(vConeUv.x, 0.0, 1.0);
        float ang = vConeUv.y;

        // Smooth radial falloff (brighter near emitter, soft edge at range)
        float radialFade = (1.0 - smoothstep(0.55, 1.0, dist)) * smoothstep(0.0, 0.06, dist);
        // Subtle crisp side boundary lines
        float edgeDist = min(ang, 1.0 - ang);
        float edgeGlow = 1.0 - smoothstep(0.0, 0.09, edgeDist);
        // Outward moving sonar/radar pulse ring
        float pulse = fract(dist * 2.2 - uTime * 0.85);
        float pulseRing = smoothstep(0.84, 0.96, pulse) * (1.0 - smoothstep(0.96, 1.0, pulse)) * 0.55;
        // Fine concentric scanlines
        float scan = 0.88 + 0.12 * sin(dist * 46.0 - uTime * 3.0);

        float alpha = uOpacity * (radialFade * 0.85 * scan + edgeGlow * radialFade * 0.75 + pulseRing * radialFade);
        vec3 col = uColor * (1.05 + edgeGlow * 0.65 + pulseRing * 0.8);
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.78));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

/**
 * Animated vertical hologram beam shader for extraction pads & terminal projections.
 */
export function createHologramBeamShaderMaterial(colorHex: number, opacity = 0.28): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        float verticalFade = smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.35, 1.0, vUv.y));
        float fresnel = pow(1.0 - abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.6);
        float scan = 0.65 + 0.35 * sin(vUv.y * 38.0 - uTime * 5.2);
        float streak = 0.78 + 0.22 * sin(vUv.x * 31.4159 + uTime * 1.4);
        float alpha = uOpacity * verticalFade * (0.45 + fresnel * 0.95) * scan * streak;
        gl_FragColor = vec4(uColor * (1.25 + fresnel * 0.7), clamp(alpha, 0.0, 0.85));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

/**
 * Post-processing tactical vignette + alert-driven crimson edge pulse + micro chromatic aberration.
 * Applied inside EffectComposer right before OutputPass.
 */
export function createTacticalPostShader() {
  return {
    uniforms: {
      tDiffuse: { value: null as THREE.Texture | null },
      uTime: { value: 0 },
      uAlert: { value: 0 }, // 0..1
      uChromaticEnabled: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float uTime;
      uniform float uAlert;
      uniform float uChromaticEnabled;
      varying vec2 vUv;

      void main() {
        vec2 centered = vUv - 0.5;
        float dist = length(centered);

        // Subtle radial chromatic aberration scaled up cleanly during alert spikes
        float caAmount = uChromaticEnabled * (0.00055 + uAlert * 0.0034) * smoothstep(0.18, 0.78, dist);
        vec2 offset = centered * caAmount;

        float r = texture2D(tDiffuse, vUv + offset).r;
        float g = texture2D(tDiffuse, vUv).g;
        float b = texture2D(tDiffuse, vUv - offset).b;
        vec3 col = vec3(r, g, b);

        // Clean atmospheric vignette keeping center bright and readable
        float vignette = smoothstep(0.96, 0.42, dist);
        col *= mix(0.80, 1.0, vignette);

        // Alert-driven perimeter crimson pulse
        if (uAlert > 0.02) {
          float pulse = 0.55 + 0.45 * sin(uTime * 8.5);
          float edge = smoothstep(0.36, 0.78, dist);
          col = mix(col, vec3(0.95, 0.14, 0.24), edge * uAlert * 0.36 * pulse);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  };
}

/**
 * Animated GLSL cyber safe-zone containment cylinder with glowing hex-lattice
 * scanlines and alert-driven crimson flare as the arena contracts.
 */
export function createCyberZoneWallShaderMaterial(colorHex = 0x22d3ee): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uTime: { value: 0 },
      uDanger: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uDanger;
      varying vec2 vUv;

      void main() {
        vec2 gridUv = vec2(vUv.x * 56.0, vUv.y * 8.0);
        vec2 f = abs(fract(gridUv - 0.5) - 0.5) / 0.5;
        float line = smoothstep(0.84, 0.98, max(f.x, f.y));

        float scan = smoothstep(0.65, 1.0, sin(vUv.y * 28.0 - uTime * 3.8));
        float baseRim = (1.0 - smoothstep(0.0, 0.22, vUv.y)) * 0.95;
        float topFade = 1.0 - smoothstep(0.45, 1.0, vUv.y);

        vec3 tint = mix(uColor, vec3(0.98, 0.22, 0.36), clamp(uDanger, 0.0, 1.0));
        float alpha = (baseRim * 0.65 + line * 0.28 + scan * 0.14) * topFade;
        gl_FragColor = vec4(tint * (1.25 + baseRim * 0.7), clamp(alpha, 0.0, 0.72));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

