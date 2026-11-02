import { Color, MeshPhysicalMaterial, ShaderChunk, Vector2, Vector3 } from 'three';
import { studioLights, softboxGLSL } from './environment.js';
import { BVHShaderGLSL } from 'three-mesh-bvh';

export function createTungsten(settings, optics, rayScene) {
  const material = new MeshPhysicalMaterial({
    color: settings.color, metalness: 1, roughness: settings.roughness,
    envMapIntensity: settings.reflectionIntensity,
    anisotropy: 0.35, anisotropyRotation: Math.PI / 2,
    iridescence: settings.iridescence, iridescenceIOR: 1.55,
    iridescenceThicknessRange: [220, 510], clearcoat: 0.35, clearcoatRoughness: 0.1,
  });
  const centers = studioLights.map(light => new Vector3(...light.position));
  const normals = centers.map(center => center.clone().normalize().negate());
  const horizontal = normals.map(normal => new Vector3(0, 1, 0).cross(normal).normalize());
  const vertical = normals.map((normal, i) => normal.clone().cross(horizontal[i]));
  const uniforms = {
    uFrenCenters: {value: centers}, uFrenNormals: {value: normals},
    uFrenU: {value: horizontal}, uFrenV: {value: vertical},
    uFrenSize: {value: studioLights.map(light => new Vector2(...light.size).multiplyScalar(0.5))},
    uFrenRadiance: {value: studioLights.map(light => new Color(light.color).multiplyScalar(light.intensity))},
    uFrenRayStrength: {value: settings.rayStrength}, uFrenDispersion: {value: settings.dispersion},
    uFrenBvh: {value:rayScene.uniform},
    uFrenCaps: {value:rayScene.caps}, uFrenCapColor:{value:new Color(settings.capColor)},
    uFrenCapRoughness:{value:settings.capRoughness}, uFrenCapClearcoat:{value:settings.capClearcoat},
    uFrenBounces:{value:optics.bounces}, uFrenSceneStrength:{value:optics.strength},
    uFrenCoatIor:{value:optics.coatIor}, uFrenCoatThickness:{value:optics.coatThickness},
  };
  material.userData.rayUniforms=uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    // MSAA edge pixels must interpolate inside the covered triangle, especially on the subpixel bevel.
    shader.vertexShader = shader.vertexShader.replace('#include <normal_pars_vertex>',ShaderChunk.normal_pars_vertex.replaceAll('varying ','centroid varying ')).replace('#include <common>', `
      #include <common>
      centroid varying vec3 vFrenWorldPosition;
      attribute float frenCap;
      centroid varying float vFrenCap;
    `).replace('#include <worldpos_vertex>', `
      #include <worldpos_vertex>
      vFrenWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vFrenCap = frenCap;
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_pars_fragment>',ShaderChunk.normal_pars_fragment.replaceAll('varying ','centroid varying ')).replace('#include <common>', `
      #include <common>
      precision highp usampler2D;
      #define BVH_STACK_DEPTH 60
      ${BVHShaderGLSL.bvh_struct_definitions}
      ${BVHShaderGLSL.common_functions}
      ${BVHShaderGLSL.bvh_ray_functions}
      uniform BVH uFrenBvh;
      uniform sampler2D uFrenCaps;
      uniform vec3 uFrenCapColor;
      uniform float uFrenCapRoughness;
      uniform float uFrenCapClearcoat;
      centroid varying float vFrenCap;
      uniform int uFrenBounces;
      uniform float uFrenSceneStrength;
      uniform float uFrenCoatIor;
      uniform float uFrenCoatThickness;
      #define FREN_LIGHT_COUNT ${studioLights.length}
      centroid varying vec3 vFrenWorldPosition;
      uniform vec3 uFrenCenters[FREN_LIGHT_COUNT];
      uniform vec3 uFrenNormals[FREN_LIGHT_COUNT];
      uniform vec3 uFrenU[FREN_LIGHT_COUNT];
      uniform vec3 uFrenV[FREN_LIGHT_COUNT];
      uniform vec2 uFrenSize[FREN_LIGHT_COUNT];
      uniform vec3 uFrenRadiance[FREN_LIGHT_COUNT];
      uniform float uFrenRayStrength;
      uniform float uFrenDispersion;
      ${softboxGLSL}
      vec3 traceFrenCards(vec3 origin, vec3 direction) {
        float closest = 10000.0;
        vec3 radiance = vec3(0.0);
        for (int i = 0; i < FREN_LIGHT_COUNT; i++) {
          float denominator = dot(direction, uFrenNormals[i]);
          if (denominator < -0.0001) {
            float distance = dot(uFrenCenters[i] - origin, uFrenNormals[i]) / denominator;
            vec3 hit = origin + direction * distance - uFrenCenters[i];
            vec2 uv = vec2(dot(hit, uFrenU[i]), dot(hit, uFrenV[i])) / uFrenSize[i];
            float edge = max(abs(uv.x), abs(uv.y));
            if (distance > 0.001 && distance < closest && edge < 1.0) {
              closest = distance;
              radiance = uFrenRadiance[i] * frenSoftbox(uv);
            }
          }
        }
        return radiance;
      }
    `).replace('#include <envmap_physical_pars_fragment>', `
      #include <envmap_physical_pars_fragment>
      vec3 frenCoatedReflection(inout vec3 origin, vec3 incident, vec3 n) {
        vec3 inside = refract(incident, n, 1.0 / uFrenCoatIor);
        vec3 fromMetal = reflect(inside, n);
        vec3 outside = refract(fromMetal, -n, uFrenCoatIor);
        // Snell entry, opaque metal reflection, and Snell exit through a parallel clear coating.
        vec3 shift=(inside + fromMetal) * uFrenCoatThickness / max(0.1, abs(dot(inside,n)));
        origin += shift-n*dot(shift,n);
        vec3 result=dot(outside,outside) > 0.0001 ? normalize(outside) : reflect(incident,n);
        return dot(result,n)>0.0 ? result : reflect(incident,n);
      }
      vec3 traceFrenScene(vec3 origin, vec3 incident, vec3 n, out float hits) {
        vec3 direction = frenCoatedReflection(origin,incident,n);
        origin += n * 0.002;
        vec3 throughput=vec3(1.0);
        hits=0.0;
        for(int bounce=0;bounce<6;bounce++) {
          if(bounce>=uFrenBounces)break;
          uvec4 indices=uvec4(0u);vec3 normalHit=vec3(0.0),bary=vec3(0.0);
          float side=1.0,distance=0.0;
          if(!bvhIntersectFirstHit(uFrenBvh,origin,direction,indices,normalHit,bary,side,distance))break;
          hits+=1.0;
          float cap=dot(vec3(texelFetch1D(uFrenCaps,indices.x).r,texelFetch1D(uFrenCaps,indices.y).r,texelFetch1D(uFrenCaps,indices.z).r),bary);
          if(cap>0.999) {
            vec3 reflected=reflect(direction,normalHit);
            float grazing=pow(1.0-clamp(dot(-direction,normalHit),0.0,1.0),5.0);
            vec3 specular=mix(uFrenCapColor,vec3(1.0),grazing);
            float coat=mix(0.04,1.0,grazing)*uFrenCapClearcoat;
            return throughput*(specular*(1.0-coat)+coat)*textureCubeUV(envMap,envMapRotation*reflected,uFrenCapRoughness).rgb*envMapIntensity;
          }
          origin+=direction*distance;
          float grazing=pow(1.0-clamp(dot(-direction,normalHit),0.0,1.0),5.0);
          throughput*=mix(vec3(0.32,0.35,0.4),vec3(0.92),grazing);
          direction=frenCoatedReflection(origin,direction,normalHit);
          origin+=normalHit*0.002;
        }
        vec3 axis=normalize(cross(direction,vec3(0.0,1.0,0.01))+vec3(0.00001));
        vec3 red=traceFrenCards(origin,normalize(direction+axis*uFrenDispersion));
        vec3 green=traceFrenCards(origin,direction);
        vec3 blue=traceFrenCards(origin,normalize(direction-axis*uFrenDispersion));
        vec3 broad=textureCubeUV(envMap,envMapRotation*direction,roughness).rgb*envMapIntensity;
        return throughput*(broad*0.08+vec3(red.r,green.g,blue.b)*0.22);
      }
    `).replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      float frenCapWeight=clamp(vFrenCap,0.0,1.0);
      diffuseColor.rgb=mix(diffuseColor.rgb,uFrenCapColor,frenCapWeight);
      roughnessFactor=mix(roughnessFactor,uFrenCapRoughness,frenCapWeight);
      float frenVariance=max(dot(dFdx(normal),dFdx(normal)),dot(dFdy(normal),dFdy(normal)));
      roughnessFactor=sqrt(min(1.0,roughnessFactor*roughnessFactor+min(0.25,frenVariance*0.5)));
    `).replace('#include <lights_physical_fragment>', `
      #include <lights_physical_fragment>
      material.clearcoat=mix(material.clearcoat,uFrenCapClearcoat,frenCapWeight);
      material.clearcoatRoughness=mix(material.clearcoatRoughness,material.roughness,frenCapWeight);
      #ifdef USE_IRIDESCENCE
        material.iridescence*=1.0-frenCapWeight;
      #endif
    `).replace('#include <opaque_fragment>', `
      if(frenCapWeight<0.999) {
      vec3 worldNormal = inverseTransformDirection(normal, viewMatrix);
      vec3 incident = normalize(vFrenWorldPosition - cameraPosition);
      vec3 reflected = reflect(incident, worldNormal);
      vec3 spectralAxis = normalize(cross(worldNormal, incident) + vec3(0.00001, 0.0, 0.0));
      vec3 red = traceFrenCards(vFrenWorldPosition, normalize(reflected + spectralAxis * uFrenDispersion));
      vec3 green = traceFrenCards(vFrenWorldPosition, reflected);
      vec3 blue = traceFrenCards(vFrenWorldPosition, normalize(reflected - spectralAxis * uFrenDispersion));
      float fresnel = 0.045 + 0.955 * pow(1.0 - clamp(dot(-incident, worldNormal), 0.0, 1.0), 5.0);
      outgoingLight += vec3(red.r, green.g, blue.b) * fresnel * uFrenRayStrength * (1.0-frenCapWeight) / (1.0+4.0*sqrt(frenVariance));
      float sceneHits;
      vec3 geometricNormal=normalize(cross(dFdx(vFrenWorldPosition),dFdy(vFrenWorldPosition)));
      if(dot(geometricNormal,-incident)<0.0)geometricNormal=-geometricNormal;
      vec3 sceneReflection=traceFrenScene(vFrenWorldPosition,incident,geometricNormal,sceneHits);
      outgoingLight=mix(outgoingLight,sceneReflection,uFrenSceneStrength*min(sceneHits,1.0)*(1.0-frenCapWeight));
      }
      #include <opaque_fragment>
    `);
  };
  material.customProgramCacheKey = () => 'fren-reflective-black-caps-v4';
  return material;
}
