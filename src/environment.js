import { BackSide, BoxGeometry, Color, DataTexture, LinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, PMREMGenerator, Scene } from 'three';

export const softboxGLSL = `
  float frenSoftbox(vec2 uv) {
    float edge=max(abs(uv.x),abs(uv.y));
    return (1.0-smoothstep(0.72,1.0,edge))*(0.3+0.7*max(0.0,1.0-0.65*abs(uv.x)-0.35*abs(uv.y)));
  }
`;

// The raster environment and analytical reflection rays use the same physical cards.
export const studioLights = [
  {size: [16, 12], position: [0, 0, 9], intensity: 0.8, color: '#e7ebf1'},
  {size: [8, 3], position: [-2, 4, 7], intensity: 8, color: '#fffaf2'},
  {size: [8, 1], position: [0, -3, 7], intensity: 4, color: '#e9f2ff'},
  {size: [1.6, 8], position: [6, 1, 5], intensity: 7, color: '#ffffff'},
  {size: [1.2, 7], position: [-7, 0, 4], intensity: 6, color: '#ffffff'},
  {size: [6, 8], position: [-5, 1, -7], intensity: 5, color: '#08aaff'},
  {size: [6, 8], position: [5, -1, -7], intensity: 5, color: '#7630ff'},
  {size: [8, 2], position: [0, 5, -6], intensity: 6, color: '#ffb451'},
  {size: [7, 1.5], position: [0, -5, -5], intensity: 5, color: '#ff3978'},
  {size: [5, 1], position: [0, 0, -8], intensity: 4, color: '#ff427d'},
];

export function createStudio(renderer) {
  const room = new Scene();
  room.background = new Color('#101218');
  const shell = new Mesh(new BoxGeometry(20, 14, 20), new MeshBasicMaterial({color:'#1a1d23', side: BackSide}));
  room.add(shell);
  const pixels=new Uint8Array(64*64*4);
  for(let y=0;y<64;y++)for(let x=0;x<64;x++){
    const u=Math.abs((x+0.5)/32-1),v=Math.abs((y+0.5)/32-1);
    const t=Math.max(0,Math.min(1,(Math.max(u,v)-0.72)/0.28));
    const value=(1-t*t*(3-2*t))*(0.3+0.7*Math.max(0,1-0.65*u-0.35*v))*255;
    const i=(y*64+x)*4;pixels[i]=pixels[i+1]=pixels[i+2]=value;pixels[i+3]=255;
  }
  const softbox=new DataTexture(pixels,64,64);softbox.minFilter=softbox.magFilter=LinearFilter;softbox.needsUpdate=true;
  const panel = (width, height, position, intensity, color) => {
    const material = new MeshBasicMaterial({color: new Color(color).multiplyScalar(intensity),map:softbox});
    const mesh = new Mesh(new PlaneGeometry(width, height), material);
    mesh.position.set(...position);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  };
  for (const light of studioLights) panel(...light.size, light.position, light.intensity, light.color);
  const generator = new PMREMGenerator(renderer);
  let target;
  try {
    target = generator.fromScene(room, 0.025, 0.1, 40, {size: 512});
  } finally {
    generator.dispose();
    softbox.dispose();
    room.traverse((object) => { object.geometry?.dispose(); object.material?.dispose(); });
  }
  return target;
}
