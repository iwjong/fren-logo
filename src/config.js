export const config = {
  background: '#000000',
  fallbackColor: '#d9dde3',
  // Relative so the scene also loads from a subpath such as GitHub Pages.
  logoUrl: 'assets/fren-logo.svg',
  framing: { scale: 1.14, marginX: 0.08, marginY: 0.10 },
  geometry: { depthRatio: 0.72, bevelSize: 0.035, bevelThickness: 0.035, bevelSegments: 1, curveSegments: 64 },
  material: { capColor: '#08090b', capRoughness: 0.34, capClearcoat: 0.18, color: '#30343b', roughness: 0.19, iridescence: 0.28, reflectionIntensity: 1.15, exposure: 1, rayStrength: 0.75, dispersion: 0.006 },
  interaction: { turnsPerWidth: 1.5, keyboardStep: 15 },
  physics: { step: 1/120, density: 122, stiffness: 90, damping: 26, angularStiffness: 22, angularDamping: 8, restitution: 0.12, friction: 0.65, maxTravel: 0.24 },
  optics: { bounces: 3, strength: 0.38, coatIor: 1.52, coatThickness: 0.003, msaaSamples: 4 },
  antialiasing: { desktopScale: 1.5, mobileScale: 1.25, maxPixels: 6000000 },
  motion: {
    floatHeight: 0.055, floatDepth: 0.035, floatAngle: 4,
    letters: [
      {rotation: [-14, -13, -3], offset: [-0.18, 0.035, 0], period: 13, phase: 0.2},
      {rotation: [10, -10, 2], offset: [-0.06, 0.07, 0.03], period: 16, phase: 1.7},
      {rotation: [-12, 12, -2], offset: [0.06, -0.07, -0.02], period: 14.5, phase: 3.4},
      {rotation: [12, 16, 3], offset: [0.18, 0.025, 0.02], period: 18, phase: 5.1},
    ],
  },
  dpr: { desktop: 1.75, mobile: 1.5 },
  // Add the exact Squarespace public/custom domain before deployment. No wildcards.
  allowedParentOrigins: ['http://127.0.0.1:4174', 'http://localhost:4174'],
  readyTimeoutMs: 15000,
};
