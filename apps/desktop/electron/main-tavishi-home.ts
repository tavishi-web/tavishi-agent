// The Tavishi home the desktop main process runs against, resolved once at boot.
// Resolving it here also registers it with the file-preview read guard, so the
// home's (and every profile's) credential stores are refused before any IPC
// read can be served.

import { resolveDesktopTavishiHome } from './data-paths'
import { directoryExists } from './fs-probes'
import { setSensitiveTavishiHome } from './hardening'
import { readWindowsUserEnvVar } from './windows-user-env'

export function resolveMainTavishiHome(home: string): string {
  const tavishiHome = resolveDesktopTavishiHome({
    home,
    directoryExists,
    readWindowsHome: (): string | null => readWindowsUserEnvVar('TAVISHI_HOME')
  })

  setSensitiveTavishiHome(tavishiHome)

  return tavishiHome
}
