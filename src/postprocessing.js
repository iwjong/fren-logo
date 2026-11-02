import { HalfFloatType, Vector2, WebGLRenderTarget } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export async function createAntialiasing(renderer,scene,camera,samples,settings) {
  const target=new WebGLRenderTarget(1,1,{type:HalfFloatType,samples:Math.min(samples,renderer.capabilities.maxSamples)});
  const composer=new EffectComposer(renderer,target);
  const smaa=new SMAAPass();
  const output=new OutputPass();
  output.uniforms.uFrenOutputTexel={value:new Vector2()};
  output.uniforms.uFrenResolveRadius={value:0.5};
  // Integrate tone-mapped samples before sRGB encoding so subpixel HDR glints cannot dominate an edge.
  output.material.fragmentShader=output.material.fragmentShader.split('// color space')[0]
    .replace('void main() {','vec4 frenResolveSample(vec2 sampleUv) {')
    .replaceAll('gl_FragColor','sampleColor')
    .replace('sampleColor = texture2D( tDiffuse, vUv );','vec4 sampleColor = texture2D( tDiffuse, sampleUv );')+`
      return sampleColor;
    }
    uniform vec2 uFrenOutputTexel;
    uniform float uFrenResolveRadius;
    void main() {
      vec2 stepUv=uFrenOutputTexel*uFrenResolveRadius;
      vec4 color=vec4(0.0);
      for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++) {
        float weight=(x==0?0.5:0.25)*(y==0?0.5:0.25);
        color+=frenResolveSample(vUv+vec2(float(x),float(y))*stepUv)*weight;
      }
      #ifdef SRGB_TRANSFER
        color=sRGBTransferOETF(color);
      #endif
      gl_FragColor=color;
    }
  `;
  composer.addPass(new RenderPass(scene,camera));
  composer.addPass(smaa);
  composer.addPass(output);
  try {
    // Bundled data-URL lookup images must be decoded before the first ready frame.
    await Promise.all([smaa._areaTexture.image.decode(),smaa._searchTexture.image.decode()]);
  } catch(error) {composer.passes.forEach(pass=>pass.dispose());composer.dispose();throw error;}
  return {
    composer,
    render:()=>composer.render(),
    resize(width,height,dpr,mobile=false) {
      renderer.getDrawingBufferSize(output.uniforms.uFrenOutputTexel.value);
      output.uniforms.uFrenOutputTexel.value.set(1/output.uniforms.uFrenOutputTexel.value.x,1/output.uniforms.uFrenOutputTexel.value.y);
      const scale=mobile?settings.mobileScale:settings.desktopScale;
      const ratio=Math.min(dpr*scale,Math.sqrt(settings.maxPixels/(width*height)),renderer.capabilities.maxTextureSize/Math.max(width,height));
      composer.setPixelRatio(ratio);composer.setSize(width,height);
    },
    dispose() {composer.passes.forEach(pass=>pass.dispose());composer.dispose();},
  };
}
