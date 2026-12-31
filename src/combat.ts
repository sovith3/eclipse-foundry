import {catalog,type Blessing,type Enemy} from './contracts.ts'
import {inside,distance,type Layout,type Point} from './arena.ts'
import type {Stage} from './factory.ts'
import type {Run} from './run.ts'
import {fallbackTactics,type Tactics} from './tactics.ts'
type Spawn=Layout['waves'][number][number]
export const windup=.6
type Mark=Point&{radius:number}
type Cast={aim:number,marks:Mark[]}
type Mob=Spawn&{cast?:Cast,hp:number,max:number,cd:number,slow:number,phase:number,child:boolean,vx:number,vz:number,invulnerable:boolean,slot:number}
type Shot=Point&{vx:number,vz:number,life:number,damage:number,hostile:boolean,element:Enemy['element'],kind:'bolt'|'mine'|'trail'|'nova'}
export type Input=Point&{fire:boolean,special:boolean,dash:boolean}
const angle=(a:Point,b:Point)=>Math.atan2(b.z-a.z,b.x-a.x)
const origin={x:0,z:0}
export class Combat {
 stage:Stage;run:Run;scene:Layout;tactics:Tactics
 ward=0;wardReady=0
 beams:{from:Point,to:Point,element:Enemy['element'],until:number,width:number}[]=[]
 hero={x:0,z:6,vx:0,vz:0};mobs:Mob[]=[];shots:Shot[]=[]
 t=0;wave=0;hits=0;immune=0;dash=0;reload=0;charges:number;special=0;attack=0;period=4;turret=0;fireAt=0;trail=0;power=0;trailPower=0
 effect:Enemy['element']='Magma';status=0;burn=0;silent=false;crystal=true
 constructor(run:Run,stage:Stage,scene:Layout,tactics:Tactics=fallbackTactics(stage)){this.run=run;this.stage=stage;this.scene=scene;this.tactics=tactics;this.charges=run.charges;this.spawnWave()}
 spawn(s:Spawn,child=false){
  const hp=(30+this.stage.n*5)*(s.enemy.body==='Golem'?2:1)*s.size*(child?.45:this.stage.door==='Boss'?5:1)
  this.mobs.push({...s,cast:undefined,slot:this.mobs.length,enemy:{...s.enemy},hp,max:hp,child,cd:.6+Math.abs(s.x)*.12,slow:0,phase:0,vx:0,vz:0,invulnerable:false})
 }
 spawnWave(){for(const s of this.scene.waves[this.wave++])this.spawn(s)}
 setTactics(tactics:Tactics){this.tactics=tactics}
 get physics(){return this.stage.room.physics}
 get target(){let d=Infinity,best:Mob|undefined;for(const m of this.mobs){const r=distance(m,this.hero);if(m.hp>0&&!m.invulnerable&&r<d){d=r;best=m}}return best}
 get hazard(){return this.stage.room.hazards[0]}
 get pulse(){return this.t%2.5>1.85}
 move(o:Point,dx:number,dz:number){const a=this.stage.room.arena
  if(inside(a,o.x+dx,o.z))o.x+=dx
  if(inside(a,o.x,o.z+dz))o.z+=dz
 }
 shoot(o:Point,a:number,speed:number,damage:number,hostile=false,element:Enemy['element']='Crystal',kind:Shot['kind']='bolt'){
  if(this.shots.length<140)this.shots.push({x:o.x,z:o.z,vx:Math.cos(a)*speed,vz:Math.sin(a)*speed,life:kind==='nova'?.25:kind==='bolt'?2:1.2,damage,hostile,element,kind})
 }
 nova(radius:number,damage:number,element:Enemy['element']='Aether'){
  for(const m of this.mobs)if(distance(m,this.hero)<radius&&!m.invulnerable){m.hp-=damage;const a=angle(this.hero,m),v=this.physics==='Lunar'?24:8;m.vx=Math.cos(a)*v;m.vz=Math.sin(a)*v}
  this.shoot(this.hero,0,0,radius,false,element,'nova')
 }
 beam(from:Point,to:Point,element:Enemy['element'],width=.09){
  if(this.beams.length<32)this.beams.push({from:{x:from.x,z:from.z},to:{x:to.x,z:to.z},element,width,until:this.t+.2})
 }
 trigger(event:Blessing['trigger']){
  for(const b of this.run.build){if(b.trigger!==event)continue
   const d=b.power*4,h=this.hero,target=this.target
   switch(b.effect){
    case 'Ward':
     if(this.t>=this.wardReady){this.ward=this.t+Math.min(3,1+b.power*.3);this.wardReady=this.t+4}
     break
    case 'Lance':{
     if(!target)break
     const a=angle(h,target),dx=Math.cos(a),dz=Math.sin(a)
     this.beam(h,{x:h.x+dx*12,z:h.z+dz*12},b.element,.36)
     for(const m of this.mobs){
      const x=m.x-h.x,z=m.z-h.z,along=x*dx+z*dz
      if(!m.invulnerable&&along>=0&&along<=12&&Math.abs(x*dz-z*dx)<=.18+.5*m.size)m.hp-=d
     }
     break
    }
    case 'Fan':for(let i=-3;i<=3;i++)this.shoot(h,(target?angle(h,target):0)+i*.28,14,d,false,b.element);break
    case 'Nova':this.nova(5,d,b.element);break
    case 'Turret':this.turret=this.t+5;this.power=Math.max(this.power,d);break
    case 'Slow':for(const m of this.mobs)if(distance(h,m)<7)m.slow=1+b.power*.4;break
    case 'Drain':if(target){this.beam(target,h,b.element);target.hp-=d;this.run.heal(b.power)}break
    case 'Chain':{
     let prev:Point=h
     for(const m of this.mobs.slice(0,4)){this.beam(prev,m,b.element);prev=m;m.hp-=d}
     break
    }
    case 'Trail':this.trail=this.t+3;this.trailPower=Math.max(this.trailPower,d);break
   }
  }
 }
 hurt(d:number,e:Enemy['element']){
  if(this.immune>0||this.run.hp<=0)return
  if(this.ward>this.t){this.ward=0;this.immune=.35;return}
  this.run.hp-=Math.ceil(d*(this.effect==='Acid'&&this.status>0?1.4:1));this.effect=e;this.status=1.6;this.burn=.6;this.immune=.65
  if(this.run.hp>0)this.trigger('Hurt')
 }
 get orbit(){return {x:this.hero.x+Math.cos(this.t*3)*1.8,z:this.hero.z+Math.sin(this.t*3)*1.8}}
 player(i:Input,dt:number){
  const h=this.hero,p=this.run.project,enemy=this.target,aim=enemy?angle(h,enemy):0
  this.immune-=dt;this.dash-=dt;this.attack-=dt;this.special-=dt;this.period-=dt;this.status-=dt;this.burn-=dt
  if(this.status>0&&this.effect==='Magma'&&this.burn<=0){this.run.hp-=2;this.burn=.6;if(this.run.hp<=0)return}
  if(this.period<=0){this.trigger('Every 4 s');this.period=4}
  if(this.charges<this.run.charges&&(this.reload-=dt)<=0){this.charges++;this.reload=1.4}
  if(i.dash&&this.dash<=0&&this.charges){const a=i.x||i.z?Math.atan2(i.z,i.x):aim+Math.PI
   this.charges--;this.reload=1.4;this.dash=.16;this.immune=.36;h.vx=Math.cos(a)*24;h.vz=Math.sin(a)*24;this.trigger('Dash')}
  if(this.dash<=0){const friction=Math.min(1,dt*(this.physics==='Ice'?2:24)),speed=p.speed*(this.status>0&&this.effect==='Crystal'?.45:1)
   h.vx+=(i.x*speed-h.vx)*friction;h.vz+=(i.z*speed-h.vz)*friction}
  this.move(h,h.vx*dt,h.vz*dt)
  if(i.fire&&this.attack<=0&&enemy){this.attack=this.status>0&&this.effect==='Storm'?.48:.23;this.shoot(h,aim,20,this.run.damage)}
  this.silent=this.hazard==='Silence'&&distance(h,origin)<4||this.status>0&&this.effect==='Aether'
  if(i.special&&this.special<=0&&!this.silent){this.nova(6,this.run.damage*3);this.special=3;this.trigger('Special')}
  if(this.fireAt<=this.t){this.fireAt=this.t+.21
   if(this.turret>this.t&&enemy)this.shoot(this.orbit,angle(this.orbit,enemy),17,this.power)
   if(this.trail>this.t)this.shoot(h,0,0,this.trailPower,false,'Magma','trail')}
 }
 lead(m:Mob,d:number,v:number){
  const p=this.tactics.prediction
  if(p<=0||v<=0)return 0
  const t=Math.min(.9,d/Math.max(1,v))*p,h=this.hero,now=angle(m,h)
  const next=Math.atan2(h.z+h.vz*t-m.z,h.x+h.vx*t-m.x)
  return Math.atan2(Math.sin(next-now),Math.cos(next-now))
 }
 ai(m:Mob,dt:number){
  const h=this.hero,e=m.enemy,d=distance(m,h),a=angle(m,h),low=m.hp<m.max*.5,tactics=this.tactics
  if(!m.child&&this.stage.door==='Boss'&&low){e.element=this.stage.boss.elements[1];e.pattern=this.stage.boss.phases[1]}
  m.cd-=dt;m.slow-=dt;m.phase+=dt;m.invulnerable=e.mutation==='Ghost'&&m.phase%3<.65
  const base=(1.65+Math.min(3,this.stage.n*.1))*(m.slow>0?.35:1)*(low&&e.mutation==='Frenzy'?2:1)*tactics.aggression
  let dir=a,speed=base
  // Lock ground targets and aim once, leaving time to dodge before resolution.
  if(m.cd<=windup&&!m.cast){
   const marks:Mark[]=[]
   if(e.body==='Golem'&&d<4)marks.push({x:m.x,z:m.z,radius:2.6})
   if(e.body==='Stalker'&&d<5)marks.push({x:h.x,z:h.z,radius:1.15})
   if(e.body==='Reaper'&&d<6){
    for(const offset of [-1.65,0,1.65])marks.push({x:h.x-Math.sin(a)*offset,z:h.z+Math.cos(a)*offset,radius:1})
   }
   const shotSpeed=e.body==='Gunner'?10:e.body==='Turret'||e.body==='Sentinel'?7:0
   m.cast={aim:shotSpeed?a+this.lead(m,d,shotSpeed):a,marks}
  }
  const ready=m.cd<=0,aim=m.cast?.aim??a
  if(ready){
   if(m.cast?.marks.some(mark=>distance(h,mark)<mark.radius))this.hurt(9+this.stage.n,e.element)
   m.cd=1.9*tactics.cadence;m.cast=undefined
  }
  const fire=(dir:number,v=7)=>this.shoot(m,dir+this.lead(m,d,v),v,7+this.stage.n,true,e.element)
  const aimed=(dir:number,v=7)=>this.shoot(m,dir,v,7+this.stage.n,true,e.element)
  const summon=()=>{if(!m.child&&this.mobs.length<14)this.spawn({...m,size:.6},true)}
  // Fire from the telegraphed position before Blink or Leap can relocate the caster.
  if(ready){
   if(e.body==='Turret')aimed(aim)
   if(e.body==='Gunner')aimed(aim,10)
   if(e.body==='Sentinel'){aimed(aim-.1);aimed(aim+.1)}
  }
  switch(e.pattern){
   case 'Pack':speed*=1.25;break
   case 'Orbit':dir+=d>6?.7:1.8;if(ready)fire(a);break
   case 'Charge':if(ready){m.vx=Math.cos(a)*32;m.vz=Math.sin(a)*32}break
   case 'Blink':if(ready&&d>4)this.move(m,Math.cos(a)*(d-2),Math.sin(a)*(d-2));break
   case 'Shield':speed*=.65;break
   case 'Sweep':if(ready)for(let j=-3;j<=3;j++)fire(a+j*.22);break
   case 'Leap':if(ready){this.move(m,Math.cos(a)*Math.min(d,4),Math.sin(a)*Math.min(d,4));this.shoot(m,0,0,12,true,e.element,'mine')}break
   case 'Wall':dir+=d<4?1.57:0;if(ready)for(let j=-1;j<=1;j++)fire(a+j*.3,4);break
   case 'Sniper':speed=d>8?speed:speed*.32;if(ready)fire(a,15);break
   case 'Chaos':dir+=Math.sin(this.t*5)*1.9;break
  }
  if(e.body==='Turret')speed=0
  if(e.body==='Reaper')speed*=1.4
  if(e.body==='Bomb'&&d<1.5)m.hp=0
  if(e.mutation==='Gravity'&&d<5)this.move(h,-Math.cos(a)*dt*2,-Math.sin(a)*dt*2)
  if(ready&&e.mutation==='Aura')for(const other of this.mobs)if(other.hp>0&&distance(m,other)<4)other.hp=Math.min(other.max,other.hp+4)
  if(ready&&(e.mutation==='Minions'||e.body==='Summoner')&&this.t<6)summon()
  const locked=!!m.cast&&(m.cast.marks.length>0||e.body==='Gunner'||e.body==='Sentinel')
  const mobile=!locked&&e.body!=='Turret'&&e.body!=='Bomb'&&e.pattern!=='Charge'&&e.pattern!=='Leap'
  if(locked)speed=0
  const moveSpeed=mobile?Math.max(speed,base*.35):speed
  let vx=Math.cos(dir)*speed+m.vx,vz=Math.sin(dir)*speed+m.vz
  if(mobile){
   const side=m.slot%2?1:-1
   const focus=tactics.focus==='Hero'?.18:tactics.focus==='Spread'?.85:tactics.focus==='Flank'?.62:.34
   const orbit=Math.min(.9,(tactics.stance==='Trickster'?1.3:tactics.stance==='Flanker'?1.12:1)*tactics.evasion*focus*(d<9?1:.25))
   vx+=-Math.sin(a)*side*orbit*moveSpeed;vz+=Math.cos(a)*side*orbit*moveSpeed
   const ranged=e.body==='Gunner'||e.body==='Sentinel'||e.pattern==='Sniper'||e.pattern==='Orbit'||e.pattern==='Wall'
   const hold=(e.pattern==='Sniper'?6.5:ranged?4.4:2.6)*tactics.spacing
   const retreat=tactics.retreat>0&&d<hold&&(low||ranged||tactics.stance==='Kiter'||tactics.stance==='Guardian')
   if(retreat){
    const back=Math.min(.92,(low?.55:.36)+tactics.retreat*.45)
    vx=vx*(1-back)-Math.cos(a)*back*moveSpeed;vz=vz*(1-back)-Math.sin(a)*back*moveSpeed
   }
   if(tactics.focus==='Ambush'&&d>4.5){vx*=.8;vz*=.8}
   let sx=0,sz=0
   for(const other of this.mobs){if(other===m||other.hp<=0)continue
    const dx=m.x-other.x,dz=m.z-other.z,od=Math.hypot(dx,dz),keep=(m.size+other.size)*1.15*tactics.spacing
    if(od>1e-4&&od<keep){const push=1-od/keep;sx+=dx/od*push;sz+=dz/od*push}
   }
   const separation=Math.hypot(sx,sz)
   if(separation>0){const push=Math.min(1,separation)/separation;vx+=sx*push*moveSpeed*.95;vz+=sz*push*moveSpeed*.95}
  }
  this.move(m,vx*dt,vz*dt)
  m.vx*=Math.exp(-6*dt);m.vz*=Math.exp(-6*dt)
  if(d<.6+m.size*.45)this.hurt(8+this.stage.n,e.element)
 }
 projectiles(dt:number){
  for(const s of this.shots){s.life-=dt
   if(s.kind==='nova')continue
   if(s.kind==='mine'){if(s.life<=0&&distance(s,this.hero)<2.4)this.hurt(s.damage,s.element);continue}
   if(this.physics==='Inverted'&&s.kind==='bolt')s.vz-=dt*4
   s.x+=s.vx*dt;s.z+=s.vz*dt
   if(Math.abs(s.x)>10){s.vx*=-1;s.x=Math.sign(s.x)*9.99}
   if(Math.abs(s.z)>10){s.vz*=-1;s.z=Math.sign(s.z)*9.99}
   if(s.hostile){if(distance(s,this.hero)<.65){this.hurt(s.damage,s.element);s.life=0}continue}
   for(const m of this.mobs){if(m.invulnerable||m.hp<=0||distance(s,m)>.42+m.size*.5)continue
    const e=m.enemy
    if(e.mutation==='Reflect'&&m.cd<.7&&s.kind==='bolt'){s.hostile=true;s.vx*=-1;s.vz*=-1;s.damage=6;break}
    const linked=e.mutation==='Linked'?this.mobs.find(o=>o!==m&&o.hp>0):null
    const damage=s.damage*(e.pattern==='Shield'&&m.cd>1?.3:1)
    if(linked)linked.hp-=damage*.5
    m.hp-=linked?damage*.5:damage;s.life=0
    if(++this.hits%3===0)this.trigger('Triple hit');break
   }
  }
  this.shots=this.shots.filter(s=>s.life>0)
 }
 tick(i:Input,dt:number){
  if(this.physics==='Hyper')dt*=1.5
  this.t+=dt
  while(this.beams.length&&this.beams[0].until<=this.t)this.beams.shift()
  this.player(i,dt)
  if(this.run.hp<=0)return 'dead'
  if(this.physics==='Time'&&this.dash>0)dt*=.2
  if(this.status>0&&this.effect==='Void')this.move(this.hero,-this.hero.x*dt*.45,-this.hero.z*dt*.45)
  for(const m of this.mobs)if(m.hp>0)this.ai(m,dt)
  this.projectiles(dt)
  const h=this.hero,r=distance(h,origin)
  if(this.hazard==='Laser'&&Math.abs(h.z*Math.cos(this.t)-h.x*Math.sin(this.t))<.3)this.hurt(7,'Storm')
  if(this.pulse&&((this.hazard==='Lava'&&r<3)||(this.hazard==='Spikes'&&Math.abs(r-6)<.7)))this.hurt(10,'Magma')
  if(this.hazard==='Crystals'&&this.crystal&&r<2){this.crystal=false;this.shoot(origin,0,0,16,true,'Crystal','mine')}
  if(this.run.hp<=0)return 'dead'
  for(let j=this.mobs.length-1;j>=0;j--){const m=this.mobs[j];if(m.hp>0)continue
   this.mobs.splice(j,1);this.run.gain(1);this.trigger('Kill')
   if(m.enemy.mutation==='Blast'||m.enemy.body==='Bomb')this.shoot(m,0,0,14,true,m.enemy.element,'mine')
   if(!m.child&&m.enemy.mutation==='Split'&&this.mobs.length<14)for(const dx of [-.4,.4]){this.spawn({...m,size:.6},true);this.move(this.mobs.at(-1)!,dx,0)}
   const items=this.run.project.items
   switch(items[(this.run.meta.shards+this.stage.n)%items.length]){case 'Life orb':this.run.heal(3);break;case 'Battery':this.special=0;break;case 'Shard':this.run.gain(1)}
  }
  if(!this.mobs.length){if(this.wave<this.scene.waves.length)this.spawnWave();else return 'clear'}
  return 'active'
 }
}