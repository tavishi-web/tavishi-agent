import { describe, expect, it } from 'vitest'

import { commandLineIsTavishiRuntime } from './tavishi-process'

// HX003: process identity comes from a whole argv TOKEN, never an argv substring.
describe('commandLineIsTavishiRuntime (HX003 token matching)', () => {
  it('matches a real Tavishi gateway command line', () => {
    expect(commandLineIsTavishiRuntime('tavishi\0gateway\0run')).toBe(true)
    expect(commandLineIsTavishiRuntime('tavishi gateway run')).toBe(true)
    expect(commandLineIsTavishiRuntime('tavishi --profile work gateway run')).toBe(true)
  })

  it('matches a Tavishi launched by an interpreter (basename of a path token)', () => {
    expect(commandLineIsTavishiRuntime('/venv/bin/python\0/venv/bin/tavishi\0gateway\0run')).toBe(true)
    expect(commandLineIsTavishiRuntime('C:\\Tavishi\\tavishi.exe gateway run')).toBe(true)
  })

  // The bug this replaces: a bare `.includes('tavishi')` matched any of these.
  it('does NOT match an unrelated process whose path merely contains "tavishi"', () => {
    expect(commandLineIsTavishiRuntime('vim /home/user/tavishi-notes.txt')).toBe(false)
    expect(commandLineIsTavishiRuntime('/opt/tavishibrew/bin/tool --run')).toBe(false)
    expect(commandLineIsTavishiRuntime('node /srv/tavishi-dashboard/server.js')).toBe(false)
    expect(commandLineIsTavishiRuntime('cat ~/.tavishi/config.yaml')).toBe(false)
  })

  // G2 (#150283): the real unmanaged-gateway launch is `python -m tavishi_cli.main … gateway
  // run`, which the executable-basename-only matcher REJECTED — so findRunningGatewayProfiles
  // missed a live gateway at first launch / profile repair. Mirror the canonical Python matcher
  // (gateway.status.looks_like_gateway_command_line): recognize the module entry point, by argv
  // TOKENS not a substring, carrying the gateway subcommand.
  it('matches a module-launched gateway (python -m tavishi_cli.main … gateway run)', () => {
    expect(commandLineIsTavishiRuntime('python\0-m\0tavishi_cli.main\0-p\0x\0gateway\0run')).toBe(true)
    expect(commandLineIsTavishiRuntime('python -m tavishi_cli.main -p x gateway run')).toBe(true)
    expect(commandLineIsTavishiRuntime('/venv/bin/python /venv/lib/tavishi_cli/main.py gateway run')).toBe(true)
    expect(commandLineIsTavishiRuntime('python -m tavishi_cli.main --profile work gateway run')).toBe(true)
  })

  it('does NOT match a module entry without the gateway subcommand, nor an unrelated tavishi-tool path', () => {
    // A tavishi_cli.main invocation that is not a gateway (e.g. `chat`) is not a running gateway.
    expect(commandLineIsTavishiRuntime('python -m tavishi_cli.main chat')).toBe(false)
    // HX003: no substring; an unrelated tool whose path contains "tavishi" is never a runtime.
    expect(commandLineIsTavishiRuntime('/opt/tavishi-tool/foo gateway run')).toBe(false)
    // `-p gateway` is a profile value, not a subcommand.
    expect(commandLineIsTavishiRuntime('python -m tavishi_cli.main -p gateway chat')).toBe(false)
  })
})
