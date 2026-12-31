import * as T from 'three'
import {catalog, type Enemy} from './contracts.ts'

type Actor = 'Hero' | Enemy['body']
type Joint = 'body' | 'head' | 'leftHand' | 'rightHand' | 'leftFoot' | 'rightFoot'
export const pivots: Record<Joint, number> = {
  body: 0, head: 1.28, leftHand: 1.08, rightHand: 1.08, leftFoot: .58, rightFoot: .58
}
const jointNames=Object.keys(pivots) as Joint[]
export const shapes = () => ({
  plate: new T.CylinderGeometry(.5,.37,1,8,1,false,Math.PI/8),
  gem: new T.OctahedronGeometry(.5),
  stone: new T.DodecahedronGeometry(.5),
  spike: new T.ConeGeometry(.5,1,6),
  band: new T.TorusGeometry(.5,.036,5,24),
  block: new T.BoxGeometry()
})
type Shape = keyof ReturnType<typeof shapes>
const ink='#19192e', steel='#657296', gold='#ffbd65', pearl='#fff4da', violet='#794a99'
const light='element', half=Math.PI/2
const sides=[-1,1]

// Y up, +Z forward. Parts are authored in bind pose relative to the ground.
export function model(actor:Actor) {
  const parts:{shape:Shape, joint:Joint, color:string, matrix:T.Matrix4}[]=[]
  let joint:Joint='body'
  function add(shape:Shape,color:string,x:number,y:number,z:number,w:number,h:number,d:number,rz=0,rx=0) {
    const matrix=new T.Matrix4().makeRotationFromEuler(new T.Euler(rx,0,rz))
    matrix.scale(new T.Vector3(w,h,d)).setPosition(x,y-pivots[joint],z)
    parts.push({shape,color,joint,matrix})
  }
  const hero=actor==='Hero', heavy=actor==='Golem', mage=actor==='Summoner'||actor==='Reaper'
  const armor=hero?pearl:heavy?'#ad7980':actor==='Sentinel'?'#98a8cf':mage?violet:steel
  if(actor==='Bomb'){
    add('stone',ink,0,.7,0,1.32,1.32,1.32)
    add('band',light,0,.68,0,1.27,1.27,1.27,0,half)
    add('plate',gold,0,1.28,0,.46,.24,.46)
    add('block',ink,.08,1.5,0,.11,.42,.11,-.48)
    joint='head'
    add('gem',light,.18,1.78,0,.37,.56,.37)
    for(const s of sides) {
      add('spike',steel,s*.55,.94,0,.33,.56,.33,-s*.98)
      add('block',light,s*.19,.87,.54,.24,.12,.1,s*.38)
    }
    return parts
  }
  if(actor==='Turret'){
    add('plate',steel,0,.24,0,1.08,.47,1.08,0,Math.PI)
    add('band',light,0,.4,0,.94,.94,.94,0,half)
    add('plate',ink,0,.67,0,.57,.58,.57)
    joint='head'
    add('stone',armor,0,1,0,1.35,1,1)
    add('gem',light,0,1.44,0,.36,.48,.36)
    for(const s of sides){
      add('plate',ink,s*.32,1,.48,.41,.93,.41,0,half)
      add('plate',gold,s*.32,1,.87,.44,.16,.44,0,half)
      add('plate',light,s*.32,1,.97,.29,.07,.29,0,half)
    }
    return parts
  }
  const width=heavy?1.22:actor==='Stalker'?.68:.85
  add('plate',ink,0,.82,0,width*.79,.73,.56)
  add('plate',armor,0,1.04,0,width,.48,.66)
  add('plate',gold,0,.7,0,width*.72,.1,.59)
  add('gem',ink,0,1.04,.31,.52,.57,.22)
  add('gem',light,0,1.04,.4,.29,.37,.15)
  if(mage||hero){
    add('plate',hero?'#234265':'#37234f',0,.57,-.11,1.04,.86,.85,0,Math.PI)
    for(const s of sides) add('gem',hero?'#278892':violet,s*.23,.71,-.43,.53,1.36,.24,s*.22,.32)
  }
  joint='head'
  add('plate',gold,0,1.28,0,.69,.12,.64)
  add('stone',mage?'#483063':armor,0,1.56,0,.89,.85,.86)
  add('plate',ink,0,1.53,.13,.72,.44,.69)
  for(const s of sides){
    if(actor!=='Gunner') add('block',light,s*.139,1.56,.449,.208,.077,.062,s*.19)
    add('gem',armor,s*.31,1.51,.22,.19,.52,.27,-s*.18)
    if(hero||actor==='Stalker'||heavy)
      add('spike',hero?gold:light,s*.39,1.78,-.04,.22,heavy?.38:.65,.26,-s*.59,-.42)
  }
  if(hero||actor==='Sentinel'){
    add('gem',gold,0,1.78,.32,.19,.45,.19)
    add('gem',light,0,1.83,-.14,.18,.55,.73)
  }
  if(actor==='Summoner'){
    add('band',gold,0,1.48,-.39,1.64,1.64,1.64)
    for(const s of sides) add('gem',light,s*.67,1.9,-.37,.28,.57,.28,-s*.4)
  }
  if(actor==='Gunner') add('block',light,0,1.6,.44,.69,.14,.11)
  if(actor==='Reaper') add('spike',violet,0,1.85,-.15,.74,.66,.73,0,-.56)
  for(const s of sides){
    if(!mage){
      joint=s<0?'leftFoot':'rightFoot'
      add('plate',ink,s*width*.24,.39,0,.31,.49,.33)
      add('plate',armor,s*width*.24,.17,.06,.39,.34,.54)
      add('plate',gold,s*width*.24,.3,.04,.41,.064,.47)
    }
    joint=s<0?'leftHand':'rightHand'
    const x=s*width*.61
    add('plate',ink,x,.91,.08,.29,.58,.32,0,-.35)
    add('stone',armor,x,1.16,0,heavy?.89:.56,heavy?.78:.51,.64)
    add('plate',heavy?armor:ink,x,.76,.24,heavy?.68:.38,heavy?.64:.36,heavy?.73:.41)
    add('band',light,x,.88,.2,heavy?.63:.38,heavy?.63:.38,.4,0,half)
    if(heavy) add('spike',light,x,1.49,0,.37,.58,.38,-s*.32)
    if(actor==='Stalker'){
      for(const offset of [-.09,.09]) add('spike',pearl,x+offset,.62,.54,.18,.88,.2,-s*.14,1.94)
    }
    if(actor==='Sentinel'){
      add('gem',steel,x*1.27,1,.46,.72,1.62,.34,-s*.15)
      add('gem',light,x*1.27,1,.61,.23,1.1,.12,-s*.15)
    }
    if(actor==='Gunner'||(hero&&s===1)){
      add('plate',armor,x,.79,.67,.37,.91,.41,0,half)
      add('plate',gold,x,.79,1.03,.42,.13,.44,0,half)
      add('plate',light,x,.79,1.14,.26,.11,.26,0,half)
    }
    if(hero&&s===-1){
      add('gem',gold,x,1,.51,.74,1.2,.29)
      add('gem',ink,x,1,.59,.58,.96,.26)
      add('gem',light,x,1,.7,.29,.6,.12)
    }
    if(actor==='Summoner') add('gem',light,x,1.35,.48,.39,.66,.39)
    if(actor==='Reaper'&&s===1){
      add('plate',gold,x,.99,.43,.095,1.94,.095)
      add('gem',pearl,x+.26,1.86,.43,.92,.32,.14,-.18)
      add('spike',light,x+.72,1.59,.43,.22,.69,.14,-2.48)
    }
  }
  return parts
}

const models=new Map([ 'Hero' as const,...catalog.bodies ].map(name=>[name,model(name)]))

// One batch per shape and shading mode, shared by every actor in the room.
export class Characters {
  private batches=new Map<string,T.InstancedMesh>()
  private root=new T.Matrix4()
  private local=new T.Matrix4()
  private tint=new T.Color()
  private joints=Object.fromEntries(Object.keys(pivots).map(key=>[key,new T.Matrix4()])) as Record<Joint,T.Matrix4>
  constructor(scene:T.Scene){
    const solid=new T.MeshStandardMaterial({roughness:.52,metalness:.18,flatShading:true})
    const glow=new T.MeshBasicMaterial()
    for(const [name,geometry] of Object.entries(shapes())){
      for(const lit of [true,false]){
        const key=name+lit
        const counts=Array.from(models.values(),parts=>parts.filter(p=>p.shape===name&&(p.color===light)===lit).length)
        // A split can add two children when thirteen enemies remain.
        const capacity=counts[0]+15*Math.max(...counts.slice(1))
        if(!capacity) continue
        const mesh=new T.InstancedMesh(geometry,lit?glow:solid,capacity)
        mesh.name=key
        mesh.count=0
        mesh.frustumCulled=false
        mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
        scene.add(mesh)
        this.batches.set(key,mesh)
      }
    }
  }
  begin(){for(const mesh of this.batches.values()) mesh.count=0}
  pose(actor:Actor,x:number,z:number,size:number,yaw:number,color:string,time:number,speed:number,kick:number,dash=false){
    const hover=actor==='Reaper'||actor==='Summoner'||actor==='Bomb'
    const stride=Math.min(1,speed*.3)*Math.sin(time*11)
    const bob=hover ? .13+.09*Math.sin(time*3):actor==='Turret'?0:.035*Math.abs(stride)
    this.root.makeRotationY(yaw).multiply(this.local.makeScale(size,size,size)).setPosition(x,bob*size,z)
    if(dash) this.root.multiply(this.local.makeRotationX(.46))
    for(const key of jointNames){
      const sign=key.startsWith('left')?-1:1
      const foot=key.endsWith('Foot')
      const swing=foot?stride*sign*.56:key.endsWith('Hand')?-stride*sign*.28-kick*.69:0
      const joint=this.joints[key]
      joint.makeRotationX(swing)
      joint.setPosition(0,pivots[key]+(key==='head' ? .025*Math.sin(time*4):0),0)
      joint.premultiply(this.root)
    }
    for(const part of models.get(actor)!){
      const lit=part.color===light
      const mesh=this.batches.get(part.shape+lit)!
      this.local.multiplyMatrices(this.joints[part.joint],part.matrix)
      mesh.setMatrixAt(mesh.count,this.local)
      mesh.setColorAt(mesh.count++,this.tint.set(lit?color:part.color))
    }
  }
  end(){
    for(const mesh of this.batches.values()){
      if(!mesh.count) continue
      mesh.instanceMatrix.needsUpdate=true
      if(mesh.instanceColor) mesh.instanceColor.needsUpdate=true
    }
  }
}
