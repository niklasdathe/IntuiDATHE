import * as THREE from 'three';

// IntuiLATHE mechanics/params/components.yaml, scanner at SCAN_AZ = 90°.
// Local +X is the transmitter. IntuiSCAN v3 uses a green SST-10-G LED.
export function lightCurtain() {
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { radius: { value: 0 }, power: { value: 1 } },
    vertexShader: `
      varying vec2 xy;
      void main() {
        xy = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 xy;
      uniform float radius, power;
      void main() {
        float h = abs(xy.y);
        float hit = sqrt(max(0., radius*radius - h*h));
        float lit = xy.x > 0. ? step(hit, xy.x)
                              : smoothstep(radius - .16, radius + .16, h);
        float edge = smoothstep(-8., -6., xy.y) * (1. - smoothstep(53., 55., xy.y));
        float windowGlow = exp(-1.6 * (66.5 - abs(xy.x)));
        float surface = radius > 0. && xy.x > 0. && h < radius
                      ? exp(-1.8 * abs(xy.x - hit)) : 0.;
        float intensity = .11 + .85 * windowGlow + .85 * surface;
        gl_FragColor = vec4(.28, 1., .48, power * edge * lit * intensity);
      }`
  });
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(133, 63).translate(0, 23.5, 0), material);
  sheet.renderOrder = 2;
  return sheet;
}
