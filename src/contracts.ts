export const catalog = {
 bodies:['Stalker','Golem','Gunner','Turret','Summoner','Bomb','Reaper','Sentinel'],
 elements:['Magma','Aether','Acid','Storm','Void','Crystal'],
 patterns:['Pack','Orbit','Charge','Blink','Shield','Sweep','Leap','Wall','Sniper','Chaos'],
 mutations:['Split','Frenzy','Aura','Blast','Giant','Ghost','Reflect','Linked','Gravity','Minions'],
 arenas:['Octagon','Bridge','Ring','Cross','Platforms','Pillars'],
 physics:['Normal','Lunar','Ice','Hyper','Time','Inverted'],
 hazards:['Lava','Laser','Spikes','Silence','Crystals'],
 doors:['Blessing','Altar','Shards','Boss'],
 triggers:['Dash','Triple hit','Kill','Hurt','Special','Every 4 s'],
 effects:['Fan','Nova','Turret','Slow','Drain','Chain','Trail'],
 items:['Life orb','Battery','Shard']
} as const
export const floorColors={
 Obsidian:'#302940',Bronze:'#603c32',Ice:'#345774',
 Jade:'#347369',Solar:'#896138',Astral:'#584a8d'
} as const
export const floorTextures=Object.keys(floorColors) as (keyof typeof floorColors)[]
export const floorAsset=(name:keyof typeof floorColors)=>`./assets/textures/${name.toLowerCase()}.svg`
export const colors=['#ff643c','#ae91ff','#aafa49','#ffe26a','#ee50ce','#60dcff']
export const models=['Disabled','Qwen2.5-0.5B-Instruct-q4f32_1-MLC','Qwen2.5-1.5B-Instruct-q4f16_1-MLC'] as const
export const resolutions=[50,75,100] as const
// 0 means uncapped: follow the display refresh rate.
export const frameRates=[30,60,90,120,144,0] as const
export const defaultResolution=100
export const defaultFps=60
// One source for runtime validation, JSON Schema and inferred types.
type Rule<T>={json:Record<string,unknown>,valid:(v:unknown)=>v is T}
type Value<R>=R extends Rule<infer T>?T:never
function rule<T>(json:Rule<T>['json'],test:(v:unknown)=>boolean):Rule<T>{return {json,valid:test as Rule<T>['valid']}}
function obj<R extends Record<string,Rule<unknown>>>(fields:R){
 const keys=Object.keys(fields)
 return rule<{[K in keyof R]:Value<R[K]>}>({type:'object',required:keys,additionalProperties:false,properties:Object.fromEntries(keys.map(k=>[k,fields[k].json]))},v=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k)&&fields[k].valid((v as Record<string,unknown>)[k])))
}
function list<T>(r:Rule<T>,minItems:number,maxItems=minItems){return rule<T[]>({type:'array',items:r.json,minItems,maxItems},v=>Array.isArray(v)&&v.length>=minItems&&v.length<=maxItems&&v.every(r.valid))}
function one<const T extends string>(values:readonly T[]){return rule<T>({type:'string',enum:values},v=>typeof v==='string'&&values.includes(v as T))}
function num(minimum:number,maximum:number,int=false){return rule<number>({type:int?'integer':'number',minimum,maximum},v=>typeof v==='number'&&v>=minimum&&v<=maximum&&(!int||Number.isInteger(v)))}
function str(maxLength:number,pattern='\\S'){return rule<string>({type:'string',maxLength,pattern},v=>typeof v==='string'&&v.length<=maxLength&&new RegExp(pattern).test(v))}
function choice<const T extends readonly number[]>(values:T){return rule<T[number]>({type:'integer',enum:[...values]},v=>typeof v==='number'&&(values as readonly number[]).includes(v))}
const c=catalog,element=one(c.elements),body=one(c.bodies),pattern=one(c.patterns),physics=one(c.physics)
const enemy=obj({body:body,element:element,pattern:pattern,mutation:one(c.mutations),name:str(50),scale:num(.6,1.8)})
const blessing=obj({title:str(50),description:str(120),trigger:one(c.triggers),effect:one(c.effects),element:element,power:num(1,10,true)})
export const tools={
 assemble_room:obj({biome:str(50),arena:one(c.arenas),physics:physics,hazards:list(one(c.hazards),0,3),waves:list(list(enemy,1,10),1,3),doors:list(one(c.doors),2)}),
 forge_blessings:obj({options:list(blessing,3)}),
 generate_survival_altar:obj({type:one(['Repair','Expand']),percent:num(5,60,true),cost:num(0,10,true)}),
 generate_crucible_boss:obj({name:str(50),body:body,elements:list(element,2),phases:list(pattern,2),physics:physics,shards:num(1,100,true)})
}
export type Tool=keyof typeof tools
export type Args<K extends Tool>=Value<typeof tools[K]>
export type Enemy=Value<typeof enemy>
export type Blessing=Value<typeof blessing>
export type Room=Args<'assemble_room'>
export type Door=Room['doors'][number]
const pools=Object.fromEntries(Object.entries(c).map(([k,v])=>[k,list(one(v),1,v.length)])) as {[K in keyof typeof c]:Rule<(typeof c[K][number])[]>}
export const project=obj({id:str(60,'^[a-zA-Z0-9_-]+$'),title:str(60),biome:str(50),seed:num(1,999999,true),health:num(30,500,true),damage:num(3,100,true),speed:num(3,12),enemies:num(1,8,true),altarEvery:num(2,10,true),color:str(7,'^#[a-fA-F0-9]{6}$'),texture:one(floorTextures),model:one(models),resolution:choice(resolutions),fps:choice(frameRates),...pools})
export type Project=Value<typeof project>
export function preset():Project{return {id:'eclipse',title:'The Eclipse Crucible',biome:'Astral Foundry',seed:731,health:100,damage:16,speed:7,enemies:3,altarEvery:3,color:'#57ffe3',texture:'Obsidian',model:models[0],resolution:defaultResolution,fps:defaultFps,...JSON.parse(JSON.stringify(c))}}
/** Older recipes did not store render controls; fill defaults without loosening validation. */
export function migrateProject(input:unknown):unknown{
 if(!input||typeof input!=='object'||Array.isArray(input))return input
 const record=input as Record<string,unknown>
 return {...record,resolution:record.resolution??defaultResolution,fps:record.fps??defaultFps}
}