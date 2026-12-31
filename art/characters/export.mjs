import * as T from 'three'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {model,shapes,pivots} from '../../src/characters.ts'
import {catalog,colors} from '../../src/contracts.ts'
import {mkdirSync,writeFileSync} from 'node:fs'
// GLTFExporter uses the browser FileReader API to pack binary buffers.
globalThis.FileReader ??= class {
 async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend()}
}
const geometry=shapes()
mkdirSync('art/characters',{recursive:true})
for(const [i,name] of ['Hero',...catalog.bodies].entries()){
 const root=new T.Group()
 root.name=name
 const joints={},materials={}
 for(const part of model(name)){
  const key=part.joint
  if(!joints[key]){
   const joint=new T.Group()
   joint.name=key
   joint.position.y=pivots[key]
   root.add(joint)
   joints[key]=joint
  }
  const color=part.color
  materials[color]??=color==='element'?new T.MeshBasicMaterial({color:i?colors[(i-1)%colors.length]:'#57ffe3'}):new T.MeshStandardMaterial({color,roughness:.52,metalness:.18})
  const mesh=new T.Mesh(geometry[part.shape],materials[color])
  mesh.applyMatrix4(part.matrix)
  joints[key].add(mesh)
 }
 const data=await new GLTFExporter().parseAsync(root,{binary:true})
 writeFileSync('art/characters/'+name+'.glb',new Uint8Array(data))
}
