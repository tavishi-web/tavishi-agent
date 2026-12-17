import { describe, expect, it } from 'vitest'

import {
  normalizeTavishiOpenString,
  pathFromTavishiDeepLink,
  pathFromOpenDeepLink,
  resolveTavishiOpenPath
} from './tavishi-open-target'

describe('normalizeTavishiOpenString', () => {
  it('accepts hash-router paths and strips a leading hash', () => {
    expect(normalizeTavishiOpenString('/index-network/intent/1')).toBe('/index-network/intent/1')
    expect(normalizeTavishiOpenString('#/index-network/intent/1')).toBe('/index-network/intent/1')
  })

  it('maps plugin-scoped tavishi:// deep links to the same path', () => {
    expect(normalizeTavishiOpenString('tavishi://index-network/intent/1')).toBe('/index-network/intent/1')
    expect(normalizeTavishiOpenString('tavishi://index-network/intent/1?focus=true')).toBe(
      '/index-network/intent/1?focus=true'
    )
  })

  it('maps tavishi://open/… deep links by stripping the open host', () => {
    expect(normalizeTavishiOpenString('tavishi://open/index-network/intent/1')).toBe('/index-network/intent/1')
    expect(normalizeTavishiOpenString('tavishi://open/settings/plugins')).toBe('/settings/plugins')
  })

  it('rejects reserved tavishi kinds and unsafe paths', () => {
    expect(normalizeTavishiOpenString('tavishi://blueprint/morning-brief')).toBeNull()
    expect(normalizeTavishiOpenString('tavishi://plugin/install')).toBeNull()
    expect(normalizeTavishiOpenString('https://example.com/x')).toBeNull()
    expect(normalizeTavishiOpenString('/../etc/passwd')).toBeNull()
    expect(normalizeTavishiOpenString('index-network')).toBeNull()
  })
})

describe('resolveTavishiOpenPath', () => {
  it('merges structured path + params', () => {
    expect(resolveTavishiOpenPath({ path: '/index-network/intent/1', params: { focus: 'true' } })).toBe(
      '/index-network/intent/1?focus=true'
    )
  })

  it('resolves href the same as a bare string', () => {
    expect(resolveTavishiOpenPath({ href: 'tavishi://index-network/intent/1' })).toBe('/index-network/intent/1')
  })
})

describe('pathFromTavishiDeepLink', () => {
  it('builds the navigate path from a plugin-scoped deep-link payload', () => {
    expect(pathFromTavishiDeepLink('index-network', 'intent/1')).toBe('/index-network/intent/1')
  })

  it('builds the navigate path from tavishi://open/… payloads', () => {
    expect(pathFromOpenDeepLink('index-network/intent/1')).toBe('/index-network/intent/1')
    expect(pathFromTavishiDeepLink('open', 'agent/42')).toBe('/agent/42')
  })

  it('ignores reserved kinds', () => {
    expect(pathFromTavishiDeepLink('blueprint', 'morning-brief')).toBeNull()
    expect(pathFromTavishiDeepLink('plugin', 'install')).toBeNull()
  })
})
