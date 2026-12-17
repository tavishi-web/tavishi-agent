import { contextBridge, ipcRenderer, webFrame, webUtils } from 'electron'

import { unwrapCloudSignInIpc } from '../../shared/src/cloud-signin-ipc'

import type { DesktopDefaultProfileChange, DesktopProfileRoute } from './desktop-profile'
import type { GatewayServiceBridge, GatewayServiceStatus } from './gateway-service-types'
import type { HudModifierApi, HudModifierStatus } from './hud-modifier-types'
import { customWindowControlsEnabled } from './window-controls'

// Which translucency the OS can back. Asked synchronously because the renderer
// needs it before its first paint, and answered by main because deciding it
// needs `os.release()` — a sandboxed preload may only require electron, events,
// timers and url, so importing node:os here throws before contextBridge runs
// and takes the ENTIRE bridge down with it (window.tavishiDesktop undefined =>
// "Desktop IPC bridge is unavailable"). No reply means no glass, which degrades
// to an ordinary opaque window rather than a page thinned over nothing.
const translucencySupport = ipcRenderer.sendSync('tavishi:translucency:support')
const hudWindowing = ipcRenderer.sendSync('tavishi:hud:windowing')
const hudNativeDrag = hudWindowing?.nativeDrag === true

const launchFlags: { localModels?: boolean; assumeFreshInstall?: boolean; launchId?: string } | undefined =
  ipcRenderer.sendSync('tavishi:feature-flags')

// Local, sanitized skin payload for the first renderer theme paint. This does
// not wait on `gateway.ready`, so an unreachable remote primary cannot force
// the built-in palette over the skin configured on this machine.
const localSkin = ipcRenderer.sendSync('tavishi:skin:local')

// This machine's UI preferences store (#145213), read before the first paint so
// a preference set in another window or in this machine's Webapp paints at once.
const uiPreferencesSnapshot = ipcRenderer.sendSync('tavishi:ui-preferences:snapshot')

contextBridge.exposeInMainWorld('tavishiDesktop', {
  glassSupported: translucencySupport?.glass === true,
  translucencySupported: translucencySupport?.translucency === true,
  // Launch-flag fact: the app was started with --local, so the renderer may
  // show the local-models surfaces. Static for the window's lifetime.
  localModelsEnabled: launchFlags?.localModels === true,
  // Dev-only launch fact: an unpackaged app started with --fresh-install, so
  // onboarding treats this launch as a fresh install. Always false when packaged.
  assumeFreshInstall: launchFlags?.assumeFreshInstall === true,
  // This app launch's id: the same in every window until the app quits.
  launchId: typeof launchFlags?.launchId === 'string' ? launchFlags.launchId : undefined,
  localSkin: localSkin && typeof localSkin === 'object' ? localSkin : null,
  uiPreferences: {
    snapshot: uiPreferencesSnapshot && typeof uiPreferencesSnapshot === 'object' ? uiPreferencesSnapshot : null,
    read: () => ipcRenderer.invoke('tavishi:ui-preferences:read'),
    write: payload => ipcRenderer.invoke('tavishi:ui-preferences:write', payload),
    onChanged: callback => {
      const listener = (_event, snapshot) => callback(snapshot)
      ipcRenderer.on('tavishi:ui-preferences:changed', listener)

      return () => ipcRenderer.removeListener('tavishi:ui-preferences:changed', listener)
    }
  },
  getConnection: (profile, opts) => ipcRenderer.invoke('tavishi:connection', profile, opts).then(unwrapCloudSignInIpc),
  // Loopback origin that hosts YouTube's player for the file:// renderer.
  getEmbedHostOrigin: () => ipcRenderer.invoke('tavishi:embed-host:origin'),
  // Registry-scoped backend resolution: { connectionId, profile } → descriptor.
  getConnectionFor: payload => ipcRenderer.invoke('tavishi:connection:for', payload).then(unwrapCloudSignInIpc),
  getProfileRoutes: (profiles, connectionId) =>
    ipcRenderer.invoke('tavishi:plugin-profile-routes', profiles, connectionId),
  revalidateConnection: (opts?: { connectionId?: null | string; force?: boolean; primary?: boolean }) =>
    ipcRenderer.invoke('tavishi:connection:revalidate', opts),
  getGatewayWsUrl: (profile, options) =>
    ipcRenderer
      .invoke('tavishi:gateway:ws-url', profile, options?.wake ? { wake: true } : undefined)
      .then(unwrapCloudSignInIpc),
  // Registry-scoped fresh WS URL: { connectionId, profile } → result shape of
  // getGatewayWsUrl, minted against that connection's backend.
  getGatewayWsUrlFor: payload => ipcRenderer.invoke('tavishi:gateway:ws-url-for', payload).then(unwrapCloudSignInIpc),
  // { connectionId, profile, pluginId, path } → one-use local plugin socket URL, null, or { refused: 'permission' }.
  getPluginWsUrl: payload => ipcRenderer.invoke('tavishi:plugin:ws-url', payload),
  // Union agent roster across every registered connection.
  getAgentRoster: () => ipcRenderer.invoke('tavishi:agents:roster'),
  openSessionWindow: (sessionId, opts) => ipcRenderer.invoke('tavishi:window:openSession', sessionId, opts),
  openSessionInTerminal: (sessionId, opts) => ipcRenderer.invoke('tavishi:window:openInTerminal', sessionId, opts),
  openWindow: (options?: DesktopProfileRoute) => ipcRenderer.invoke('tavishi:window:openInstance', options),
  openBrowserWindow: tabId => ipcRenderer.invoke('tavishi:window:openBrowser', tabId),
  windowRelay: {
    send: payload => ipcRenderer.send('tavishi:window:relay', payload),
    onMessage: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('tavishi:window:relay', listener)

      return () => ipcRenderer.removeListener('tavishi:window:relay', listener)
    }
  },
  onBrowserPopoutClosed: callback => {
    const listener = (_event, tabId) => callback(tabId)
    ipcRenderer.on('tavishi:browser-popout:closed', listener)

    return () => ipcRenderer.removeListener('tavishi:browser-popout:closed', listener)
  },
  claimAmbientCue: key => ipcRenderer.invoke('tavishi:ambient:claim', key),
  windowControls: {
    custom: customWindowControlsEnabled(),
    minimize: () => ipcRenderer.send('tavishi:window-control', 'minimize'),
    toggleMaximize: () => ipcRenderer.send('tavishi:window-control', 'toggle-maximize'),
    close: () => ipcRenderer.send('tavishi:window-control', 'close')
  },
  wakeIndicator: {
    getState: () => ipcRenderer.invoke('tavishi:wake-indicator:get'),
    setState: state => ipcRenderer.send('tavishi:wake-indicator:set', state),
    onState: callback => {
      const listener = (_event, state) => callback(state)
      ipcRenderer.on('tavishi:wake-indicator:state', listener)

      return () => ipcRenderer.removeListener('tavishi:wake-indicator:state', listener)
    }
  },
  chatOnboarding: {
    size: mode => ipcRenderer.send('tavishi:window:size', mode)
  },
  petOverlay: {
    // Main renderer → main process: window lifecycle + drag. `request` is
    // `{ bounds, screen }`; resolves with the screen bounds it actually used.
    open: request => ipcRenderer.invoke('tavishi:pet-overlay:open', request),
    close: () => ipcRenderer.invoke('tavishi:pet-overlay:close'),
    setBounds: bounds => ipcRenderer.send('tavishi:pet-overlay:set-bounds', bounds),
    setIgnoreMouse: ignore => ipcRenderer.send('tavishi:pet-overlay:ignore-mouse', ignore),
    // Flip the overlay focusable (and focus it) while the composer needs keys.
    setFocusable: focusable => ipcRenderer.send('tavishi:pet-overlay:set-focusable', focusable),
    // Main renderer → overlay (forwarded by main): push the latest pet state.
    pushState: payload => ipcRenderer.send('tavishi:pet-overlay:state', payload),
    // Overlay → main renderer (forwarded by main): pop back in / composer submit.
    control: payload => ipcRenderer.send('tavishi:pet-overlay:control', payload),
    // Overlay subscribes to state pushes.
    onState: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('tavishi:pet-overlay:state', listener)

      return () => ipcRenderer.removeListener('tavishi:pet-overlay:state', listener)
    },
    // Main renderer subscribes to overlay control messages.
    onControl: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('tavishi:pet-overlay:control', listener)

      return () => ipcRenderer.removeListener('tavishi:pet-overlay:control', listener)
    }
  },
  // HUD mode: the chrome-free floating chat. A full app renderer (own gateway)
  // sized as a floating bar, so it mounts the real composer. Main owns the
  // window; `onChanged` keeps every window's toggle truthful.
  hud: {
    nativeDrag: hudNativeDrag,
    windowing: {
      clientPlacement: hudWindowing?.clientPlacement !== false,
      controlDrag: hudWindowing?.controlDrag === true,
      nativeDrag: hudNativeDrag,
      solid: hudWindowing?.solid === true,
      workspaceTransfer: hudWindowing?.workspaceTransfer === true
    },
    open: request => ipcRenderer.invoke('tavishi:hud:open', request),
    close: () => ipcRenderer.invoke('tavishi:hud:close'),
    setIgnoreMouse: ignore => ipcRenderer.send('tavishi:hud:ignore-mouse', ignore),
    beginMove: () => ipcRenderer.send('tavishi:hud:begin-move'),
    endMove: () => ipcRenderer.send('tavishi:hud:end-move'),
    moveBy: delta => ipcRenderer.send('tavishi:hud:move-by', delta),
    setWorkspaceTransfer: transferring => ipcRenderer.send('tavishi:hud:workspace-transfer', transferring),
    setBounds: bounds => ipcRenderer.send('tavishi:hud:set-bounds', bounds),
    resetLayout: () => ipcRenderer.invoke('tavishi:hud:reset-layout'),
    // Whether the band covers the window below the bar. Main pairs it with the
    // user's translucency setting to decide the native frost (macOS vibrancy /
    // Windows 11 DWM backdrop) — see hudFrostFor.
    setFrost: showing => ipcRenderer.invoke('tavishi:hud:frost', showing),
    // The HUD tells main which session it is on; main hands that back to the
    // app window when the HUD closes, so the app can re-home onto it.
    setSession: sessionId => ipcRenderer.send('tavishi:hud:session', sessionId),
    onGoto: callback => {
      const listener = (_event, sessionId) => callback(sessionId)
      ipcRenderer.on('tavishi:hud:goto', listener)

      return () => ipcRenderer.removeListener('tavishi:hud:goto', listener)
    },
    onChanged: callback => {
      const listener = (_event, state) => callback(state)
      ipcRenderer.on('tavishi:hud:changed', listener)

      return () => ipcRenderer.removeListener('tavishi:hud:changed', listener)
    },
    // Linux only, and silent elsewhere: where the cursor is, in page
    // coordinates, or null when it has left the window. Stands in for the
    // mousemove that `setIgnoreMouseEvents(true, { forward: true })` delivers on
    // macOS and Windows but not here.
    onCursor: callback => {
      const listener = (_event, point) => callback(point)
      ipcRenderer.on('tavishi:hud:cursor', listener)

      return () => ipcRenderer.removeListener('tavishi:hud:cursor', listener)
    },
    // Main's game-overlay watch: whether a fullscreen app (a game) is under
    // the HUD, so the renderer can step back to the low-opacity overlay
    // treatment while one owns the screen.
    onGameOverlay: callback => {
      const listener = (_event, state) => callback(state)
      ipcRenderer.on('tavishi:hud:game-overlay', listener)

      return () => ipcRenderer.removeListener('tavishi:hud:game-overlay', listener)
    }
  },
  hudModifier: {
    getSettings: () => ipcRenderer.invoke('tavishi:hud-modifier:settings:get'),
    setEnabled: enabled => ipcRenderer.invoke('tavishi:hud-modifier:settings:set', enabled),
    openPermissionSettings: () => ipcRenderer.invoke('tavishi:hud-modifier:permission'),
    onStatus: callback => {
      const listener = (_event: Electron.IpcRendererEvent, status: HudModifierStatus) => callback(status)
      ipcRenderer.on('tavishi:hud-modifier:status', listener)

      return () => ipcRenderer.removeListener('tavishi:hud-modifier:status', listener)
    }
  } satisfies HudModifierApi,
  // macOS native screenshot gesture; captures require a main-issued request.
  screenshot:
    process.platform === 'darwin'
      ? {
          getSettings: () => ipcRenderer.invoke('tavishi:screenshot:settings:get'),
          setEnabled: enabled => ipcRenderer.invoke('tavishi:screenshot:settings:set', enabled),
          openPermissionSettings: kind => ipcRenderer.invoke('tavishi:screenshot:permission', kind),
          capture: requestId => ipcRenderer.invoke('tavishi:screenshot:capture', requestId),
          onStatus: callback => {
            const listener = (_event, status) => callback(status)
            ipcRenderer.on('tavishi:screenshot:status', listener)

            return () => ipcRenderer.removeListener('tavishi:screenshot:status', listener)
          },
          onRequest: callback => {
            const channel = 'tavishi:screenshot:request'
            const listener = (_event, requestId) => callback(requestId)

            if (ipcRenderer.listenerCount(channel) === 0) {
              ipcRenderer.send('tavishi:screenshot:subscribe', true)
            }

            ipcRenderer.on(channel, listener)

            return () => {
              ipcRenderer.removeListener(channel, listener)

              if (ipcRenderer.listenerCount(channel) === 0) {
                ipcRenderer.send('tavishi:screenshot:subscribe', false)
              }
            }
          }
        }
      : undefined,
  // Quick Entry: the global-hotkey mini composer window. Main owns the OS
  // shortcut + the persisted preference; the quick window only captures text
  // and hands it back, and the primary renderer submits it through the normal
  // prompt path.
  quickEntry: {
    getSettings: () => ipcRenderer.invoke('tavishi:quick-entry:settings:get'),
    setSettings: patch => ipcRenderer.invoke('tavishi:quick-entry:settings:set', patch),
    // Invoke returns the delivery result so the draft is not lost (#85590).
    submit: payload => ipcRenderer.invoke('tavishi:quick-entry:submit', payload),
    // Main cannot invoke the primary renderer, so it receives this ack (#85590).
    ackSubmit: (correlationId, result) => ipcRenderer.send('tavishi:quick-entry:ack', { correlationId, result }),
    dismiss: () => ipcRenderer.send('tavishi:quick-entry:dismiss'),
    // Quick window only: other apps' windows by name, capture of the one picked,
    // and dropping a captured image the user removed before sending.
    listWindows: () => ipcRenderer.invoke('tavishi:quick-entry:windows'),
    captureWindow: choiceId => ipcRenderer.invoke('tavishi:quick-entry:capture-window', choiceId),
    releaseWindow: attachmentId => ipcRenderer.invoke('tavishi:quick-entry:release-window', attachmentId),
    // Primary renderer → main → quick window: gateway connection state + the
    // recent-session options the target picker offers. Main caches the latest
    // payload so a freshly spawned quick window starts from truth.
    pushState: payload => ipcRenderer.send('tavishi:quick-entry:state', payload),
    // Quick window subscribes to those pushes.
    onState: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('tavishi:quick-entry:state', listener)

      return () => ipcRenderer.removeListener('tavishi:quick-entry:state', listener)
    },
    // Main → primary renderer: a submit captured by the quick window.
    onSubmit: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('tavishi:quick-entry:submit', listener)

      return () => ipcRenderer.removeListener('tavishi:quick-entry:submit', listener)
    },
    // Main → quick window: you were just summoned (reset draft + refocus).
    onShown: callback => {
      const listener = () => callback()
      ipcRenderer.on('tavishi:quick-entry:shown', listener)

      return () => ipcRenderer.removeListener('tavishi:quick-entry:shown', listener)
    },
    // Main → quick window: the outcome of a submit whose relay already timed
    // out. Delivery is now KNOWN — reconcile the unknown state instead of
    // leaving the user to resend a prompt that may already be delivered.
    onLateResult: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('tavishi:quick-entry:late-result', listener)

      return () => ipcRenderer.removeListener('tavishi:quick-entry:late-result', listener)
    }
  },
  getBootProgress: () => ipcRenderer.invoke('tavishi:boot-progress:get'),
  getConnectionConfig: profile => ipcRenderer.invoke('tavishi:connection-config:get', profile),
  transferSource: profile => ipcRenderer.invoke('tavishi:transfer-source', profile),
  saveConnectionConfig: payload => ipcRenderer.invoke('tavishi:connection-config:save', payload),
  applyConnectionConfig: payload => ipcRenderer.invoke('tavishi:connection-config:apply', payload),
  testConnectionConfig: payload => ipcRenderer.invoke('tavishi:connection-config:test', payload),
  // Plugin SDK host.setProfileBackend / clearProfileBackend: main confirms
  // natively before a plugin's backend serves, or stops serving, a profile.
  setProfileBackend: payload => ipcRenderer.invoke('tavishi:profile-backend:set', payload),
  confirmSetProfileBackend: payload => ipcRenderer.invoke('tavishi:profile-backend:confirm-set', payload),
  clearProfileBackend: payload => ipcRenderer.invoke('tavishi:profile-backend:clear', payload),
  confirmClearProfileBackend: payload => ipcRenderer.invoke('tavishi:profile-backend:confirm-clear', payload),
  // Opt-in OS-keychain encryption for stored gateway secrets (default off —
  // see secret-storage-policy.ts). get never touches the OS keychain.
  getSecretStorageEncryption: () => ipcRenderer.invoke('tavishi:secret-storage:get'),
  setSecretStorageEncryption: (on: boolean) => ipcRenderer.invoke('tavishi:secret-storage:set', on),
  // v2 multi-connection registry: named agent sources (local / remote / cloud / ssh).
  connections: {
    list: () => ipcRenderer.invoke('tavishi:connections:list'),
    save: payload => ipcRenderer.invoke('tavishi:connections:save', payload),
    remove: id => ipcRenderer.invoke('tavishi:connections:remove', id),
    setPrimary: id => ipcRenderer.invoke('tavishi:connections:set-primary', id),
    setLaunchMode: mode => ipcRenderer.invoke('tavishi:connections:set-launch-mode', mode),
    setLastUsed: id => ipcRenderer.invoke('tavishi:connections:set-last-used', id),
    test: id => ipcRenderer.invoke('tavishi:connections:test', id),
    updateManaged: id => ipcRenderer.invoke('tavishi:connections:update-managed', id),
    // Fan out `tavishi update` to every eligible registered connection.
    // Optional excludeIds skips rows the caller updates through another path.
    updateAll: options => ipcRenderer.invoke('tavishi:connections:update-all', options),
    // Registry lifecycle push (main → renderer): a connection was removed or
    // materially edited, so secondaries scoped to it must be disposed (and,
    // for edits, re-dialed at the new target).
    onChanged: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('tavishi:connections:changed', listener)

      return () => ipcRenderer.removeListener('tavishi:connections:changed', listener)
    }
  },
  sshConfigHosts: () => ipcRenderer.invoke('tavishi:ssh-config:hosts'),
  sshResolveHost: host => ipcRenderer.invoke('tavishi:ssh-config:resolve', host),
  probeConnectionConfig: remoteUrl => ipcRenderer.invoke('tavishi:connection-config:probe', remoteUrl),
  // `options` lets a registry-editor draft sign in BEFORE it is saved: the
  // main process settles the draft's connection id up front so the login
  // window writes into the per-connection cookie jar the saved entry will
  // read (not the legacy shared jar an unsaved URL would fall back to).
  oauthLoginConnectionConfig: (remoteUrl, options) =>
    ipcRenderer.invoke('tavishi:connection-config:oauth-login', remoteUrl, options),
  oauthLogoutConnectionConfig: remoteUrl => ipcRenderer.invoke('tavishi:connection-config:oauth-logout', remoteUrl),
  // Tavishi Cloud: one system-browser sign-in powers discovery + silent
  // per-agent sign-in (portal token exchange).
  cloud: {
    status: () => ipcRenderer.invoke('tavishi:cloud:status'),
    login: () => ipcRenderer.invoke('tavishi:cloud:login'),
    cancelLogin: () => ipcRenderer.invoke('tavishi:cloud:login-cancel'),
    loginUrl: () => ipcRenderer.invoke('tavishi:cloud:login-url'),
    logout: () => ipcRenderer.invoke('tavishi:cloud:logout'),
    discover: () => ipcRenderer.invoke('tavishi:cloud:discover'),
    agentSignIn: (dashboardUrl, agentId) => ipcRenderer.invoke('tavishi:cloud:agent-sign-in', dashboardUrl, agentId)
  },
  profile: {
    getDefault: () => ipcRenderer.invoke('tavishi:profile:default:get'),
    setDefault: (route: DesktopProfileRoute) => ipcRenderer.invoke('tavishi:profile:default:set', route),
    onDefaultChanged: (callback: (route: DesktopProfileRoute | null, change?: DesktopDefaultProfileChange) => void) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        route: DesktopProfileRoute | null,
        change?: DesktopDefaultProfileChange
      ) => callback(route, change)
      ipcRenderer.on('tavishi:profile:default:changed', listener)

      return () => ipcRenderer.removeListener('tavishi:profile:default:changed', listener)
    },
    get: () => ipcRenderer.invoke('tavishi:profile:get'),
    remember: name => ipcRenderer.invoke('tavishi:profile:remember', name),
    importConnections: (record: Record<string, string>) =>
      ipcRenderer.invoke('tavishi:profile:connections:import', record),
    rememberConnection: (connectionId: string, profile: string) =>
      ipcRenderer.invoke('tavishi:profile:connections:remember', connectionId, profile),
    set: name => ipcRenderer.invoke('tavishi:profile:set', name)
  },
  // Main answers with its envelope (apps/shared/src/cloud-signin-ipc.ts): the
  // remote body, a refused Cloud sign-in, or an expected 404 (which Electron
  // would otherwise log with a stack), each its own variant, never by shape.
  api: request => ipcRenderer.invoke('tavishi:api', request).then(unwrapCloudSignInIpc),
  notify: payload => ipcRenderer.invoke('tavishi:notify', payload),
  notifySupported: () => ipcRenderer.invoke('tavishi:notify:supported'),
  claimStartupLatency: () => ipcRenderer.invoke('tavishi:startup-latency:claim'),
  requestMicrophoneAccess: () => ipcRenderer.invoke('tavishi:requestMicrophoneAccess'),
  readWindowBelow: () => ipcRenderer.invoke('tavishi:window:readBelow'),
  readFileDataUrl: filePath => ipcRenderer.invoke('tavishi:readFileDataUrl', filePath),
  readFileDataUrlForAttach: filePath => ipcRenderer.invoke('tavishi:readFileDataUrlForAttach', filePath),
  dataUrlReadMax: {
    get: () => ipcRenderer.invoke('tavishi:data-url-read-max:get'),
    set: maxMb => ipcRenderer.invoke('tavishi:data-url-read-max:set', maxMb)
  },
  readFileText: (filePath, options) => ipcRenderer.invoke('tavishi:readFileText', filePath, options),
  readPluginSource: (filePath: string) => ipcRenderer.invoke('tavishi:readPluginSource', filePath),
  selectPaths: options => ipcRenderer.invoke('tavishi:selectPaths', options),
  selectSavePath: options => ipcRenderer.invoke('tavishi:selectSavePath', options),
  saveTextFileAs: request => ipcRenderer.invoke('tavishi:saveTextFileAs', request),
  writeClipboard: text => ipcRenderer.invoke('tavishi:writeClipboard', text),
  readClipboard: () => ipcRenderer.invoke('tavishi:readClipboard'),
  saveGatewayFile: payload => ipcRenderer.invoke('tavishi:saveGatewayFile', payload),
  saveImageFromUrl: url => ipcRenderer.invoke('tavishi:saveImageFromUrl', url),
  contextMenuEdit: command => ipcRenderer.invoke('tavishi:context-menu:edit', command),
  contextMenuCopyImage: () => ipcRenderer.invoke('tavishi:context-menu:copy-image'),
  contextMenuSpellcheck: action => ipcRenderer.invoke('tavishi:context-menu:spellcheck', action),
  contextMenuGuestAddWord: payload => ipcRenderer.invoke('tavishi:context-menu:guest-add-word', payload),
  spellcheckDictionary: (op, word) => ipcRenderer.invoke('tavishi:spellcheck:dictionary', { op, word }),
  onContextMenuSpellcheck: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('tavishi:context-menu-spellcheck', listener)

    return () => ipcRenderer.removeListener('tavishi:context-menu-spellcheck', listener)
  },
  saveImageBuffer: (data, ext, name) => ipcRenderer.invoke('tavishi:saveImageBuffer', { data, ext, name }),
  capturePreview: payload => ipcRenderer.invoke('tavishi:capturePreview', payload),
  savePastedText: text => ipcRenderer.invoke('tavishi:savePastedText', { text }),
  saveClipboardImage: () => ipcRenderer.invoke('tavishi:saveClipboardImage'),
  getPathForFile: file => {
    try {
      return webUtils.getPathForFile(file) || ''
    } catch {
      return ''
    }
  },
  normalizePreviewTarget: (target, baseDir) => ipcRenderer.invoke('tavishi:normalizePreviewTarget', target, baseDir),
  watchPreviewFile: url => ipcRenderer.invoke('tavishi:watchPreviewFile', url),
  watchDirectory: dir => ipcRenderer.invoke('tavishi:watchDirectory', dir),
  stopPreviewFileWatch: id => ipcRenderer.invoke('tavishi:stopPreviewFileWatch', id),
  setActiveWork: payload => ipcRenderer.send('tavishi:active-work', payload),
  scheduleStreamWorkWake: (token, delayMs) => ipcRenderer.send('tavishi:stream-work-wake', { token, delayMs }),
  onStreamWorkWake: callback => {
    const listener = (_event, token) => callback(token)
    ipcRenderer.on('tavishi:stream-work-ready', listener)

    return () => ipcRenderer.removeListener('tavishi:stream-work-ready', listener)
  },
  setTitleBarTheme: payload => ipcRenderer.send('tavishi:titlebar-theme', payload),
  setNativeTheme: mode => ipcRenderer.send('tavishi:native-theme', mode),
  setTranslucency: payload => ipcRenderer.send('tavishi:translucency', payload),
  setKeepAwake: mode => ipcRenderer.send('tavishi:keep-awake', mode),
  // Once per computer, after a timed sleep interrupted a turn with keep-awake off.
  onKeepAwakeOffer: callback => {
    const listener = () => callback()
    ipcRenderer.on('tavishi:keep-awake-offer', listener)

    return () => ipcRenderer.removeListener('tavishi:keep-awake-offer', listener)
  },
  minimizeToTray: {
    get: () => ipcRenderer.invoke('tavishi:minimize-to-tray:get'),
    set: on => ipcRenderer.invoke('tavishi:minimize-to-tray:set', on),
    onChanged: callback => {
      const listener = (_event, status) => callback(status)
      ipcRenderer.on('tavishi:minimize-to-tray:changed', listener)

      return () => ipcRenderer.removeListener('tavishi:minimize-to-tray:changed', listener)
    }
  },
  gatewayService: {
    get: () => ipcRenderer.invoke('tavishi:gateway-service:get'),
    set: enabled => ipcRenderer.invoke('tavishi:gateway-service:set', enabled),
    onChanged: callback => {
      const listener = (_event: unknown, status: GatewayServiceStatus) => callback(status)
      ipcRenderer.on('tavishi:gateway-service:changed', listener)

      return () => ipcRenderer.removeListener('tavishi:gateway-service:changed', listener)
    }
  } satisfies GatewayServiceBridge,
  setDisableF12: blocked => ipcRenderer.send('tavishi:devtools:disable-f12', blocked),
  setF12ShortcutActive: active => ipcRenderer.send('tavishi:f12ShortcutActive', Boolean(active)),
  onF12Shortcut: callback => {
    const listener = (_event, input) => callback(input)
    ipcRenderer.on('tavishi:f12-shortcut', listener)

    return () => ipcRenderer.removeListener('tavishi:f12-shortcut', listener)
  },
  setArchiveUndoShortcutActive: active => ipcRenderer.send('tavishi:archiveUndoShortcutActive', Boolean(active)),
  onUndoShortcut: callback => {
    const listener = (_event: Electron.IpcRendererEvent, source?: 'menu') => callback(source)
    ipcRenderer.on('tavishi:undo-shortcut', listener)

    return () => ipcRenderer.removeListener('tavishi:undo-shortcut', listener)
  },
  setPreviewShortcutActive: active => ipcRenderer.send('tavishi:previewShortcutActive', Boolean(active)),
  setPreviewGuestHidden: (webContentsId, hidden) =>
    ipcRenderer.send('tavishi:preview-guest-hidden', { webContentsId, hidden: Boolean(hidden) }),
  beginPreviewGuestActivity: webContentsId => ipcRenderer.invoke('tavishi:preview-guest-activity:begin', webContentsId),
  endPreviewGuestActivity: token => ipcRenderer.invoke('tavishi:preview-guest-activity:end', token),
  executePreviewGuestScript: (token, code) => ipcRenderer.invoke('tavishi:preview-guest-activity:script', token, code),
  syncPreviewSignins: request => ipcRenderer.invoke('tavishi:preview-signins:sync', request),
  migratePreviewSigninsForProfile: (request: { oldProfile: string; newProfile: string }) =>
    ipcRenderer.invoke('tavishi:preview-signins:profile-renamed', request),
  dropPreviewSigninsForProfile: (request: { profile: string }) =>
    ipcRenderer.invoke('tavishi:preview-signins:profile-deleted', request),
  openExternal: url => ipcRenderer.invoke('tavishi:openExternal', url),
  freeTierChallenge: {
    // Load the account service's challenge page in a hidden window (revealed
    // only if the page asks for the human). Resolves with how it ended.
    run: request => ipcRenderer.invoke('tavishi:freeTierChallenge:run', request)
  },
  mcpOauth: {
    // One-shot loopback listener for MCP OAuth against remote backends: bind
    // on this machine, hand redirectUri to mcp.servers.oauth.start, then wait
    // for the provider redirect and relay code/state via oauth.callback.
    listen: () => ipcRenderer.invoke('tavishi:mcp-oauth:listen'),
    wait: (id, timeoutMs) => ipcRenderer.invoke('tavishi:mcp-oauth:wait', id, timeoutMs),
    cancel: id => ipcRenderer.invoke('tavishi:mcp-oauth:cancel', id)
  },
  openPreviewInBrowser: url => ipcRenderer.invoke('tavishi:openPreviewInBrowser', url),
  reachPreviewUrl: url => ipcRenderer.invoke('tavishi:preview:reach', url),
  setActiveConnectionRoute: route => ipcRenderer.send('tavishi:connection:active-route', route),
  fetchLinkTitle: url => ipcRenderer.invoke('tavishi:fetchLinkTitle', url),
  resolveFavicon: url => ipcRenderer.invoke('tavishi:resolveFavicon', url),
  sanitizeWorkspaceCwd: cwd => ipcRenderer.invoke('tavishi:workspace:sanitize', cwd),
  settings: {
    getDefaultProjectDir: () => ipcRenderer.invoke('tavishi:setting:defaultProjectDir:get'),
    setDefaultProjectDir: dir => ipcRenderer.invoke('tavishi:setting:defaultProjectDir:set', dir),
    pickDefaultProjectDir: () => ipcRenderer.invoke('tavishi:setting:defaultProjectDir:pick')
  },
  preparedSubmissions: {
    read: () => ipcRenderer.invoke('tavishi:prepared-submissions:read'),
    update: (key, entry) => ipcRenderer.invoke('tavishi:prepared-submissions:update', key, entry),
    compareAndSet: (key, expected, entry) =>
      ipcRenderer.invoke('tavishi:prepared-submissions:compare-and-set', key, expected, entry)
  },
  zoom: {
    // Current zoom of this window, as { level, percent }.
    get: () => ipcRenderer.invoke('tavishi:zoom:get'),
    // Synchronous zoom factor (1 = 100%). Coordinate math needs it in the
    // same tick as the event it converts, so no IPC round-trip here.
    factor: () => webFrame.getZoomFactor(),
    setPercent: percent => ipcRenderer.send('tavishi:zoom:set-percent', percent),
    // Fires on every zoom change, including the Ctrl/Cmd +/-/0 shortcuts,
    // so the settings UI can stay in sync with the keyboard.
    onChanged: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('tavishi:zoom:changed', listener)

      return () => ipcRenderer.removeListener('tavishi:zoom:changed', listener)
    }
  },
  revealLogs: () => ipcRenderer.invoke('tavishi:logs:reveal'),
  takeCrashRecoveryNotices: () => ipcRenderer.invoke('tavishi:crash-notice:take'),
  getRecentLogs: () => ipcRenderer.invoke('tavishi:logs:recent'),
  // Fire-and-forget: persists a renderer error-boundary catch (with component
  // stack) to desktop.log so crashes survive the window (#79428).
  reportRendererError: report => ipcRenderer.send('tavishi:logs:renderer-error', report),
  logLine: (line: string): void => ipcRenderer.send('tavishi:logs:renderer-line', line),
  readDir: dirPath => ipcRenderer.invoke('tavishi:fs:readDir', dirPath),
  gitRoot: startPath => ipcRenderer.invoke('tavishi:fs:gitRoot', startPath),
  revealPath: targetPath => ipcRenderer.invoke('tavishi:fs:reveal', targetPath),
  openDir: dirPath => ipcRenderer.invoke('tavishi:fs:openDir', dirPath),
  desktopPluginsRoot: () => ipcRenderer.invoke('tavishi:fs:desktopPluginsRoot'),
  reconcileDesktopPlugins: async () => (await ipcRenderer.invoke('tavishi:fs:reconcileDesktopPlugins')).published,
  reconcileDesktopPluginsReport: () => ipcRenderer.invoke('tavishi:fs:reconcileDesktopPlugins'),
  adoptDesktopHalf: payload => ipcRenderer.invoke('tavishi:fs:adoptDesktopHalf', payload),
  logsRoot: (profile?: string) => ipcRenderer.invoke('tavishi:fs:logsRoot', profile),
  renamePath: (targetPath, newName) => ipcRenderer.invoke('tavishi:fs:rename', targetPath, newName),
  writeTextFile: (filePath, content) => ipcRenderer.invoke('tavishi:fs:writeText', filePath, content),
  trashPath: targetPath => ipcRenderer.invoke('tavishi:fs:trash', targetPath),
  pluginFiles: {
    request: (pluginId, labels) => ipcRenderer.invoke('tavishi:pluginFiles:request', pluginId, labels),
    grants: pluginId => ipcRenderer.invoke('tavishi:pluginFiles:grants', pluginId),
    revoke: (pluginId, folderId) => ipcRenderer.invoke('tavishi:pluginFiles:revoke', pluginId, folderId),
    op: (pluginId, request) => ipcRenderer.invoke('tavishi:pluginFiles:op', pluginId, request),
    onChanged: callback => {
      const listener = (_event, change) => callback(change)
      ipcRenderer.on('tavishi:pluginFiles:changed', listener)

      return () => ipcRenderer.removeListener('tavishi:pluginFiles:changed', listener)
    }
  },
  git: {
    worktreeList: repoPath => ipcRenderer.invoke('tavishi:git:worktreeList', repoPath),
    worktreeAdd: (repoPath, options) => ipcRenderer.invoke('tavishi:git:worktreeAdd', repoPath, options),
    worktreeRemove: (repoPath, worktreePath, options) =>
      ipcRenderer.invoke('tavishi:git:worktreeRemove', repoPath, worktreePath, options),
    branchSwitch: (repoPath, branch) => ipcRenderer.invoke('tavishi:git:branchSwitch', repoPath, branch),
    branchList: repoPath => ipcRenderer.invoke('tavishi:git:branchList', repoPath),
    baseBranchList: repoPath => ipcRenderer.invoke('tavishi:git:baseBranchList', repoPath),
    repoStatus: repoPath => ipcRenderer.invoke('tavishi:git:repoStatus', repoPath),
    fileDiff: (repoPath, filePath) => ipcRenderer.invoke('tavishi:git:fileDiff', repoPath, filePath),
    scanRepos: (roots, options) => ipcRenderer.invoke('tavishi:git:scanRepos', roots, options),
    review: {
      list: (repoPath, scope, baseRef) => ipcRenderer.invoke('tavishi:git:review:list', repoPath, scope, baseRef),
      diff: (repoPath, filePath, scope, baseRef, staged) =>
        ipcRenderer.invoke('tavishi:git:review:diff', repoPath, filePath, scope, baseRef, staged),
      stage: (repoPath, filePath) => ipcRenderer.invoke('tavishi:git:review:stage', repoPath, filePath),
      unstage: (repoPath, filePath) => ipcRenderer.invoke('tavishi:git:review:unstage', repoPath, filePath),
      revert: (repoPath, filePath) => ipcRenderer.invoke('tavishi:git:review:revert', repoPath, filePath),
      revParse: (repoPath, ref) => ipcRenderer.invoke('tavishi:git:review:revParse', repoPath, ref),
      commit: (repoPath, message, push) => ipcRenderer.invoke('tavishi:git:review:commit', repoPath, message, push),
      commitContext: repoPath => ipcRenderer.invoke('tavishi:git:review:commitContext', repoPath),
      push: repoPath => ipcRenderer.invoke('tavishi:git:review:push', repoPath),
      shipInfo: repoPath => ipcRenderer.invoke('tavishi:git:review:shipInfo', repoPath),
      prList: (repoPath, branches, numbers) =>
        ipcRenderer.invoke('tavishi:git:review:prList', repoPath, branches, numbers),
      createPr: repoPath => ipcRenderer.invoke('tavishi:git:review:createPr', repoPath)
    }
  },
  terminal: {
    attach: id => ipcRenderer.invoke('tavishi:terminal:attach', id),
    cwd: id => ipcRenderer.invoke('tavishi:terminal:cwd', id),
    dispose: id => ipcRenderer.invoke('tavishi:terminal:dispose', id),
    resize: (id, size) => ipcRenderer.invoke('tavishi:terminal:resize', id, size),
    start: options => ipcRenderer.invoke('tavishi:terminal:start', options),
    write: (id, data) => ipcRenderer.invoke('tavishi:terminal:write', id, data),
    onData: (id, callback) => {
      const channel = `tavishi:terminal:${id}:data`
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on(channel, listener)

      return () => ipcRenderer.removeListener(channel, listener)
    },
    onExit: (id, callback) => {
      const channel = `tavishi:terminal:${id}:exit`
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on(channel, listener)

      return () => ipcRenderer.removeListener(channel, listener)
    }
  },
  userDevice: {
    state: () => ipcRenderer.invoke('tavishi:user-device:state'),
    setMode: (agent, mode) => ipcRenderer.invoke('tavishi:user-device:set-mode', agent, mode),
    forgetAgent: (agent, renamedTo) => ipcRenderer.invoke('tavishi:user-device:forget-agent', agent, renamedTo),
    authorize: (params, agent) => ipcRenderer.invoke('tavishi:user-device:authorize', params, agent),
    exec: (params, agent) => ipcRenderer.invoke('tavishi:user-device:exec', params, agent),
    cancel: (params, agent) => ipcRenderer.invoke('tavishi:user-device:cancel', params, agent),
    release: (params, agent) => ipcRenderer.invoke('tavishi:user-device:release', params, agent),
    onChanged: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('tavishi:user-device:changed', listener)

      return () => ipcRenderer.removeListener('tavishi:user-device:changed', listener)
    }
  },
  onClosePreviewRequested: callback => {
    const listener = () => callback()
    ipcRenderer.on('tavishi:close-preview-requested', listener)

    return () => ipcRenderer.removeListener('tavishi:close-preview-requested', listener)
  },
  onPreviewNav: callback => {
    const listener = (_event, command, requestId?: unknown) => {
      const claimed = callback(command) === true

      if (typeof requestId === 'number') {
        ipcRenderer.send('tavishi:preview-nav-result', requestId, claimed)
      }
    }

    ipcRenderer.on('tavishi:preview-nav', listener)

    return () => ipcRenderer.removeListener('tavishi:preview-nav', listener)
  },
  onOpenFolderRequested: callback => {
    const listener = () => callback()
    ipcRenderer.on('tavishi:open-folder-requested', listener)

    return () => ipcRenderer.removeListener('tavishi:open-folder-requested', listener)
  },
  onOpenUpdatesRequested: callback => {
    const listener = () => callback()
    ipcRenderer.on('tavishi:open-updates', listener)

    return () => ipcRenderer.removeListener('tavishi:open-updates', listener)
  },
  onDeepLink: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('tavishi:deep-link', listener)

    return () => ipcRenderer.removeListener('tavishi:deep-link', listener)
  },
  signalDeepLinkReady: () => ipcRenderer.invoke('tavishi:deep-link-ready'),
  // A pop-out's Sign in to Nous: the main window runs it (electron/cloud-signin-window.ts).
  requestCloudSignIn: () => ipcRenderer.send('tavishi:cloud-signin:request'),
  takeCloudSignInRequest: () => ipcRenderer.invoke('tavishi:cloud-signin:take'),
  onCloudSignInRequested: callback => {
    const listener = () => callback()
    ipcRenderer.on('tavishi:cloud-signin:start', listener)

    return () => ipcRenderer.removeListener('tavishi:cloud-signin:start', listener)
  },
  // The main window's sign-in succeeded: every window hears it (a parked Cloud machine redials).
  cloudSignInDone: () => ipcRenderer.send('tavishi:cloud-signin:done'),
  onCloudSignedIn: callback => {
    const listener = () => callback()
    ipcRenderer.on('tavishi:cloud-signin:signed-in', listener)

    return () => ipcRenderer.removeListener('tavishi:cloud-signin:signed-in', listener)
  },
  probePluginRepo: payload => ipcRenderer.invoke('tavishi:plugin:probe', payload),
  installDesktopPlugin: payload => ipcRenderer.invoke('tavishi:plugin:installDesktop', payload),
  removeDesktopPlugin: payload => ipcRenderer.invoke('tavishi:plugin:removeDesktop', payload),
  onWindowStateChanged: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('tavishi:window-state-changed', listener)

    return () => ipcRenderer.removeListener('tavishi:window-state-changed', listener)
  },
  onFocusSession: callback => {
    const listener = (_event, sessionId) => callback(sessionId)
    ipcRenderer.on('tavishi:focus-session', listener)

    return () => ipcRenderer.removeListener('tavishi:focus-session', listener)
  },
  onNotificationAction: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('tavishi:notification-action', listener)

    return () => ipcRenderer.removeListener('tavishi:notification-action', listener)
  },
  onNotificationActivate: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('tavishi:notification-activate', listener)

    return () => ipcRenderer.removeListener('tavishi:notification-activate', listener)
  },
  onExternalOpenFailed: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('tavishi:external-open-failed', listener)

    return () => ipcRenderer.removeListener('tavishi:external-open-failed', listener)
  },
  onPreviewFileChanged: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('tavishi:preview-file-changed', listener)

    return () => ipcRenderer.removeListener('tavishi:preview-file-changed', listener)
  },
  onBackendExit: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('tavishi:backend-exit', listener)

    return () => ipcRenderer.removeListener('tavishi:backend-exit', listener)
  },
  // Soft gateway-mode apply finished tearing down the primary backend. Renderer
  // should wipe session lists + re-dial without a window reload. `detail.profile`
  // names the one profile whose route moved (a plugin's setProfileBackend).
  onConnectionApplied: callback => {
    const listener = (_event, detail) => callback(detail && typeof detail === 'object' ? detail : {})
    ipcRenderer.on('tavishi:connection:applied', listener)

    return () => ipcRenderer.removeListener('tavishi:connection:applied', listener)
  },
  onPowerResume: callback => {
    const listener = () => callback()
    ipcRenderer.on('tavishi:power-resume', listener)

    return () => ipcRenderer.removeListener('tavishi:power-resume', listener)
  },
  // AC ↔ battery transitions; renderers slow their backstop polls on battery.
  getOnBattery: () => ipcRenderer.invoke('tavishi:power-battery:get'),
  onBatteryChanged: callback => {
    const listener = (_event, onBattery) => callback(Boolean(onBattery))
    ipcRenderer.on('tavishi:power-battery', listener)

    return () => ipcRenderer.removeListener('tavishi:power-battery', listener)
  },
  // Whether the user is at this computer, by the OS idle clock where one is trustworthy.
  presence: {
    get: () => ipcRenderer.invoke('tavishi:presence:get'),
    onChange: callback => {
      const listener = (_event, snapshot) => callback(snapshot)
      ipcRenderer.on('tavishi:presence', listener)

      return () => ipcRenderer.removeListener('tavishi:presence', listener)
    }
  },
  onBootProgress: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('tavishi:boot-progress', listener)

    return () => ipcRenderer.removeListener('tavishi:boot-progress', listener)
  },
  // First-launch bootstrap progress -- emitted by the install.ps1 stage
  // runner in main.ts (apps/desktop/electron/bootstrap-runner.ts).
  // Renderer's install overlay subscribes to live events and queries the
  // current snapshot via getBootstrapState() to recover after a devtools
  // reload mid-bootstrap.
  getBootstrapState: () => ipcRenderer.invoke('tavishi:bootstrap:get'),
  probeLocalBackend: () => ipcRenderer.invoke('tavishi:local-backend:probe'),
  continueBootstrapLocal: () => ipcRenderer.invoke('tavishi:bootstrap:continue-local'),
  recycleBackend: profile => ipcRenderer.invoke('tavishi:backend:recycle', profile),
  resetBootstrap: () => ipcRenderer.invoke('tavishi:bootstrap:reset'),
  updateHold: {
    recheck: () => ipcRenderer.invoke('tavishi:update-hold:recheck'),
    quit: () => ipcRenderer.invoke('tavishi:update-hold:quit'),
    startAnyway: (request: { holdId: string; confirmed: true }) =>
      ipcRenderer.invoke('tavishi:update-hold:start-anyway', request)
  },
  repairBootstrap: () => ipcRenderer.invoke('tavishi:bootstrap:repair'),
  cancelBootstrap: () => ipcRenderer.invoke('tavishi:bootstrap:cancel'),
  onBootstrapEvent: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('tavishi:bootstrap:event', listener)

    return () => ipcRenderer.removeListener('tavishi:bootstrap:event', listener)
  },
  getVersion: (scope?: { connectionId?: string; profile?: string }) => ipcRenderer.invoke('tavishi:version', scope),
  relaunchApp: () => ipcRenderer.invoke('tavishi:app:relaunch'),
  getMachineProfile: () => ipcRenderer.invoke('tavishi:machine:profile'),
  getRemoteDisplayReason: () => ipcRenderer.invoke('tavishi:get-remote-display-reason'),
  uninstall: {
    summary: () => ipcRenderer.invoke('tavishi:uninstall:summary'),
    run: mode => ipcRenderer.invoke('tavishi:uninstall:run', { mode }),
    openAppsSettings: () => ipcRenderer.invoke('tavishi:uninstall:openAppsSettings')
  },
  updates: {
    check: opts => ipcRenderer.invoke('tavishi:updates:check', opts),
    apply: opts => ipcRenderer.invoke('tavishi:updates:apply', opts),
    setChannel: name => ipcRenderer.invoke('tavishi:updates:channel:set', name),
    getPrestage: () => ipcRenderer.invoke('tavishi:updates:prestage:get'),
    setPrestage: enabled => ipcRenderer.invoke('tavishi:updates:prestage:set', enabled),
    onStatus: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('tavishi:updates:status', listener)

      return () => ipcRenderer.removeListener('tavishi:updates:status', listener)
    },
    onProgress: callback => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('tavishi:updates:progress', listener)

      return () => ipcRenderer.removeListener('tavishi:updates:progress', listener)
    },
    takePendingRun: () => ipcRenderer.invoke('tavishi:updates:metric:take'),
    ackPendingRun: sent => ipcRenderer.invoke('tavishi:updates:metric:ack', sent),
    onPendingRun: callback => {
      const listener = () => callback()
      ipcRenderer.on('tavishi:updates:metric:pending', listener)

      return () => ipcRenderer.removeListener('tavishi:updates:metric:pending', listener)
    }
  },
  desktopMetrics: {
    setEnabled: (on, profile) => ipcRenderer.invoke('tavishi:desktop-metrics:set-enabled', on, profile),
    takeRendererCrashes: () => ipcRenderer.invoke('tavishi:desktop-metrics:crash:take'),
    ackRendererCrashes: sent => ipcRenderer.invoke('tavishi:desktop-metrics:crash:ack', sent)
  },
  themes: {
    fetchMarketplace: id => ipcRenderer.invoke('tavishi:vscode-theme:fetch', id),
    searchMarketplace: query => ipcRenderer.invoke('tavishi:vscode-theme:search', query)
  },
  // Find-in-page (Ctrl/Cmd+F): delegates to Electron's
  // webContents.findInPage on the IPC sender's window so a Cmd+F pressed
  // in a secondary session window searches THAT window, not the primary.
  // `onFoundInPage` returns the unsubscribe fn; the renderer wires it via
  // `initFindInPageListener` in store/find-in-page.ts and tears it down
  // when the FindBar unmounts.
  findInPage: (query, options) => ipcRenderer.invoke('tavishi:find-in-page', query, options),
  stopFindInPage: () => ipcRenderer.invoke('tavishi:stop-find-in-page'),
  onFoundInPage: callback => {
    const listener = (_event, result) => callback(result)
    ipcRenderer.on('tavishi:found-in-page', listener)

    return () => ipcRenderer.removeListener('tavishi:found-in-page', listener)
  },
  // Main-process `before-input-event` forwards Ctrl/Cmd+F here so renderer
  // can open the FindBar even when the GTK compositor has already grabbed
  // the chord at the windowing layer (#81727).
  onOpenFindBarRequested: callback => {
    const listener = () => callback()
    ipcRenderer.on('tavishi:open-find-bar', listener)

    return () => ipcRenderer.removeListener('tavishi:open-find-bar', listener)
  }
})
