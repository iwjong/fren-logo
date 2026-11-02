import { Quaternion, ShapeGeometry, Vector3 } from 'three';

export async function createLetterPhysics(sculpture, logo, geometrySettings, settings) {
  const {default:RAPIER}=await import('@dimforge/rapier3d-compat');
  await RAPIER.init();
  const world = new RAPIER.World({x:0, y:-9.81, z:0});
  world.timestep = settings.step;
  const events = new RAPIER.EventQueue(true);
  let accumulator = 0, contacts = 0, steps = 0;
  const scale = 1 / logo.size.y;
  const bodies = sculpture.children.map((letter, index) => {
    const p = letter.position.clone().multiplyScalar(scale);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(p.x,p.y,p.z).setRotation(letter.quaternion)
      .setCcdEnabled(true).setAdditionalSolverIterations(4));
    // Triangular prisms preserve concavity and the R hole without a convex outer envelope.
    const cap = new ShapeGeometry(logo.shapes[index], 12);
    cap.computeBoundingBox();
    const center = cap.boundingBox.getCenter(new Vector3());
    const pos = cap.attributes.position, ids = cap.index;
    const halfDepth = geometrySettings.depthRatio / 2;
    for (let i=0;i<ids.count;i+=3) {
      const vertices = new Float32Array(18);
      for(let corner=0;corner<3;corner++)for(let side=0;side<2;side++) {
        const v=ids.getX(i+corner), offset=(corner*2+side)*3;
        vertices[offset]=(pos.getX(v)-center.x)*scale;
        vertices[offset+1]=-(pos.getY(v)-center.y)*scale;
        vertices[offset+2]=side ? halfDepth : -halfDepth;
      }
      const cx=(vertices[0]+vertices[6]+vertices[12])/3,cy=(vertices[1]+vertices[7]+vertices[13])/3;
      const area=Math.abs((vertices[6]-vertices[0])*(vertices[13]-vertices[1])-(vertices[12]-vertices[0])*(vertices[7]-vertices[1]))/2;
      if(area<1e-10)continue;
      const mass=area*halfDepth*2*settings.density;
      let xx=0,yy=0,xy=0;
      for(const v of [0,6,12]) {
        const x=vertices[v]-cx,y=vertices[v+1]-cy;
        xx+=x*x/12;yy+=y*y/12;xy+=x*y/12;
      }
      // Exact prism moments avoid unstable hull integration for R's thin curve triangles.
      const ix=mass*(yy+halfDepth*halfDepth/3),iy=mass*(xx+halfDepth*halfDepth/3),ixy=-mass*xy;
      const mean=(ix+iy)/2,spread=Math.hypot((ix-iy)/2,ixy),angle=Math.atan2(2*ixy,ix-iy)/2;
      const collider=RAPIER.ColliderDesc.convexHull(vertices);
      if(!collider) throw new Error('Could not construct letter collision shape');
      world.createCollider(collider.setMassProperties(mass,{x:cx,y:cy,z:0},
        {x:mean+spread,y:mean-spread,z:mass*(xx+yy)},
        {x:0,y:0,z:Math.sin(angle/2),w:Math.cos(angle/2)}).setFriction(settings.friction)
        .setRestitution(settings.restitution).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), body);
    }
    cap.dispose();
    return body;
  });
  const target = new Vector3(), force = new Vector3(), torque = new Vector3();
  const current = new Quaternion(), error = new Quaternion();
  const targets = bodies.map(()=>({position:new Vector3(), rotation:new Quaternion()}));
  let moving = false;
  const sync = () => bodies.forEach((body,i)=>{
    sculpture.children[i].position.copy(body.translation()).multiplyScalar(1/scale);
    sculpture.children[i].quaternion.copy(body.rotation());
  });
  return {
    world, bodies,
    get stats() {return {contacts,steps,moving,masses:bodies.map(body=>body.mass())};},
    step(dt) {
      sculpture.children.forEach((letter,i)=>{
        targets[i].position.copy(letter.position).multiplyScalar(scale);
        targets[i].rotation.copy(letter.quaternion);
      });
      accumulator += Math.min(dt,0.05);
      while(accumulator >= settings.step) {
        bodies.forEach((body,i)=>{
          const p=body.translation(), v=body.linvel(), w=body.angvel();
          target.copy(targets[i].position);
          body.resetForces(false); body.resetTorques(false);
          force.set(target.x-p.x,target.y-p.y,target.z-p.z).multiplyScalar(settings.stiffness)
            .addScaledVector(v,-settings.damping);
          force.y += body.mass()*9.81;
          body.addForce(force,true);
          current.copy(body.rotation());
          error.copy(targets[i].rotation).multiply(current.invert()).normalize();
          if(error.w<0)error.set(-error.x,-error.y,-error.z,-error.w);
          const length=Math.hypot(error.x,error.y,error.z);
          torque.set(error.x,error.y,error.z).multiplyScalar(length>1e-6 ? 2*Math.atan2(length,error.w)/length*settings.angularStiffness : 0)
            .addScaledVector(w,-settings.angularDamping);
          body.addTorque(torque,true);
        });
        world.step(events);
        events.drainCollisionEvents((_a,_b,started)=>{if(started)contacts++;});
        // Invisible travel limits reserve framing space even after an energetic collision.
        bodies.forEach((body,i)=>{
          const p=body.translation(),v=body.linvel(),goal=targets[i].position;
          let limited=false;
          for(const axis of ['x','y','z']) {
            const next=Math.max(goal[axis]-settings.maxTravel,Math.min(goal[axis]+settings.maxTravel,p[axis]));
            if(next!==p[axis]) {p[axis]=next;v[axis]*=-settings.restitution;limited=true;}
          }
          if(limited){body.setTranslation(p,true);body.setLinvel(v,true);}
        });
        accumulator-=settings.step; steps++;
      }
      moving=bodies.some(body=>{
        const v=body.linvel(),w=body.angvel();
        return Math.hypot(v.x,v.y,v.z,w.x,w.y,w.z)>0.002;
      });
      sync();
      return moving;
    },
    reset() {
      accumulator=0;
      bodies.forEach((body,i)=>{
        body.setTranslation(target.copy(sculpture.children[i].position).multiplyScalar(scale),true);
        body.setRotation(sculpture.children[i].quaternion,true);
        body.setLinvel({x:0,y:0,z:0},true);body.setAngvel({x:0,y:0,z:0},true);
      });
      moving=false;
    },
    dispose() {events.free();world.free();},
  };
}
