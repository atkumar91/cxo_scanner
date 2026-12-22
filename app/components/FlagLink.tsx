'use client'

// "This looks wrong" under a finding on the free results page: one tap, an optional line, saved as a lab
// flag next to the screenshots the AI judged (POST /scan/api/flags, lib/lab/flagRules.ts).
import { useState } from 'react'
import { api } from '@/lib/base'

export function FlagLink({ jobId, checkpoint }: { jobId: string; checkpoint: string }) {
  const [state, setState] = useState<'idle' | 'open' | 'sending' | 'sent' | 'error'>('idle')
  const [msg, setMsg] = useState('')
  if (state === 'sent') return <p className="text-[13px] text-[var(--text-muted)]">Thanks, we&apos;ll look at this one.</p>
  if (state === 'idle')
    return (
      <button type="button" onClick={() => setState('open')} className="self-start text-[13px] font-medium text-[var(--text-muted)] underline hover:text-[var(--text)]">
        This looks wrong
      </button>
    )
  const send = async () => {
    setState('sending')
    const r = await fetch(api('/flags'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jobId, checkpoint, comment: msg }) }).catch(() => null)
    setState(r && r.ok ? 'sent' : 'error')
  }
  return (
    <div className="flex flex-col gap-2">
      <input
        value={msg}
        onChange={(e) => setMsg(e.target.value)}
        maxLength={300}
        placeholder="What did we get wrong? (optional)"
        aria-label="What did we get wrong? (optional)"
        className="w-full rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[14px] text-[var(--text)] outline-none focus:border-[var(--border-strong)]"
      />
      <div className="flex items-center gap-3">
        <button type="button" onClick={send} disabled={state === 'sending'} className="cxo-btn cxo-btn-primary !h-auto !px-4 !py-2 text-[13px]">
          {state === 'sending' ? 'Sending…' : 'Send'}
        </button>
        <button type="button" onClick={() => setState('idle')} className="text-[13px] text-[var(--text-muted)] underline">
          Cancel
        </button>
        {state === 'error' && <span className="text-[13px]" style={{ color: 'var(--result-fail-fg)' }}>Not sent. Try again.</span>}
      </div>
    </div>
  )
}
