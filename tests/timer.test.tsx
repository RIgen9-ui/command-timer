import { expect, mock, test } from 'claude-code/testing'

const BAND = {
  plugin: 'turn-timer',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20 },
} as const

test('times a prompt live, then records it in history', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('turn.complete', () => ({ text: '' }))

  await $.prompt.submit({ text: 'fix the login bug please' } as never)
  await clock.advance(65_000)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface } as never)
    expect((await ui.find({ type: 'Text', text: /1:05/ }))?.text).toContain('1:05')
    expect((await ui.find({ type: 'Text', text: /running/ }))?.text).toContain('fix the login bug')
    await ui.unmount()
  }

  await $.turn.complete({
    reason: 'answer', answer: 'ok', durationMs: 65_000, isAborted: false, turnId: 't1',
  } as never)
  await clock.advance(10_000)

  await $.prompt.submit({ text: 'second' } as never)
  await clock.advance(3_000)
  await $.turn.complete({
    reason: 'aborted', answer: '', durationMs: 3_000, isAborted: true, turnId: 't2',
  } as never)

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
  expect((await ui.find({ type: 'Text', text: /last/ }))?.text).toContain('0:03')
  expect((await ui.find({ type: 'Text', text: /fix the login/ }))?.text).toContain('1:05')
  await ui.unmount()
})

test('/timer off hides the band; a long turn notifies', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  mock.store(on)
  const notes: string[] = []
  on('ui.notify', (_, e) => {
    notes.push(String((e as { text: string }).text))
    return { value: { isSent: true, channel: 'test' } } as never
  })
  on('command.register', () => ({ value: { command: 'timer' } }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('turn.complete', () => ({ text: '' }))
  on('command.run', () => ({ text: '' }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true } as never)
  await $.prompt.submit({ text: 'long job' } as never)
  await clock.advance(12_000)
  await $.turn.complete({
    reason: 'answer', answer: 'ok', durationMs: 12_000, isAborted: false, turnId: 't1',
  } as never)
  expect(notes.length).toBe(1)
  expect(notes[0]).toContain('0:12')

  const shown = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
  expect((await shown.find({ type: 'Text', text: /last/ }))?.text).toContain('long job')
  await shown.unmount()

  const res = await $.command.run({ command: 'timer', args: 'off' } as never)
  expect(res.text).toContain('hidden')
  const hidden = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
  expect(await hidden.find({ type: 'Text', text: /last/ })).toBeUndefined()
  await hidden.unmount()
})
