import {Characters} from './characters.ts'
import * as T from 'three'
import {catalog,colors,type Project} from './contracts.ts'
import type {Combat} from './combat.ts'
import {random} from './factory.ts'

const pigment=(element:typeof catalog.elements[number])=>colors[catalog.elements.indexOf(element)]
export class View {
 scene=new T.Scene();camera=new T.OrthographicCamera(-12,12,12,-12,.1,120)
 renderer=new T.WebGLRenderer({alpha:true,antialias:false,powerPreference:'low-power'})
 characters=new Characters(this.scene)
 focus=new T.Vector3();matrix=new T.Object3D();color=new T.Color()
 floor=new T.InstancedMesh(new T.BoxGeometry(.97,.42,.97),new T.MeshStandardMaterial({roughness:.7}),400)
 light=new T.PointLight(0x75ffff,35,10)
 batches:T.InstancedMesh[]=[]
 private resolution=100
 constructor(parent:HTMLElement,resolution=100){
  parent.append(this.renderer.domElement);this.setResolution(resolution,false)
  const sun=new T.DirectionalLight(0xffc099,2.7);sun.position.set(-6,10,-4)
  this.scene.add(this.floor,sun,this.light,new T.HemisphereLight(0xaca2ff,0x291736,1.35))
  const solid=new T.MeshStandardMaterial({metalness:.35,roughness:.44}),glow=new T.MeshBasicMaterial({side:T.DoubleSide})
  const shapes=[new T.OctahedronGeometry(),new T.BoxGeometry(),new T.CylinderGeometry(.42,.65,1,6),new T.ConeGeometry(.72,1.6,6),new T.TorusGeometry(1,.04,5,32),new T.OctahedronGeometry(),new T.BoxGeometry(),new T.RingGeometry(.8,1,40)]
  this.batches=shapes.map((g,i)=>{const mesh=new T.InstancedMesh(g,i<4?solid:glow,256);mesh.frustumCulled=false;this.scene.add(mesh);return mesh})
  const rand=random(591),points=new T.BufferGeometry()
  points.setAttribute('position',new T.Float32BufferAttribute(Array.from({length:4500},()=>rand()*90-45),3))
  const stars=new T.Points(points,new T.PointsMaterial({color:0xd3c4ff,size:.045,transparent:true,opacity:.65}));stars.position.y=-46;this.scene.add(stars)
  new ResizeObserver(()=>this.resize(parent)).observe(parent);this.resize(parent)
 }
 setResolution(resolution:number,update=true){
  this.resolution=Math.max(35,Math.min(100,resolution))
  this.renderer.setPixelRatio(Math.max(.35,Math.min(devicePixelRatio||1,1.5)*this.resolution/100))
  if(update){const parent=this.renderer.domElement.parentElement;if(parent)this.resize(parent)}
 }
 destroy(){
  this.renderer.dispose()
  this.scene.traverse(object=>{
   if(object instanceof T.Mesh){
    if(object instanceof T.InstancedMesh)object.dispose()
    object.geometry.dispose()
    const materials=Array.isArray(object.material)?object.material:[object.material]
    for(const material of materials){if(material instanceof T.MeshStandardMaterial&&material.map)material.map.dispose();material.dispose()}
   }
  })
  this.renderer.domElement.remove()
 }
 resize(parent:HTMLElement){const {clientWidth:w,clientHeight:h}=parent;if(!w||!h)return
  this.renderer.setSize(w,h,false);const half=Math.max(10,12*h/w)
  Object.assign(this.camera,{left:-half*w/h,right:half*w/h,top:half,bottom:-half});this.camera.updateProjectionMatrix()}
 texture(p:Project){
  const material=this.floor.material as T.MeshStandardMaterial
  const file={Obsidian:'obsidian',Bronze:'bronze',Ice:'ice'}[p.texture]
  new T.TextureLoader().load(`./assets/textures/${file}.svg`,map=>{
   map.colorSpace=T.SRGBColorSpace
   if(material.map)material.map.dispose()
   material.map=map;material.needsUpdate=true
  },undefined,()=>{/* The vertex palette still works if an asset is unavailable. */})
 }
 load(c:Combat,p:Project){
  const tiles=c.scene.tiles,rand=random(p.seed),base={Obsidian:'#302940',Bronze:'#603c32',Ice:'#345774'}[p.texture]
  this.floor.count=tiles.length/2;this.floor.frustumCulled=false
  for(let i=0;i<tiles.length;i+=2){const x=tiles[i],z=tiles[i+1];this.floor.setMatrixAt(i/2,new T.Matrix4().makeTranslation(x,-.22,z));this.floor.setColorAt(i/2,this.color.set(base).multiplyScalar(.62+rand()*.5+(Math.abs(Math.hypot(x,z)-6)<.45?.45:0)))}
  this.floor.instanceMatrix.needsUpdate=true;this.floor.instanceColor!.needsUpdate=true;this.light.color.set(p.color);this.focus.set(0,0,0)
 }
 draw(c:Combat,preview=false){
  const h=c.hero,t=c.t,accent=c.run.project.color,gold='#ffbe69'
  for(const b of this.batches)b.count=0
  const part=(id:number,x:number,y:number,z:number,w:number,height:number,depth:number,color:string,ry=0,rx=0)=>{
   const mesh=this.batches[id],o=this.matrix;if(mesh.count>=256)return
   o.position.set(x,y,z);o.scale.set(w,height,depth);o.rotation.set(rx,ry,0);o.updateMatrix();mesh.setMatrixAt(mesh.count,o.matrix);mesh.setColorAt(mesh.count++,this.color.set(color))}
  const ring=(x:number,z:number,r:number,color:string,y=.04)=>part(4,x,y,z,r,r,r,color,0,Math.PI/2)
  for(const p of c.scene.pillars){part(2,p.x,1.5,p.z,2,3,2,'#625477');ring(p.x,p.z,.92,gold,2.8)}
  if(c.stage.altar){const {x,z}=c.scene.altar;part(2,x,.5,z,1.8,1,1.8,'#867165');part(5,x,1.6,z,.5,.8,.5,gold,t);ring(x,z,1.2,gold)}
  if(c.hazard==='Laser')part(6,0,.2,0,19,.12,.26,'#ff453a',-t)
  if(c.hazard==='Silence')ring(0,0,4,'#c659ff')
  if(c.hazard==='Crystals'&&c.crystal)part(5,0,1,0,.65,1,.65,'#49cdff')
  if(c.hazard==='Spikes'||c.hazard==='Lava'){const r=c.hazard==='Lava'?3:6;ring(0,0,r,c.pulse?'#ff4311':'#b8693e');if(c.pulse)for(let j=0;j<24;j++)part(3,Math.sin(j*Math.PI/12)*r,.5,Math.cos(j*Math.PI/12)*r,.6,1,.6,'#ff5522')}
  this.characters.begin()
  for(const m of c.mobs){
   const {x,z,size:s}=m,k=m.invulnerable?'#564665':pigment(m.enemy.element)
   const yaw=Math.atan2(h.x-x,h.z-z)
   this.characters.pose(m.enemy.body,x,z,s,yaw,k,t+m.max,m.enemy.body==='Turret'?0:2,Math.max(0,(m.cd-1.65)*4))
   part(6,x,2.55*s,z,1.3*m.hp/m.max,.09,.09,'#ff6672',Math.PI/4)
  }
  const target=c.target,speed=Math.hypot(h.vx,h.vz)
  const facing=target&&c.dash<=0?Math.atan2(target.x-h.x,target.z-h.z):speed>.1?Math.atan2(h.vx,h.vz):Math.PI/4
  this.characters.pose('Hero',h.x,h.z,1,facing,c.immune>0?'#ffffff':accent,t,speed,Math.min(1,Math.max(0,c.attack*4)),c.dash>0)
  this.characters.end()
  ring(h.x,h.z,.97,accent);ring(h.x,h.z,.5,gold,2.25)
  if(c.turret>t)part(5,c.orbit.x,1,c.orbit.z,.4,.4,.4,gold)
  for(const s of c.shots){if(s.kind==='nova'||s.kind==='mine')ring(s.x,s.z,s.kind==='mine'?2.4:s.damage*(1-s.life*4),pigment(s.element),.3)
   else part(5,s.x,.75,s.z,.23,.23,.23,s.hostile?'#ff4967':accent)}
  for(const b of this.batches){b.instanceMatrix.needsUpdate=true;if(b.instanceColor)b.instanceColor.needsUpdate=true}
  this.light.position.set(h.x,3,h.z);this.focus.lerp(new T.Vector3(h.x,0,h.z),preview?0:.09)
  this.camera.position.copy(this.focus).add(new T.Vector3(18,23,18));this.camera.lookAt(this.focus);this.renderer.render(this.scene,this.camera)
 }
}