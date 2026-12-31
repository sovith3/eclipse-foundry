import {catalog, tools, type Args, type Project} from './contracts.ts'
import {call} from './mcp.ts'
import {forge, type Stage} from './factory.ts'
import type {Run} from './run.ts'
import {fallbackTactics, settleTactics, tacticsSummary, type TacticsPlan} from './tactics.ts'
import type {WebWorkerMLCEngine} from '@mlc-ai/web-llm'

export type BrainState = 'disabled' | 'unsupported' | 'downloading' | 'ready' | 'failed'
export type Bridge = {state: BrainState; progress: number; detail: string; cached: boolean}
const system = `You are the alchemist of Eclipse Foundry. Return one strict JSON object and no markdown.
Forge a playable roguelite room. Include boss, room, options, altars.
room: {biome,arena,physics,hazards,waves,doors}; boss:{name,body,elements,phases,physics,shards};
options:[3 blessings {title,description,trigger,effect,element,power}];
altars:[{type:"Repair"|"Expand",percent,cost}].
Vocabulary: ${JSON.stringify(catalog)}.
Schemas: ${JSON.stringify({room: tools.assemble_room.json, blessings: tools.forge_blessings.json, boss: tools.generate_crucible_boss.json, altar: tools.generate_survival_altar.json})}`
const tacticsSystem = `You are the enemy tactician of Eclipse Foundry. Plan how this room's enemies fight before combat starts. Return one strict JSON object and no markdown.
Fields: stance one of "Aggressive"|"Flanker"|"Kiter"|"Guardian"|"Swarm"|"Trickster"; focus one of "Hero"|"Flank"|"Spread"|"Ambush"; aggression 0.8-1.25 (movement speed); cadence 0.8-1.2 (lower attacks more often); evasion 0-1 (strafing and retreat); prediction 0-1 (aiming ahead of the hero); spacing 0.8-1.5 (personal space and flank distance); retreat 0-1 (kiting when hurt or too close).
Example: {"stance":"Flanker","focus":"Spread","aggression":1.05,"cadence":0.95,"evasion":0.6,"prediction":0.4,"spacing":1.1,"retreat":0.25}
Coordinate movements using the listed enemy patterns, room physics and hero build. Keep the fight fair and readable.`

function extract(text: string) {
  const a = text.indexOf('{'), b = text.lastIndexOf('}')
  return a < 0 || b < a ? '' : text.slice(a, b + 1)
}

function fit<K extends keyof typeof tools>(name: K, value: unknown, fallback: Args<K>): Args<K> {
  const result = call(name, value, () => fallback)
  // Even valid model output stays inside the run's survival and reward budgets.
  if (name === 'generate_crucible_boss') {
    const boss = result as Args<'generate_crucible_boss'>
    boss.shards = Math.min(boss.shards, 25)
  }
  if (name === 'generate_survival_altar') {
    const altar = result as Args<'generate_survival_altar'>
    altar.percent = Math.min(altar.percent, 40)
    altar.cost = 0
  }
  return result
}

export async function settleStage(p: Project, run: Run, n: number, door: Stage['door'], raw: string, base: Stage): Promise<Stage> {
  let parsed: Record<string, unknown>
  try { parsed = JSON.parse(extract(raw)) } catch { return base }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return base
  const out = forge(p, n, door, run.build, run.meta.attempt, n)
  const boss = fit('generate_crucible_boss', parsed.boss, base.boss)
  const room = fit('assemble_room', parsed.room, base.room)
  const optionSource = parsed.options && typeof parsed.options === 'object' && 'options' in parsed.options ? parsed.options : null
  const options = fit('forge_blessings', optionSource, {options: base.options}).options
  const altarInputs: unknown[] = Array.isArray(parsed.altars) ? parsed.altars : []
  const altars: Stage['altars'] = [
    fit('generate_survival_altar', altarInputs[0], base.altars[0]),
    fit('generate_survival_altar', altarInputs[1], base.altars[1]),
  ]
  return {...out, room, boss, options, altars, altar: base.altar || door === 'Altar'}
}

export class Brain {
  bridge: Bridge = {state: 'disabled', progress: 0, detail: 'Local forge · deterministic recipes', cached: false}
  private chat?: WebWorkerMLCEngine
  private worker?: Worker
  private projectId = ''
  private busy = false
  private model: string
  private notify: () => void

  constructor(model: string, notify: () => void) {
    this.model = model
    this.notify = notify
  }

  get usable() { return this.bridge.state === 'ready' }

  setProject(id: string) { this.projectId = id }

  setModel(model: string) {
    if (model === this.model) return
    this.model = model
    this.dispose()
    this.bridge = model === 'Disabled'
      ? {state: 'disabled', progress: 0, detail: 'Local forge · deterministic recipes', cached: false}
      : {state: 'unsupported', progress: 0, detail: 'Waiting for a browser break', cached: false}
  }

  canRun() {
    const nav = navigator as Navigator & {gpu?: unknown; connection?: {saveData?: boolean}; deviceMemory?: number}
    return this.model !== 'Disabled' && !!nav.gpu && !nav.connection?.saveData && (nav.deviceMemory ?? 4) >= 2
  }

  /** Optional weights download only. Gameplay never waits for this promise. */
  warm() {
    if (this.busy || this.usable || this.model === 'Disabled') return
    if (!this.canRun()) {
      this.bridge = {state: 'unsupported', progress: 0, detail: navigator.gpu ? 'Deferred to protect memory / data' : 'WebGPU unavailable · local fallback active', cached: false}
      this.notify()
      return
    }
    this.busy = true
    this.bridge = {state: 'downloading', progress: 0, detail: 'Silent model download · Cache API', cached: false}
    this.notify()
    void this.load().finally(() => { this.busy = false; this.notify() })
  }

  private async load() {
    try {
      const {CreateWebWorkerMLCEngine, prebuiltAppConfig} = await import('@mlc-ai/web-llm')
      this.worker = new Worker(new URL('./ai.worker.ts', import.meta.url), {type: 'module'})
      this.chat = await CreateWebWorkerMLCEngine(this.worker, this.model, {
        appConfig: {...prebuiltAppConfig, cacheBackend: 'cache'},
        initProgressCallback: p => {
          this.bridge = {state: 'downloading', progress: p.progress, detail: p.text.slice(0, 84), cached: false}
          this.notify()
        },
      }, {context_window_size: 2048})
      this.bridge = {state: 'ready', progress: 1, detail: 'Local Qwen ready · recipes + enemy tactics', cached: true}
    } catch (error) {
      this.dispose()
      this.bridge = {state: 'failed', progress: 0, detail: `${error instanceof Error ? error.message : 'No WebGPU device'}`.slice(0, 84), cached: false}
    }
  }

  /** A bounded guess while the room opens. Cancel with interrupt() when combat begins. */
  async predict(p: Project, run: Run, n: number, door: Stage['door'], base: Stage, budgetMs = 1600): Promise<Stage> {
    if (!this.chat || !this.usable || this.projectId !== p.id) return base
    let timer = 0
    try {
      const pending = this.chat.chat.completions.create({
        messages: [
          {role: 'system', content: system},
          {role: 'user', content: `Project: ${JSON.stringify({biome: p.biome, arenas: p.arenas, physics: p.physics, hazards: p.hazards, doors: p.doors, enemies: p.enemies})}. Room ${n}; door ${door}; shards ${run.meta.shards}; build ${JSON.stringify(run.build)}. Forge JSON.`},
        ],
        temperature: .65,
        max_tokens: 950,
      })
      const timeout = new Promise<string>(resolve => {
        timer = window.setTimeout(() => { this.interrupt(); resolve('') }, budgetMs)
      })
      const response = await Promise.race([pending, timeout])
      const text = typeof response === 'string' ? response : response.choices[0]?.message.content ?? ''
      return await settleStage(p, run, n, door, text, base)
    } catch {
      return base
    } finally {
      window.clearTimeout(timer)
    }
  }

  /** Plans bounded enemy behavior before a room activates. Never called inside the combat loop. */
  async planTactics(p: Project, stage: Stage, run: Run, budgetMs = 1200): Promise<TacticsPlan> {
    const fallback = fallbackTactics(stage)
    const base: TacticsPlan = {tactics: fallback, source: 'deterministic', summary: tacticsSummary(fallback)}
    if (!this.chat || !this.usable || this.projectId !== p.id) return base
    let timer = 0
    try {
      const enemies = stage.room.waves.flat().slice(0, 12).map(enemy => ({body: enemy.body, element: enemy.element, pattern: enemy.pattern, mutation: enemy.mutation, name: enemy.name}))
      const pending = this.chat.chat.completions.create({
        messages: [
          {role: 'system', content: tacticsSystem},
          {role: 'user', content: `Room ${stage.n}; door ${stage.door}; arena ${stage.room.arena}; physics ${stage.room.physics}; hazards ${JSON.stringify(stage.room.hazards)}. Enemies: ${JSON.stringify(enemies)}. Hero: ${JSON.stringify({hp: Math.ceil(run.hp), max: run.max, build: run.build.map(b => ({trigger: b.trigger, effect: b.effect, element: b.element, power: b.power}))})}. Return the tactics JSON.`},
        ],
        temperature: .45,
        max_tokens: 180,
      })
      const timeout = new Promise<string>(resolve => {
        timer = window.setTimeout(() => { this.interrupt(); resolve('') }, budgetMs)
      })
      const response = await Promise.race([pending, timeout])
      const text = typeof response === 'string' ? response : response.choices[0]?.message.content ?? ''
      return settleTactics(text, fallback)
    } catch {
      return base
    } finally {
      window.clearTimeout(timer)
    }
  }

  interrupt() { void this.chat?.interruptGenerate() }

  dispose() {
    this.worker?.terminate()
    this.worker = undefined
    this.chat = undefined
  }
}
