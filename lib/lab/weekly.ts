// The weekly accuracy email (app/api/lab/weekly): what to promote, what to demote, what customers flagged, and the
// totals, from the lab's own verdicts (lib/lab/verdict.ts via scoreboard). Nothing goes Live from here: each
// "Promote" is a link Louis clicks. Pure: no imports, so node --test loads it directly (tests/weekly.test.mjs).

export type WeeklyRow = { id: string; title: string; status?: string; labelled: number; agree: number; flips: number; verdict: string }
export type WeeklyFlag = { id: string; title: string; total: number; undecided: number }
export type WeeklyInput = {
  rows: WeeklyRow[]
  /** null: could not be read from Airtable (shown as ?) */
  totals: { live: number | null; draft: number | null; off: number | null }
  /** null: flag counts not available (the flags feature isn't merged yet) */
  flags: WeeklyFlag[] | null
  promoteLink: (row: WeeklyRow) => string
  now: Date
  test?: boolean
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const rate = (r: { agree: number; labelled: number }) => (r.labelled ? r.agree / r.labelled : 0)
const pct = (x: number) => `${Math.round(x * 100)}%`
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const line = (r: WeeklyRow) => `${r.title} — ${pct(rate(r))} on ${r.labelled} stores`

/**
 * The lab's rows carry the status from the scans they were judged in, which can be weeks old. The email uses
 * today's Airtable status (Live or Draft) and recomputes the verdict with it; a checkpoint that is Off or archived
 * now is left out (no Promote link for it).
 */
export function withLiveStatus<R extends WeeklyRow>(rows: R[], statusById: Map<string, string>, verdict: (r: R) => string): R[] {
  const out: R[] = []
  for (const r of rows) {
    const status = statusById.get(r.id)
    if (!status) continue
    const next = { ...r, status }
    out.push({ ...next, verdict: verdict(next) })
  }
  return out
}

/** Pooled agreement of Live checkpoints that have labels (Σ agree / Σ labelled). */
export function liveAccuracy(rows: WeeklyRow[]): { rate: number | null; checkpoints: number } {
  const live = rows.filter((r) => r.status === 'Live' && r.labelled > 0)
  const labelled = live.reduce((n, r) => n + r.labelled, 0)
  return { rate: labelled ? live.reduce((n, r) => n + r.agree, 0) / labelled : null, checkpoints: live.length }
}

export function weeklyReport(input: WeeklyInput): { subject: string; text: string; html: string; counts: { ready: number; demote: number; flagged: number } } {
  const ready = input.rows.filter((r) => r.verdict === 'ready').sort((a, b) => rate(b) - rate(a) || b.labelled - a.labelled)
  const demote = input.rows.filter((r) => r.verdict === 'demote').sort((a, b) => rate(a) - rate(b))
  const flags = input.flags ? [...input.flags].sort((a, b) => b.total - a.total).slice(0, 5) : null
  const acc = liveAccuracy(input.rows)
  const week = `${input.now.getUTCDate()} ${MONTHS[input.now.getUTCMonth()]}`
  const what = ready.length || demote.length ? `${ready.length} ready, ${demote.length} to demote` : 'nothing to promote or demote'
  const subject = `${input.test ? '[TEST] ' : ''}Scanner accuracy · week of ${week} · ${what}`
  const totals = `Live ${input.totals.live ?? '?'} · Draft ${input.totals.draft ?? '?'} · Off ${input.totals.off ?? '?'}`
  const accLine = acc.rate === null ? 'Live accuracy: no Live checkpoint has labels yet.' : `Live accuracy: ${pct(acc.rate)} over ${acc.checkpoints} labelled Live checkpoints.`
  const flagLine = (f: WeeklyFlag) => `${f.title} — ${f.total} flag${f.total === 1 ? '' : 's'} (${f.undecided} undecided)`
  const noFlags = flags === null ? 'Flag counts start once the flags feature is merged.' : 'No flags this week.'

  const text = [
    `Scanner accuracy, week of ${week}`,
    '',
    ...(ready.length || demote.length ? [] : ['Nothing to promote or demote this week.', '']),
    `READY FOR LIVE (${ready.length})`,
    ...(ready.length ? ready.map((r) => `- ${line(r)}\n  Promote: ${input.promoteLink(r)}`) : ['- none']),
    '',
    `BACK TO DRAFT (${demote.length})`,
    ...(demote.length ? demote.map((r) => `- ${line(r)}${r.flips > 0 ? ' · unstable' : ''}`) : ['- none']),
    '',
    'MOST FLAGGED THIS WEEK',
    ...(flags?.length ? flags.map((f) => `- ${flagLine(f)}`) : [`- ${noFlags}`]),
    '',
    'TOTALS',
    totals,
    accLine,
    '',
    'Nothing goes Live by itself: a Promote link opens the lab on that checkpoint, you click Promote.',
  ].join('\n')

  const h2 = (s: string) => `<h2 style="font-size:16px;margin:22px 0 6px">${esc(s)}</h2>`
  const ul = (items: string[]) => `<ul style="margin:0;padding-left:18px">${items.map((i) => `<li style="margin:4px 0">${i}</li>`).join('')}</ul>`
  const html = [
    `<div style="font-family:-apple-system,Segoe UI,sans-serif;font-size:14px;line-height:1.5;color:#1d1d1b;max-width:640px">`,
    `<p style="font-size:18px;font-weight:600;margin:0 0 4px">Scanner accuracy, week of ${esc(week)}</p>`,
    ...(ready.length || demote.length ? [] : ['<p>Nothing to promote or demote this week.</p>']),
    h2(`Ready for Live (${ready.length})`),
    ready.length ? ul(ready.map((r) => `${esc(line(r))} · <a href="${esc(input.promoteLink(r))}">Promote</a>`)) : '<p>None.</p>',
    h2(`Back to Draft (${demote.length})`),
    demote.length ? ul(demote.map((r) => `${esc(line(r))}${r.flips > 0 ? ' · <b>unstable</b>' : ''}`)) : '<p>None.</p>',
    h2('Most flagged this week'),
    flags?.length ? ul(flags.map((f) => esc(flagLine(f)))) : `<p>${esc(noFlags)}</p>`,
    h2('Totals'),
    `<p style="margin:0">${esc(totals)}<br>${esc(accLine)}</p>`,
    `<p style="color:#6b6a64;font-size:12px;margin-top:22px">Nothing goes Live by itself: a Promote link opens the lab on that checkpoint, you click Promote.</p>`,
    `</div>`,
  ].join('')

  return { subject, text, html, counts: { ready: ready.length, demote: demote.length, flagged: flags?.length || 0 } }
}
