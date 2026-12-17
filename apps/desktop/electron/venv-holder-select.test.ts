import assert from 'node:assert/strict'

import { test } from 'vitest'

import { hasWindowsPathPrefix, isExternalVenvHolder, isTavishiOwnedVenvDaemon } from './venv-holder-select'

const SCRIPTS = 'C:\\Tavishi\\venv\\Scripts'

test('matches the hindsight daemon shim (exe under venv Scripts + hindsight cmdline)', () => {
  assert.equal(
    isTavishiOwnedVenvDaemon(
      'C:\\Tavishi\\venv\\Scripts\\pythonw.exe',
      'C:\\Tavishi\\venv\\Scripts\\pythonw.exe -m hindsight_api.main --daemon --idle-timeout 300 --port 9177',
      SCRIPTS
    ),
    true
  )
})

test('Windows path prefix match is ordinal case-insensitive', () => {
  assert.equal(
    isTavishiOwnedVenvDaemon(
      'c:\\tavishi\\venv\\scripts\\python.exe',
      'python.exe -m hindsight_api.main --daemon',
      'C:\\Tavishi\\venv\\Scripts'
    ),
    true
  )
})

test('excludes external venv holders that are not the hindsight daemon', () => {
  // a user terminal running the tavishi CLI from the venv — must NOT be killed
  assert.equal(isTavishiOwnedVenvDaemon('C:\\Tavishi\\venv\\Scripts\\tavishi.exe', 'tavishi chat -q "hi"', SCRIPTS), false)
  // an unrelated python script using the venv interpreter
  assert.equal(
    isTavishiOwnedVenvDaemon('C:\\Tavishi\\venv\\Scripts\\python.exe', 'python C:\\tools\\import.py', SCRIPTS),
    false
  )
})

test('excludes exes outside the venv even when the cmdline mentions hindsight', () => {
  assert.equal(
    isTavishiOwnedVenvDaemon('C:\\Other\\pythonw.exe', 'pythonw -m hindsight_api.main --daemon', SCRIPTS),
    false
  )
})

test('prefix boundary: sibling dirs (ScriptsX) do not match', () => {
  assert.equal(hasWindowsPathPrefix('C:\\Tavishi\\venv\\ScriptsX\\python.exe', SCRIPTS), false)
  assert.equal(hasWindowsPathPrefix('C:\\Tavishi\\venv\\Scripts\\python.exe', SCRIPTS), true)
})

test('null/undefined fields never match', () => {
  assert.equal(isTavishiOwnedVenvDaemon(null, 'x', SCRIPTS), false)
  assert.equal(isTavishiOwnedVenvDaemon('C:\\Tavishi\\venv\\Scripts\\pythonw.exe', null, SCRIPTS), false)
  assert.equal(isTavishiOwnedVenvDaemon(undefined, undefined, SCRIPTS), false)
})

// --- isExternalVenvHolder (#62311) ------------------------------------------

test('matches the autostart gateway shim (tavishi.exe under venv Scripts)', () => {
  assert.equal(
    isExternalVenvHolder(
      'C:\\Tavishi\\venv\\Scripts\\tavishi.exe',
      '"C:\\Tavishi\\venv\\Scripts\\tavishi.exe" gateway run --external-supervisor',
      SCRIPTS
    ),
    true
  )
})

test('matches the dashboard scheduled task (python -m tavishi_cli / -m tavishi)', () => {
  assert.equal(
    isExternalVenvHolder(
      'C:\\Tavishi\\venv\\Scripts\\python.exe',
      '"C:\\Tavishi\\venv\\Scripts\\python.exe" -m tavishi_cli.main dashboard',
      SCRIPTS
    ),
    true
  )
  assert.equal(
    isExternalVenvHolder('C:\\Tavishi\\venv\\Scripts\\pythonw.exe', 'pythonw.exe -m tavishi serve', SCRIPTS),
    true
  )
})

test('never matches an unrelated process that merely borrows the venv interpreter', () => {
  // a user's own script running on the venv python — NOT Tavishi, must NOT be killed
  assert.equal(
    isExternalVenvHolder('C:\\Tavishi\\venv\\Scripts\\python.exe', 'python C:\\tools\\import.py', SCRIPTS),
    false
  )
  // hindsight daemon is selected by isTavishiOwnedVenvDaemon, not here
  assert.equal(
    isExternalVenvHolder('C:\\Tavishi\\venv\\Scripts\\pythonw.exe', 'pythonw -m hindsight_api.main --daemon', SCRIPTS),
    false
  )
})

test('never matches a process outside the venv, even with tavishi in the cmdline', () => {
  // an editor / shell whose command line mentions the install root (#62445 regression guard)
  assert.equal(
    isExternalVenvHolder('C:\\Windows\\System32\\cmd.exe', 'cmd /c cd C:\\Tavishi\\venv\\Scripts && dir', SCRIPTS),
    false
  )
  assert.equal(isExternalVenvHolder('C:\\Other\\tavishi.exe', 'tavishi gateway run', SCRIPTS), false)
})

test('sibling-dir and boundary safety for the external selector', () => {
  assert.equal(isExternalVenvHolder('C:\\Tavishi\\venv\\ScriptsX\\tavishi.exe', 'tavishi gateway run', SCRIPTS), false)
  assert.equal(isExternalVenvHolder(null, 'tavishi gateway run', SCRIPTS), false)
  assert.equal(isExternalVenvHolder('C:\\Tavishi\\venv\\Scripts\\tavishi.exe', null, SCRIPTS), false)
})
