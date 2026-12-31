import type {Blessing, Door, Project} from './contracts.ts'
import {Run, upgrades, type Upgrade} from './run.ts'
import {forge, type Stage} from './factory.ts'
import {Combat, type Input} from './combat.ts'
import {layout, type Layout} from './arena.ts'
import {View} from './view.ts'
import {Brain} from './brain.ts'

export type GameOptions = {standalone?: boolean; onExit?: () => void}
type State = 'weaving' | 'ready' | 'active' | 'complete' | 'reward' | 'dead'

const esc = (text: string) => text.replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char] ?? char))
const emptyInput = (): Input => ({x: 0, z: 0, fire: false, special: false, dash: false})

export class Game {
  private abort = new AbortController()
  private view: View
  private run: Run
  private brain: Brain
  private worker?: Worker
  private pending = new Map<number, (scene: Layout) => void>()
  private token = 0
  private geometryKey = 0
  private frame = 0
  private last = 0
  private frameInterval = 0
  private state: State = 'weaving'
  private stage!: Stage
  private combat?: Combat
  private input = emptyInput()
  private keys = new Set<string>()
  private attackPointers = new Set<number>()
  private joystickPointer: number | null = null
  private specialPressed = false
  private dashPressed = false
  private nextCache = new Map<string, Stage>()
  private warmed = false
  private warmTimer: number | undefined
  private completeTimer: number | undefined
  private tacticsRefreshTried = false
  private tacticsNote = ''
  private blessingTaken = false
  private altarUsed = false
  private rewardNote = ''
  private $: <T extends HTMLElement>(selector: string) => T

  constructor(private host: HTMLElement, private project: Project, private options: GameOptions = {}) {
    host.innerHTML = gameMarkup(project, !!options.standalone)
    this.$ = <T extends HTMLElement>(selector: string) => host.querySelector(selector) as T
    this.run = new Run(project)
    this.view = new View(this.$('.stage'), project.resolution)
    this.frameInterval = project.fps > 0 ? 1000 / project.fps : 0
    this.last = performance.now()
    this.view.texture(project)
    this.brain = new Brain(project.model, () => this.renderBridge())
    this.brain.setProject(project.id)
    this.renderBridge()
    this.bind()
    this.prepareWorker()
    this.scheduleWarm()
    void this.startRoom(forge(project, 1, 'Blessing', [], this.run.meta.attempt), true)
    this.frame = requestAnimationFrame(this.tick)
  }

  private prepareWorker() {
    try {
      this.worker = new Worker(new URL('./scene.worker.ts', import.meta.url), {type: 'module'})
      this.worker.onmessage = (event: MessageEvent<{key: number; scene: Layout}>) => {
        const resolve = this.pending.get(event.data.key)
        if (resolve) { this.pending.delete(event.data.key); resolve(event.data.scene) }
      }
      this.worker.onerror = () => { this.worker = undefined }
    } catch {
      this.worker = undefined
    }
  }

  /** Geometry is assembled off-thread. A timeout or worker crash falls back locally. */
  private geometry(room: Stage['room']): Promise<Layout> {
    if (!this.worker) return Promise.resolve(layout(room))
    return new Promise(resolve => {
      const key = ++this.geometryKey
      let finished = false
      const finish = (scene: Layout) => {
        if (finished) return
        finished = true
        window.clearTimeout(timer)
        this.pending.delete(key)
        resolve(scene)
      }
      const timer = window.setTimeout(() => finish(layout(room)), 1200)
      this.pending.set(key, finish)
      this.worker?.postMessage({key, room})
    })
  }

  private async startRoom(stage: Stage, waitForStart = false) {
    const token = ++this.token
    this.cancelComplete()
    this.state = 'weaving'
    this.brain.interrupt()
    this.combat = undefined
    this.input = emptyInput()
    this.keys.clear()
    this.attackPointers.clear()
    this.resetJoystick()
    this.tacticsRefreshTried = this.brain.usable
    this.$('.weave small').textContent = this.brain.usable
      ? 'Geometry worker + local model planning enemy tactics'
      : 'Geometry worker hydrating the chamber'
    this.$('.weave').classList.remove('hidden')
    this.$('.start-screen').classList.add('hidden')
    this.$('.game-shell').classList.remove('ready')
    this.$('.dialog').classList.add('hidden')
    this.$('.hud').classList.add('dimmed')
    const [scene, plan] = await Promise.all([
      this.geometry(stage.room),
      this.brain.planTactics(this.project, stage, this.run, 1200),
    ])
    if (token !== this.token) return
    this.stage = stage
    this.blessingTaken = false
    this.altarUsed = false
    this.rewardNote = stage.door === 'Shards' ? `Shard seam secured: +${2 + stage.n} shards` : ''
    if (stage.door === 'Shards') this.run.gain(2 + stage.n)
    if (plan.source === 'local-model') this.tacticsRefreshTried = true
    this.tacticsNote = `${plan.source === 'local-model' ? 'Local AI tactics' : 'Deterministic tactics'} · ${plan.summary}`
    this.combat = new Combat(this.run, stage, scene, plan.tactics)
    this.view.load(this.combat, this.project)
    this.syncHud()
    this.renderBridge()
    this.$('.weave').classList.add('hidden')
    if (waitForStart) {
      this.state = 'ready'
      this.$('.game-shell').classList.add('ready')
      this.$('.start-screen').classList.remove('hidden')
      this.$('.start-card').focus({preventScroll: true})
      this.renderBridge()
      return
    }
    this.state = 'active'
    this.$('.hud').classList.remove('dimmed')
    this.$('.game-shell').focus({preventScroll: true})
    this.scheduleWarm()
    this.scheduleLookahead(stage)
  }

  /** Room 1 stays frozen behind a title screen until the player presses a key or taps. */
  private begin() {
    if (this.state !== 'ready') return
    this.brain.interrupt()
    this.state = 'active'
    this.clearInputs()
    this.input = emptyInput()
    this.last = performance.now()
    this.$('.start-screen').classList.add('hidden')
    this.$('.game-shell').classList.remove('ready')
    this.$('.hud').classList.remove('dimmed')
    this.$('.game-shell').focus({preventScroll: true})
    this.scheduleWarm()
    this.scheduleLookahead(this.stage)
  }

  private syncFullscreen = () => {
    const shell = this.host.querySelector<HTMLElement>('.game-shell')
    const button = this.host.querySelector<HTMLButtonElement>('.fullscreen-btn')
    if (!shell || !button) return
    const active = document.fullscreenElement === shell
    button.dataset.active = String(active)
    button.setAttribute('aria-label', active ? 'Exit fullscreen' : 'Enter fullscreen')
    button.title = active ? 'Exit fullscreen (Esc)' : 'Enter fullscreen'
    const label = button.querySelector('small')
    if (label) label.textContent = active ? 'EXIT FULL' : 'FULLSCREEN'
    if (this.state === 'ready') this.$('.start-card').focus({preventScroll: true})
  }

  private async toggleFullscreen() {
    const shell = this.host.querySelector<HTMLElement>('.game-shell')
    if (!shell) return
    try {
      if (document.fullscreenElement === shell) await document.exitFullscreen()
      else if (document.fullscreenEnabled && typeof shell.requestFullscreen === 'function') {
        await shell.requestFullscreen({navigationUI: 'hide'})
      }
    } catch {/* Browsers may reject the request; the button stays available. */}
  }

  private scheduleWarm() {
    if (this.warmed) return
    this.warmed = true
    this.warmTimer = window.setTimeout(() => {
      this.warmTimer = undefined
      if (this.state !== 'dead') this.brain.warm()
    }, 1400)
  }

  /** If weights finish loading while Room 1 is frozen, upgrade pending tactics before combat. */
  private async refreshRoomTactics() {
    if (this.tacticsRefreshTried || this.state !== 'ready' || !this.combat || !this.brain.usable) return
    this.tacticsRefreshTried = true
    const token = this.token, combat = this.combat
    const plan = await this.brain.planTactics(this.project, this.stage, this.run, 900)
    if (token !== this.token || this.state !== 'ready' || this.combat !== combat || plan.source !== 'local-model') return
    combat.setTactics(plan.tactics)
    this.tacticsNote = `Local AI tactics · ${plan.summary}`
    this.renderBridge()
  }

  /** One bounded prediction at room entry. Input cancels it immediately. */
  private scheduleLookahead(stage: Stage) {
    if (!this.brain.usable) return
    const n = stage.n + 1, door = stage.room.doors[0]
    const base = forge(this.project, n, door, this.run.build, this.run.meta.attempt, n)
    void this.brain.predict(this.project, this.run, n, door, base, 1600).then(predicted => {
      if (predicted !== base) this.nextCache.set(`${n}:${door}`, predicted)
    })
  }

  private bind() {
    const signal = this.abort.signal
    window.addEventListener('keydown', event => {
      if (!['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyJ', 'KeyE', 'KeyK', 'ShiftLeft', 'KeyL'].includes(event.code)) return
      if (this.state !== 'active' || (event.target instanceof HTMLInputElement)) return
      event.preventDefault()
      this.touchInput()
      this.keys.add(event.code)
      if (event.repeat) return
      if (event.code === 'KeyE' || event.code === 'KeyK') this.specialPressed = true
      if (event.code === 'ShiftLeft' || event.code === 'KeyL') this.dashPressed = true
    }, {signal})
    window.addEventListener('keyup', event => this.keys.delete(event.code), {signal})
    window.addEventListener('blur', () => this.clearInputs(), {signal})

    this.host.addEventListener('keydown', event => {
      if (this.state !== 'ready' || event.repeat) return
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return
      if (event.key === 'Tab' || event.key === 'Escape' || ['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return
      const button = event.target instanceof HTMLButtonElement ? event.target : null
      if (button && !button.closest('.start-screen') && (event.key === 'Enter' || event.key === ' ')) return
      event.preventDefault()
      event.stopPropagation()
      this.begin()
    }, {signal})
    this.$('.start-card').addEventListener('click', event => {
      event.preventDefault()
      this.begin()
    }, {signal})

    const zone = this.$('.joystick')
    zone.addEventListener('pointerdown', event => {
      if (this.state !== 'active' || this.joystickPointer !== null) return
      event.preventDefault()
      this.touchInput()
      this.joystickPointer = event.pointerId
      zone.setPointerCapture(event.pointerId)
      this.updateJoystick(event)
    }, {signal})
    zone.addEventListener('pointermove', event => {
      if (event.pointerId === this.joystickPointer) this.updateJoystick(event)
    }, {signal})
    const release = (event: PointerEvent) => {
      if (event.pointerId === this.joystickPointer) {
        this.joystickPointer = null
        this.jx = 0; this.jz = 0
        const knob = this.$('.joy-knob')
        knob.style.transform = ''
      }
    }
    zone.addEventListener('pointerup', release, {signal})
    zone.addEventListener('pointercancel', release, {signal})

    const attack = this.$('[data-action="attack"]')
    attack.addEventListener('pointerdown', event => {
      if (this.state !== 'active') return
      event.preventDefault()
      this.touchInput()
      this.attackPointers.add(event.pointerId)
      attack.setPointerCapture(event.pointerId)
      attack.dataset.held = 'true'
    }, {signal})
    const attackUp = (event: PointerEvent) => {
      this.attackPointers.delete(event.pointerId)
      if (!this.attackPointers.size) attack.dataset.held = 'false'
    }
    attack.addEventListener('pointerup', attackUp, {signal})
    attack.addEventListener('pointercancel', attackUp, {signal})
    this.$('[data-action="special"]').addEventListener('pointerdown', event => {
      if (this.state !== 'active') return
      event.preventDefault(); this.touchInput(); this.specialPressed = true
    }, {signal})
    this.$('[data-action="dash"]').addEventListener('pointerdown', event => {
      if (this.state !== 'active') return
      event.preventDefault(); this.touchInput(); this.dashPressed = true
    }, {signal})
    this.$('.dialog').addEventListener('click', event => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-action]')
      if (button) this.overlayAction(button.dataset.action ?? '', button.dataset.value ?? '')
    }, {signal})
    this.host.addEventListener('contextmenu', event => event.preventDefault(), {signal})
    this.$('.exit-game')?.addEventListener('click', () => {
      if (this.combat && this.state === 'active' && !window.confirm('Leave this run? Unbanked progress in the current room is lost.')) return
      this.options.onExit?.()
    }, {signal})

    const fullscreen = this.$<HTMLButtonElement>('.fullscreen-btn')
    const canFullscreen = document.fullscreenEnabled && typeof this.$('.game-shell').requestFullscreen === 'function'
    fullscreen.hidden = !canFullscreen
    if (canFullscreen) {
      fullscreen.addEventListener('click', () => { void this.toggleFullscreen() }, {signal})
      document.addEventListener('fullscreenchange', this.syncFullscreen, {signal})
      this.syncFullscreen()
    }
  }

  private touchInput() { this.brain.interrupt() }

  private updateJoystick(event: PointerEvent) {
    const zone = this.$('.joystick'), rect = zone.getBoundingClientRect()
    const max = rect.width * .32
    let dx = event.clientX - (rect.left + rect.width / 2), dz = event.clientY - (rect.top + rect.height / 2)
    const length = Math.hypot(dx, dz)
    if (length > max) { dx *= max / length; dz *= max / length }
    this.jx = dx / max; this.jz = dz / max
    this.$('.joy-knob').style.transform = `translate(${dx}px, ${dz}px)`
  }

  private jx = 0
  private jz = 0

  private resetJoystick() {
    this.joystickPointer = null; this.jx = 0; this.jz = 0
    const knob = this.host.querySelector<HTMLElement>('.joy-knob')
    if (knob) knob.style.transform = ''
  }

  private clearInputs() {
    this.keys.clear(); this.attackPointers.clear(); this.specialPressed = false; this.dashPressed = false
    this.resetJoystick()
    const attack = this.host.querySelector<HTMLElement>('[data-action="attack"]')
    if (attack) attack.dataset.held = 'false'
  }

  private currentInput(): Input {
    const x = Number(this.keys.has('KeyD') || this.keys.has('ArrowRight')) - Number(this.keys.has('KeyA') || this.keys.has('ArrowLeft')) + this.jx
    const z = Number(this.keys.has('KeyS') || this.keys.has('ArrowDown')) - Number(this.keys.has('KeyW') || this.keys.has('ArrowUp')) + this.jz
    const length = Math.hypot(x, z) || 1
    const scale = length > 1 ? 1 / length : 1
    return {
      x: x * scale, z: z * scale,
      fire: this.attackPointers.size > 0 || this.keys.has('Space') || this.keys.has('KeyJ'),
      special: this.specialPressed, dash: this.dashPressed,
    }
  }

  private tick = (time: number) => {
    this.frame = requestAnimationFrame(this.tick)
    if (this.frameInterval && time - this.last < this.frameInterval - 1) return
    const dt = Math.min(Math.max((time - this.last) / 1000, .001), .05)
    this.last = time
    const combat = this.combat
    if (!combat) return
    if (this.state === 'active') {
      this.input = this.currentInput()
      this.specialPressed = false; this.dashPressed = false
      const result = combat.tick(this.input, dt)
      this.syncHud()
      if (result === 'dead') this.die()
      else if (result === 'clear') this.clear()
    }
    this.view.draw(combat, this.state !== 'active')
  }

  private syncHud() {
    const combat = this.combat
    if (!combat) return
    const run = this.run, hp = Math.max(0, run.hp)
    this.$('.hp-fill').style.width = `${Math.min(100, hp / run.max * 100)}%`
    this.$('.hp-text').textContent = `${Math.ceil(hp)} / ${run.max}`
    this.$('.room-label').textContent = `ROOM ${this.stage.n} · ${this.stage.door.toUpperCase()}`
    this.$('.shard-count').textContent = String(run.meta.shards)
    this.$('.boon-list').textContent = run.build.length
      ? run.build.slice(-4).map(b => `${b.title} +${b.power}`).join('  ·  ')
      : 'No boons · choose one after clearing the room'
    this.$('.dash-pips').textContent = '◆'.repeat(combat.charges) + '◇'.repeat(Math.max(0, run.charges - combat.charges))
    const special = this.$('[data-action="special"]')
    special.dataset.ready = String(combat.special <= 0 && !combat.silent)
    special.querySelector('small')!.textContent = combat.silent ? 'MUTED' : combat.special > 0 ? `${Math.max(0, combat.special).toFixed(1)}s` : 'NOVA'
  }

  private renderBridge() {
    const node = this.host.querySelector<HTMLElement>('.ai-chip')
    if (!node) return
    const bridge = this.brain.bridge
    node.dataset.state = bridge.state
    node.title = this.tacticsNote ? `${bridge.detail} · ${this.tacticsNote}` : bridge.detail
    node.querySelector('.ai-detail')!.textContent = bridge.state === 'ready'
      ? 'LOCAL QWEN'
      : bridge.state === 'downloading' ? `LOADING ${Math.round(bridge.progress * 100)}%`
      : bridge.state === 'failed' || bridge.state === 'unsupported' ? 'LOCAL FALLBACK'
      : 'LOCAL FORGE'
    node.querySelector<HTMLElement>('.ai-fill')!.style.width = `${Math.round(bridge.progress * 100)}%`
    if (this.state === 'ready' && !this.tacticsRefreshTried && this.brain.usable && this.combat) void this.refreshRoomTactics()
  }

  private die() {
    if (this.state === 'dead') return
    this.cancelComplete()
    this.state = 'dead'
    this.clearInputs()
    this.brain.interrupt()
    this.run.die()
    this.openHub()
  }

  private cancelComplete() {
    if (this.completeTimer !== undefined) {
      window.clearTimeout(this.completeTimer)
      this.completeTimer = undefined
    }
  }

  private clear() {
    if (this.state !== 'active') return
    this.state = 'complete'
    this.clearInputs()
    this.brain.interrupt()
    if (this.stage.door === 'Boss') {
      this.run.gain(this.stage.boss.shards)
      this.rewardNote = `Crucible shards claimed: +${this.stage.boss.shards}`
    }
    if (this.stage.door === 'Shards') this.run.save()
    this.openLevelComplete()
  }

  private openLevelComplete() {
    const run = this.run, stage = this.stage
    this.overlayMarkup(`
      <div class="eyebrow">ROOM ${stage.n} · ${esc(stage.door.toUpperCase())} SEALED</div>
      <h2>LEVEL COMPLETED</h2>
      <p>Next gate options open in 2 seconds.</p>
      ${this.rewardNote ? `<p class="notice good">${esc(this.rewardNote)}</p>` : ''}
      <div class="complete-bar" aria-hidden="true"><i></i></div>
      <p class="dialog-foot">Life ${Math.ceil(run.hp)} / ${run.max} · Shards ${run.meta.shards} · Boons ${run.build.length}</p>
    `, 'Level completed', 'complete')
    this.completeTimer = window.setTimeout(() => {
      this.completeTimer = undefined
      if (this.state !== 'complete') return
      this.state = 'reward'
      this.openRewards()
    }, 2000)
  }

  private overlayMarkup(inner: string, label = 'Game dialog', variant = '') {
    const dialog = this.$('.dialog')
    dialog.classList.toggle('level-complete', variant === 'complete')
    dialog.innerHTML = `<div class="dialog-card" role="dialog" aria-modal="true" aria-label="${esc(label)}" tabindex="-1">${inner}</div>`
    dialog.classList.remove('hidden')
    const card = dialog.querySelector<HTMLElement>('.dialog-card')
    const first = dialog.querySelector<HTMLButtonElement>('button')
    ;(first ?? card)?.focus({preventScroll: true})
  }

  private openRewards() {
    const run = this.run, stage = this.stage
    const boonMarkup = stage.options.map((boon, index) => `
      <button class="reward-card" data-action="bless" data-value="${index}" ${this.blessingTaken ? 'disabled' : ''}>
        <span class="reward-kind">${esc(boon.trigger)} → ${esc(boon.effect)}</span>
        <strong>${esc(boon.title)}</strong>
        <small>${esc(boon.description)}</small>
        <em>+${boon.power} potency</em>
      </button>`).join('')
    const taken = this.blessingTaken
      ? `<p class="notice good">Boon bound to your run: ${run.build.slice(-1).map(b => esc(b.title)).join('')}.</p>` : ''
    const altar = stage.altar && !this.altarUsed ? `
      <section class="reward-section">
        <div class="eyebrow">ALCHEMY ALTAR</div>
        <div class="reward-grid two">
          ${stage.altars.map((ritual, index) => `<button class="reward-card altar-card" data-action="altar" data-value="${index}">
            <span class="reward-kind">${esc(ritual.type)}</span>
            <strong>${ritual.type === 'Repair' ? `Restore ${ritual.percent}% vitality` : `Grow maximum life by ${ritual.percent}%`}</strong>
            <small>${ritual.type === 'Repair' ? 'Mend your wounds before crossing the next gate.' : 'Lasts for this run. The new cells arrive filled.'}</small>
          </button>`).join('')}
        </div>
      </section>` : ''
    const doors = (Array.from(new Set(stage.room.doors)) as Door[]).map(door => `
      <button class="door-card" data-action="door" data-value="${door}">
        <span class="door-glyph">${door === 'Boss' ? '♛' : door === 'Altar' ? '✚' : door === 'Shards' ? '✦' : '✧'}</span>
        <span><strong>${esc(door)}</strong><small>${doorSummary(door)}</small></span><span class="arrow">→</span>
      </button>`).join('')
    this.overlayMarkup(`
      <div class="eyebrow">ROOM ${stage.n} SEALED · THE FOUNDRY WAITS</div>
      <h2>Forge your next advantage.</h2>
      ${this.rewardNote ? `<p class="notice good">${esc(this.rewardNote)}</p>` : ''}
      <section class="reward-section">
        <div class="eyebrow">CHOOSE ONE BOON ${this.blessingTaken ? '· CLAIMED' : '· OPTIONAL'}</div>
        <div class="reward-grid">${boonMarkup}</div>
        ${taken}
      </section>
      ${altar}
      <section class="reward-section">
        <div class="eyebrow">CHOOSE THE NEXT GATE · ROOM ${stage.n + 1}</div>
        <div class="reward-grid two">${doors}</div>
      </section>
      <p class="dialog-foot">Life ${Math.ceil(run.hp)} / ${run.max} · Shards ${run.meta.shards} · Boons ${run.build.length}</p>
    `, 'Room cleared: choose a boon and a gate')
  }

  private openHub() {
    const run = this.run, meta = run.meta
    const rows = upgrades.map(key => {
      const cost = run.cost(key), disabled = meta.shards < cost || key === 'Dash' && meta.Dash >= 3
      const detail = {Vitality: '+10 starting max life', Power: '+3 basic attack damage', Dash: '+1 dash charge (max 3)'}[key]
      return `<div class="upgrade-row">
        <span><strong>${key}</strong><small>${detail}</small></span>
        <span class="upgrade-level">Lv. ${meta[key]}</span>
        <button class="btn small" data-action="buy" data-value="${key}" ${disabled ? 'disabled' : ''}>${key === 'Dash' && meta.Dash >= 3 ? 'MAX' : `◆ ${cost}`}</button>
      </div>`
    }).join('')
    this.overlayMarkup(`
      <div class="eyebrow">THE NEXUS OF THE FOUNDRY</div>
      <h2>The vessel broke. The shards remain.</h2>
      <p>Your temporary boons are gone. Eclipse Shards are stored on this device and fuel permanent upgrades.</p>
      <div class="hub-wallet"><span>ECLIPSE SHARDS</span><strong>✦ ${meta.shards}</strong></div>
      <div class="upgrade-list">${rows}</div>
      ${run.volatile ? '<p class="notice">Storage is blocked in this browser. Upgrades last only for this session.</p>' : ''}
      <div class="dialog-actions">
        <button class="btn primary" data-action="restart">Enter the Crucible anew</button>
        ${this.options.standalone ? '' : '<button class="btn" data-action="exit">Back to Foundry</button>'}
      </div>
      <p class="dialog-foot">Attempt ${meta.attempt + 1} · Damage ${run.damage} · Dash charges ${run.charges}</p>
    `, 'The Nexus: permanent upgrades')
  }



  private overlayAction(action: string, value: string) {
    if (action === 'bless') {
      const boon: Blessing | undefined = this.stage.options[Number(value)]
      if (!boon || this.blessingTaken) return
      this.run.bless(boon)
      this.blessingTaken = true
      this.openRewards()
    } else if (action === 'altar') {
      if (this.altarUsed || !this.stage.altar) return
      const ritual = this.stage.altars[Number(value)], amount = Math.ceil(this.run.max * ritual.percent / 100)
      if (!ritual) return
      if (ritual.type === 'Repair') this.run.heal(amount)
      else { this.run.max += amount; this.run.heal(amount) }
      this.altarUsed = true
      this.rewardNote = ritual.type === 'Repair' ? `Altar mended ${amount} life.` : `Maximum life increased by ${amount}.`
      this.openRewards()
    } else if (action === 'door') {
      const door = this.stage.room.doors.find(item => item === value)
      if (door) this.enterNext(door)
    } else if (action === 'buy') {
      if (upgrades.includes(value as Upgrade)) { this.run.buy(value as Upgrade); this.openHub() }
    } else if (action === 'restart') {
      this.run.restart()
      void this.startRoom(forge(this.project, 1, 'Blessing', [], this.run.meta.attempt), true)
    } else if (action === 'exit') {
      this.options.onExit?.()
    }
  }

  private enterNext(door: Door) {
    if (this.state !== 'reward') return
    const n = this.stage.n + 1
    const cached = this.nextCache.get(`${n}:${door}`)
    this.nextCache.clear()
    void this.startRoom(cached ?? forge(this.project, n, door, this.run.build, this.run.meta.attempt, n), false)
  }

  destroy() {
    this.cancelComplete()
    if (this.warmTimer !== undefined) {
      window.clearTimeout(this.warmTimer)
      this.warmTimer = undefined
    }
    if (document.fullscreenElement && this.host.contains(document.fullscreenElement)) {
      void document.exitFullscreen().catch(() => undefined)
    }
    cancelAnimationFrame(this.frame)
    this.abort.abort()
    this.brain.interrupt()
    this.brain.dispose()
    this.worker?.terminate()
    this.worker = undefined
    this.pending.clear()
    this.view.destroy()
    this.host.innerHTML = ''
  }

  }

function doorSummary(door: Door) {
  return {
    Blessing: 'A new trial and three fresh boons.',
    Altar: 'An alchemy altar awaits beyond the gate.',
    Shards: 'A shard-rich chamber. Bank extra Eclipse Shards.',
    Boss: 'A two-phase Crucible guardian. High risk, rich shards.',
  }[door]
}

function gameMarkup(project: Project, standalone: boolean) {
  const title = esc(project.title)
  return `
  <section class="game-shell" tabindex="-1" style="--accent:${esc(project.color)}">
    <div class="stage"></div>
    <div class="vignette"></div>
    <header class="game-bar">
      ${standalone
        ? `<div class="game-brand"><span class="brand-sigil">✦</span><strong>${title}</strong></div>`
        : `<button class="game-brand exit-game" title="Leave the playtest"><span class="brand-sigil">✦</span><strong>${title}</strong><span class="back-tag">← FOUNDRY</span></button>`}
      <div class="game-tools">
        <div class="ai-chip" data-state="disabled" title="Deterministic engine ready">
          <span class="ai-dot"></span><span class="ai-detail">LOCAL FORGE</span><i class="ai-fill"></i>
        </div>
        <button class="fullscreen-btn" type="button" data-action="fullscreen" data-active="false" aria-label="Enter fullscreen" title="Enter fullscreen">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/></svg>
          <small>FULLSCREEN</small>
        </button>
      </div>
    </header>
    <div class="hud">
      <div class="hud-top">
        <div class="vitality">
          <div class="hp-heading"><span>VITALITY</span><span class="hp-text">100 / 100</span></div>
          <div class="hp-bar"><i class="hp-fill"></i></div>
        </div>
        <div class="room-meta"><span class="room-label">ROOM 1 · BLESSING</span><span class="shard-pill"><b class="shard-count">0</b> ✦ shards</span></div>
      </div>
      <div class="boon-list">No boons · choose one after clearing the room</div>
    </div>
    <div class="weave"><span class="weave-ring"></span><strong>WEAVING ROOM</strong><small>Geometry worker hydrating the chamber</small></div>
    <div class="start-screen hidden">
      <button class="start-card" type="button" aria-label="Press any key or tap to start">
        <span class="start-sigil">✦</span>
        <span class="start-eyebrow">${title} · ROOM 1</span>
        <strong>PRESS ANY KEY TO START</strong>
        <span class="start-sub">or tap here to enter the Crucible</span>
        <span class="start-hint">WASD move · SPACE strike · E nova · SHIFT dash · fullscreen button above</span>
      </button>
    </div>
    <div class="dialog hidden"></div>
    <div class="touch-controls">
      <div class="joystick" aria-label="Drag to move"><span class="joy-outer"></span><i class="joy-knob"></i><small>MOVE</small></div>
      <div class="actions">
        <button class="action dash" data-action="dash" aria-label="Dash"><span>➤</span><small>DASH</small><i class="dash-pips">◆</i></button>
        <button class="action special" data-action="special" aria-label="Special nova" data-ready="true"><span>✦</span><small>NOVA</small></button>
        <button class="action attack" data-action="attack" aria-label="Quick strike" data-held="false"><span>✧</span><small>STRIKE</small></button>
      </div>
    </div>
    <div class="keyboard-hint">WASD move · Hold SPACE to strike · E nova · SHIFT dash</div>
  </section>`
}

