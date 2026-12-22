// Checkpoints that are facts, not opinions: measured in the page code so they never vary
// between runs. Each returns a verdict, or null to leave the call to the model
// (when the measurement is not conclusive).
import type { Evidence } from './capture'
import type { Verdict } from './judge'

type F = Record<string, any>
type Measure = (ev: Evidence, f: F) => Omit<Verdict, 'id'> | null

const SOCIAL = /instagram|facebook|tiktok|youtube|pinterest|linkedin|twitter|x\.com|threads/i
const SEARCH = /search|zoek|recherch|buscar|busca|suche|cerca|szukaj|sök|søg/i

/** One Shopify variant and no option pickers on the page. Kits and bundles (one variant in Shopify,
 * with a colour or size picker per item, e.g. Wild One's harness kit) still let the shopper choose. */
function singleVersion(v: any) {
  return !!v && v.total === 1 && !(v.pickers > 0)
}

/** The store sells fewer products than `under`: search checkpoints do not apply. Count from Shopify's products.json. */
function smallCatalog(f: F, under: number) {
  const n = f.catalogSize
  if (typeof n !== 'number' || n >= under) return null
  return { answer: 'na' as const, evidence: `The store sells ${n} product${n === 1 ? '' : 's'}: shoppers can see the whole range from the menu, so search matters little here.` }
}

export const MEASURED: Record<string, Measure> = {
  // Are tap targets (buttons, links) large enough? (phone; links inside running text are exempt)
  recXGNziP5Vz4r5bD: (ev) => {
    const t = (ev.mobileFacts as F)?.probes?.tapTargets
    if (!t || t.total < 15) return null
    const share = t.small / t.total
    const ex = t.examples?.length ? ` (for example ${t.examples.slice(0, 3).map((e: string) => `"${e}"`).join(', ')})` : ''
    if (share <= 0.05) return { answer: 'pass', evidence: `On a phone, ${t.total - t.small} of ${t.total} buttons and links are big enough or spaced far enough apart to tap without hitting a neighbor.` }
    if (share >= 0.15 && t.small >= 6) return { answer: 'fail', evidence: `On a phone, ${t.small} of ${t.total} buttons and links are under 24px with another target right next to them${ex}, which causes mis-taps.` }
    return null
  },

  // Are unnecessary redirects minimized? (the way in, and the menu and footer links)
  reciIqr6dppb76SqL: (_ev, f) => {
    const p = f.probes
    if (!p || !p.linkRedirects || p.linkRedirects.checked < 4) return null
    const n = p.linkRedirects.redirected.length
    if (p.entryRedirects >= 2) return { answer: 'fail', evidence: `Opening the page went through ${p.entryRedirects} redirects before landing, which adds a delay to every visit from that link.` }
    if (n >= 3) return { answer: 'fail', evidence: `${n} of ${p.linkRedirects.checked} menu and footer links redirect before landing (e.g. ${p.linkRedirects.redirected.slice(0, 2).join(', ')}): point them at the final URL.` }
    if (n <= 1 && p.entryRedirects <= 1) return { answer: 'pass', evidence: n ? `${p.linkRedirects.checked - n} of the ${p.linkRedirects.checked} menu and footer links we checked go straight to their page; one redirects once.` : `The ${p.linkRedirects.checked} menu and footer links we checked go straight to their page, without redirects.` }
    return null
  },

  // Are third-party scripts and apps minimized? (hosts the page asks scripts from, the platform excluded)
  rec0ceXwiHz4HiVM5: (_ev, f) => {
    const hosts: string[] | undefined = f.network?.thirdPartyScripts
    if (!Array.isArray(hosts)) return null
    if (hosts.length <= 10) return { answer: 'pass', evidence: `The page loads scripts from ${hosts.length} outside services, a light load.` }
    if (hosts.length >= 20) return { answer: 'fail', evidence: `The page loads scripts from ${hosts.length} outside services (${hosts.slice(0, 5).join(', ')}…). Each one slows the page; remove the apps you no longer use.` }
    return null
  },

  // Are the web fonts optimized? (font files the page asks for, and families in use)
  rech8DlQso3uFnGxE: (_ev, f) => {
    const files: string[] | undefined = f.network?.fontFiles
    const fam: string[] | undefined = f.probes?.fontFamilies
    if (!Array.isArray(files) || !Array.isArray(fam)) return null
    const old = files.filter((u) => /\.(ttf|otf|eot)$/i.test(u)).length
    if (files.length >= 12 || fam.length >= 5 || old > 0)
      return { answer: 'fail', evidence: `The page loads ${files.length} font files${fam.length ? ` across ${fam.length} famil${fam.length === 1 ? 'y' : 'ies'} (${fam.slice(0, 4).join(', ')})` : ''}${old ? `, ${old} of them in older formats instead of WOFF2` : ''}. Fewer fonts show text sooner.` }
    if (files.length <= 8 && fam.length <= 3) return { answer: 'pass', evidence: `The page loads ${files.length} font files${fam.length ? ` for ${fam.length} famil${fam.length === 1 ? 'y' : 'ies'} (${fam.join(', ')})` : ''}, in modern formats.` }
    return null
  },

  // Are icons and graphics crisp on high-resolution phone screens? (the logo: SVG, or an image with 2x pixels)
  recirnxnpZsdR8kMh: (ev) => {
    const l = (ev.mobileFacts as F)?.probes?.logo
    if (!l) return null
    if (l.kind === 'svg') return { answer: 'pass', evidence: 'The logo is an SVG, sharp on every screen.' }
    if (l.ratio >= 1.8) return { answer: 'pass', evidence: `The logo image has ${l.bestSource}px for ${l.width}px on screen: sharp on high-resolution phones.` }
    if (l.ratio < 1.3) return { answer: 'fail', evidence: `The logo image has only ${l.bestSource}px for ${l.width}px on screen, so it looks soft on high-resolution phones. Use an SVG or a 2x image.` }
    return null
  },

  // Does the tab title change when the shopper switches tabs?
  rec4FB41t10SPslqM: (_ev, f) => {
    // a measured "no change" is not proof: our tab switch is simulated, and some apps only react to a
    // real one or to a second visit. So no change is "couldn't check" (ticket 3: never "fail" on a
    // measurement that saw nothing), until a person confirms the store has no tab-title message.
    const t = f.probes?.tabTitle
    if (!t) return { answer: 'unknown', evidence: 'The tab title test did not run on this page, so we could not check it.' }
    if (t.changed) return { answer: 'pass', evidence: `When the shopper switches tabs, the title changes from "${t.before}" to "${t.after}".` }
    return { answer: 'unknown', evidence: `The tab title stayed "${t.before}" when we switched tabs, but our switch is simulated, so we could not confirm the store never changes it.` }
  },

  // Exit-intent capture on desktop
  rec6WruKWvBOCeFQj: (_ev, f) => {
    const x = f.probes?.exitIntent
    if (!x) return null
    if (x.shown) return { answer: 'pass', evidence: 'When the mouse leaves the page through the top, an offer or reminder appears.' }
    if (!x.popupTool) return { answer: 'fail', evidence: 'Nothing appears when the mouse leaves the page, and no pop-up tool is installed.' }
    return null // a pop-up tool is there but may only fire once per visitor: we cannot tell
  },

  // Are links styled to be clearly distinguishable from regular text? (links inside running text)
  recakyzDaPUM9FbXZ: (_ev, f) => {
    const l = f.probes?.links
    if (!l || l.inline < 3) return null
    const share = l.distinct / l.inline
    if (share >= 0.8) return { answer: 'pass', evidence: `${l.distinct} of ${l.inline} links inside text have their own color, underline or weight.` }
    if (share <= 0.4) return { answer: 'fail', evidence: `Only ${l.distinct} of ${l.inline} links inside text look different from the text around them.` }
    return null
  },

  // Do site forms use the right input types? (email fields open the email keyboard)
  recdK25UxUaLUxNpj: (ev) => {
    const e: F[] | undefined = (ev.mobileFacts as F)?.probes?.emailFields
    if (!Array.isArray(e) || !e.length) return null
    const bad = e.filter((x) => x.type !== 'email' && x.inputmode !== 'email')
    if (!bad.length) return { answer: 'pass', evidence: `The email field${e.length > 1 ? 's' : ''} on the page open${e.length > 1 ? '' : 's'} the email keyboard on a phone.` }
    return { answer: 'fail', evidence: `${bad.length} email field${bad.length > 1 ? 's open' : ' opens'} the plain text keyboard on a phone (input type "${bad[0].type}"), so shoppers hunt for the @.` }
  },

  // On mobile, does the header stay out of the way while scrolling but come back?
  recioIHrJVb0beqd7: (ev) => {
    const h = (ev.mobileFacts as F)?.probes?.header
    if (!h) return null
    if (!h.down.visible && h.up.visible) return { answer: 'pass', evidence: 'On a phone the header hides while scrolling down and comes back on scrolling up.' }
    if (h.down.visible && h.down.height <= 64) return { answer: 'pass', evidence: `On a phone the header stays as a slim bar (${h.down.height}px) while scrolling.` }
    if (h.down.visible && h.down.height >= 110) return { answer: 'fail', evidence: `On a phone a ${h.down.height}px header stays on screen while scrolling, covering a large part of the page.` }
    if (!h.down.visible && !h.up.visible) return { answer: 'fail', evidence: 'On a phone the header scrolls away and does not come back when scrolling up, so the menu and cart are only reachable at the top.' }
    return null
  },

  // Is video content optimized?
  recBOqpDJKwLNtjM1: (ev, f) => {
    const v: F[] | null | undefined = f.probes?.videos
    const embeds = (ev.mobileFacts as F)?.videos?.count ?? 0
    if (!Array.isArray(v)) return null
    if (!v.length && !embeds) return { answer: 'na', evidence: 'There is no video on this page.' }
    if (!v.length) return null
    const sound = v.filter((x) => x.autoplay && !x.muted)
    const eager = v.filter((x) => !x.aboveFold && !x.lazy && x.preload !== 'none' && x.preload !== 'metadata')
    if (sound.length) return { answer: 'fail', evidence: `${sound.length} video${sound.length > 1 ? 's play' : ' plays'} automatically with sound.` }
    if (eager.length) return { answer: 'fail', evidence: `${eager.length} video${eager.length > 1 ? 's' : ''} below the first screen start loading with the page instead of when the shopper scrolls to ${eager.length > 1 ? 'them' : 'it'}.` }
    return { answer: 'pass', evidence: `${v.length} video${v.length > 1 ? 's are' : ' is'} muted when autoplaying and only load${v.length > 1 ? '' : 's'} when needed.` }
  },

  // Does the site pass Google's Core Web Vitals on mobile?
  rec7nzBOS46ENhUiQ: (_ev, f) => {
    const p = f.pageSpeed
    const x = p?.field
    if (!x || x.lcpMs == null || x.cls == null) return null
    const bad: string[] = []
    if (x.lcpMs > 2500) bad.push(`largest image or text appears after ${(x.lcpMs / 1000).toFixed(1)}s (good: 2.5s)`)
    if (x.inpMs != null && x.inpMs > 200) bad.push(`taps take ${x.inpMs}ms to respond (good: 200ms)`)
    if (x.cls > 0.1) bad.push(`layout shift ${x.cls} (good: 0.1)`)
    const scope = x.scope === 'page' ? 'this page' : 'the whole site'
    if (!bad.length) return { answer: 'pass', evidence: `Google's data from real phone visitors to ${scope}: all Core Web Vitals are good (LCP ${(x.lcpMs / 1000).toFixed(1)}s${x.inpMs != null ? `, INP ${x.inpMs}ms` : ''}, CLS ${x.cls}).` }
    return { answer: 'fail', evidence: `Google's data from real phone visitors to ${scope}: ${bad.join('; ')}.` }
  },

  // Does the hero load fast on mobile (LCP)?
  recOxBLy8NfUAjKfS: (_ev, f) => {
    const p = f.pageSpeed
    const ms = p?.field?.lcpMs ?? p?.lab?.lcpMs
    if (typeof ms !== 'number') return null
    const src = p?.field?.lcpMs != null ? "Google's data from real phone visitors" : "Google's lab test on a mid-range phone"
    if (ms <= 2500) return { answer: 'pass', evidence: `${src}: the main image or text appears after ${(ms / 1000).toFixed(1)}s (good: 2.5s or less).` }
    return { answer: 'fail', evidence: `${src}: the main image or text appears after ${(ms / 1000).toFixed(1)}s, slower than the 2.5s Google counts as good.` }
  },

  // Do you use pure black for text or backgrounds? (pass = no pure black)
  recSs12TogM60Mf6w: (_ev, f) => {
    const t = f.pureBlack?.textElements
    const b = f.pureBlack?.backgroundElements
    if (typeof t !== 'number') return null
    if (t >= 10 || b >= 3)
      return { answer: 'fail', evidence: `Pure black (#000000) is used on ${t} text elements${b ? ` and ${b} backgrounds` : ''}. A soft dark tone like #222 reads easier.` }
    if (t <= 3 && b <= 1) return { answer: 'pass', evidence: 'Text and backgrounds use softer dark tones, not pure black.' }
    return null
  },

  // Is lazy loading enabled for images and videos?
  rec3kmxGigBELSAlu: (_ev, f) => {
    const total = f.images?.total
    const lazy = f.images?.lazyLoaded
    if (typeof total !== 'number' || total < 5) return null
    const share = lazy / total
    if (share >= 0.3) return { answer: 'pass', evidence: `${lazy} of ${total} images load only when needed (lazy loading).` }
    return { answer: 'fail', evidence: `Only ${lazy} of ${total} images are lazy loaded, so the page downloads images shoppers may never see.` }
  },

  // Does the footer display social media links?
  recXqQmYLbyuIil2a: (_ev, f) => {
    if (!f.footer) return null
    const hosts = Array.from(new Set((f.footer.links as string[]).map((l) => (l.match(SOCIAL) || [])[0]).filter(Boolean))) as string[]
    if (hosts.length) return { answer: 'pass', evidence: `The footer links to ${hosts.map((h) => h[0].toUpperCase() + h.slice(1).toLowerCase()).join(', ')}.` }
    return null
  },

  // Is there a visible newsletter subscription form in the footer?
  recjK9IQ0T4rpu4iu: (_ev, f) => {
    if (!f.footer) return null
    if ((f.footer.inputs as string[]).some((i) => /^email|mail|newsletter|subscribe/i.test(i))) return { answer: 'pass', evidence: 'The footer has an email field to join the newsletter.' }
    return null
  },

  // Does the cart icon display the number of items currently in the cart?
  recdkYxD8QVU9j14p: (ev) => {
    const m = ev.cartTest?.match(/cart icon now shows "(\d+)"/)
    if (m && Number(m[1]) >= 1) return { answer: 'pass', evidence: `After adding a product, the cart icon shows "${m[1]}".` }
    return null
  },

  // Does the footer have a "Back to Top" button for easy navigation?
  recKjEZrP38rjqCoY: (_ev, f) => {
    if (f.backToTopControl === true) return { answer: 'pass', evidence: 'There is a back to top control at the bottom of the page.' }
    if (f.backToTopControl === false && f.footer) return { answer: 'fail', evidence: 'There is no back to top button, so long pages need a lot of scrolling back up.' }
    return null
  },

  // Is there a clear and accessible "Search" button or icon?
  recjEVPpCRkdi17EE: (_ev, f) => {
    const controls: string[] = f.header?.controls || []
    if (controls.some((c) => SEARCH.test(c))) return { answer: 'pass', evidence: 'The header has a search icon or field.' }
    return null
  },

  // Is the logo clickable and linked to the homepage?
  recYUxusypKnfViyM: (ev, f) => {
    const controls: string[] = f.header?.controls || []
    let origin = ''
    try {
      origin = new URL(ev.finalUrl).origin
    } catch {}
    const home = controls.find((c) => /logo/i.test(c) && (/ href=\/(\s|$)/.test(c) || / href=\/[a-z]{2}(-[a-z]{2})?\/?(\s|$)/i.test(c) || (origin && c.includes(` href=${origin}/ `)) || (origin && new RegExp(` href=${origin.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}/?(\\s|$)`).test(c))))
    if (home) return { answer: 'pass', evidence: 'The logo links back to the homepage.' }
    return null
  },

  // ── Draft checkpoints measured from the page code (Nov 2026) ──────────────────────────

  // Are all images labeled with alt text for accessibility and SEO purposes?
  rechriROBfHKhi1MQ: (_ev, f) => {
    const lh = f.pageSpeed?.a11y
    if (lh?.imageAlt === 1) return { answer: 'pass', evidence: 'Every image on the page has alt text (Google PageSpeed check).' }
    if (lh?.imageAlt === 0 && (lh.imageAltMissing || 0) >= 2) return { answer: 'fail', evidence: `${lh.imageAltMissing} images have no alt text (Google PageSpeed), so screen readers and Google cannot tell what they show.` }
    const total = f.images?.total
    const missing = f.images?.missingAlt
    if (typeof total !== 'number' || total < 3) return null
    if (missing === 0) return { answer: 'pass', evidence: `All ${total} images on the page have alt text.` }
    if (missing / total > 0.1) return { answer: 'fail', evidence: `${missing} of ${total} images have no alt text, so screen readers and Google cannot tell what they show.` }
    return null
  },

  // Is Product structured data (price, availability, rating) present for Google?
  rec4LzeEPZLP5xBvn: (_ev, f) => {
    const types: string[] = (f.structuredData || []).flat().map(String)
    if (types.some((t) => /^Product(Group)?$/i.test(t))) return { answer: 'pass', evidence: 'The page has Product structured data for Google.' }
    if (Array.isArray(f.structuredData)) return { answer: 'fail', evidence: 'The page has no Product structured data, so Google cannot show price, stock or rating in search results.' }
    return null
  },

  // Does each product page have its own clear title and description for Google results? (the <title> and the
  // meta description, compared with the product's name, the homepage and one other product of the store)
  rec9A2ytNFmDVzM40: (_ev, f) => {
    const s = f.seoTags as { title: string; description: string | null; productName: string; home: { title: string; description: string | null } | null; other: { title: string; description: string | null } | null } | undefined
    if (!s) return null
    const norm = (t: string | null | undefined) => (t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
    const title = norm(s.title)
    const desc = norm(s.description)
    const words = (t: string) => t.split(' ').filter((w) => w.length > 2)
    // the title names the product: most of the product name's words are in it
    const nameWords = words(norm(s.productName))
    const named = nameWords.length > 0 && nameWords.filter((w) => title.includes(w)).length / nameWords.length >= 0.6
    const sameAsHome = (a: string, b: string | null | undefined) => !!a && a === norm(b)
    const quote = (t: string | null) => `"${(t || '').slice(0, 90)}${(t || '').length > 90 ? '…' : ''}"`
    if (s.description === null || !desc)
      return { answer: 'fail', evidence: `The product page has no meta description, so Google picks random text from the page for the line under the title. Page title: ${quote(s.title)}.` }
    if (title && sameAsHome(title, s.home?.title))
      return { answer: 'fail', evidence: `The product page uses the same title as the homepage (${quote(s.title)}), so Google does not show the product's name.` }
    if (sameAsHome(desc, s.home?.description))
      return { answer: 'fail', evidence: `The product page uses the homepage's meta description (${quote(s.description)}) instead of one about this product.` }
    if (sameAsHome(desc, s.other?.description))
      return { answer: 'fail', evidence: `The meta description (${quote(s.description)}) is the same on other products of the store, so it says nothing about this one.` }
    if (named && desc.length >= 50)
      return { answer: 'pass', evidence: `The product page has its own title (${quote(s.title)}) and a meta description about the product (${quote(s.description)}).` }
    return null
  },

  // When a product link is shared, does the preview show the product image, name and price? (Open Graph tags)
  // Airtable: product share image + a title naming it → pass; no share image, or the logo / homepage image → fail.
  reccq6hbLRpKmxRqN: (_ev, f) => {
    const s = f.seoTags as { productName: string; og?: { image: string | null; title: string | null }; home?: { ogImage?: string | null } | null; other?: { ogImage?: string | null } | null } | undefined
    if (!s?.og) return null
    const norm = (t: string | null | undefined) => (t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
    const file = (u: string | null | undefined) => (u || '').split('?')[0].replace(/^https?:/, '').replace(/_\d+x\d*(?=\.)|_\d*x\d+(?=\.)/, '')
    if (!s.og.image) return { answer: 'fail', evidence: 'The product page sets no share image (og:image), so a shared link shows no picture of the product, or a random one.' }
    const img = file(s.og.image)
    if (/logo/i.test(img.split('/').pop() || '')) return { answer: 'fail', evidence: 'The share image (og:image) is the store logo, not a picture of the product.' }
    if (s.home?.ogImage && img === file(s.home.ogImage)) return { answer: 'fail', evidence: 'The product page shares the same image as the homepage, so a shared link does not show this product.' }
    if (s.other?.ogImage && img === file(s.other.ogImage)) return { answer: 'fail', evidence: 'Every product shares the same image (og:image), so a shared link does not show this product.' }
    const words = norm(s.productName).split(' ').filter((w) => w.length > 2)
    const title = norm(s.og.title)
    const named = words.length > 0 && words.filter((w) => title.includes(w)).length / words.length >= 0.6
    if (named) return { answer: 'pass', evidence: `A shared link shows the product's own picture and its name ("${(s.og.title || '').slice(0, 70)}").` }
    if (!s.og.title) return null
    return null
  },

  // Do icon-only buttons (search, cart, menu, close) have a label for screen readers? (header and open
  // dialogs, desktop and phone). Airtable: all named → pass; search, cart, menu or close unnamed → fail.
  reco4YnNSMmq5oBep: (ev, f) => {
    type Icon = { kind: string; named: boolean; name: string; where: string }
    const d: Icon[] | undefined = f.pageChecks?.icons
    const m: Icon[] | undefined = (ev.mobileFacts as F)?.pageChecks?.icons
    if (!d && !m) return null
    const all = [...(d || []), ...(m || [])]
    if (!all.length) return null
    const MAIN = ['search', 'cart', 'menu', 'close']
    const missing = Array.from(new Set(all.filter((i) => !i.named && MAIN.includes(i.kind)).map((i) => i.kind)))
    if (missing.length) return { answer: 'fail', evidence: `The ${missing.join(', ')} icon${missing.length > 1 ? 's have' : ' has'} no label for screen readers, so a blind shopper hears only "button" or "link".` }
    // the checkpoint is about the search, cart, menu and close icons: an unlabelled logo link does not block a pass
    if (all.some((i) => MAIN.includes(i.kind)) && all.filter((i) => MAIN.includes(i.kind) || i.kind === 'account').every((i) => i.named)) {
      const named = Array.from(new Set(all.filter((i) => MAIN.includes(i.kind)).map((i) => `${i.kind} ("${i.name}")`))).slice(0, 4)
      return { answer: 'pass', evidence: `The header's icon buttons have labels for screen readers${named.length ? `: ${named.join(', ')}` : ''}.` }
    }
    return null
  },

  // Do videos stay silent until the shopper turns sound on? Airtable: no video → not relevant; a video
  // playing with sound on load → fail; autoplaying videos muted → pass.
  recU8E5qJOz0455dt: (ev, f) => {
    const d = f.pageChecks?.videos as { total: number; playingWithSound: number; playingMuted: number } | undefined
    const m = (ev.mobileFacts as F)?.pageChecks?.videos as typeof d
    if (!d && !m) return null
    const loud = (d?.playingWithSound || 0) + (m?.playingWithSound || 0)
    const total = Math.max(d?.total || 0, m?.total || 0)
    if (loud) return { answer: 'fail', evidence: 'A video starts playing with sound as soon as the page opens.' }
    if (!total) return { answer: 'na', evidence: 'The page has no video.' }
    const muted = (d?.playingMuted || 0) + (m?.playingMuted || 0)
    return { answer: 'pass', evidence: muted ? 'The videos that play on their own are muted: sound starts only when the shopper turns it on.' : 'No video plays on its own when the page opens.' }
  },

  // Is there a "Track my order" link in the header, footer or help menu that works without an account?
  // AI + measured: a clear link decides here; anything else goes to the model with the fact.
  recwUrPT3ImIW25Bj: (_ev, f) => {
    const t = f.pageChecks?.trackOrder as { lang: string; links: { text: string; where: string; account: boolean }[] } | undefined
    if (!t) return null
    const open = t.links.filter((l) => !l.account)
    if (open.length) return { answer: 'pass', evidence: `The ${open[0].where} has an order tracking link ("${open[0].text || 'Track order'}") that works without logging in.` }
    return null
  },

  // Can customers log in with a one-time email code instead of a password? (the store's login address)
  recnN4ORFMdnLu75U: (_ev, f) => {
    const l = f.login as { kind: string; detail: string } | null | undefined
    if (!l) return null
    if (l.kind === 'code') return { answer: 'pass', evidence: 'Customers log in with their email and a one-time code (Shopify customer accounts), no password to remember.' }
    if (l.kind === 'password+shop') return { answer: 'pass', evidence: 'The login asks for a password, but also offers "Sign in with Shop", which sends a one-time code.' }
    if (l.kind === 'password') return { answer: 'fail', evidence: 'The login only works with a password: shoppers who forgot it have to reset it before they can see their orders.' }
    if (l.kind === 'none') return { answer: 'na', evidence: 'The store has no customer accounts.' }
    return null
  },

  // Can the shopper zoom into product images to see fine details? (desktop: hover, click, zoom button)
  reckvvOz1p1ZbqVVZ: (_ev, f) => {
    const z = f.zoom as { zoom: string; shownPx?: number; filePx?: number; detail: string } | null | undefined
    if (!z) return { answer: 'unknown', evidence: 'The image zoom test did not run on this page, so we could not check it.' }
    if (z.zoom === 'hover' || z.zoom === 'lightbox') {
      // blurry: the image file is much smaller than the zoomed view shows it
      if (z.filePx && z.shownPx && z.filePx < z.shownPx * 0.75) return { answer: 'fail', evidence: `The zoomed image is blurry: the file is ${z.filePx}px wide but shown ${z.shownPx}px wide.` }
      return { answer: 'pass', evidence: z.zoom === 'hover' ? 'The product image zooms in when the mouse moves over it.' : /double/.test(z.detail || '') ? 'Double-clicking the product image zooms in to see the details.' : 'Clicking the product image opens a larger view to see the details.' }
    }
    // nothing detected is not proof there is no zoom (a custom gallery, a zoom behind another control):
    // ticket 3 says a measurement that saw nothing is "couldn't check", never "fail"
    if (z.zoom === 'none') return { answer: 'unknown', evidence: `We found no zoom on the main product image (${z.detail}), but some galleries zoom in ways we cannot trigger, so we could not confirm it.` }
    return { answer: 'unknown', evidence: z.detail === 'took too long' ? 'The image zoom test took too long on this page, so we could not check it.' : `The image zoom test was unclear on this page (${z.detail}), so we could not check it.` }
  },

  // Keyboard: can you see where you are (visible focus)? 15 Tab presses from the top, desktop.
  // Airtable: a visible change on each link and button → pass; focus invisible on the main ones → fail.
  recvYVNn9bWckSevA: (_ev, f) => {
    const c = f.focus as { checked: number; changed: number; unchanged: string[] } | null | undefined
    if (!c || c.checked < 5) return null
    const share = c.changed / c.checked
    if (share >= 0.8) return { answer: 'pass', evidence: `Pressing Tab shows where you are: ${c.changed} of the ${c.checked} links and buttons we reached get a visible outline or style change.` }
    if (share <= 0.3) return { answer: 'fail', evidence: `Pressing Tab moves through the page without showing where you are: ${c.checked - c.changed} of the ${c.checked} links and buttons we reached look the same when focused${c.unchanged.length ? ` (for example ${c.unchanged.slice(0, 3).map((n) => `"${n}"`).join(', ')})` : ''}.` }
    return null
  },

  // Does the 404 page help the shopper continue? (a made-up product link, read in the background)
  // Airtable: header kept + at least two of search box, category links, products → pass; only an error
  // message or a single "back to home" button, or every missing link sent to the homepage → fail.
  rec9lknItJPbEZ4Hf: (_ev, f) => {
    const n = f.deadEnds?.notFound as import('./capture').DeadEndPage | null | undefined
    if (!n || n.wall) return null
    if (n.toHome) return { answer: 'fail', evidence: 'A link to a page that does not exist sends the shopper to the homepage without saying so, instead of a page that explains it and helps them on.' }
    if (n.status !== 404 || !n.main) return null
    const ways = [n.search && 'a search box', n.collections >= 2 && 'category links', n.products >= 2 && 'products'].filter(Boolean) as string[]
    if (n.header && ways.length >= 2) return { answer: 'pass', evidence: `The "page not found" page keeps the header and offers ${ways.join(' and ')}, so the shopper can carry on.` }
    if (!n.search && n.products === 0 && n.collections <= 1 && n.links <= 1) return { answer: 'fail', evidence: `The "page not found" page only shows an error message${n.links === 1 ? ' and one button' : ''}: no search box, categories or products to continue with.` }
    return null
  },

  // Does a search with no results offer a way forward? (a nonsense word searched in the background)
  // Airtable: two ways forward (spelling suggestion, products, categories, contact) → pass; only "nothing
  // found" → fail; fewer than 20 products or no search → not relevant.
  recEwhpkC7Fpe6drp: (_ev, f) => {
    const small = smallCatalog(f, 20)
    if (small) return small
    const r = f.deadEnds?.noResults as import('./capture').DeadEndPage | null | undefined
    // only a page that says it found nothing (a fuzzy search may still list products)
    if (!r || r.wall || r.status !== 200 || !r.main || !r.noResultsText) return null
    const ways = [r.suggestion && 'a spelling suggestion', r.products >= 2 && 'products', r.collections >= 2 && 'category links', r.contact > 0 && 'a way to contact the store'].filter(Boolean) as string[]
    if (ways.length >= 2) return { answer: 'pass', evidence: `A search that finds nothing still offers ${ways.join(' and ')}.` }
    // a search app may fill the page in after it loads: the screenshot decides
    if (r.app) return null
    if (!ways.length) return { answer: 'fail', evidence: 'A search that finds nothing only says so: no suggestion, products, categories or contact to carry on with.' }
    return null
  },

  // Do dead-end pages offer a next step? The broad checkpoint: the 404 page and the no-results search
  // above decide it. Either a bare dead end → fail; both helpful → pass; otherwise the model.
  rec2NXZ5QTVyDYSua: (ev, f) => {
    const nf = MEASURED.rec9lknItJPbEZ4Hf(ev, f)
    const nr = f.deadEnds?.noResults ? MEASURED.recEwhpkC7Fpe6drp(ev, { ...f, catalogSize: undefined }) : null
    const bad = [nf, nr].find((v) => v?.answer === 'fail')
    if (bad) return bad
    if (nf?.answer === 'pass' && nr?.answer === 'pass') return { answer: 'pass', evidence: `${nf.evidence} ${nr.evidence}` }
    // one of the two judged helpful and the other not judgeable (a search app, a fuzzy search that still
    // lists products, a small catalogue): the one we could judge decides
    const decided = nf?.answer === 'pass' ? nf : nr?.answer === 'pass' ? nr : null
    const other = decided === nf ? nr : nf
    if (decided && (!other || other.answer === 'na' || other.answer === 'unknown'))
      return { answer: 'pass', evidence: `${decided.evidence} (${decided === nf ? 'The search with no results' : 'The "page not found" page'} could not be judged.)` }
    // say why, instead of a bare "could not measure"
    const n = f.deadEnds?.notFound as import('./capture').DeadEndPage | null | undefined
    const why404 = !n ? 'the "page not found" page was not checked' : n.wall ? 'the "page not found" page was blocked' : n.status !== 404 || !n.main ? 'the "page not found" page shows no readable content' : `the "page not found" page offers only part of a way forward (${[n.search && 'a search box', n.collections >= 2 && 'category links', n.products >= 2 && 'products'].filter(Boolean).join(', ') || `${n.links} link${n.links === 1 ? '' : 's'}`}${n.header ? '' : ', no header'})`
    const r = f.deadEnds?.noResults as import('./capture').DeadEndPage | null | undefined
    const whyNr = !r ? 'the search with no results was not checked' : r.wall ? 'the search with no results was blocked' : !r.noResultsText ? 'the search for a nonsense word did not say "no results" (it may still list products)' : r.app ? 'a search app fills the no-results page after it loads' : 'the no-results page offers only part of a way forward'
    return { answer: 'unknown', evidence: `Not a bare dead end, but we could not judge it: ${why404}, and ${whyNr}.` }
  },

  // Is the text readable (contrast 4.5:1, 3:1 for large text)? Body text, prices and the add-to-cart
  // button, each against the colour behind it (text over pictures is skipped). Airtable: all reach the
  // ratio → pass; body text, prices or the main button below → fail.
  recLak6GbIWdNz9I6: (_ev, f) => {
    const c = f.contrast as import('./capture').ContrastCheck | null | undefined
    if (!c) return { answer: 'unknown', evidence: 'The text colours could not be read on this page, so we could not check the contrast.' }
    const say = (g: import('./capture').ContrastGroup, what: string) => g.worst ? `${what} ("${g.worst.text}") is ${g.worst.ratio}:1 against its background, under the ${g.worst.need}:1 needed` : ''
    if (c.button.low) return { answer: 'fail', evidence: `${say(c.button, 'The add-to-cart button text')}.` }
    if (c.price.checked && c.price.low / c.price.checked >= 0.5) return { answer: 'fail', evidence: `${say(c.price, 'The price')}.` }
    // one line between pass and fail (20 % of body text too light), so a page we could read always gets an answer
    if (c.body.checked >= 6 && c.body.low / c.body.checked >= 0.2) return { answer: 'fail', evidence: `${c.body.low} of the ${c.body.checked} blocks of body text we checked are too light to read easily${c.body.worst ? `, for example "${c.body.worst.text}" at ${c.body.worst.ratio}:1 (${c.body.worst.need}:1 needed)` : ''}.` }
    // homepages and collection pages have no add-to-cart button and often no price: body text alone decides there
    if (c.body.checked >= 3 && c.body.low / c.body.checked < 0.2) {
      const parts = [`${c.body.checked - c.body.low} of ${c.body.checked} text blocks`, c.price.checked ? `${c.price.checked - c.price.low} of ${c.price.checked} price${c.price.checked === 1 ? '' : 's'}` : '', c.button.checked ? 'the add-to-cart button' : ''].filter(Boolean)
      return { answer: 'pass', evidence: `Text is readable: ${parts.join(', ')} reach the contrast needed (4.5:1, 3:1 for large text).${c.body.low || c.price.low ? ` A few light exceptions${c.body.worst ? `, such as "${c.body.worst.text}" at ${c.body.worst.ratio}:1` : ''}.` : ''}` }
    }
    return { answer: 'unknown', evidence: c.body.checked ? `Only ${c.body.checked} block${c.body.checked === 1 ? '' : 's'} of plain text on a plain background could be read on this page (text over pictures is skipped), too little to judge.` : 'No text on a plain background could be read on this page (text over pictures is skipped), so we could not check the contrast.' }
  },

  // Are recent reviews shown (newest within 3 months)? The dates the review widget prints.
  // Airtable: one review in the last 3 months → pass; newest older than 6 months → fail.
  rec8XAYwontruAjn9: (_ev, f) => {
    const r = f.reviewDates as import('./capture').ReviewDates | null | undefined
    if (!r || !r.dates || r.newestDaysMin === null || r.newestDaysMax === null) return null
    const ago = (d: number) => (d < 1 ? 'today' : d < 45 ? `${d} day${d === 1 ? '' : 's'} ago` : `about ${Math.round(d / 30.4)} months ago`)
    if (r.newestDaysMax <= 92) return { answer: 'pass', evidence: `The newest review shown is from ${ago(r.newestDaysMax)}${r.app ? ` (${r.app})` : ''}: shoppers see the product is still bought and reviewed.` }
    if (r.newestDaysMin > 183) return { answer: 'fail', evidence: `The newest review shown is from ${ago(r.newestDaysMin)}${r.app ? ` (${r.app})` : ''}: old reviews make shoppers wonder if the product still sells.` }
    return null
  },

  // Does a filter update the products without a full page reload? (collection page, desktop, one filter clicked)
  // Airtable: updates without a reload, active filters as removable chips → pass; reloads and closes the
  // panel, or no way to see and remove active filters → fail; no filters → not relevant.
  recXEoY42x4W6qMHr: (_ev, f) => {
    const x = f.collectionNav?.filter as import('./capture').CollectionNav['filter'] | undefined
    if (!x) return null
    if (!x.found) return x.anyFilterUi ? null : { answer: 'na', evidence: 'The collection page has no filters.' }
    if (x.stayed && (x.gridChanged || x.urlChanged) && x.chips) return { answer: 'pass', evidence: `Clicking the "${x.label}" filter updated the products without reloading the page, and the active filter shows as a chip to remove.` }
    // a reload counts only when the filter shows in the new address: proof our click applied it
    if (!x.stayed && !x.panelOpen && x.filterInUrl) return { answer: 'fail', evidence: `Clicking the "${x.label}" filter reloaded the whole page and closed the filter panel: to add a second filter the shopper starts over.` }
    return null
  },

  // After opening a product and pressing back, is the shopper where they were in the list? (desktop)
  // Airtable: same products at the same place → pass; back to the top or loaded products dropped → fail;
  // fewer than 8 products → not relevant.
  recyPpqNFeKRCelUJ: (_ev, f) => {
    const b = f.collectionNav?.back as import('./capture').CollectionNav['back'] | undefined
    if (!b) return null
    if (b.products < 8 && b.detail === 'fewer than 8 products') return { answer: 'na', evidence: `The collection shows ${b.products} products, so it fits on about one screen.` }
    if (/quick view|no product card|back led/.test(b.detail)) return null
    if (b.samePlace && b.productsAfter >= b.products * 0.9) return { answer: 'pass', evidence: 'After opening a product further down the list and pressing back, the shopper lands on the same spot, with the same products.' }
    if (b.beforeY > 600 && b.afterY < 150) return { answer: 'fail', evidence: 'After opening a product further down the list and pressing back, the page jumps back to the top: the shopper has to scroll down again to find their place.' }
    if (b.productsAfter < b.products * 0.7) return { answer: 'fail', evidence: `After pressing back, the list shows ${b.productsAfter} products instead of the ${b.products} loaded before: the shopper loses their place.` }
    return null
  },

  // On desktop, does a product card show a second image on hover? (collection pages: the first cards hovered)
  recZUvxgGB6npoWxc: (_ev, f) => {
    const c = f.cardHover as { cards: { handle: string; images: number | null; changed: boolean }[] } | null | undefined
    if (!c?.cards?.length) return null
    const changed = c.cards.filter((x) => x.changed).length
    const multi = c.cards.filter((x) => (x.images ?? 0) >= 2)
    if (changed >= Math.max(1, Math.ceil(c.cards.length / 2))) return { answer: 'pass', evidence: `Hovering a product card shows another image of the product (${changed} of the ${c.cards.length} cards we hovered).` }
    if (c.cards.every((x) => x.images === 1)) return { answer: 'na', evidence: 'The products we hovered have a single image each.' }
    if (changed === 0 && multi.length >= 2) return { answer: 'fail', evidence: `Hovering a product card changes nothing, although these products have more images (${multi.length} of the ${c.cards.length} cards we hovered).` }
    return null
  },

  // Desktop cart: does the checkout button react on hover and show a pointer? (measured in the open cart)
  recGtf0uyLiIAUc8S: (_ev, f) => {
    const h = f.checkoutHover as import('./capture').CheckoutHover | null | undefined
    if (!h) return null
    const where = h.where === 'drawer' ? 'cart drawer' : 'cart page'
    const pointer = h.cursor === 'pointer'
    if (h.changes.length && pointer) return { answer: 'pass', evidence: `Hovering the "${h.label}" button in the ${where} visibly changes it and shows a pointer cursor.` }
    if (!h.changes.length) return { answer: 'fail', evidence: `Hovering the "${h.label}" button in the ${where} changes nothing: same colour, border and shadow${pointer ? '' : ', and the cursor stays an arrow'}.` }
    return { answer: 'fail', evidence: `The "${h.label}" button in the ${where} changes on hover, but the cursor stays an arrow instead of a pointer.` }
  },

  // Phone cart: does the checkout button stay on screen while the cart scrolls? (one item in the cart)
  recpH3iBChfoPDvl4: (ev) => {
    const c = (ev.mobileFacts as F)?.cartCheckout as import('./capture').MobileCartCheckout | null | undefined
    if (!c) return null
    const where = c.where === 'drawer' ? 'cart drawer' : 'cart page'
    if (c.visibleAtStart && c.stays) return { answer: 'pass', evidence: `On a phone, the "${c.label}" button stays on screen while the ${where} scrolls.` }
    if (c.fits) return { answer: 'pass', evidence: `On a phone, the whole ${where} fits on one screen with the "${c.label}" button in view.` }
    if (!c.visibleAtStart && !c.stays) return { answer: 'fail', evidence: `On a phone, the "${c.label}" button is ${c.belowPx}px below the first screen of the ${where} and does not stay in view: shoppers scroll past the items to find it.` }
    return null
  },

  // Search: does a category word from the store's own menu find that category's products?
  // Does search suggest products and categories as the shopper types? (typed 3 letters in the header search)
  // Airtable: suggestions with product images and prices, plus matching categories → pass; nothing until
  // Enter, or text-only suggestions → fail; no search or under ~20 products → not relevant. A fail needs
  // proof that our typing reached the box; products without categories waits for Louis (couldn't check).
  recPKeMkL99ewxiFu: (_ev, f) => {
    const small = smallCatalog(f, 20)
    if (small) return small
    const s = f.suggest as import('./capture').SearchSuggest | null | undefined
    if (!s) return { answer: 'unknown', evidence: 'The search suggestions test did not run on this page, so we could not check it.' }
    if (s.wall) return { answer: 'unknown', evidence: 'The store blocked our visit, so we could not try its search box.' }
    if (/^(took too long|failed)/.test(s.detail || '')) return { answer: 'unknown', evidence: `The search suggestions test ${s.detail.startsWith('took') ? 'took too long' : 'failed'} on this page, so we could not check it.` }
    if (s.detail === 'no word to type') return { answer: 'unknown', evidence: 'We found no word to type (no menu category and no product list), so we could not check the suggestions.' }
    if (!s.opened || !s.typed) return { answer: 'unknown', evidence: s.opened ? 'We opened the search but could not type in it, so we could not check the suggestions.' : 'We could not find a search box or search button to open on this page, so we could not check the suggestions.' }
    const typed = `"${s.letters}"`
    // typed on the store's /search page (no header search could be opened): say so; "no suggestions" there is no proof
    const onPage = s.opened === 'page'
    const where = onPage ? ' (on the store\'s search page: the header search could not be opened)' : ''
    if (s.products > 0) {
      if (s.withImage > 0 && s.withPrice > 0 && s.categories > 0)
        return { answer: 'pass', evidence: `Typing ${typed} in the search box shows suggestions right away: ${s.products} product${s.products === 1 ? '' : 's'} with pictures and prices, plus ${s.categories} matching categor${s.categories === 1 ? 'y' : 'ies'}${where}.` }
      if (s.withImage === 0 && s.withPrice === 0)
        return { answer: 'fail', evidence: `Typing ${typed} in the search box only suggests product names, with no pictures or prices${where}.` }
      // visual product suggestions are there; only part of the full pass is missing (categories, or prices on
      // some): not a fail by the definition (no suggestions or text only), so a pass that names what is missing
      const missing = [s.categories ? '' : 'no matching categories', s.withPrice ? '' : 'no prices', s.withImage ? '' : 'no pictures'].filter(Boolean)
      return { answer: 'pass', evidence: `Typing ${typed} in the search box shows suggestions right away: ${s.products} product${s.products === 1 ? '' : 's'}${s.withImage ? ` (${s.withImage} with pictures` : ' ('}${s.withPrice ? `${s.withImage ? ', ' : ''}${s.withPrice} with prices` : ''})${s.categories ? `, plus ${s.categories} matching categor${s.categories === 1 ? 'y' : 'ies'}` : ''}.${missing.length ? ` Missing: ${missing.join(', ')}.` : ''}${onPage ? ` Checked${where.replace(' (', ' ').replace(')', '')}.` : ''}` }
    }
    if (s.textItems > 0) return { answer: 'fail', evidence: `Typing ${typed} in the search box only shows text suggestions, with no products, pictures or prices${where}.` }
    // a new layer we could not read, or a suggestions component that stayed empty: not proof of a fail
    if (s.panel || s.component) return { answer: 'unknown', evidence: `Typing ${typed} opened a suggestions area, but we could not read what it shows (a search app), so we could not check it.` }
    if (onPage) return { answer: 'unknown', evidence: `Typing ${typed} on the store's search page shows no suggestions, but the header search could not be opened, so we could not check it.` }
    return { answer: 'fail', evidence: `Typing ${typed} in the search box shows no suggestions: shoppers have to press Enter to see any products.` }
  },

  recgzCeCt88qIsOG2: (_ev, f) => {
    const small = smallCatalog(f, 20)
    if (small) return small
    const s = f.search as import('./capture').SearchCheck | null | undefined
    if (!s || s.wall || (s.status !== null && s.status >= 400)) return null
    if (!s.results) {
      // only a store's own search page that says it found nothing: a search app or a custom storefront
      // may draw its results with a script we did not see (skims.com, 15 Dec)
      if (s.app || !s.shopify || !s.noResultsText) return null
      return { answer: 'fail', evidence: `A search for "${s.word}", a category in the store's own menu, returns no products.` }
    }
    if (s.inCategory === null || s.checkedFirst < 3) return null
    const share = s.inCategory / s.checkedFirst
    if (share >= 0.5) return { answer: 'pass', evidence: `A search for "${s.word}" (a category in the menu) finds the right products: ${s.inCategory} of the first ${s.checkedFirst} results are in that category.` }
    if (share <= 0.2) return { answer: 'fail', evidence: `A search for "${s.word}" (a category in the menu) mostly returns other products: only ${s.inCategory} of the first ${s.checkedFirst} results are in that category.` }
    return null
  },

  // Search results: products as cards (image, name, price), products before pages and articles
  recabn64gTwNLfVr6: (_ev, f) => {
    const small = smallCatalog(f, 20)
    if (small) return small
    const s = f.search as import('./capture').SearchCheck | null | undefined
    if (!s || s.wall || !s.results || s.results < 3) return null
    if (s.withImage / s.results <= 0.2) return { answer: 'fail', evidence: `Search results for "${s.word}" are a text list: ${s.withImage} of ${s.results} results show a picture.` }
    if (s.pagesFirst) return { answer: 'fail', evidence: `Search results for "${s.word}" list pages or blog posts before the products.` }
    if (s.withImage / s.results >= 0.8 && s.withPrice / s.results >= 0.8) return { answer: 'pass', evidence: `Search results for "${s.word}" show products as cards with a picture and a price (${s.withPrice} of ${s.results}${s.withRating ? `, ${s.withRating} with a rating` : ''}), products first.` }
    return null
  },

  // Search results: at least one filter and a sort control, on desktop and on a phone
  recUUD0aehm1xJOs6: (_ev, f) => {
    const small = smallCatalog(f, 30)
    if (small) return small
    const s = f.search as import('./capture').SearchCheck | null | undefined
    if (!s || s.wall || !s.results) return null
    const count = Math.max(s.total ?? 0, s.results)
    if (count < 12) return { answer: 'na', evidence: `A broad search ("${s.word}") returns ${count} results: few enough to look through without filters.` }
    if (s.filters && s.sort && s.mobileFilters && s.mobileSort) return { answer: 'pass', evidence: `Search results for "${s.word}" can be filtered and sorted, on desktop and on a phone.` }
    if (!s.filters && !s.sort) return s.app ? null : { answer: 'fail', evidence: `Search results for "${s.word}" (${count} products) have no filters and no sorting.` }
    if (s.mobileFilters === false && s.mobileSort === false) return { answer: 'fail', evidence: `Search results for "${s.word}" can be filtered or sorted on desktop, but not on a phone.` }
    return null
  },

  // Search results look like a category page: card grid with prices, sort and filters, also on a phone
  recWctdeyEyTRSFcU: (ev, f) => {
    const cards = MEASURED.recabn64gTwNLfVr6(ev, f)
    if (cards?.answer !== 'pass') return cards
    const controls = MEASURED.recUUD0aehm1xJOs6(ev, f)
    if (controls?.answer === 'fail') return { answer: 'fail', evidence: `Search results show product cards, but: ${controls.evidence.charAt(0).toLowerCase()}${controls.evidence.slice(1)}` }
    if (controls?.answer === 'pass') return { answer: 'pass', evidence: `${cards.evidence} ${controls.evidence}` }
    if (controls?.answer === 'na') return cards
    return null
  },

  // Product page: full ingredient list or nutrition / supplement facts, as text (tabs count) or a sharp zoomable image
  recOEOW9SVt4lVp8t: (_ev, f) => {
    const r = f.ingredients as import('./capture').Ingredients | null | undefined
    if (!r) return null
    if (r.fullText) return { answer: 'pass', evidence: r.items >= 6 ? `The full ingredient list is on the page as text ("${r.heading}", ${r.items} ingredients).` : `The ingredient list is on the page as text ("${r.heading}": ${r.snippet.slice(0, 80)}).` }
    if (r.nutrition) return { answer: 'pass', evidence: `The nutrition or supplement facts are on the page as text ("${r.heading}").` }
    const zoom = (f.zoom as { zoom?: string } | null | undefined)?.zoom
    if (r.image && r.image.file >= 1000 && (zoom === 'hover' || zoom === 'lightbox')) return { answer: 'pass', evidence: `The ingredient label is a sharp image (${r.image.file}px wide) that can be zoomed.` }
    if (r.image && r.image.file > 0 && r.image.file < 600 && !r.heading) return { answer: 'fail', evidence: `The ingredients are only in an image ${r.image.file}px wide: too small to read.` }
    if (r.keyOnly) return { answer: 'fail', evidence: 'The page lists only "key ingredients", not the full ingredient list.' }
    // nothing found: the product may have no ingredients (tools, accessories): the model decides
    return null
  },

  // Does the page give Google its shipping and returns details (structured data)? (JSON-LD or microdata,
  // on the product's offer or on the store). Airtable: pass with both, fail with neither, not relevant
  // without product data; only one of the two is left open ("could not check") until that case is decided.
  recJz9Awcl2ziJYy2: (_ev, f) => {
    const s = f.shippingReturns as { product: boolean; shipping: boolean; returns: boolean; invalid: number } | undefined
    if (!s) return null
    if (!s.product) {
      // broken JSON-LD may hide the product data: we cannot say there is none
      if (s.invalid > 0) return null
      return { answer: 'na', evidence: 'The page has no product structured data at all, so there is nothing to add shipping and returns to (see the structured data checkpoint).' }
    }
    if (s.shipping && s.returns) return { answer: 'pass', evidence: 'The product structured data tells Google the shipping details and the return policy, so they can show in Google listings.' }
    if (!s.shipping && !s.returns && s.invalid === 0) return { answer: 'fail', evidence: 'The product structured data has no shipping details and no return policy, so Google cannot show delivery cost or returns under the product in its listings.' }
    return null
  },

  // Is the website fully responsive on all mobile devices and screen sizes?
  rectZw0M4eDsc48Wo: (ev) => {
    const m = ev.mobileFacts as F
    if (m.horizontalScroll === true) return { answer: 'fail', evidence: 'On a phone the page is wider than the screen, so it scrolls sideways.' }
    if (m.horizontalScroll === false && /width=device-width/i.test(m.viewportMeta || '')) return { answer: 'pass', evidence: 'The page fits the phone screen with no sideways scrolling.' }
    return null
  },

  // Are touch gestures like pinch-to-zoom or swipe properly supported and not blocked on mobile?
  recmfE93txjDPFQgc: (ev, f) => {
    // Google's audit (an Android phone) decides: iPhones ignore zoom limits since iOS 10, and many themes
    // send maximum-scale=1 to iPhones only, so our iPhone capture alone would report a block that isn't there
    const lh = f.pageSpeed?.a11y?.metaViewport
    if (lh === 1) return { answer: 'pass', evidence: 'Pinch-to-zoom is not blocked on phones (Google PageSpeed check).' }
    if (lh === 0) return { answer: 'fail', evidence: 'The page blocks pinch-to-zoom on Android phones (user-scalable=no or a maximum zoom under 5, per Google PageSpeed), so shoppers cannot zoom in on details.' }
    const meta: string | null = (ev.mobileFacts as F).viewportMeta ?? null
    if (meta === null) return null
    if (/user-scalable\s*=\s*(no|0)/i.test(meta)) return { answer: 'fail', evidence: 'The page blocks pinch-to-zoom on phones, so shoppers cannot zoom in on details.' }
    return { answer: 'pass', evidence: 'Pinch-to-zoom is not blocked on phones.' }
  },

  // Are items that the user placed in the cart still there when they return to the site?
  recvGRlQJZ4XMRg5j: (ev) => {
    if (/cart icon now shows "[1-9]/.test(ev.cartTest || '')) return { answer: 'pass', evidence: 'After adding a product and reloading the page, the item is still in the cart.' }
    return null
  },

  // On desktop, does the add-to-cart button react on hover and look clickable?
  recQIt5y3T2kUODX2: (_ev, f) => {
    const b = (f.hover || []).find((h: F) => h.kind === 'addToCart')
    if (!b || b.disabled) return null
    if (b.changes.length && b.cursor === 'pointer') return { answer: 'pass', evidence: `On desktop the add-to-cart button changes on hover (${b.changes.length} style change${b.changes.length > 1 ? 's' : ''}) and shows a hand cursor.` }
    if (!b.changes.length) return { answer: 'fail', evidence: 'On desktop the add-to-cart button does not change when the mouse is over it, so it feels less clickable.' }
    return { answer: 'fail', evidence: 'On desktop the add-to-cart button shows an arrow cursor instead of a hand, so it looks less clickable.' }
  },

  // On desktop, do buttons and links react on hover and show a pointer cursor?
  // Links: hand cursor only (menu links often react by opening a menu, not by changing style).
  // The add-to-cart button: hand cursor and a visible change.
  recEqtpY2Opsp5L7J: (_ev, f) => {
    const all: F[] = (f.hover || []).filter((h: F) => !h.disabled)
    if (all.length < 2) return null
    const noPointer = all.filter((h) => h.cursor !== 'pointer')
    if (noPointer.length) return { answer: 'fail', evidence: `On desktop ${noPointer.map((h) => `"${h.label}"`).join(', ')} show an arrow cursor instead of a hand.` }
    const atc = all.find((h) => h.kind === 'addToCart')
    if (atc && !atc.changes.length) return { answer: 'fail', evidence: 'On desktop the add-to-cart button does not change on hover.' }
    return { answer: 'pass', evidence: atc ? 'On desktop the main button reacts on hover and the button and header links show a hand cursor.' : 'On desktop the header links show a hand cursor.' }
  },

  // Is the font size readable on all mobile devices without needing to zoom in?
  recpms3eLz0EUb0qR: (ev) => {
    const m = ev.mobileFacts as F
    if (typeof m.bodyFontPx !== 'number' || (m.textBlocks || 0) < 3) return null
    // 16px+ passes for every audience; 14 to 16px passes too unless the store sells to older shoppers,
    // which the model judges from the products and the people shown (it gets bodyFontPx in the mobile facts)
    if (m.bodyFontPx >= 16) return { answer: 'pass', evidence: `Body text on phones is ${m.bodyFontPx}px, readable without zooming.` }
    if (m.bodyFontPx < 12) return { answer: 'fail', evidence: `Body text on phones is ${m.bodyFontPx}px, small enough that shoppers need to zoom (Google counts text under 12px as illegible).` }
    return null
  },

  // Does the page stay stable while it loads (no jumping buttons or text)?
  recouiE072opsajby: (ev, f) => {
    // real visitors first (Google's field data, 75th percentile), then our own phone capture
    const field = f.pageSpeed?.field
    if (field && typeof field.cls === 'number') {
      const c = Math.round(field.cls * 100) / 100
      if (c <= 0.1) return { answer: 'pass', evidence: `For real visitors on Google's data, the page barely moves while loading (layout shift ${c}; "good" is 0.1 or less).` }
      if (c > 0.25) return { answer: 'fail', evidence: `For real visitors on Google's data, content jumps while the page loads (layout shift ${c}; Google rates above 0.25 as poor).` }
    }
    const cls = (ev.mobileFacts as F).layoutShift
    if (typeof cls !== 'number') return null
    if (cls <= 0.1) return { answer: 'pass', evidence: `The page barely moves while loading on a phone (layout shift ${cls}, Google's limit for "good" is 0.1).` }
    if (cls > 0.25) return { answer: 'fail', evidence: `Content jumps while the page loads on a phone (layout shift ${cls}; Google rates above 0.25 as poor).` }
    return null
  },

  // Is Instant.page or a similar preloading technology implemented to speed up navigation between pages?
  // Are text files served compressed? Read from the response headers of the page, its scripts and styles
  // Currency and language: a switcher found in the code settles it as a pass; without one the AI
  // still decides (a store selling in one country is not relevant, which code cannot know)
  // Installments near the price: under about €75 (or the same in another currency) it is not relevant,
  // whatever the page shows. Above that the AI decides, with the stricter rule (an amount per payment).
  recFZamcrQRJpUsaE: (_ev, f) => {
    const p = f.productPrice as { amount: number; currency: string } | null | undefined
    if (!p) return null
    const rate: Record<string, number> = { DKK: 7.5, SEK: 11, NOK: 11.5, PLN: 4.3, CZK: 25, HUF: 390, JPY: 160, CHF: 0.95 }
    const eur = p.amount / (rate[(p.currency || '').toUpperCase()] || 1)
    if (eur < 75) return { answer: 'na', evidence: `The product costs ${p.amount} ${p.currency}: below the price where paying in installments matters.` }
    return null
  },

  recyDWQ5MaZKgdzY1: (_ev, f) => {
    const l = f.probes?.locale as { found: string[]; hreflang: number } | null | undefined
    if (!l) return null
    if (l.found.length || l.hreflang >= 2)
      return { answer: 'pass', evidence: `The store lets shoppers pick their country, currency or language (${[...l.found.slice(0, 2), ...(l.hreflang >= 2 ? [`${l.hreflang} country and language versions of the site`] : [])].join(', ')}).` }
    return null
  },

  recJIKYF3A1cqKzEn: (_ev, f) => {
    const t = f.network?.text
    if (!t || t.total < 5) return null
    const how = t.br ? 'Brotli or gzip' : 'gzip'
    const plainKiB = Math.round(t.plainKiB || 0)
    // what matters is the weight sent uncompressed, not the share: a few tiny files cost nothing
    if ((t.plainBig || 0) >= 2 || plainKiB >= 50) return { answer: 'fail', evidence: `${t.total - t.compressed} of ${t.total} text files are sent uncompressed (about ${plainKiB} KB), so phones download more than they need. For example: ${t.plain.slice(0, 3).join(', ')}.` }
    if (plainKiB < 20 && (t.plainBig || 0) === 0) return { answer: 'pass', evidence: `${t.compressed} of ${t.total} text files (the page, scripts and styles) are sent compressed (${how})${t.compressed < t.total ? `; the few that are not weigh about ${plainKiB} KB in all` : ''}.` }
    return { answer: 'unknown', evidence: `${t.total - t.compressed} of ${t.total} text files are sent uncompressed (about ${plainKiB} KB): borderline, worth a look.` }
  },

  rec26fX1nyMt7UkTa: (_ev, f) => {
    const p = f.preloading
    if (!p) return null
    if (p.speculationRules || p.scripts?.length || p.prefetchLinks > 0) return { answer: 'pass', evidence: 'The site preloads the next page before the click (speculation rules or a preloading script).' }
    return { answer: 'fail', evidence: 'No page preloading found, so every click waits for the next page to load.' }
  },

  // Are images optimized for the web? (formats as downloaded: Shopify serves WebP without a .webp URL)
  recxGK8wpGe3v4DPX: (_ev, f) => {
    // weight first (Google PageSpeed): Shopify serves WebP everywhere, yet images can still be far too big
    const save = f.pageSpeed?.savings?.imagesKiB
    if (typeof save === 'number' && save >= 300) return { answer: 'fail', evidence: `Google PageSpeed estimates the images on this page could be about ${save} KiB lighter (larger than shown, or not compressed enough), which slows the page on phones.` }
    const imgs: Record<string, number> = f.network?.images || {}
    const raster = Object.entries(imgs).filter(([t]) => !/svg|gif|x-icon|vnd\.microsoft/.test(t))
    const total = raster.reduce((a, [, n]) => a + n, 0)
    if (total < 5) return null
    const modern = raster.filter(([t]) => /webp|avif/.test(t)).reduce((a, [, n]) => a + n, 0)
    if (modern / total >= 0.7 && !(typeof save === 'number' && save > 100)) return { answer: 'pass', evidence: `${modern} of ${total} images were delivered in modern formats (WebP or AVIF)${typeof save === 'number' ? ', and Google PageSpeed finds little left to gain' : ''}.` }
    if (modern / total < 0.3) return { answer: 'fail', evidence: `Only ${modern} of ${total} images were delivered in modern formats (WebP or AVIF), so images are heavier than needed.` }
    return null
  },

  // On desktop, do dropdown menus open smoothly and stay open while moving to a subcategory?
  // (capture hovers each top-level header item, then moves the mouse diagonally to a submenu link)
  recLehZKzun1Rxv0Z: (_ev, f) => {
    const d = f.probes?.dropdowns
    if (!d) return null
    if (d.items === 0) return (d.tried || 0) >= 2 ? { answer: 'na', evidence: `None of the ${d.tried} top-level menu items tested opens a dropdown on hover or click.` } : null
    const t = (d.tested || []) as { text: string; opened: string; openMs: number | null; stayed: boolean | null }[]
    const open = t.filter((x) => x.opened !== 'no')
    if (!open.length) return null
    const closed = open.filter((x) => x.stayed === false)
    if (closed.length) return { answer: 'fail', evidence: `The "${closed[0].text}" menu closed while the mouse moved toward a subcategory${closed.length > 1 ? ` (${closed.length} of ${open.length} menus did)` : ''}, so shoppers have to aim carefully or start again.` }
    const slow = open.filter((x) => x.opened === 'hover' && (x.openMs || 0) > 800)
    if (slow.length) return { answer: 'fail', evidence: `The "${slow[0].text}" menu took about ${Math.round((slow[0].openMs || 0) / 100) / 10}s to open on hover, which feels unresponsive.` }
    return { answer: 'pass', evidence: `${open.length === 1 ? 'The dropdown menu' : `All ${open.length} dropdown menus tested`} ${open.some((x) => x.opened === 'click') ? 'open on click and stay open' : 'open quickly on hover and stay open'} while the mouse moves to a subcategory (${open.map((x) => x.text).join(', ')}).` }
  },

  // Are CSS, JavaScript, and HTML minified? (Google PageSpeed: what minifying would still save)
  rec18dg644AXcffV0: (_ev, f) => {
    const k = f.pageSpeed?.savings?.unminifiedKiB
    if (typeof k !== 'number') return null
    if (k <= 5) return { answer: 'pass', evidence: 'The CSS and JavaScript are minified: Google PageSpeed finds nothing meaningful left to save.' }
    if (k >= 25) return { answer: 'fail', evidence: `Some CSS or JavaScript is not minified: Google PageSpeed estimates about ${k} KiB could be saved.` }
    return null
  },

  // Is browser caching enabled? (Google PageSpeed: files sent with short cache lifetimes)
  receyw3XXgQfA6ylx: (_ev, f) => {
    const k = f.pageSpeed?.savings?.cacheKiB
    if (typeof k !== 'number') return null
    if (k <= 50) return { answer: 'pass', evidence: 'Files are cached by the browser, so returning visitors do not download them again.' }
    if (k >= 300) return { answer: 'fail', evidence: `About ${k} KiB of files are sent with short cache lifetimes (Google PageSpeed), so returning visitors download them again on every visit.` }
    return null
  },

  // Is a Content Delivery Network (CDN) in use? (response headers of the images, then known CDN hosts)
  recEDZPtvg4HScth9: (_ev, f) => {
    const n = f.network
    if (n && n.imageResponses >= 5 && n.cdnImages / n.imageResponses >= 0.5) return { answer: 'pass', evidence: 'Images are served through a CDN.' }
    const hosts: string[] = f.imageHosts || []
    if (hosts.some((h) => /cdn\.shopify\.com|cloudfront|akamai|fastly|cloudinary|imgix|bunny|^cdn\./i.test(h))) return { answer: 'pass', evidence: 'Images are served from a CDN.' }
    return null
  },

  // Does a sticky 'Add to Cart' appear when the main 'Add to Cart' button is out of view? (mobile)
  recWeoj4QACWSKPuX: (ev) => {
    const st = (ev.mobileFacts as F).stickyAtc
    if (!st) return null
    if (st.sticky) return { answer: 'pass', evidence: `On a phone, an add-to-cart button ("${st.label}") stays on screen after scrolling past the main one.` }
    // gymshark.com: the button floats while the product details are on screen, then scrolls away with them
    if (st.followsThenLeaves) return { answer: 'fail', evidence: 'On a phone, the add-to-cart button follows you through the product details, then disappears once you scroll further down (reviews, recommendations) until you scroll back up.' }
    return { answer: 'fail', evidence: 'On a phone, once you scroll past the main button there is no add-to-cart button on screen until you scroll back up.' }
  },

  // Are sold-out options clearly marked in the colour and size selector?
  recZsTWnkPB7mQHyC: (_ev, f) => {
    const v = f.variants
    if (!v || !v.total) return null
    if (v.total > 1 && v.soldOut === 0) return { answer: 'na', evidence: 'Every option of this product is in stock, so there is nothing to mark.' }
    if (v.soldOut > 0 && v.marked > 0) return { answer: 'pass', evidence: `Sold-out options are visibly marked in the selector (${v.marked} marked as unavailable).` }
    return null // sold out somewhere, nothing marked in the code: the screenshots decide
  },

  // Is a default variant preselected, so the shopper can add to cart right away (except sizes in fashion)?
  // The button as the page loads tells: enabled and saying "Add to cart" means a variant is already chosen.
  rec1iBTNslYj4y05d: (_ev, f) => {
    const v = f.variants
    if (!v || !v.total) return null
    if (singleVersion(v)) return { answer: 'na', evidence: 'This product has a single version, so there is nothing to preselect.' }
    if (v.atc && v.atc.ready && !v.atc.disabled) return { answer: 'pass', evidence: `A version is already selected when the page opens: the button reads "${v.atc.label}" and works right away.` }
    return null // the button asks for a choice: fine for sizes in fashion, a fail elsewhere; the judge decides with the niche
  },

  // Do discounted items in the cart show the old price struck through, or the saving?
  // No version of the product has a compare-at price: the item added to the cart is not discounted.
  // gallery images share one shape: read from Shopify's media list. Mixed shapes are left to the
  // model, since many themes crop them into one frame and the gallery does not jump.
  // cookie banner: screenshots never show it (it is accepted and hidden first), so only the
  // measurement can judge it. Not seen → couldn't check (often geo-targeted to EU visitors).
  recqdZbBbXoGLLZYV: (ev) => {
    const c = (ev.mobileFacts as Record<string, any>)?.cookieBanner
    if (!c) return { answer: 'unknown', evidence: 'The phone view of the page could not be captured, so we could not look for a cookie banner.' }
    // scans run in an EU region (vercel.json: fra1). The region the page was captured in counts (older scans
    // did not record it: then the region this runs in)
    const region = typeof c.region === 'string' ? c.region : c.region === null ? '' : process.env.VERCEL_REGION || ''
    const euVisit = /^(fra|cdg|dub|arn)\d/.test(region)
    // a consent tool is installed but no banner showed: we may have missed it, never "no banner"
    if (!c.found && c.tool) return { answer: 'unknown', evidence: `The store has a cookie consent tool (${c.tool}), but its banner did not show to our visit, so we could not check it.` }
    // from the EU, no banner and no consent tool in the page code: the store shows none to EU shoppers
    if (!c.found && euVisit) return { answer: 'na', evidence: 'No cookie banner was shown to our visit from the EU (Frankfurt), and the page loads no cookie consent tool, so there is no banner to judge.' }
    if (!c.found) return { answer: 'unknown', evidence: 'No cookie banner was shown to our visit (stores often show it only to EU visitors), so we could not check it.' }
    if (c.wall) return { answer: 'fail', evidence: 'The cookie banner blocks the whole phone screen until the shopper answers it (a cookie wall).' }
    if (c.coversPct >= 60) return { answer: 'fail', evidence: `The cookie banner covers about ${c.coversPct}% of a phone screen.` }
    if (!c.reject && !c.accept) return { answer: 'fail', evidence: 'The cookie banner has no accept or reject button: the shopper can only open the preferences or close it (consent taken by "continuing to browse").' }
    if (!c.reject) return { answer: 'fail', evidence: 'The cookie banner has no one-tap reject option next to accept.' }
    return { answer: 'pass', evidence: `The cookie banner covers about ${c.coversPct}% of a phone screen and can be accepted or rejected in one tap.` }
  },
  // pop-ups on landing: screenshots never show them (they are closed first), so the reading decides
  recYZBCXc8EmCPzXq: (ev) => {
    const p = (ev.mobileFacts as Record<string, any>)?.popup
    if (!p) return null
    if (!p.found) return { answer: 'na', evidence: 'No pop-up appeared in the first seconds of the visit on mobile.' }
    if (p.coversPct >= 60) return { answer: 'fail', evidence: `A pop-up covers about ${p.coversPct}% of the phone screen as soon as the page opens.` }
    if (!p.close || p.closeSize < 24) return { answer: 'fail', evidence: 'A pop-up appears on landing without a clear close button.' }
    if (p.coversPct > 33) return { answer: 'fail', evidence: `A pop-up appears on landing and covers about ${p.coversPct}% of the phone screen (more than a third).` }
    return { answer: 'pass', evidence: `The pop-up on landing covers about ${p.coversPct}% of the phone screen and has a clear close button.` }
  },
  recYRJzuWC8lHXc40: (_ev, f) => {
    // first the frames the gallery shows on the page (themes crop every photo to one shape), then the files
    const frames: number[] = f?.gallery?.frameRatios || []
    if (frames.length >= 2) {
      const same = Math.max(...frames) / Math.min(...frames) <= 1.03
      return same
        ? { answer: 'pass', evidence: `The gallery shows all ${frames.length} images in frames of the same shape (${frames[0].toFixed(2)} width to height), so it keeps its height when swiping.` }
        : { answer: 'fail', evidence: `The gallery shows images in frames of different shapes (from ${Math.min(...frames).toFixed(2)} to ${Math.max(...frames).toFixed(2)} width to height), so it changes height when swiping.` }
    }
    const r: number[] = f?.variants?.ratios || []
    if (r.length === 1) return { answer: 'na', evidence: 'The product has a single image.' }
    if (r.length >= 2 && Math.max(...r) / Math.min(...r) <= 1.03)
      return { answer: 'pass', evidence: `All ${r.length} product images have the same shape (${r[0].toFixed(2)} width to height), so the gallery keeps its height.` }
    return null
  },
  recbEhE51TXFkDDnC: (_ev, f) => {
    const v = f.variants
    if (!v || !v.total || typeof v.discounted !== 'number') return null
    if (v.discounted === 0) return { answer: 'na', evidence: 'The product added to the cart is not on sale, so there is no old price to show.' }
    return null
  },

  // Is the footer designed to be responsive and mobile-friendly? Measured on a 390px phone screen:
  // no sideways scroll, and at least 75% of footer links comfortable to tap (36px+ from the next one, or 44px+ tall).
  recgYs2tKWTQRQV7i: (ev) => {
    const t = (ev.mobileFacts as F)?.footerTargets
    if (!t) return null
    const GAP = 36 // px between link centres
    const TALL = 44 // px, a link this tall is easy to tap whatever its neighbours
    const comfortable = Array.isArray(t.links) ? t.links.filter(([gap, h]: number[]) => gap >= GAP || h >= TALL).length : t.comfortable
    t.comfortable = comfortable
    const share = comfortable / t.targets
    if (t.overflow) return { answer: 'fail', evidence: 'On a phone the page scrolls sideways at the footer: it is wider than the screen.' }
    if (share >= 0.75) return { answer: 'pass', evidence: `On a phone, ${t.comfortable} of ${t.targets} footer links are easy to tap: big enough and spaced apart.` }
    // describe the cramped links themselves (the typical gap can be fine: gymshark.com said "59px apart,
    // under the 36px a thumb needs")
    const tight = Array.isArray(t.links) ? t.links.filter(([gap, h]: number[]) => !(gap >= GAP || h >= TALL)).map(([gap]: number[]) => gap).sort((a: number, b: number) => a - b) : []
    const tightGap = tight.length ? Math.round(tight[Math.floor(tight.length / 2)]) : null
    const cramped = t.targets - t.comfortable
    return { answer: 'fail', evidence: tightGap !== null && tightGap < GAP
      ? `On a phone, ${cramped} of ${t.targets} footer links are hard to tap: they sit about ${tightGap}px apart, under the ${GAP}px a thumb needs.`
      : `On a phone, only ${t.comfortable} of ${t.targets} footer links are easy to tap: the others are too close together or too small for a thumb.` }
  },

  // Search checkpoints on small stores: with under 20 products the whole range fits in the menu
  ...Object.fromEntries(
    // (the no-results page and the search-test checkpoints have their own rules above: they check the catalog size first)
    ['recjEVPpCRkdi17EE', 'recHkGvsYH1vmYzwt', 'rec9YqyUjHjIYlVIH'].map((id) => [
      id,
      (_ev: Evidence, f: F) => smallCatalog(f, 20),
    ]),
  ),

  // Is good navigational feedback provided (active state)? The header link to this page must LOOK different.
  recB9iXaHpr1wLOzT: (_ev: Evidence, f: F) => {
    if (f.activeNav === true) return { answer: 'pass', evidence: 'The menu highlights the section you are in, so shoppers can tell where they are.' }
    if (f.activeNav === false) return { answer: 'fail', evidence: 'The menu link to this page looks exactly like the others, so shoppers cannot tell where they are.' }
    return null
  },

  // On desktop, are the main categories visible in the header without opening a menu? At most one collection link in the header bar fails.
  reclt5mHrGdpwf2lU: (_ev: Evidence, f: F) => {
    if (typeof f.headerCollections === 'number' && f.headerCollections <= 1)
      return { answer: 'fail', evidence: 'On desktop, the header shows no category links (one at most): shoppers have to open the menu to see what the store sells.' }
    return null
  },

  // Does the category page have a clear and descriptive category heading? No visible heading near the top fails.
  recKToQ0snBXyfpCo: (_ev: Evidence, f: F) => {
    if (f.visibleHeading === null && 'visibleHeading' in f)
      return { answer: 'fail', evidence: 'There is no visible heading at the top of the page: shoppers do not see the name of the category they are in.' }
    return null
  },

  // Are "Out of Stock" products clearly marked or hidden from the primary view? Sold-out cards up front fail.
  recbh9OAh8JWdqt7U: (_ev: Evidence, f: F) => {
    if (typeof f.soldOutFirst === 'number' && f.soldOutFirst >= 2)
      return { answer: 'fail', evidence: `${f.soldOutFirst} of the first 4 products are sold out: the top of the grid should show products shoppers can buy, with sold-out ones further down.` }
    if (f.soldOutFirst === 0 && typeof f.soldOutAny === 'number' && f.soldOutAny > 0)
      return { answer: 'pass', evidence: 'Sold-out products are labelled on their cards and none of them sits in the first row of the grid.' }
    return null
  },

  // Is the hero a single message, not an auto-rotating slider? Motion seen, or the slider's own
  // autoplay setting, decides; a hero seen standing still with no autoplay setting passes.
  recdhqkebQtRAqP4l: (ev, f) => {
    // desktop and phone: a hero that rotates on either device fails
    const mob = (ev.mobileFacts as Record<string, any> | undefined)?.heroMotion
    if (mob?.changedByItself) return { answer: 'fail', evidence: 'On a phone, the hero changes by itself: without any scroll or click, it moved to another slide while we watched.' }
    if (mob?.autoplaySetting?.on && (mob.autoplaySetting.delayMs ?? 0) > 0 && mob.autoplaySetting.delayMs <= 10000)
      return { answer: 'fail', evidence: `On a phone, the hero is a slider set to move to the next slide every ${Math.round(mob.autoplaySetting.delayMs / 100) / 10} seconds on its own.` }
    const m = f.heroMotion as { changedByItself: boolean; autoplaySetting?: { on: boolean; delayMs: number | null; how: string } | null } | undefined
    if (!m) return null
    // what the shopper sees decides: the hero changed slide by itself while we watched (up to 13 s)
    if (m.changedByItself) return { answer: 'fail', evidence: 'The hero changes by itself: without any scroll or click, it moved to another slide while we watched.' }
    // a multi-slide hero set to rotate every 10 s or less, even if it had not moved yet
    if (m.autoplaySetting?.on && (m.autoplaySetting.delayMs ?? 0) > 0 && (m.autoplaySetting.delayMs ?? 0) <= 10000)
      return { answer: 'fail', evidence: `The hero is a slider set to move to the next slide every ${Math.round((m.autoplaySetting.delayMs ?? 0) / 100) / 10} seconds on its own.` }
    return { answer: 'pass', evidence: 'The hero did not change slide on its own while we watched, so shoppers see one message.' }
  },

  // Is it obvious that the product was added to the cart? (desktop: we click Add to cart in a private
  // window and watch for 8 to 12 s). A failure needs the store's own cart to confirm the item went in.
  rec7y312t00iNPOu7: (_ev, f) => {
    const a = f.addToCartFeedback as { kind: string; added: boolean | null; detail: string } | undefined
    if (!a) return null
    const quote = (t: string) => (t ? ` ("${t.slice(0, 80)}")` : '')
    switch (a.kind) {
      case 'drawer':
        return { answer: 'pass', evidence: `After clicking Add to cart, a cart drawer opened showing the product${quote(a.detail)}, so the shopper sees right away that it worked.` }
      case 'popup':
        return { answer: 'pass', evidence: `After clicking Add to cart, a cart notice popped up for the product${quote(a.detail)}, so the shopper sees right away that it worked.` }
      case 'message':
        return { answer: 'pass', evidence: `After clicking Add to cart, the page said so${quote(a.detail)}.` }
      case 'cartPage':
        return { answer: 'pass', evidence: 'After clicking Add to cart, the store takes the shopper to the cart, which shows the product.' }
      case 'countOnly':
        return a.added === true ? { answer: 'fail', evidence: 'After clicking Add to cart, the item went into the cart, but only the small count in the header changed: no drawer, pop-up or "Added" message. Shoppers miss this and click again.' } : null
      case 'nothing':
        return a.added === true ? { answer: 'fail', evidence: 'After clicking Add to cart, the item went into the cart, but nothing on screen changed. Shoppers think the button did not work and click again.' } : null
      default:
        return null
    }
  },

  // Does the product page have an option for potential customers to ask questions? (a chat widget in the page code)
  recRbVoxG8qjJlszm: (ev: Evidence) => {
    const chat = (ev as { mobileFacts?: { chatWidget?: string | null } }).mobileFacts?.chatWidget
    if (chat) return { answer: 'pass', evidence: 'The page loads a chat widget, so shoppers can ask a question while they shop.' }
    return null
  },

  // Is the mobile search bar easy to access and use? (one tap in the mobile header, measured)
  recHkGvsYH1vmYzwt: (ev: Evidence, f: F) => {
    const small = smallCatalog(f, 20)
    if (small) return small
    const m = (ev as { mobileFacts?: { headerSearch?: boolean | null } }).mobileFacts?.headerSearch
    if (m === true) return { answer: 'pass', evidence: 'On mobile, search is one tap away in the header.' }
    if (m === false) return { answer: 'fail', evidence: 'On mobile, there is no search icon in the header: shoppers have to open the menu or scroll to find search.' }
    return null
  },

  // Are product categories or popular links included in the footer for quick access? (Shopify: collection links)
  recEgJJ3Ja7iD3B63: (ev, f) => {
    if (!ev.isShopify || !f.footer) return null
    const links: string[] = f.footer.links || []
    // collections, or the products themselves on stores with a small range
    // the link target, not the label; anchors on this same page (privacy pop-ups like "#dns") are not shop links
    const here = (() => { try { return new URL(ev.url).pathname.replace(/\/$/, '') } catch { return '' } })()
    const shop = links.filter((l) => {
      const href = l.split(' -> ').pop() || l
      try {
        const u = new URL(href, ev.url)
        // a link with a #fragment opens something on the current page (privacy pop-ups), not a shop page
        return /\/(collections|products)\//.test(u.pathname) && !u.hash && u.pathname.replace(/\/$/, '') !== here
      } catch {
        return false
      }
    })
    if (shop.length >= 2) return { answer: 'pass', evidence: `The footer links to products or collections such as ${shop.slice(0, 3).map((l) => `"${l.split(' -> ')[0]}"`).join(', ')}.` }
    if (shop.length === 0 && links.length >= 5) return { answer: 'fail', evidence: 'The footer has no links to product categories, popular collections or products, only company and help pages.' }
    return null
  },

  // Are product variant options easily accessible and touch-friendly on mobile? A single version: nothing to choose.
  recEyoHMH2oyA0Hk3: (_ev, f) => (singleVersion(f.variants) ? { answer: 'na', evidence: 'This product has a single version, so there is no option to choose.' } : null),

  // Do colour variants show as image thumbnails or clear swatches? A single version has no colour choice.
  // Only sizes (or other options that do not change the look) to choose: there is no colour to show as a swatch.
  recnbgJzDarhgi4RH: (_ev, f) => {
    if (singleVersion(f.variants)) return { answer: 'na', evidence: 'This product has a single version, so there are no colour variants.' }
    const names: string[] = f.variants?.optionNames || []
    const VISUAL = /colou?r|couleur|kleur|farbe|color|style|pattern|motif|print|material|mati[eè]re|finish|shade|teinte|tint|design|model|mod[eè]le|edition|flavou?r|parfum|scent|geur/i
    if (names.length && !names.some((n) => VISUAL.test(n)) && names.every((n) => /size|taille|maat|größe|grosse|talla|taglia|length|longueur|lengte|width|largeur|pointure|quantity|pack|title/i.test(n)))
      return { answer: 'na', evidence: `The only choice is ${names.join(' and ').toLowerCase()}, which does not change how the product looks, so there are no colour variants to show.` }
    return null
  },
}
