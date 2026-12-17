import { describe, expect, it } from 'vitest'

import { isTavishiCloudUrl } from './tavishi-cloud'

describe('isTavishiCloudUrl', () => {
  it('recognises production and staging agent hosts, nothing else', () => {
    expect(isTavishiCloudUrl('https://ares-3009.agents.nousresearch.com')).toBe(true)
    expect(isTavishiCloudUrl('https://ares--app.agents.staging-nousresearch.com/')).toBe(true)
    expect(isTavishiCloudUrl('https://agents.nousresearch.com.evil.example')).toBe(false)
    expect(isTavishiCloudUrl('https://my-box.tailnet.ts.net')).toBe(false)
    expect(isTavishiCloudUrl('not a url')).toBe(false)
    expect(isTavishiCloudUrl(undefined)).toBe(false)
  })
})
