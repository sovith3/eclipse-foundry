import {type Project,type Door,type Blessing,type Enemy} from './contracts.ts'
import {call} from './mcp.ts'
export function random(seed:number){return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)}
export function forge(p:Project,n:number,door:Door,build:Blessing[],attempt=0,salt=0){
 const rand=random(p.seed+7919*n+attempt*65537+salt*997)
 const pick=<T>(a:T[])=>a[Math.floor(rand()*a.length)]
 const boss=call('generate_crucible_boss',null,()=>({name:`Archon of ${pick(p.elements)}`,body:pick(p.bodies),elements:[pick(p.elements),pick(p.elements)],phases:[pick(p.patterns),pick(p.patterns)],physics:pick(p.physics),shards:Math.min(100,15+n)}))
 function enemy():Enemy{
  const body=pick(p.bodies),element=pick(p.elements)
  return {body,element,pattern:pick(p.patterns),mutation:pick(p.mutations),name:`${body} of ${element}`,scale:.75+rand()*.5}
 }
 const a=pick(p.doors),others=p.doors.filter(d=>d!==a)
 const room=call('assemble_room',null,()=>({biome:p.biome,arena:pick(p.arenas),physics:door==='Boss'?boss.physics:pick(p.physics),hazards:n===1?[]:[pick(p.hazards)],waves:door==='Boss'?[[{...enemy(),name:boss.name,body:boss.body,element:boss.elements[0],pattern:boss.phases[0],scale:1.8}]]:Array.from({length:n>3?2:1},()=>Array.from({length:Math.min(10,p.enemies+Math.floor(n/4))},enemy)),doors:[a,others.length?pick(others):a]}))
 const options=call('forge_blessings',null,()=>({options:Array.from({length:3},(_,i)=>{
  const previous=build.length?pick(build):null,element=i===0&&previous?previous.element:pick(p.elements),trigger=i===1&&previous?previous.trigger:pick(p.triggers),effect=pick(p.effects)
  return {title:`${effect} · ${element}`,description:`${trigger} → ${effect}`,trigger,effect,element,power:Math.min(10,2+Math.floor(rand()*4+n/5))}
 })})).options
 const altars=(['Repair','Expand'] as const).map(type=>call('generate_survival_altar',null,()=>({type,percent:type==='Repair'?40:15,cost:0})))
 return {room,n,door,boss,options,altars,altar:n%p.altarEvery===0||door==='Altar'}
}
export type Stage=ReturnType<typeof forge>