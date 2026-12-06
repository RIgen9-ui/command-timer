export type Running = { label: string; startedAt: number }
export type Entry = {
  label: string
  ms: number
  outcome: 'done' | 'interrupted' | 'error'
}

declare module 'claude-code' {
  interface PluginState {
    'turn-timer': {
      running: Running | null
      now: number
      history: Entry[]
      isExpanded: boolean
      isShown: boolean
    }
  }
}
