// Live preview (lib/analyzeWebsiteStream.ts): which browser errors to wait out and retry.
// Pure: no imports, so node --test can load it directly (tests/previewRetry.test.mjs).

function messageOf(error: unknown): string {
  return (error instanceof Error ? error.message : String(error ?? '')).toLowerCase()
}

/**
 * The page reloaded or redirected under us: its execution context was destroyed, or its main frame was
 * swapped ("Attempted to use detached Frame", Ticket 2 P2-07). Wait for the new page and retry on the same tab.
 */
export function isPageResetError(error: unknown): boolean {
  const m = messageOf(error)
  return (
    m.includes('execution context was destroyed') ||
    m.includes('cannot find context with specified id') ||
    m.includes('execution context is not available') ||
    m.includes('detached frame') ||
    m.includes('frame was detached')
  )
}

/**
 * The mobile shot failed on the shared tab and one more try in a new tab can work: a page reset, or the tab
 * itself closed. Not when the whole browser is gone ("Connection closed") or the site refuses us.
 */
export function needsFreshTab(error: unknown): boolean {
  if (isPageResetError(error)) return true
  const m = messageOf(error)
  if (m.includes('connection closed')) return false
  return m.includes('target closed') || m.includes('session closed')
}

/**
 * /api/locate (ticket 11, loopearplugs.com on Vercel): worth one more run in a new browser. The page was swapped
 * under us, or the browser, the tab or the page's process went away. Not for a store that refuses us or a slow page.
 */
export function brokeUnderUs(error: unknown, browserGone: boolean): boolean {
  if (browserGone || isPageResetError(error)) return true
  const m = messageOf(error)
  return m.includes('connection closed') || m.includes('target closed') || m.includes('session closed') || m.includes('page crashed')
}
