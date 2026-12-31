import {catalog,tools,type Room} from './contracts.ts'
export type Point={x:number,z:number}
export const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z)
export function inside(arena:Room['arena'],x:number,z:number){
 x=Math.abs(x);z=Math.abs(z)
 if(Math.max(x,z)>9.45)return false
 switch(arena){
  case 'Bridge':return x<3.45
  case 'Ring':return Math.hypot(x,z)>3&&Math.hypot(x,z)<9.5
  case 'Cross':return Math.min(x,z)<3.45
  case 'Platforms':return Math.min(x,z)<1.5||Math.min(x,z)>3.5||Math.abs(x-6)<1||Math.abs(z-6)<1
  case 'Pillars':return Math.hypot(x-4,z-4)>1.3
  default:return x+z<14
 }
}
export function layout(room:Room){
 if(!tools.assemble_room.valid(room))throw Error('Invalid scene')
 const tiles:number[]=[]
 for(let x=-9;x<=9;x++)for(let z=-9;z<=9;z++)if(inside(room.arena,x,z))tiles.push(x,z)
 const waves=room.waves.map(w=>w.map((enemy,i)=>{
  let a=i*2*Math.PI/w.length+Math.PI,x=Math.sin(a)*7,z=Math.cos(a)*7
  if(!inside(room.arena,x,z)||z>4&&Math.abs(x)<2){x=i%3-1;z=-8+Math.floor(i/3)*1.3}
  const shape=catalog.bodies.indexOf(enemy.body)
  return {enemy,x,z,shape,accessory:shape%4,size:enemy.scale*(enemy.mutation==='Giant'?1.45:1)}
 }))
 return {tiles:new Float32Array(tiles),waves,altar:{x:0,z:-6},pillars:room.arena==='Pillars'?[-4,4].flatMap(x=>[-4,4].map(z=>({x,z}))):[]}
}
export type Layout=ReturnType<typeof layout>