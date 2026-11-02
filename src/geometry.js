import { BufferAttribute, ExtrudeGeometry, Group, Mesh, Quaternion, ShapeGeometry, Vector3 } from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';

export function parseLogo(text) {
  const xml = new DOMParser().parseFromString(text, 'image/svg+xml');
  if (xml.querySelector('parsererror') || xml.documentElement.localName !== 'svg') throw new Error('Invalid SVG');
  if (xml.querySelector('text, clipPath, mask, filter, image, use, script, foreignObject')) {
    throw new Error('Flatten unsupported SVG features before use');
  }
  const data = new SVGLoader().parse(text);
  if (data.paths.some((path) => path.userData.style.stroke && path.userData.style.stroke !== 'none')) {
    throw new Error('Convert SVG strokes to outlines before use');
  }
  const shapes = data.paths.filter((path) => path.userData.style.fill !== 'none').flatMap((path) => path.toShapes());
  if (!shapes.length) throw new Error('SVG has no filled shapes');
  const outline = new ShapeGeometry(shapes, 48);
  outline.computeBoundingBox();
  const bounds = outline.boundingBox.clone();
  outline.dispose();
  if (bounds.isEmpty()) throw new Error('SVG has empty bounds');
  return { shapes, bounds, size: bounds.getSize(new Vector3()), center: bounds.getCenter(new Vector3()) };
}

export function createSculpture(logo, materials, settings) {
  const group = new Group();
  const depth = logo.size.y * settings.depthRatio;
  for (const shape of logo.shapes) {
    const outline = new ShapeGeometry(shape, settings.curveSegments);
    outline.computeBoundingBox();
    const pivot = outline.boundingBox.getCenter(new Vector3());
    outline.dispose();
    const raw = new ExtrudeGeometry(shape, {
      depth, steps: 1, curveSegments: settings.curveSegments,
      bevelEnabled: true, bevelSegments: settings.bevelSegments,
      bevelThickness: settings.bevelThickness, bevelSize: settings.bevelSize,
      // The outermost bevel ring stays on the original SVG outline.
      bevelOffset: -settings.bevelSize,
    });
    raw.translate(-pivot.x, -pivot.y, -depth / 2);
    raw.rotateX(Math.PI);
    const originalNormals = raw.attributes.normal.clone();
    const geometry = toCreasedNormals(raw, Math.PI / 3);
    const caps=new Float32Array(geometry.attributes.position.count);
    // Carry the dark face response across the existing microbevel instead of a bright subpixel seam.
    for(let i=0;i<caps.length;i++) {
      const z=geometry.attributes.position.getZ(i);
      caps[i]=Math.max(0,Math.min(1,(Math.abs(z)-depth/2)/Math.max(settings.bevelThickness,1e-6)));
      if(caps[i]>0.9999) {caps[i]=1;geometry.attributes.normal.setXYZ(i,0,0,Math.sign(z));}
    }
    // Keep the machined front planar while smoothing curves and bevel rings.
    for (const part of raw.groups.filter((part) => part.materialIndex === 0)) {
      for (let i = part.start; i < part.start + part.count; i++) {
        geometry.attributes.normal.setXYZ(i, 0, 0, originalNormals.getZ(i));
        caps[i]=1;
      }
    }
    geometry.setAttribute('frenCap',new BufferAttribute(caps,1));
    if (raw !== geometry) raw.dispose();
    const mesh = new Mesh(geometry, materials);
    mesh.position.set(pivot.x - logo.center.x, logo.center.y - pivot.y, 0);
    mesh.userData.basePosition = mesh.position.clone();
    mesh.userData.baseQuaternion = new Quaternion();
    mesh.userData.userRotation = new Quaternion();
    mesh.userData.manual = false;
    geometry.computeBoundingSphere();
    group.add(mesh);
  }
  group.scale.setScalar(1 / logo.size.y);
  return group;
}
