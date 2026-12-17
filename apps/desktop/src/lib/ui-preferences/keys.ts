/**
 * Which persisted keys are machine-level UI preferences (#145213).
 *
 * Only these leave localStorage for the machine's shared store, so native
 * Desktop and every browser that opens this machine's Webapp show the same
 * choices. Scoped families keep their scope inside the key name (a
 * `….profile.<name>` or per-connection suffix): only the location changes.
 *
 * Deliberately NOT here (they stay in this browser/window):
 * - credentials, grants and connection config: gateway registry, custom model
 *   endpoints, plugin decisions and preview-script grants, embed permissions;
 * - per-window or per-device runtime state: layout tree, open tiles and tabs,
 *   last route/session, scroll, zoom, pet and popout geometry, keep-awake;
 * - drafts, queues, journals and caches: composer queue, in-flight turns,
 *   pending/prepared submissions, previews, pricing, backend skin cache, the
 *   "provider configured" onboarding cache (each backend answers that itself);
 * - one-off notices: butterbar, update and real-profile prompts.
 */

const SHARED_KEYS: ReadonlySet<string> = new Set([
  // Appearance.
  'tavishi-desktop-theme-v2',
  'tavishi-desktop-mode-v1',
  'tavishi-desktop-profile-themes-v1',
  'tavishi-desktop-profile-modes-v1',
  'tavishi-desktop-user-themes-v1',
  'tavishi.desktop.backdrop.v1',
  'tavishi.desktop.chat-text-scale.v1',
  'tavishi.desktop.edgeHoverReveal.v1',
  'tavishi.desktop.interfaceMode.v1',
  'tavishi.desktop.portalAccent.v1',
  'tavishi.desktop.portalArtwork.v1',
  'tavishi.desktop.portalDensity.v1',
  'tavishi.desktop.portalReadingWidth.v1',
  'tavishi.desktop.portalSidebarStyle.v1',
  'tavishi.desktop.textDirection',
  'tavishi.desktop.translucency.v2',
  'tavishi.desktop.user-bubble-transparency.v1',
  // Sessions sidebar and profile rail.
  'tavishi.desktop.agentShell.v1',
  'tavishi.desktop.agentsGroupedByWorkspace',
  'tavishi.desktop.profileColors',
  'tavishi.desktop.profileOrder',
  'tavishi.desktop.profileRailVisible',
  'tavishi.desktop.sessionListDensity',
  'tavishi.desktop.sessionOrder',
  'tavishi.desktop.sessionOrder.manual',
  'tavishi.desktop.showAllProfiles',
  'tavishi.desktop.sidebarAgentsGrouped.allProfiles',
  'tavishi.desktop.sidebarCardRows',
  'tavishi.desktop.sidebarGrouping',
  'tavishi.desktop.sidebarGrouping.allProfiles',
  'tavishi.desktop.sidebarHideMessaging',
  'tavishi.desktop.sidebarRowMeta',
  'tavishi.desktop.sidebarShowAllSessions',
  'tavishi.desktop.sidebarShowArchived',
  'tavishi.desktop.sidebarSortKey',
  // Status bar.
  'tavishi.desktop.statusbarHidden.v2',
  'tavishi.desktop.statusbarOrder.v1',
  'tavishi.desktop.statusbarVisible.v2',
  // Transcript and tools.
  'tavishi.desktop.hideThreadTimeline',
  'tavishi.desktop.reasoning.collapsedByDefault',
  'tavishi.desktop.toolView.hideCodeDiffs',
  'tavishi.desktop.toolView.technical',
  // Shell, panes and behaviour.
  'tavishi.desktop.alwaysExternalLinks.v1',
  'tavishi.desktop.capabilities.catalogCardView',
  'tavishi.desktop.composerPopout.enabled',
  'tavishi.desktop.composerPopout.gesturesEnabled',
  'tavishi.desktop.files.showIgnored',
  'tavishi.desktop.keybinds',
  'tavishi.desktop.layoutPresets.v2',
  'tavishi.desktop.panesFlipped',
  'tavishi.desktop.tabStripDefault',
  'tavishi.desktop.titlebarAppActions',
  // Guidance: what the user already skipped, saw or dismissed does not come
  // back in every new browser or origin (#145600).
  'tavishi-onboarding-skipped-v1',
  'tavishi.desktop.guidance.v1',
  'tavishi.desktop.tips.last.v1',
  'tavishi.desktop.tips.next.v1',
  'tavishi.desktop.tips.retired.v1',
  'tavishi.desktop.tips.rotation.v1',
  'tavishi.desktop.tips.shownAt.v1',
  'tavishi.desktop.tours.v1',
  // Sound and media.
  'tavishi.desktop.autoSpeakReplies',
  'tavishi.desktop.completionSoundVariantId',
  'tavishi.desktop.completionSoundVolume',
  'tavishi.desktop.hapticsMuted',
  'tavishi.desktop.videoPlaybackSpeed',
  // Model picker.
  'tavishi.desktop.collapsed-providers',
  'tavishi.desktop.favorite-models',
  // visible-models is a diff against known-models: they only make sense together.
  'tavishi.desktop.known-models',
  'tavishi.desktop.model-presets',
  'tavishi.desktop.visible-models'
])

/** Families whose scope rides in the key suffix (gateway aliases/order/collapsed). */
const SHARED_PREFIXES: readonly string[] = ['tavishi.desktop.sidebar.gatewayGroups.v1.']

export function isSharedPreferenceKey(key: string): boolean {
  return SHARED_KEYS.has(key) || SHARED_PREFIXES.some(prefix => key.startsWith(prefix))
}
