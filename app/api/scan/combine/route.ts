import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

const checkpointSchema = z.object({
  requiredActions: z.string(),
  justificationsBenefits: z.string(),
  examples: z.array(
    z.object({
      url: z.string(),
      filename: z.string(),
      thumbnailUrl: z.string(),
    }),
  ),
}).passthrough()

const CombineRequestSchema = z.object({
  results: z.array(
    z.object({
      ruleId: z.string(),
      ruleTitle: z.string(),
      passed: z.boolean(),
      reason: z.string(),
      status: z.enum(['pass', 'fail', 'na', 'unknown']).optional(),
      coveredByShopify: z.boolean().optional(),
      checkpoint: checkpointSchema.optional(),
      // keep freeScan, by, seen…: the results page needs freeScan for the free-scan gate
    }).passthrough(),
  ),
})

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    
    // Validate request body
    const validationResult = CombineRequestSchema.safeParse(body)
    
    if (!validationResult.success) {
      const errors = validationResult.error.errors.map(err => `${err.path.join('.')}: ${err.message}`).join(', ')
      return NextResponse.json(
        { error: `Validation failed: ${errors}` },
        { status: 400 }
      )
    }

    const { results } = validationResult.data
    
    // Remove duplicates based on ruleId (keep first occurrence)
    const seenRuleIds = new Set<string>()
    const uniqueResults = results.filter(result => {
      if (seenRuleIds.has(result.ruleId)) {
        console.warn(`Duplicate result found for ruleId: ${result.ruleId}, removing duplicate`)
        return false
      }
      seenRuleIds.add(result.ruleId)
      return true
    })
    
    // #6 (search results look like a category page) = #6b and #6c: batches can judge them apart, so when #6
    // came back "could not check", take the merged answers of the two (as lib/scanV2 does within one batch)
    const byRule = new Map(uniqueResults.map((r) => [r.ruleId, r]))
    const s6 = byRule.get('recWctdeyEyTRSFcU'), cards = byRule.get('recabn64gTwNLfVr6'), controls = byRule.get('recUUD0aehm1xJOs6')
    if (s6 && s6.status === 'unknown' && cards?.status && cards.status !== 'unknown') {
      const low = (t: string) => t.charAt(0).toLowerCase() + t.slice(1)
      const set = (status: 'pass' | 'fail' | 'na', reason: string) => Object.assign(s6, { status, passed: status !== 'fail', reason })
      if (cards.status === 'na') set('na', cards.reason)
      else if (cards.status === 'fail') set('fail', `The search results do not look like a category page: ${low(cards.reason)}`)
      else if (controls?.status === 'fail') set('fail', `Search results show product cards, but: ${low(controls.reason)}`)
      else if (controls?.status === 'pass') set('pass', `${cards.reason} ${controls.reason}`)
      else if (controls?.status === 'na') set('pass', cards.reason)
    }

    // Simply return the combined results (deduplicated)
    // This endpoint exists to fix Vercel 60-second timeout by ensuring
    // all batch results are combined in a final request
    return NextResponse.json({
      results: uniqueResults,
      total: uniqueResults.length,
      passed: uniqueResults.filter(r => r.passed).length,
      failed: uniqueResults.filter(r => !r.passed).length,
    })
  } catch (error) {
    console.error('Combine error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'An error occurred' },
      { status: 500 }
    )
  }
}