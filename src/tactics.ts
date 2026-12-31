import type {Stage} from './factory.ts'

export const stances = ['Aggressive', 'Flanker', 'Kiter', 'Guardian', 'Swarm', 'Trickster'] as const
export const focuses = ['Hero', 'Flank', 'Spread', 'Ambush'] as const
export type Stance = typeof stances[number]
export type Focus = typeof focuses[number]

export type Tactics = {
  stance: Stance
  focus: Focus
  aggression: number
  cadence: number
  evasion: number
  prediction: number
  spacing: number
  retreat: number
}

export type TacticsSource = 'local-model' | 'deterministic'
export type TacticsPlan = {tactics: Tactics; source: TacticsSource; summary: string}

const profiles: Record<Stance, Omit<Tactics, 'stance' | 'focus'>> = {
  Aggressive: {aggression: 1.08, cadence: .95, evasion: .28, prediction: .24, spacing: .95, retreat: .08},
  Flanker: {aggression: 1, cadence: 1, evasion: .48, prediction: .3, spacing: 1.05, retreat: .2},
  Kiter: {aggression: .93, cadence: .95, evasion: .52, prediction: .36, spacing: 1.25, retreat: .58},
  Guardian: {aggression: .9, cadence: 1.02, evasion: .25, prediction: .24, spacing: 1.15, retreat: .22},
  Swarm: {aggression: 1.05, cadence: .98, evasion: .34, prediction: .22, spacing: .88, retreat: .06},
  Trickster: {aggression: .98, cadence: .93, evasion: .8, prediction: .32, spacing: 1.08, retreat: .32},
}

export const tacticsSummary = (tactics: Tactics) => `${tactics.stance} · ${tactics.focus}`

function numberIn(value: unknown, min: number, max: number): number | undefined {
  const number = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : undefined
}

function optionIn<T extends string>(value: unknown, options: readonly T[]): T | undefined {
  if (typeof value !== 'string') return undefined
  const normalized = value.trim().toLowerCase()
  return options.find(option => option.toLowerCase() === normalized)
}

/** Deterministic tactics used when the local model is unavailable or still loading. */
export function fallbackTactics(stage: Stage): Tactics {
  const patterns = stage.room.waves.flat().map(enemy => enemy.pattern)
  const has = (...values: string[]) => values.some(value => patterns.includes(value as typeof patterns[number]))
  const stance: Stance = stage.door === 'Boss' ? 'Guardian'
    : has('Sniper', 'Orbit', 'Wall') ? 'Kiter'
    : has('Chaos', 'Blink') ? 'Trickster'
    : has('Pack', 'Charge', 'Leap') ? 'Aggressive'
    : has('Shield') ? 'Guardian'
    : 'Flanker'
  const focus: Focus = has('Pack') ? 'Spread'
    : has('Blink', 'Chaos', 'Leap') ? 'Ambush'
    : has('Orbit', 'Wall', 'Sniper') ? 'Flank'
    : 'Hero'
  return {stance, focus, ...profiles[stance]}
}

/** Accepts one model JSON object field by field; malformed or empty replies stay deterministic. */
export function settleTactics(raw: string, fallback: Tactics): TacticsPlan {
  let parsed: unknown = null
  const start = raw.indexOf('{'), end = raw.lastIndexOf('}')
  if (start >= 0 && end > start) {
    try { parsed = JSON.parse(raw.slice(start, end + 1)) } catch {/* malformed JSON */}
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {tactics: fallback, source: 'deterministic', summary: tacticsSummary(fallback)}
  }
  const record = parsed as Record<string, unknown>
  const stance = optionIn(record.stance, stances)
  const focus = optionIn(record.focus, focuses)
  const aggression = numberIn(record.aggression, .8, 1.25)
  const cadence = numberIn(record.cadence, .8, 1.2)
  const evasion = numberIn(record.evasion, 0, 1)
  const prediction = numberIn(record.prediction, 0, 1)
  const spacing = numberIn(record.spacing, .8, 1.5)
  const retreat = numberIn(record.retreat, 0, 1)
  const accepted = [stance, focus, aggression, cadence, evasion, prediction, spacing, retreat].filter(value => value !== undefined).length
  if (!accepted) return {tactics: fallback, source: 'deterministic', summary: tacticsSummary(fallback)}
  const tactics: Tactics = {
    stance: stance ?? fallback.stance,
    focus: focus ?? fallback.focus,
    aggression: aggression ?? fallback.aggression,
    cadence: cadence ?? fallback.cadence,
    evasion: evasion ?? fallback.evasion,
    prediction: prediction ?? fallback.prediction,
    spacing: spacing ?? fallback.spacing,
    retreat: retreat ?? fallback.retreat,
  }
  return {tactics, source: 'local-model', summary: tacticsSummary(tactics)}
}
