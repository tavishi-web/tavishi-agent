/**
 * @tavishi belongs to the default bot only while its source has no real
 * (pre-reservation) `tavishi` profile. With one, the roster shows exactly one
 * @tavishi — the real profile — and the default answers to @default, so a
 * typed @tavishi reaches the same profile the backend's message_agent does.
 */

import { describe, expect, it, vi } from 'vitest'

import { botHandle, botMentionTag, claimDefaultHandles, mergeMultiSourceRoster, resolveRosterMentions } from './data'
import { previewKind } from './row-helpers'
import type { RosterRow } from './types'

vi.mock('@tavishi/plugin-sdk', async () => {
  const { atom } = await import('nanostores')

  return { atom, host: {}, queryClient: undefined, useQuery: vi.fn(), useValue: vi.fn() }
})

vi.mock('./shared', () => ({ getPluginCtx: () => null, ID: 'tavishi-bots' }))

function roster(names: string[]): RosterRow[] {
  const local = { profiles: names.map(name => ({ name })) }

  // What Electron's buildAgentRoster reports for a single local source: bare-name handles.
  const union = {
    agents: names.map(profile => ({
      connectionId: 'local',
      connectionKind: 'local' as const,
      connectionLabel: 'This device',
      handle: profile,
      profile,
      targetProfile: profile
    })),
    primaryConnectionId: 'local'
  }

  return mergeMultiSourceRoster(local, union, 'local').profiles as RosterRow[]
}

describe('the @tavishi handle', () => {
  it.each([
    [['default', 'researcher'], 'default'],
    [['default', 'tavishi', 'researcher'], 'tavishi']
  ])('roster %j shows one @tavishi and a typed @tavishi reaches %s', (names, owner) => {
    const rows = roster(names)
    const handles = rows.map(row => botHandle(row.name, row))

    expect(handles.filter(handle => handle === 'tavishi')).toHaveLength(1)
    expect(rows.map(row => botMentionTag(row)).filter(tag => tag === 'tavishi')).toHaveLength(1)
    expect(resolveRosterMentions('@tavishi ping', rows, { name: 'researcher' }).map(row => row.name)).toEqual([owner])
  })

  it('names the default @default once a real tavishi profile holds the handle', () => {
    const rows = roster(['default', 'tavishi', 'researcher'])
    const byName = Object.fromEntries(rows.map(row => [row.name, botHandle(row.name, row)]))

    expect(byName).toEqual({ default: 'default', tavishi: 'tavishi', researcher: 'researcher' })
    expect(resolveRosterMentions('@default ping', rows, { name: 'researcher' }).map(row => row.name)).toEqual(['default'])
  })

  it('keeps each source separate: a remote tavishi profile does not rename the local default', () => {
    const rows = claimDefaultHandles<Partial<RosterRow>>([
      { connectionId: 'local', name: 'default' },
      { connectionId: 'mini', name: 'default' },
      { connectionId: 'mini', name: 'tavishi' }
    ])

    expect(rows.map(row => botHandle(String(row.name), row))).toEqual(['tavishi', 'default', 'tavishi'])
  })

  it("never lets a source's stale 'tavishi' handle on its default answer @tavishi", () => {
    // An older backend labels its default @tavishi even beside a real tavishi profile.
    const rows = claimDefaultHandles<RosterRow>([
      { connectionId: 'mini', handle: 'tavishi', name: 'default', remoteSource: true },
      { connectionId: 'mini', handle: 'tavishi', name: 'tavishi', remoteSource: true },
      { connectionId: 'local', name: 'researcher' }
    ])

    expect(resolveRosterMentions('@tavishi ping', rows, { name: 'researcher' }).map(row => row.name)).toEqual(['tavishi'])
  })

  it('names a DM sender in a row preview by its roster handle', () => {
    const rows = claimDefaultHandles<RosterRow>(
      ['default', 'tavishi', 'researcher'].map(name => ({ connectionId: 'local', name }))
    )

    const sender = (name: string, list: RosterRow[]) =>
      previewKind(`Message from 🤖 ${name} (@x): hi`, list, 'local').fromBot

    expect([sender('default', rows), sender('tavishi', rows)]).toEqual(['default', 'tavishi'])
    // No real tavishi profile: the default is still @tavishi (#89484).
    expect(sender('default', claimDefaultHandles<RosterRow>([{ connectionId: 'local', name: 'default' }]))).toBe(
      'tavishi'
    )
  })
})
