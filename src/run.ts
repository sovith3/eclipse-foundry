import type {Blessing,Project} from './contracts.ts'
export const upgrades=['Vitality','Power','Dash'] as const
export type Upgrade=typeof upgrades[number]
export class Run {
 project:Project
 meta={Vitality:0,Power:0,Dash:0,shards:0,attempt:0}
 hp=0;max=0;build:Blessing[]=[];dirty=false;volatile=false
 get key(){return `foundry.run.${this.project.id}`}
 get damage(){return this.project.damage+this.meta.Power*3}
 get charges(){return 1+this.meta.Dash}
 constructor(project:Project){
  this.project=project
  try{
   const stored=JSON.parse(localStorage.getItem(this.key)??'{}')
   for(const k of Object.keys(this.meta) as (keyof typeof this.meta)[])if(Number.isSafeInteger(stored[k])&&stored[k]>=0)this.meta[k]=Math.min(stored[k],k==='Dash'?3:1e9)
  }catch{this.volatile=true}
  this.restart()
 }
 save(){try{localStorage.setItem(this.key,JSON.stringify(this.meta));this.dirty=false}catch{this.volatile=true}}
 gain(amount:number){this.meta.shards+=amount;this.dirty=true}
 cost(k:Upgrade){return (this.meta[k]+1)*10}
 buy(k:Upgrade){if(this.meta.shards<this.cost(k)||k==='Dash'&&this.meta.Dash>=3)return false
  this.gain(-this.cost(k));this.meta[k]++;this.save();return true}
 die(){this.hp=0;this.build=[];this.meta.attempt++;this.save()}
 restart(){this.build=[];this.hp=this.max=this.project.health+10*this.meta.Vitality}
 heal(n:number){this.hp=Math.min(this.max,this.hp+n)}
 bless(b:Blessing){const old=this.build.find(v=>v.trigger===b.trigger&&v.effect===b.effect&&v.element===b.element)
  if(old)old.power+=b.power;else this.build.push({...b})}
}