/* Reusable, component-driven vehicle dynamics. SI units throughout. */
(() => {
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const vec=(x=0,y=0,z=0)=>({x,y,z});
  const add=(a,b)=>vec(a.x+b.x,a.y+b.y,a.z+b.z);
  const sub=(a,b)=>vec(a.x-b.x,a.y-b.y,a.z-b.z);
  const scale=(a,s)=>vec(a.x*s,a.y*s,a.z*s);
  const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
  const cross=(a,b)=>vec(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);
  const length=a=>Math.hypot(a.x,a.y,a.z);
  const normalize=a=>{const n=length(a)||1;return scale(a,1/n);};
  const qnorm=q=>{const n=Math.hypot(q.x,q.y,q.z,q.w)||1;return{x:q.x/n,y:q.y/n,z:q.z/n,w:q.w/n};};
  const qmul=(a,b)=>({x:a.w*b.x+a.x*b.w+a.y*b.z-a.z*b.y,y:a.w*b.y-a.x*b.z+a.y*b.w+a.z*b.x,z:a.w*b.z+a.x*b.y-a.y*b.x+a.z*b.w,w:a.w*b.w-a.x*b.x-a.y*b.y-a.z*b.z});
  const qconj=q=>({x:-q.x,y:-q.y,z:-q.z,w:q.w});
  const qrotate=(q,v)=>{const p=qmul(qmul(q,{x:v.x,y:v.y,z:v.z,w:0}),qconj(q));return vec(p.x,p.y,p.z);};
  const qfromEuler=(yaw,pitch,roll)=>{const cy=Math.cos(yaw/2),sy=Math.sin(yaw/2),cx=Math.cos(pitch/2),sx=Math.sin(pitch/2),cz=Math.cos(roll/2),sz=Math.sin(roll/2);return qnorm({x:cy*sx*cz+sy*cx*sz,y:sy*cx*cz-cy*sx*sz,z:cy*cx*sz-sy*sx*cz,w:cy*cx*cz+sy*sx*sz});};
  const qtoEuler=q=>{const m13=2*(q.x*q.z+q.y*q.w),m21=2*(q.x*q.y+q.z*q.w),m22=1-2*(q.x*q.x+q.z*q.z),m23=2*(q.y*q.z-q.x*q.w),m33=1-2*(q.x*q.x+q.y*q.y),pitch=Math.asin(-clamp(m23,-1,1)),yaw=Math.atan2(m13,m33),roll=Math.atan2(m21,m22);return{yaw,pitch,roll};};

  class TorqueCurve {
    constructor(points=[[800,190],[1500,285],[2500,350],[3500,385],[4700,375],[5800,330],[6800,245]]){this.points=points.map(p=>[...p]);}
    torque(rpm){const p=this.points;if(rpm<=p[0][0])return p[0][1];for(let i=1;i<p.length;i++)if(rpm<=p[i][0]){const t=(rpm-p[i-1][0])/(p[i][0]-p[i-1][0]);return p[i-1][1]+(p[i][1]-p[i-1][1])*t;}return p[p.length-1][1];}
  }
  class Engine {
    constructor({curve=new TorqueCurve(),inertia=.32,idleRpm=850,redline=6500,friction=18}={}){Object.assign(this,{curve,inertia,idleRpm,redline,friction});this.angularVelocity=idleRpm*Math.PI/30;this.rpm=idleRpm;this.torqueNm=0;this.clutchTorque=0;}
    get speedRpm(){return this.angularVelocity*30/Math.PI;}
    integrate(dt,throttle,clutchTorque){const combustion=this.curve.torque(this.rpm)*clamp(throttle,0,1),idleAssist=clamp((this.idleRpm*Math.PI/30-this.angularVelocity)*35,0,110),friction=this.friction+this.angularVelocity*.025;this.torqueNm=combustion+idleAssist;this.clutchTorque=clutchTorque;this.angularVelocity=Math.max(0,this.angularVelocity+(this.torqueNm-clutchTorque-friction)/this.inertia*dt);this.angularVelocity=Math.min(this.angularVelocity,this.redline*Math.PI/30);this.rpm=this.speedRpm;}
  }
  class Gearbox {
    constructor({ratios=[3.25,2.12,1.48,1.12,.86],reverseRatio=3.05,finalDrive=3.55,efficiency=.9,upshiftRpm=5700,downshiftRpm=1800,shiftDelay=.22}={}){Object.assign(this,{ratios,reverseRatio,finalDrive,efficiency,upshiftRpm,downshiftRpm,shiftDelay});this.gear=1;this.reverse=false;this.shiftTimer=0;this.inputRpm=850;this.outputTorque=0;}
    get ratio(){return this.reverse?-this.reverseRatio:this.ratios[this.gear-1];}
    get totalRatio(){return this.ratio*this.finalDrive;}
    update(dt,rpm){this.inputRpm=rpm;this.shiftTimer=Math.max(0,this.shiftTimer-dt);if(this.shiftTimer===0&&!this.reverse){if(rpm>this.upshiftRpm&&this.gear<this.ratios.length){this.gear++;this.shiftTimer=this.shiftDelay;}else if(rpm<this.downshiftRpm&&this.gear>1){this.gear--;this.shiftTimer=this.shiftDelay;}}}
    transmit(clutchTorque){this.outputTorque=clutchTorque*this.totalRatio*this.efficiency;return this.outputTorque;}
  }
  class Clutch {
    constructor({capacity=520,stiffness=110}={}){Object.assign(this,{capacity,stiffness});this.slip=0;this.torque=0;this.engagement=1;}
    transfer(engineOmega,shaftOmega,pedal=0){this.slip=engineOmega-shaftOmega;this.engagement=1-clamp(pedal,0,1);this.torque=clamp(this.slip*this.stiffness,-this.capacity*this.engagement,this.capacity*this.engagement);return this.torque;}
  }
  class PacejkaTyre {
    constructor({radius=.39,wheelInertia=1.25,mu=1.05,longitudinalB=7,longitudinalC=1.9,longitudinalE=.97,lateralB=5.5,lateralC=1.3,lateralE=.97}={}){Object.assign(this,{radius,wheelInertia,mu,longitudinalB,longitudinalC,longitudinalE,lateralB,lateralC,lateralE});this.slipAngle=0;this.slipRatio=0;this.longitudinalForce=0;this.lateralForce=0;this.normalLoad=0;}
    magic(slip,B,C,E,D){const bs=B*slip;return D*Math.sin(C*Math.atan(bs-E*(bs-Math.atan(bs))));}
    evaluate(vLong,vLat,wheelOmega,normalLoad){this.normalLoad=Math.max(0,normalLoad);this.slipRatio=(wheelOmega*this.radius-vLong)/Math.max(3,Math.abs(vLong));this.slipAngle=Math.atan2(vLat,Math.max(2,Math.abs(vLong)));let fx=this.magic(this.slipRatio,this.longitudinalB,1.65,this.longitudinalE,this.mu*this.normalLoad),fy=-this.magic(this.slipAngle,this.lateralB,this.lateralC,this.lateralE,this.mu*this.normalLoad);const mag=Math.hypot(fx,fy),limit=this.mu*this.normalLoad;if(mag>limit&&mag>0){fx*=limit/mag;fy*=limit/mag;}this.longitudinalForce=fx;this.lateralForce=fy;return{longitudinal:fx,lateral:fy};}
  }
  class SuspensionDamper {
    constructor({springRate=30000,preload=1600,compression=3400,rebound=4100,travel=.18,restLength=.255,droopTravel=.12,bumpStopRate=110000,attachPoint={x:0,y:-.11,z:0}}={}){Object.assign(this,{springRate,preload,compression,rebound,travel,restLength,droopTravel,bumpStopRate,attachPoint:{...attachPoint}});this.length=0;this.compressionTravel=0;this.compressionSpeed=0;this.force=0;this.load=0;}
    evaluate(mount,hub,mountVelocity,hubVelocity){const axis=normalize(sub(mount,hub)),delta=sub(mount,hub),currentLength=length(delta),rate=dot(sub(mountVelocity,hubVelocity),axis),raw=this.restLength-currentLength,travel=clamp(raw,0,this.travel),travelSpeed=-rate;const damperRate=travelSpeed>=0?this.compression:this.rebound;let springForce=this.preload+this.springRate*travel+damperRate*travelSpeed;if(raw<0)springForce=this.preload*clamp(1+raw/this.droopTravel,0,1);if(raw>this.travel)springForce+=this.bumpStopRate*(raw-this.travel);springForce=Math.max(0,springForce);this.length=currentLength;this.compressionTravel=travel;this.compressionSpeed=travelSpeed;this.force=springForce;this.load=springForce*Math.max(.1,axis.y);return{axis,force:springForce,normalLoad:this.load};}
  }
  class SteeringWheel {
    constructor({maxAngle=.55,response=8}={}){Object.assign(this,{maxAngle,response});this.input=0;this.angle=0;}
    update(input,dt){this.input=clamp(input,-1,1);this.angle+=(this.input*this.maxAngle-this.angle)*Math.min(1,this.response*dt);return this.angle;}
  }
  class Chassis {
    constructor({mass=1450,centerOfMass={x:0,y:0,z:0},inertia={x:1800,y:2450,z:2200},position={x:0,y:.69,z:0}}={}){Object.assign(this,{mass,centerOfMass:{...centerOfMass},inertia:{...inertia}});this.position={...position};this.velocity=vec();this.orientation=qfromEuler(0,0,0);this.angularVelocity=vec();this.force=vec();this.torque=vec();}
    worldPoint(local){return add(this.position,qrotate(this.orientation,sub(local,this.centerOfMass)));}
    worldVector(local){return qrotate(this.orientation,local);}
    localVector(world){return qrotate(qconj(this.orientation),world);}
    pointVelocity(point){const r=sub(point,this.position),omega=this.worldVector(this.angularVelocity);return add(this.velocity,cross(omega,r));}
    addForce(force,point){this.force=add(this.force,force);if(point)this.torque=add(this.torque,cross(sub(point,this.position),force));}
    integrate(dt,gravity){this.addForce(scale(gravity,this.mass));this.velocity=add(this.velocity,scale(this.force,dt/this.mass));this.position=add(this.position,scale(this.velocity,dt));const tau=this.localVector(this.torque),w=this.angularVelocity,I=this.inertia,L=vec(I.x*w.x,I.y*w.y,I.z*w.z),gyro=cross(w,L),alpha=vec((tau.x-gyro.x)/I.x,(tau.y-gyro.y)/I.y,(tau.z-gyro.z)/I.z);this.angularVelocity=add(w,scale(alpha,dt));const speed=length(this.angularVelocity);if(speed>1e-8){const half=speed*dt*.5,s=Math.sin(half)/speed,dq={x:this.angularVelocity.x*s,y:this.angularVelocity.y*s,z:this.angularVelocity.z*s,w:Math.cos(half)};this.orientation=qnorm(qmul(this.orientation,dq));}this.force=vec();this.torque=vec();}
  }
  class Brake {
    constructor({maxTorque=1800}={}){this.maxTorque=maxTorque;}
    torque(pedal,omega,roadSpeed){const direction=Math.abs(omega)>.2?Math.sign(omega):Math.sign(roadSpeed);return direction?-direction*this.maxTorque*clamp(pedal,0,1):0;}
  }
  class BoxCollider {
    constructor({halfWidth=.98,wallX=6.4,restitution=.05}={}){Object.assign(this,{halfWidth,wallX,restitution});}
    resolve(chassis){const limit=this.wallX-this.halfWidth;if(chassis.position.x>limit){chassis.position.x=limit;if(chassis.velocity.x>0)chassis.velocity.x=-chassis.velocity.x*this.restitution;return true;}if(chassis.position.x< -limit){chassis.position.x=-limit;if(chassis.velocity.x<0)chassis.velocity.x=-chassis.velocity.x*this.restitution;return true;}return false;}
  }
  class WheelAssembly {
    constructor({name,position,driven=false,steerable=false,tyre=new PacejkaTyre(),suspension=new SuspensionDamper(),brake=new Brake()}={}){this.name=name;this.position={...position};this.driven=driven;this.steerable=steerable;this.tyre=tyre;this.suspension=suspension;this.brake=brake;this.angularVelocity=0;this.steerAngle=0;this.roadSpeed=0;this.contactPoint=vec();this.normalLoad=0;this.driveTorque=0;this.brakeTorque=0;}
  }
  class Vehicle {
    constructor({mass=1450,wheelbase=2.64,trackWidth=1.96,rideHeight=.69,halfWidth=.98,centerOfMass={x:0,y:0,z:0},inertia={x:1800,y:2450,z:2200},engine=new Engine(),gearbox=new Gearbox(),clutch=new Clutch(),tyre=new PacejkaTyre(),suspension=new SuspensionDamper(),brake=new Brake(),steering=new SteeringWheel(),wheelComponents=[],collider=new BoxCollider({halfWidth,wallX:6.4})}={}){Object.assign(this,{mass,wheelbase,trackWidth,rideHeight,halfWidth,engine,gearbox,clutch,steering,collider});this.driveMode='RWD';this.chassis=new Chassis({mass,centerOfMass,inertia,position:{x:0,y:rideHeight,z:0}});this.wheels=[[-1,-1,false,true], [1,-1,false,true],[-1,1,true,false],[1,1,true,false]].map(([side,axle,driven,steerable],i)=>{const x=side*trackWidth/2,z=axle*wheelbase/2,config=wheelComponents[i]||{};return new WheelAssembly({name:['front-left','front-right','rear-left','rear-right'][i],position:{x,y:0,z},driven,steerable,tyre:config.tyre||new PacejkaTyre({...tyre}),suspension:config.suspension||new SuspensionDamper({...suspension,attachPoint:{x,y:suspension.attachPoint.y,z}}),brake:config.brake||new Brake({...brake})});});this.state={};this._rpm=this.engine.rpm;this._updateState(0,{});}
    setDriveMode(mode){if(!['RWD','FWD','AWD'].includes(mode))return;this.driveMode=mode;for(const w of this.wheels)w.driven=mode==='AWD'||(mode==='FWD'?w.position.z<0:w.position.z>0);}
    reset(){this.chassis=new Chassis({mass:this.mass,centerOfMass:this.chassis.centerOfMass,inertia:this.chassis.inertia,position:{x:0,y:this.rideHeight,z:0}});for(const w of this.wheels){w.angularVelocity=0;w.tyre.slipAngle=0;w.tyre.slipRatio=0;}this.engine.angularVelocity=this.engine.idleRpm*Math.PI/30;this.engine.rpm=this.engine.idleRpm;this.gearbox.gear=1;this.gearbox.reverse=false;this.gearbox.shiftTimer=0;this.clutch.slip=0;this.steering.angle=0;this._updateState(0,{});}
    step(dt,input={}){const count=Math.max(1,Math.ceil(dt/(1/120))),h=dt/count;for(let i=0;i<count;i++)this._substep(h,input);return this._updateState(dt,input);}
    _substep(dt,input){const c=this.chassis,steer=this.steering.update(input.steer||0,dt),throttle=clamp(input.throttle||0,0,1);this.gearbox.reverse=!!input.reverse;const driven=this.wheels.filter(w=>w.driven),shaftWheelOmega=driven.reduce((sum,w)=>sum+w.angularVelocity,0)/Math.max(1,driven.length),shaftOmega=shaftWheelOmega*this.gearbox.totalRatio,autoClutchPedal=clamp(1-Math.abs(shaftWheelOmega)/4-(throttle>.05?.48:0),0,1),clutchPedal=input.clutch===undefined?autoClutchPedal:input.clutch,clutchTorque=this.gearbox.totalRatio===0?0:this.clutch.transfer(this.engine.angularVelocity,shaftOmega,clutchPedal);this.gearbox.update(dt,this.engine.rpm);const outputTorque=this.gearbox.transmit(clutchTorque),wheelDriveTorque=outputTorque/Math.max(1,driven.length);this.engine.integrate(dt,throttle,clutchTorque);
      for(const w of this.wheels){w.steerAngle=w.steerable?steer:0;const centerLocal=vec(w.position.x,w.tyre.radius,w.position.z),contact=c.worldPoint(centerLocal);contact.y=0;w.contactPoint=contact;const mountLocal=vec(w.position.x,w.suspension.attachPoint.y,w.position.z),mount=c.worldPoint(mountLocal),hub=add(contact,vec(0,w.tyre.radius,0)),mountVelocity=c.pointVelocity(mount),hubVelocity=c.pointVelocity(hub);hubVelocity.y=0;const susp=w.suspension.evaluate(mount,hub,mountVelocity,hubVelocity);c.addForce(scale(susp.axis,susp.force),mount);w.normalLoad=susp.normalLoad;
        const arm=sub(contact,c.position),pointVelocity=add(c.velocity,cross(c.worldVector(c.angularVelocity),arm)),localVelocity=c.localVector(pointVelocity),a=w.steerAngle,forwardLocal=vec(-Math.sin(a),0,-Math.cos(a)),rightLocal=vec(Math.cos(a),0,-Math.sin(a)),vLong=dot(localVelocity,forwardLocal),vLat=dot(localVelocity,rightLocal);w.roadSpeed=vLong;const tireForce=w.tyre.evaluate(vLong,vLat,w.angularVelocity,w.normalLoad),forwardWorld=c.worldVector(forwardLocal),rightWorld=c.worldVector(rightLocal),forceWorld=add(scale(forwardWorld,tireForce.longitudinal),scale(rightWorld,tireForce.lateral));c.addForce(forceWorld,contact);w.driveTorque=w.driven?wheelDriveTorque:0;const serviceBrake=w.brake.torque(input.brake||0,w.angularVelocity,vLong),rearHandbrake=w.position.z>0?w.brake.torque(input.handbrake||0,w.angularVelocity,vLong):0;w.brakeTorque=serviceBrake+rearHandbrake;const wheelTorque=w.driveTorque+w.brakeTorque-tireForce.longitudinal*w.tyre.radius;w.angularVelocity+=(wheelTorque/w.tyre.wheelInertia)*dt;if(((input.brake||0)>0||rearHandbrake!==0)&&w.angularVelocity*vLong>=0&&w.angularVelocity*vLong<.01)w.angularVelocity=0;
      }
      c.integrate(dt,vec(0,-9.81,0));if(this.collider)this.collider.resolve(c);
      // The wheel suspension is a force model rather than a rigid ground
      // constraint. Keep the chassis at ride height if the solver loses load
      // during a sharp turn or a mode reset, so it cannot fall through the road.
      if(c.position.y<this.rideHeight){c.position.y=this.rideHeight;if(c.velocity.y<0)c.velocity.y=0;}
      // This lightweight demo has no full chassis collision mesh. Limit body
      // pitch and roll so a side-wall impact cannot turn the car into a rolling
      // rigid-body ball; keep yaw free for steering and spins.
      const attitude=qtoEuler(c.orientation),pitch=clamp(attitude.pitch,-.16,.16),roll=clamp(attitude.roll,-.18,.18);
      if(pitch!==attitude.pitch||roll!==attitude.roll)c.orientation=qfromEuler(attitude.yaw,pitch,roll);
      c.angularVelocity.x*=Math.exp(-dt*5);c.angularVelocity.z*=Math.exp(-dt*5);
    }
    _updateState(dt,input){const c=this.chassis,e=qtoEuler(c.orientation),q=c.orientation,forward=c.worldVector(vec(0,0,-1)),right=c.worldVector(vec(1,0,0)),speed=dot(c.velocity,forward);this.state={x:c.position.x,y:c.position.y,z:c.position.z,vx:c.velocity.x,vy:c.velocity.y,vz:c.velocity.z,heading:e.yaw,pitch:e.pitch,roll:e.roll,yawRate:c.worldVector(c.angularVelocity).y,speed,speedWorld:length(c.velocity),steer:this.steering.input,steerAngle:this.steering.angle,gear:this.gearbox.reverse?'R':this.gearbox.gear,rpm:this.engine.rpm,driveMode:this.driveMode,throttle:clamp(input.throttle||0,0,1),brake:clamp(input.brake||0,0,1),handbrake:clamp(input.handbrake||0,0,1),orientation:q,forward,right};return this.state;}
    debugSnapshot(){const c=this.chassis,qto=qtoEuler(c.orientation);return{chassis:{massKg:c.mass,centerOfMassM:c.centerOfMass,inertiaKgM2:c.inertia,positionM:c.position,velocityMps:c.velocity,orientationRad:qto,angularVelocityRadS:c.angularVelocity},powertrain:{engineRpm:this.engine.rpm,engineAngularVelocityRadS:this.engine.angularVelocity,engineTorqueNm:this.engine.torqueNm,gear:this.gearbox.reverse?'R':this.gearbox.gear,gearRatio:this.gearbox.ratio,finalDrive:this.gearbox.finalDrive,clutchSlipRadS:this.clutch.slip,clutchTorqueNm:this.clutch.torque,outputTorqueNm:this.gearbox.outputTorque},steering:{input:this.steering.input,angleRad:this.steering.angle},wheels:this.wheels.map(w=>({name:w.name,driven:w.driven,steerable:w.steerable,steerAngleRad:w.steerAngle,omegaRadS:w.angularVelocity,roadSpeedMps:w.roadSpeed,suspension:{attachPointM:w.suspension.attachPoint,travelM:w.suspension.compressionTravel,speedMps:w.suspension.compressionSpeed,forceN:w.suspension.force,normalLoadN:w.normalLoad},tyre:{slipAngleRad:w.tyre.slipAngle,slipRatio:w.tyre.slipRatio,longitudinalForceN:w.tyre.longitudinalForce,lateralForceN:w.tyre.lateralForce},driveTorqueNm:w.driveTorque,brakeTorqueNm:w.brakeTorque}))};}
  }
  window.HighwayVehiclePhysics={TorqueCurve,Engine,Gearbox,Clutch,PacejkaTyre,SuspensionDamper,SteeringWheel,Chassis,Brake,BoxCollider,WheelAssembly,Vehicle};
})();
