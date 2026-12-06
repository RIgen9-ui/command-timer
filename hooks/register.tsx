import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Entry, Running } from '../types'

const running = atom({ plugin: 'turn-timer', key: 'running' } as const, null as Running | null)
const now = atom({ plugin: 'turn-timer', key: 'now' } as const, 0)
const history = atom({ plugin: 'turn-timer', key: 'history' } as const, [] as Entry[])
const isExpanded = atom({ plugin: 'turn-timer', key: 'isExpanded' } as const, true)
const isShown = atom({ plugin: 'turn-timer', key: 'isShown' } as const, true)

const MAX_HISTORY = 5
const LABEL_LEN = 40
/** Turns shorter than this finish without a notification. */
const NOTIFY_AFTER_MS = 10_000

// Global preferences, kept across sessions in $.store.
const PREF_SHOWN = 'shown'
const PREF_NOTIFY = 'notify'

/** 0:07, 1:03, 1:02:09 */
function fmt(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

function label(text: string): string {
  const one = text.replace(/\s+/g, ' ').trim()
  if (one === '') return '(continuation)'
  return one.length > LABEL_LEN ? `${one.slice(0, LABEL_LEN - 1)}…` : one
}

function mark(o: Entry['outcome']): string {
  return o === 'done' ? '✓' : o === 'interrupted' ? '⏹' : '✗'
}

function word(o: Entry['outcome']): string {
  return o === 'done' ? 'Claude finished' : o === 'interrupted' ? 'Turn interrupted' : 'Turn ended with an error'
}

let tick: { cancel: () => void } | null = null

function stopTick(): void {
  tick?.cancel()
  tick = null
}

async function startTimer($: EngineInterface, text: string): Promise<void> {
  const startedAt = await $.clock.now()
  await update($, running, () => ({ label: label(text), startedAt }))
  await update($, now, () => startedAt)
  stopTick()
  tick = $.clock.every(1000, async () => {
    const t = await $.clock.now()
    await update($, now, () => t)
  })
}

async function stopTimer($: EngineInterface, outcome: Entry['outcome']): Promise<void> {
  const r = await read($, running)
  stopTick()
  if (r === null) return
  const end = await $.clock.now()
  const entry: Entry = { label: r.label, ms: end - r.startedAt, outcome }
  await update($, history, prev => [entry, ...prev].slice(0, MAX_HISTORY))
  await update($, running, () => null)

  const notifyOn = (await $.store.get(PREF_NOTIFY)) !== false
  if (notifyOn && entry.ms >= NOTIFY_AFTER_MS) {
    await $.ui.notify(`${fmt(entry.ms)} · ${entry.label}`, { title: `${mark(outcome)} ${word(outcome)}` })
  }
}

async function setShown($: EngineInterface, value: boolean): Promise<void> {
  await $.store.set(PREF_SHOWN, value)
  await update($, isShown, () => value)
}

const HELP = [
  '/timer            show or hide the timer band',
  '/timer on | off   show or hide the band (remembered in every session)',
  '/timer notify     turn finish notifications on or off',
  '/timer clear      clear this session\'s history',
].join('\n')

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const shown = (await $.store.get(PREF_SHOWN)) !== false
    await update($, isShown, () => shown).catch(() => undefined)
    await $.command.register({
      name: 'timer',
      description: 'Turn timer: show/hide the band, toggle notifications, clear history',
      argumentHint: 'on | off | notify | clear | help',
    })
    return next(e)
  })

  on('command.run', { command: 'timer' }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()
    if (arg === '' || arg === 'on' || arg === 'off') {
      const value = arg === '' ? !(await read($, isShown)) : arg === 'on'
      await setShown($, value)
      return { text: value ? 'Timer band shown (in every session).' : 'Timer band hidden (in every session). /timer on brings it back.' }
    }
    if (arg === 'notify') {
      const value = (await $.store.get(PREF_NOTIFY)) === false
      await $.store.set(PREF_NOTIFY, value)
      return { text: value ? `Notifications on for turns over ${NOTIFY_AFTER_MS / 1000}s.` : 'Notifications off.' }
    }
    if (arg === 'clear') {
      await update($, history, () => [])
      return { text: 'Timer history cleared.' }
    }
    return { text: HELP }
  })

  on('prompt.submit', async ($, e, next) => {
    // Never let the timer hold up a prompt; slash commands are not timed.
    if (e.command === undefined) await startTimer($, e.text).catch(() => undefined)
    return next(e)
  })

  // A main-loop turn that began without a typed prompt (a queued or background wake).
  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined && (await read($, running)) === null) {
      await startTimer($, e.text).catch(() => undefined)
    }
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      const outcome = e.isAborted ? 'interrupted' : e.reason === 'error' ? 'error' : 'done'
      await stopTimer($, outcome).catch(() => undefined)
    }
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || !(await read($, isShown))) return next(e)

    const r = await read($, running)
    const hist = await read($, history)
    const last = hist[0]
    if (r === null && last === undefined) return next(e)

    const t = await read($, now)
    const expanded = await read($, isExpanded)
    const { Box, Button, Text } = $.ui.resolve(e)

    // While running every entry is "past"; once stopped the newest is the headline.
    const past = r === null ? hist.slice(1) : hist

    const headline =
      r !== null ? (
        <Text>
          <Text color="yellow" bold>⏱ {fmt(t - r.startedAt)}</Text>
          <Text dimColor> running · {r.label} </Text>
        </Text>
      ) : last !== undefined ? (
        <Text>
          <Text color="green" bold>⏱ {fmt(last.ms)}</Text>
          <Text dimColor> {mark(last.outcome)} last · {last.label} </Text>
        </Text>
      ) : null

    return (
      <Box flexDirection="column">
        <Box>
          {headline}
          {past.length > 0 ? (
            <Button
              key="toggle"
              label={expanded ? 'Hide history' : `History (${past.length})`}
              onPress={() => update($, isExpanded, v => !v)}
            />
          ) : null}
          <Button key="hide" label="Hide timer" onPress={() => setShown($, false)} />
        </Box>
        {expanded
          ? past.map(p => (
              <Text dimColor>
                {'   '}
                {fmt(p.ms).padStart(7)} {mark(p.outcome)} {p.label}
              </Text>
            ))
          : null}
      </Box>
    )
  })
}
