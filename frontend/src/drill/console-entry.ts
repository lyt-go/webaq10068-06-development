import type { DrillMountOptions } from './types'

// 演练控制台只在用户点击「本机演练」后才下载，不进入 Worker 页首屏预算。
let mounted: { unmount: () => void } | null = null

export async function mountDrillConsole(host: HTMLElement, options: DrillMountOptions): Promise<void> {
  unmountDrillConsole()
  const { createConsole } = await import('./console')
  mounted = createConsole(host, options)
}

export function unmountDrillConsole(): void {
  mounted?.unmount()
  mounted = null
}
