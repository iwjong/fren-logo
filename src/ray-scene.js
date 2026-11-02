import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { FloatVertexAttributeTexture, MeshBVH, MeshBVHUniformStruct, SAH } from 'three-mesh-bvh';

export function createRayScene(sculpture) {
  const meshes=sculpture.children;
  const count=meshes.reduce((sum,mesh)=>sum+mesh.geometry.attributes.position.count,0);
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(new Float32Array(count*3),3));
  const capValues=new Float32Array(count);
  let capOffset=0;
  for(const mesh of meshes){capValues.set(mesh.geometry.attributes.frenCap.array,capOffset);capOffset+=mesh.geometry.attributes.position.count;}
  const caps=new FloatVertexAttributeTexture();caps.updateFrom(new BufferAttribute(capValues,1));
  const point=new Vector3();
  const updateVertices=()=>{
    sculpture.updateMatrixWorld(true);
    let offset=0;
    for(const mesh of meshes) {
      const p=mesh.geometry.attributes.position;
      for(let i=0;i<p.count;i++,offset++) {
        point.fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld);
        geometry.attributes.position.setXYZ(offset,point.x,point.y,point.z);
      }
    }
  };
  updateVertices();
  const bvh=new MeshBVH(geometry,{strategy:SAH,targetLeafSize:4,maxDepth:28});
  const uniform=new MeshBVHUniformStruct();uniform.updateFrom(bvh);
  const nodes=[];
  bvh.traverse((_depth,_leaf,bounds)=>{nodes.push(bounds);});
  const upload=(attribute,texture)=>{
    const source=attribute.array,destination=texture.image.data;
    for(let i=0;i<attribute.count;i++) {
      destination[i*4]=source[i*3];destination[i*4+1]=source[i*3+1];destination[i*4+2]=source[i*3+2];
    }
    texture.needsUpdate=true;
  };
  return {
    bvh,geometry,uniform,caps,
    update() {
      updateVertices();bvh.refit();
      // Reuse GPU storage; the pinned BVH format packs two RGBA texels per preorder node.
      const data=uniform.bvhBounds.image.data;
      nodes.forEach((bounds,i)=>{
        for(let axis=0;axis<3;axis++){data[i*8+axis]=bounds[axis];data[i*8+4+axis]=bounds[axis+3];}
      });
      uniform.bvhBounds.needsUpdate=true;
      upload(geometry.attributes.position,uniform.position);
    },
    dispose() {uniform.dispose();caps.dispose();geometry.dispose();},
  };
}
