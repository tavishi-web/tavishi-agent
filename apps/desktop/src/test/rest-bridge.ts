import { vi } from 'vitest'

import type { TavishiApiRequest } from '@/global'

/** Install a fake `window.tavishiDesktop.api`, the preload bridge every REST helper sends through. */
export function installRestBridge(answer: (request: TavishiApiRequest) => object) {
  const api = vi.fn(async (request: TavishiApiRequest) => answer(request))

  Object.defineProperty(window, 'tavishiDesktop', { configurable: true, value: { api }, writable: true })

  return api
}
