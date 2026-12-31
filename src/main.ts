import './style.css'
import {zipSync, strToU8} from 'fflate'
import {catalog, colors, frameRates, migrateProject, models, preset, project, resolutions, type Project} from './contracts.ts'
import {Game} from './game.ts'

declare global {
  interface Window {__FOUNDRY_GAME__?: unknown}
}

const STORE = 'foundry.projects.v1'
const esc = (text: string) => text.replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char] ?? char))
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const pretty = (value: string) => value[0]?.toUpperCase() + value.slice(1)
const app = document.querySelector<HTMLElement>('#app')!

let projects: Project[] = []
let draft: Project = preset()
let game: Game | undefined
let toastTimer = 0

const poolFields = [
  {key: 'bodies', label: 'Bodies', hint: 'Eight combat silhouettes'},
  {key: 'elements', label: 'Elements', hint: 'Emissive colour and status'},
  {key: 'patterns', label: 'AI patterns', hint: 'How enemies read a fight'},
  {key: 'mutations', label: 'Mutations', hint: 'Rules that bend every kill'},
  {key: 'arenas', label: 'Arenas', hint: 'Procedural chamber plans'},
  {key: 'physics', label: 'Physics', hint: 'Room-wide combat modifiers'},
  {key: 'hazards', label: 'Hazards', hint: 'Environmental threats'},
  {key: 'doors', label: 'Gates', hint: 'Rewards waiting in the next room'},
  {key: 'triggers', label: 'Triggers', hint: 'When a boon awakens'},
  {key: 'effects', label: 'Effects', hint: 'What a boon unleashes'},
  {key: 'items', label: 'Drops', hint: 'Pickups from defeated foes'},
] as const

function toast(message: string, bad = false) {
  const node = document.querySelector<HTMLElement>('.toast')
  if (!node) return
  node.textContent = message
  node.dataset.bad = String(bad)
  node.classList.add('show')
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => node.classList.remove('show'), 3600)
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url; link.download = name
  document.body.append(link); link.click(); link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

function validProjects(input: unknown): Project[] {
  return (Array.isArray(input) ? input : [input]).map(migrateProject).filter(project.valid)
}

const resolutionHint: Record<(typeof resolutions)[number], string> = {50: 'performance', 75: 'balanced', 100: 'sharpest'}
const fpsLabel = (fps: number) => fps === 0 ? 'Unlimited' : `${fps} fps`

async function starterLibrary(): Promise<Project[]> {
  try {
    const response = await fetch('./game.json', {cache: 'no-store'})
    if (response.ok) {
      const list = validProjects(await response.json())
      if (list.length) return list
    }
  } catch {/* The built-in preset still opens the studio offline. */}
  return [preset()]
}

async function boot() {
  // The studio registers its own service worker, and every exported standalone
  // build needs the same registration so reloads work offline.
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => { void navigator.serviceWorker.register('./sw.js').catch(() => undefined) }, {once: true})
  }
  if (window.__FOUNDRY_GAME__) {
    mountStandalone()
    return
  }
  let saved: unknown = null
  try { saved = JSON.parse(localStorage.getItem(STORE) ?? 'null') } catch {/* Private mode or blocked storage. */}
  const stored = validProjects(saved)
  projects = stored.length ? stored : await starterLibrary()
  draft = clone(projects[0] ?? preset())
  renderStudio()
  bindStudio()
}

function mountStandalone() {
  const config = validProjects(window.__FOUNDRY_GAME__)[0] ?? preset()
  document.title = config.title
  document.body.classList.add('gaming', 'standalone')
  app.innerHTML = '<div id="game-host"></div>'
  game = new Game(app.querySelector<HTMLElement>('#game-host')!, config, {standalone: true})
}

function libraryMarkup() {
  return `
    <div class="library-head">
      <div><div class="eyebrow">GAME LIBRARY</div><h2>Your worlds</h2></div>
      <button class="icon-btn" id="new-project" title="New game" aria-label="New game">＋</button>
    </div>
    <div class="library-list">
      ${projects.map((item, index) => `
        <button class="library-item" data-open="${index}" aria-pressed="${item.id === draft.id}">
          <span class="lib-glyph" style="--chip:${safeColor(item.color)}">✦</span>
          <span class="lib-copy"><strong>${esc(item.title)}</strong><small>${esc(item.biome)} · seed ${item.seed}</small></span>
          <span class="lib-arrow">↗</span>
        </button>`).join('')}
    </div>
    <div class="library-actions">
      <button class="btn ghost wide" id="duplicate-project">Duplicate current</button>
      <button class="btn quiet wide" id="delete-project">Delete from library</button>
    </div>
    <div class="field-note library-note">
      <span class="note-glyph">◈</span>
      <p><strong>One folder, every game.</strong> Each project is a validated recipe. Playtest, tune, export an offline site — no backend, no build farm.</p>
    </div>
    <button class="text-btn" id="reset-library">Restore starter library</button>`
}

function renderStudio() {
  const accent = safeColor(draft.color)
  app.innerHTML = `
  <div class="studio-shell" style="--accent:${accent}">
    <div class="ambient" aria-hidden="true"></div>
    <header class="topbar">
      <div class="studio-brand">
        <span class="brand-emblem">✦</span>
        <div><strong>ECLIPSE <em>FOUNDRY</em></strong><small>Roguelite forge · local-first</small></div>
      </div>
      <div class="top-tags"><span class="pill online"><i></i> BROWSER NATIVE</span><span class="pill">NO SERVER</span></div>
    </header>
    <div class="studio">
      <aside class="library">${libraryMarkup()}</aside>
      <main class="workbench">
        <section class="hero">
          <div>
            <div class="eyebrow">GAME FORGE <span>/</span> ${esc(draft.id)}</div>
            <h1>Shape a new <em>ritual.</em></h1>
            <p>Mix primitives, physics and local AI into an isometric roguelite. Enter in one tap; the forge handles every edge case.</p>
          </div>
          <button class="btn primary play" id="play-game"><span>✦</span> Generate game</button>
        </section>
        <div class="validation" role="status"></div>
        <div class="editor-grid">
          <div class="config-column">
            ${identityMarkup()}
            ${tuningMarkup()}
            ${poolsMarkup()}
            <details class="panel guide-details">
              <summary>Field notes · controls, rules &amp; architecture</summary>
              <div class="guide-grid">
                <div><h4>Combat controls</h4><p><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move · hold <kbd>Space</kbd> strike · <kbd>E</kbd> nova · <kbd>Shift</kbd> dash. On touch, drag the left joystick and hold STRIKE while steering.</p></div>
                <div><h4>Enemy attacks</h4><p>Leave red circles before the inner ring meets the edge. Stalkers mark your position, Golems slam nearby ground and Reapers cut across three marks. Sidestep red aiming lines. Gold rings warn of reinforcements.</p></div>
                <div><h4>Ward &amp; Lance</h4><p>Ward blocks one hit while the barrier is visible and takes four seconds to recharge. Lance pierces enemies in a straight line through your nearest target. Bind either effect to a trigger in the boon pool.</p></div>
                <div><h4>Run loop</h4><p>Clear every wave, bind one boon, pick a gate. Physics, hazards and mutations change each room. Repair / Expand altars and Crucible bosses appear along the way. Death keeps Eclipse Shards for permanent upgrades in the Nexus.</p></div>
                <div><h4>Local &amp; private by design</h4><p>Three.js renders on a fixed isometric camera. Geometry validation lives in a Web Worker. The MCP recipe server validates every JSON boundary in memory. If Qwen or WebGPU is absent, the deterministic generator fills the same schemas.</p></div>
              </div>
            </details>
          </div>
          <aside class="release-column">${releaseMarkup()}</aside>
        </div>
        <section class="generate-bar" id="generate-bar">
          <div>
            <div class="eyebrow">STEP 06 <span>/</span> GENERATE</div>
            <h2>Ready to run this build?</h2>
            <p>Every parameter above is baked into a live copy. Press Generate and the game loads below; press any key in the arena when you are ready to begin.</p>
          </div>
          <button class="btn primary play" id="generate-game"><span>✦</span> Generate game</button>
        </section>
        <section class="generated-stage" id="generated-stage" hidden>
          <div class="generated-head">
            <div>
              <div class="eyebrow">GENERATED BUILD <span>/</span> LIVE DEMO</div>
              <h2 class="generated-title"></h2>
              <p class="generated-meta"></p>
            </div>
            <div class="generated-actions">
              <button class="btn" id="regenerate-game">↻ Regenerate</button>
            </div>
          </div>
          <div class="inline-game-host" id="inline-game-host"></div>
        </section>
        <footer class="workbench-foot"><span>ECLIPSE FOUNDRY / v1.0</span><span>Three.js · Web Workers · MCP · WebLLM · localStorage</span></footer>
      </main>
    </div>
    <div class="toast" role="status"></div>
  </div>`
  refreshDerived()
}


function identityMarkup() {
  const accent = safeColor(draft.color)
  return `
    <section class="panel form-panel">
      <div class="panel-head"><span class="step-no">01</span><div><h3>Identity &amp; art direction</h3><p>Name the world and give its emissive heart a colour.</p></div></div>
      <div class="field-grid">
        <label class="field span-2"><span>Game title</span><input data-field="title" value="${esc(draft.title)}" maxlength="60" autocomplete="off"></label>
        <label class="field"><span>Slug / save key</span><input data-field="id" value="${esc(draft.id)}" maxlength="60" pattern="[a-zA-Z0-9_-]+" autocomplete="off"></label>
        <label class="field"><span>Biome</span><input data-field="biome" value="${esc(draft.biome)}" maxlength="50"></label>
        <label class="field"><span>World seed</span><input data-field="seed" data-number type="number" min="1" max="999999" value="${draft.seed}"></label>
        <label class="field color-field"><span>Emissive accent</span><span class="color-wrap"><input data-field="color" type="color" value="${accent}"><code class="color-code">${accent}</code></span></label>
      </div>
      <div class="texture-row">
        <div><span class="field-label">Floor texture asset</span><small>Lightweight SVG swatches, packed with the game.</small></div>
        <div class="texture-options">
          ${(['Obsidian', 'Bronze', 'Ice'] as const).map((texture, index) => `<button class="texture-option" data-texture="${texture}" aria-pressed="${draft.texture === texture}">
            <img src="./assets/textures/${['obsidian', 'bronze', 'ice'][index]}.svg" alt="" width="48" height="48">
            <span>${texture}</span>
          </button>`).join('')}
        </div>
      </div>
    </section>`
}

function tuningMarkup() {
  return `
    <section class="panel form-panel">
      <div class="panel-head"><span class="step-no">02</span><div><h3>Run tuning</h3><p>The engine reads these values live. Pick gameplay and render budgets for this device.</p></div></div>
      <div class="field-grid five">
        <label class="field"><span>Starting life</span><input data-field="health" data-number type="number" min="30" max="500" value="${draft.health}"></label>
        <label class="field"><span>Strike damage</span><input data-field="damage" data-number type="number" min="3" max="100" value="${draft.damage}"></label>
        <label class="field"><span>Move speed</span><input data-field="speed" data-number type="number" min="3" max="12" step="0.5" value="${draft.speed}"></label>
        <label class="field"><span>Foes / wave</span><input data-field="enemies" data-number type="number" min="1" max="8" value="${draft.enemies}"></label>
        <label class="field"><span>Altar every</span><input data-field="altarEvery" data-number type="number" min="2" max="10" value="${draft.altarEvery}"></label>
      </div>
      <div class="field-grid two render-tuning">
        <label class="field"><span>Resolution</span>
          <select data-field="resolution" data-number>
            ${resolutions.map(value => `<option value="${value}" ${draft.resolution === value ? 'selected' : ''}>${value}% · ${resolutionHint[value]}</option>`).join('')}
          </select>
        </label>
        <label class="field"><span>Frame cap</span>
          <select data-field="fps" data-number>
            ${frameRates.map(value => `<option value="${value}" ${draft.fps === value ? 'selected' : ''}>${value === 0 ? 'Unlimited · uncapped' : `${value} fps`}</option>`).join('')}
          </select>
        </label>
      </div>
    </section>`
}

function poolsMarkup() {
  return `
    <section class="panel form-panel">
      <div class="panel-head"><span class="step-no">03</span><div><h3>Combinatorial ingredients</h3><p>Disabled ingredients never appear. Keep at least one in every block.</p></div></div>
      <div class="pools">
        ${poolFields.map(field => `
          <div class="pool-group">
            <div class="pool-head"><div><strong>${field.label}</strong><small>${field.hint}</small></div><span class="pool-count" data-count="${field.key}"></span></div>
            <div class="chip-row">
              ${(catalog[field.key] as readonly string[]).map(value => {
                const checked = (draft[field.key] as string[]).includes(value)
                return `<label class="chip"><input type="checkbox" data-pool="${field.key}" value="${esc(value)}" ${checked ? 'checked' : ''}><span>${esc(value)}</span></label>`
              }).join('')}
            </div>
          </div>`).join('')}
      </div>
    </section>`
}


function releaseMarkup() {
  const accent = safeColor(draft.color)
  return `
    <div class="cover" style="--cover:${accent}">
      <div class="cover-orbit one"></div><div class="cover-orbit two"></div>
      <div class="cover-top"><span>ISOMETRIC ACTION ROGUELITE</span><span>01</span></div>
      <div class="cover-title"><span class="cover-sigil">✦</span><h2 class="pp-title">${esc(draft.title)}</h2><p><span class="pp-biome">${esc(draft.biome)}</span> <i>/</i> Room after room. Nothing wasted.</p></div>
      <div class="cover-stats"><span><b>∞</b> rooms</span><span><b class="pp-combos">0</b> enemy blueprints</span></div>
    </div>

    <section class="panel ai-panel">
      <div class="panel-head compact"><span class="step-no">04</span><div><h3>Local intelligence</h3><p>Optional Qwen. Instant fallback is always on.</p></div></div>
      <label class="field"><span>Runs on this device</span>
        <select data-field="model">
          <option value="Disabled" ${draft.model === 'Disabled' ? 'selected' : ''}>Disabled · deterministic forge only</option>
          <option value="${models[1]}" ${draft.model === models[1] ? 'selected' : ''}>Qwen2.5 0.5B · 4-bit · lighter download</option>
          <option value="${models[2]}" ${draft.model === models[2] ? 'selected' : ''}>Qwen2.5 1.5B · 4-bit · richer prose</option>
        </select>
      </label>
      <ul class="policy-list">
        <li><span>01</span> Room 1 opens instantly. Weights download silently in the background when the game opens via WebLLM into Cache API.</li>
        <li><span>02</span> Needs WebGPU, ≥2 GB reported memory and no Data Saver. Skipped on save-data connections.</li>
        <li><span>03</span> No inference inside the combat loop. At most a 1.6 s lookahead at room entry, interrupted by input, plus a 1.2 s enemy-tactics plan before the room activates.</li>
        <li><span>04</span> Replies pass strict MCP schemas and bounded tactic ranges. Bad syntax or impossible recipes and tactics fall back field by field.</li>
      </ul>
      <p class="mini-note">Weights are large (hundreds of MB) and are not inside the code export. Browser Cache API keeps them per origin; the deterministic forge and rule-based enemy tactics need no weights.</p>
    </section>

    <section class="panel release-panel">
      <div class="panel-head compact"><span class="step-no">05</span><div><h3>Ship it offline</h3><p>Take the recipe or the whole playable build.</p></div></div>
      <div class="recipe-summary">
        <div><span>LIFE <b class="pp-health"></b></span><span>STRIKE <b class="pp-damage"></b></span><span>SPEED <b class="pp-speed"></b></span></div>
        <p class="pp-pools"></p>
      </div>
      <button class="btn primary wide" id="export-zip"><span>↓</span> Export offline game (.zip)</button>
      <div class="button-row"><button class="btn wide" id="save-project">Save project</button><button class="btn wide" id="export-json">Export JSON</button></div>
      <button class="btn quiet wide" id="import-file">Import game JSON</button>
      <input type="file" id="import-input" accept=".json,application/json" hidden>
      <p class="mini-note">Unzip and serve over HTTPS or localhost (any static host works). The export installs as a PWA, keeps runs in browser storage and needs no server. Export requires the production build.</p>
      <div class="meta-card"><span>◈ SAVED ON DEVICE</span><p>Eclipse Shards, permanent upgrades and active runs live in this browser's <code>localStorage</code>. Each game has its own save key derived from the slug.</p></div>
      <button class="text-btn" id="reset-fields">Reset tuning to defaults <span>↺</span></button>
    </section>`
}


let selectedIndex = 0

function safeColor(value: string) { return /^#[0-9a-fA-F]{6}$/.test(value) ? value : '#57ffe3' }

function refreshDerived() {
  const valid = project.valid(draft), accent = safeColor(draft.color)
  const shell = document.querySelector<HTMLElement>('.studio-shell')
  if (shell) shell.style.setProperty('--accent', accent)
  const validation = document.querySelector<HTMLElement>('.validation')
  if (validation) {
    validation.textContent = valid ? '' : 'Recipe needs attention: keep at least one ingredient in every block, use a 1–999999 seed, a valid slug and a six-digit colour.'
    validation.classList.toggle('show', !valid)
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('#play-game, #generate-game, #regenerate-game, #export-zip')) {
    button.disabled = !valid
    button.title = valid ? '' : 'Fix the recipe first'
  }
  const setText = (selector: string, value: string) => {
    const node = document.querySelector<HTMLElement>(selector)
    if (node) node.textContent = value
  }
  setText('.pp-title', draft.title)
  setText('.pp-biome', draft.biome)
  setText('.pp-combos', (draft.bodies.length * draft.elements.length * draft.patterns.length * draft.mutations.length).toLocaleString('en-US'))
  setText('.pp-health', String(draft.health))
  setText('.pp-damage', String(draft.damage))
  setText('.pp-speed', `${draft.speed} u/s`)
  setText('.pp-pools', `${draft.arenas.length} arena plans · ${draft.physics.length} physics fields · ${draft.effects.length} boon effects · ${draft.resolution}% res · ${draft.fps ? `${draft.fps} fps` : 'uncapped'}`)
  setText('.color-code', accent)
  for (const field of poolFields) {
    setText(`[data-count="${field.key}"]`, `${draft[field.key].length} / ${catalog[field.key].length}`)
  }
  for (const texture of document.querySelectorAll<HTMLElement>('[data-texture]')) {
    texture.setAttribute('aria-pressed', String(texture.dataset.texture === draft.texture))
  }
}

function applyEdit(event: Event) {
  const input = event.target
  if (!(input instanceof HTMLInputElement || input instanceof HTMLSelectElement)) return
  if (input.dataset.field) {
    const key = input.dataset.field
    if (input.dataset.number !== undefined || input.type === 'number') (draft as unknown as Record<string, unknown>)[key] = Number(input.value)
    else (draft as unknown as Record<string, unknown>)[key] = input.value
  } else if (input instanceof HTMLInputElement && input.dataset.pool) {
    const key = input.dataset.pool as typeof poolFields[number]['key']
    const list = draft[key] as string[]
    const next = input.checked ? [...list, input.value] : list.filter(entry => entry !== input.value)
    ;(draft as unknown as Record<string, unknown>)[key] = Array.from(new Set(next))
  } else return
  refreshDerived()
}

function uniqueId(base: string) {
  const stem = (base.replace(/[^a-zA-Z0-9_-]/g, '-').replace(/-+/g, '-').slice(0, 46) || 'game')
  let candidate = stem, count = 2
  while (projects.some(item => item.id === candidate)) candidate = `${stem}-${count++}`
  return candidate
}

function persistLibrary() {
  try { localStorage.setItem(STORE, JSON.stringify(projects)); return true }
  catch { toast('Browser storage is blocked. The library only lasts for this session.', true); return false }
}

let studioAbort: AbortController | undefined

function bindStudio() {
  studioAbort?.abort()
  studioAbort = new AbortController()
  const signal = studioAbort.signal
  app.addEventListener('input', applyEdit, {signal})
  app.addEventListener('change', applyEdit, {signal})
  app.addEventListener('click', event => {
    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-open], [data-texture], button')
    if (!target) return
    if (target.dataset.open !== undefined) {
      selectedIndex = Number(target.dataset.open)
      draft = clone(projects[selectedIndex])
      renderStudio(); bindStudio()
      window.scrollTo({top: 0, behavior: 'smooth'})
      return
    }
    if (target.dataset.texture) {
      draft.texture = target.dataset.texture as Project['texture']
      refreshDerived()
      return
    }
    if (target.id === 'play-game' || target.id === 'generate-game' || target.id === 'regenerate-game') startGame()
    else if (target.id === 'save-project') saveCurrent()
    else if (target.id === 'new-project') newProject()
    else if (target.id === 'duplicate-project') duplicateProject()
    else if (target.id === 'delete-project') deleteProject()
    else if (target.id === 'reset-library') void resetLibrary()
    else if (target.id === 'reset-fields') { draft = {...preset(), id: draft.id, title: draft.title}; renderStudio(); bindStudio() }
    else if (target.id === 'export-json') download(new Blob([JSON.stringify(draft, null, 2)], {type: 'application/json'}), `${draft.id}.game.json`)
    else if (target.id === 'import-file') app.querySelector<HTMLInputElement>('#import-input')?.click()
    else if (target.id === 'export-zip') void exportOffline().catch(error => toast(error instanceof Error ? error.message : 'Export failed. Run the production build first.', true))
  }, {signal})
  app.querySelector<HTMLInputElement>('#import-input')?.addEventListener('change', importJson, {signal})
}


function saveCurrent() {
  if (!project.valid(draft)) { toast('This recipe is not valid yet. Check the highlighted fields.', true); return }
  if (projects.some((item, index) => index !== selectedIndex && item.id === draft.id)) {
    toast('That slug is already used by another game. Pick a unique slug.', true)
    return
  }
  projects[selectedIndex] = clone(draft)
  persistLibrary()
  const library = app.querySelector<HTMLElement>('.library')
  if (library) library.innerHTML = libraryMarkup()
  toast('Project saved to this browser.')
}

function newProject() {
  const fresh = preset()
  fresh.id = uniqueId('new-forge')
  fresh.title = 'Untitled Forge'
  fresh.seed = 100 + Math.floor(Math.random() * 899999)
  fresh.model = 'Disabled'
  projects.push(fresh)
  selectedIndex = projects.length - 1
  draft = clone(fresh)
  persistLibrary()
  renderStudio(); bindStudio()
  toast('Fresh recipe ready. Shape it.')
}

function duplicateProject() {
  const copy = clone(draft)
  copy.id = uniqueId(`${draft.id}-echo`)
  copy.title = `${draft.title.slice(0, 54)} II`
  projects.push(copy)
  selectedIndex = projects.length - 1
  draft = clone(copy)
  persistLibrary()
  renderStudio(); bindStudio()
  toast('Duplicated as a new game.')
}

function deleteProject() {
  if (projects.length <= 1) { toast('Keep at least one game in your library.', true); return }
  if (!window.confirm(`Delete “${draft.title}” from this browser? Its local run and upgrades for this slug are kept.`)) return
  projects.splice(selectedIndex, 1)
  selectedIndex = Math.min(selectedIndex, projects.length - 1)
  draft = clone(projects[selectedIndex])
  persistLibrary()
  renderStudio(); bindStudio()
  toast('Removed from your library.')
}

async function resetLibrary() {
  if (!window.confirm('Restore the starter games? This replaces your local library, not exported files.')) return
  try { localStorage.removeItem(STORE) } catch {/* storage blocked */}
  projects = await starterLibrary()
  selectedIndex = 0
  draft = clone(projects[0] ?? preset())
  renderStudio(); bindStudio()
  toast('Starter library restored.')
}

function importJson(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    try {
      const incoming = validProjects(JSON.parse(String(reader.result)))
      if (!incoming.length) { toast('No valid Eclipse Foundry game was found in that file.', true); return }
      let target = selectedIndex
      for (const item of incoming) {
        const at = projects.findIndex(existing => existing.id === item.id)
        if (at >= 0) { projects[at] = clone(item); target = at }
        else { projects.push(clone(item)); target = projects.length - 1 }
      }
      selectedIndex = target
      draft = clone(projects[target])
      persistLibrary()
      renderStudio(); bindStudio()
      toast(`Imported ${incoming.length} game${incoming.length === 1 ? '' : 's'}.`)
    } catch {
      toast('That file is not valid JSON.', true)
    } finally {
      input.value = ''
    }
  }
  reader.onerror = () => toast('Could not read that file.', true)
  reader.readAsText(file)
}

function startGame() {
  if (!project.valid(draft)) { toast('Fix the recipe before entering the Crucible.', true); return }
  const config = clone(draft)
  const section = app.querySelector<HTMLElement>('#generated-stage')
  const host = app.querySelector<HTMLElement>('#inline-game-host')
  if (!section || !host) return
  game?.destroy()
  game = undefined
  document.body.classList.remove('gaming')
  const title = section.querySelector<HTMLElement>('.generated-title')
  const meta = section.querySelector<HTMLElement>('.generated-meta')
  if (title) title.textContent = config.title
  if (meta) meta.textContent = `${config.biome} · seed ${config.seed} · ${config.health} life · ${config.damage} strike · ${config.resolution}% res · ${fpsLabel(config.fps)} · ${config.texture} floor · ${config.model === 'Disabled' ? 'deterministic forge' : config.model}`
  section.hidden = false
  host.innerHTML = ''
  game = new Game(host, config, {onExit: () => stopInlineGame()})
  window.requestAnimationFrame(() => section.scrollIntoView({behavior: 'smooth', block: 'start'}))
}

function stopInlineGame() {
  game?.destroy()
  game = undefined
  const section = app.querySelector<HTMLElement>('#generated-stage')
  if (section) {
    section.hidden = true
    const host = section.querySelector<HTMLElement>('#inline-game-host')
    if (host) host.innerHTML = ''
  }
  app.querySelector<HTMLElement>('#generate-bar')?.scrollIntoView({behavior: 'smooth', block: 'center'})
}



type Pack = {version: number; files: Record<string, string>}

function offlineHtml(html: string, config: Project) {
  const safeJson = JSON.stringify(config).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
  return html
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(config.title)}</title>`)
    .replace('<head>', `<head>\n    <script>window.__FOUNDRY_GAME__=${safeJson};</script>`)
}

function startHere(config: Project) {
  return `ECLIPSE FOUNDRY — ${config.title}
=====================================

This folder is a complete, static, offline-first game. It needs no backend, no database and no accounts.

QUICK START
1. Unzip the whole folder (keep index.html, assets/, sw.js, app.webmanifest together).
2. Serve it from any static host, or locally:
     npx serve .
   or
     python -m http.server 8080
   then open the printed localhost URL.
   Opening index.html directly with file:// is not supported by browsers for module workers and service workers.
3. On first load the service worker caches the app shell. After that, reloads work offline.
   Use your browser's Install / Add to Home Screen action for an app-like offline launch.
   (HTTPS or localhost is required for service workers and WebGPU.)

LOCAL AI (OPTIONAL)
- Model: ${config.model}
- The deterministic forge is always active and needs no downloads.
- If a Qwen model is selected, the game downloads WebLLM runtime + model weights in the background when the game opens, only when WebGPU is available and Data Saver is off. Weights live in the browser Cache API for this origin; they are NOT in this ZIP.
- First Qwen use therefore needs a connection on that origin. Later runs reuse the local browser cache. A new origin/browser downloads them again.
- No inference runs inside the combat loop. A room-entry lookahead is capped at 1.6 seconds and interrupted by player input; before each room activates the model may spend at most 1.2 seconds planning enemy tactics. Invalid or late replies fall back to deterministic recipes and tactics.

SAVES
- Eclipse Shards, permanent upgrades and runs are stored in this browser's localStorage, keyed by the game slug "${config.id}".
- Clearing site data removes those saves. Export a JSON recipe from the studio to keep your tuning.

EDITING
- game.json contains the editable project recipe (also embedded directly in index.html).
- To change tuning, import game.json into Eclipse Foundry (or edit the JSON) and export again.

RENDERING
- Resolution: ${config.resolution}% · Frame cap: ${fpsLabel(config.fps)}.
- Both values live in game.json and are baked into this build. Tune them in Eclipse Foundry before exporting on slower devices.

CONTROLS
- The first room opens behind a title screen: press any key (or tap it) to begin.
- Keyboard: WASD / arrows move, hold Space or J to strike, E or K for nova, Shift or L for dash.
- Touch: drag the MOVE joystick and hold STRIKE; use NOVA and DASH with other fingers.
- Fullscreen: use the fullscreen button in the game's top bar; press Esc to leave fullscreen.

Generated by Eclipse Foundry. Three.js · Web Workers · MCP validation · WebLLM · localStorage.
`
}

async function exportOffline() {
  if (!project.valid(draft)) throw new Error('Fix the recipe before exporting.')
  let response: Response
  try { response = await fetch('./foundry.pack.json', {cache: 'no-store'}) }
  catch { throw new Error('Offline pack not found. Run npm run build and open the built app (or preview).') }
  if (!response.ok) throw new Error('Offline pack not found. Run npm run build first, then export from the production build.')
  const pack = await response.json() as Pack
  if (!pack?.files?.['index.html']) throw new Error('Offline pack is incomplete. Rebuild the studio.')
  const config = clone(draft)
  const entries: Record<string, Uint8Array> = {}
  for (const [path, source] of Object.entries(pack.files)) {
    if (path === 'foundry.pack.json' || path === 'START-HERE.txt') continue
    let content = source
    if (path === 'index.html') content = offlineHtml(source, config)
    else if (path === 'game.json') content = JSON.stringify([config], null, 2)
    else if (path === 'app.webmanifest') {
      try {
        const manifest = JSON.parse(source) as Record<string, unknown>
        manifest.name = config.title
        manifest.short_name = config.title.slice(0, 24)
        manifest.description = `${config.biome} — an offline 3D roguelite forged in Eclipse Foundry`
        content = JSON.stringify(manifest, null, 2)
      } catch {/* Keep the original manifest if it cannot be parsed. */}
    }
    entries[path] = strToU8(content)
  }
  entries['START-HERE.txt'] = strToU8(startHere(config))
  const zipped = zipSync(entries, {level: 6})
  download(new Blob([zipped as unknown as BlobPart], {type: 'application/zip'}), `${config.id}-offline.zip`)
  toast('Offline game exported. Unzip it and serve over localhost or HTTPS.')
}

boot().catch(error => {
  app.innerHTML = `<div class="fatal"><span>✦</span><h1>The forge failed to open.</h1><p>${esc(error instanceof Error ? error.message : String(error))}</p><p>Try a modern browser with module workers enabled, then reload.</p></div>`
})
