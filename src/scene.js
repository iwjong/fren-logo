import {
  ACESFilmicToneMapping, Color, MathUtils, PerspectiveCamera, Scene,
  SRGBColorSpace, WebGLRenderer,
} from 'three';
import { config } from './config.js';
import { parseLogo, createSculpture } from './geometry.js';
import { createTungsten } from './materials.js';
import { createStudio } from './environment.js';
import { bindLetterInput } from './input.js';
import { poseLetters } from './motion.js';
import { createLetterPhysics } from './physics.js';
import { createRayScene } from './ray-scene.js';
import { createAntialiasing } from './postprocessing.js';

export async function createLogoScene(host, {signal, onError}) {
  let renderer, environment, scene, stopInput, resizeObserver, physics, rayScene, antialiasing;
  let disposed = false;
  let frame = 0;
  let active = true;
  let lastTime = 0;
  let motionTime = 0;
  let initialized = false;
  let compileError = null;
  const events = new AbortController();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const canvas = document.createElement('canvas');
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'group');
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    events.abort();
    resizeObserver?.disconnect();
    stopInput?.dispose();
    physics?.dispose();rayScene?.dispose();antialiasing?.dispose();
    const materials = new Set();
    scene?.traverse((object) => {
      object.geometry?.dispose();
      if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach((m) => materials.add(m));
      object.shadow?.dispose();
    });
    materials.forEach((material) => material.dispose());
    environment?.dispose();
    renderer?.dispose();
    renderer?.forceContextLoss();
    canvas.remove();
  };
  signal.addEventListener('abort', dispose, {once: true});
  try {
    const context = canvas.getContext('webgl2', {alpha: false, antialias: true, powerPreference: 'low-power'});
    if (!context) throw new Error('WebGL2 unavailable');
    renderer = new WebGLRenderer({canvas, context, antialias: true});
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = config.material.exposure;
    renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
      compileError = new Error(`Shader initialization failed: ${gl.getProgramInfoLog(program)} ${gl.getShaderInfoLog(vertex)} ${gl.getShaderInfoLog(fragment)}`);
    };
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      if (!disposed) onError(new Error('WebGL context lost'));
    }, {signal: events.signal});
    host.append(canvas);
    const response = await fetch(config.logoUrl, {signal});
    if (!response.ok) throw new Error(`Logo request failed (${response.status})`);
    const logo = parseLogo(await response.text());
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    scene = new Scene();
    scene.background = new Color(config.background);
    environment = createStudio(renderer);
    scene.environment = environment.texture;
    const sculpture = createSculpture(logo, null, config.geometry);
    scene.add(sculpture);
    const camera = new PerspectiveCamera(28, 1, 0.1, 100);
    const pose = () => {
      poseLetters(sculpture, config.motion, logo.size.y, motionTime, reduced.matches);
    };
    pose();
    physics = await createLetterPhysics(sculpture,logo,config.geometry,config.physics);
    if(signal.aborted){physics.dispose();physics=null;throw new DOMException('Aborted','AbortError');}
    rayScene=createRayScene(sculpture);
    const tungsten=createTungsten(config.material,config.optics,rayScene);
    tungsten.envMap=environment.texture;
    sculpture.children.forEach(letter=>{letter.material=tungsten;});
    antialiasing=await createAntialiasing(renderer,scene,camera,config.optics.msaaSamples,config.antialiasing);
    if(signal.aborted){antialiasing.dispose();antialiasing=null;throw new DOMException('Aborted','AbortError');}
    const render = () => {
      if (disposed) return;
      rayScene.update();
      antialiasing.render();
      if (compileError) throw compileError;
      if (context.isContextLost()) throw new Error('WebGL context lost');
    };
    const tick = (time) => {
      frame = 0;
      if (disposed || !active) return;
      const dt = Math.min((time - (lastTime || time - 16.67)) / 1000, 0.05);
      lastTime = time;
      if (!reduced.matches) motionTime += dt;
      pose();
      const moving=physics.step(dt);
      try { render(); } catch (error) { onError(error); return; }
      if (!reduced.matches || moving) frame = requestAnimationFrame(tick);
    };
    const invalidate = () => {
      if (!disposed && active && initialized && !frame) { lastTime = 0; frame = requestAnimationFrame(tick); }
    };
    let previousWidth = 0, previousHeight = 0, previousDpr = 0;
    const resize = () => {
      const {width, height} = host.getBoundingClientRect();
      if (!width || !height || disposed) return;
      camera.aspect = width / height;
      const mobile = matchMedia('(pointer: coarse)').matches || width < 768;
      const dpr = Math.min(devicePixelRatio || 1, mobile ? config.dpr.mobile : config.dpr.desktop);
      if (width === previousWidth && height === previousHeight && dpr === previousDpr) return;
      previousWidth = width; previousHeight = height; previousDpr = dpr;
      renderer.setPixelRatio(dpr);
      renderer.setSize(width, height, false);
      antialiasing.resize(width,height,dpr,mobile);
      const tanY = Math.tan(MathUtils.degToRad(camera.fov / 2));
      const usableX = (1 - config.framing.marginX * 2) * config.framing.scale;
      const usableY = (1 - config.framing.marginY * 2) * config.framing.scale;
      let distance = 0;
      // A swept sphere contains each letter at every rotation and float phase.
      sculpture.children.forEach((letter, index) => {
        const offset = config.motion.letters[index].offset;
        const sphere = letter.geometry.boundingSphere;
        const radius = (sphere.radius + sphere.center.length()) / logo.size.y + config.physics.maxTravel*Math.sqrt(3);
        const x = letter.userData.basePosition.x / logo.size.y + offset[0];
        const y = Math.abs(letter.userData.basePosition.y / logo.size.y + offset[1]) + config.motion.floatHeight;
        const z = offset[2] + config.motion.floatDepth;
        const tanX = tanY * camera.aspect * usableX;
        const tanV = tanY * usableY;
        distance = Math.max(distance, z + (Math.abs(x) + radius * Math.sqrt(1 + tanX * tanX)) / tanX,
          z + (y + radius * Math.sqrt(1 + tanV * tanV)) / tanV);
      });
      camera.position.z = distance * 1.02;
      camera.far = Math.max(100, camera.position.z + 20);
      camera.updateProjectionMatrix();
      invalidate();
    };
    resize();
    await renderer.compileAsync(scene, camera);
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    render();
    // Force completion once, before announcing readiness; never stall the animation loop.
    context.finish();
    initialized = true;
    if (!reduced.matches) invalidate();
    resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(host);
    window.addEventListener('resize', resize, {signal: events.signal, passive: true});
    stopInput = bindLetterInput(canvas, camera, sculpture, config.interaction, () => active && !disposed, invalidate);
    reduced.addEventListener('change', () => {
      stopInput.cancel(); pose(); physics.reset(); invalidate();
    }, {signal: events.signal});
    return {
      setActive(value) {
        if (active === value) return;
        active = value;
        if (!active) { cancelAnimationFrame(frame); frame = 0; stopInput.cancel(); }
        else invalidate();
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
