import puppeteerCore from 'puppeteer-core'
import chromium from '@sparticuz/chromium'

export type LaunchedBrowser = Awaited<ReturnType<typeof puppeteerCore.launch>>

/** Added to the serverless browser's flags (see the Vercel launch below). */
export const SERVERLESS_EXTRA_ARGS = ['--autoplay-policy=user-gesture-required', '--disable-dev-shm-usage']

/**
 * Launch Chromium for Next.js API routes.
 * - **Vercel:** `@sparticuz/chromium` (serverless has no bundled Chrome).
 * - **Local:** `puppeteer`’s downloaded Chrome, or `CHROME_EXECUTABLE_PATH`.
 */
export async function launchPuppeteerBrowser(options?: {
  windowSizeArg?: string
}): Promise<LaunchedBrowser> {
  const windowSizeArg = options?.windowSizeArg ?? '--window-size=1280,800'

  const baseArgs = [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-blink-features=AutomationControlled',
    '--disable-infobars',
    '--disable-accelerated-2d-canvas',
    '--no-first-run',
    '--disable-gpu',
    '--disable-translate',
    '--disable-web-security',
    windowSizeArg,
  ]

  if (process.env.VERCEL) {
    chromium.setGraphicsMode = false
    return puppeteerCore.launch({
      // `@sparticuz/chromium` runs chrome-headless-shell on serverless.
      headless: 'shell',
      executablePath: await chromium.executablePath(),
      // Sparticuz-recommended args for AWS/Vercel serverless, without --single-process: in one process,
      // opening a private window (createBrowserContext: add-to-cart feedback, zoom, search, filters, cookie
      // banner) fails with "Target.createTarget: Target closed" and takes the whole browser down
      // Ticket 11 (loopearplugs.com): the browser itself crashed a few seconds into the page ("Connection
      // closed", "detached Frame") in the scan, the preview and the pinning, on Vercel only, well under the
      // memory limit. Shared memory goes to /tmp (/dev/shm is tiny on serverless machines, a known cause of
      // such crashes), and videos never start playing (a screenshot shows the poster frame).
      args: [...chromium.args.filter((a) => a !== '--single-process'), windowSizeArg, '--disable-web-security', ...SERVERLESS_EXTRA_ARGS],
    })
  }

  const chromePath = process.env.CHROME_EXECUTABLE_PATH?.trim()
  if (chromePath) {
    return puppeteerCore.launch({
      headless: true,
      executablePath: chromePath,
      args: baseArgs,
    })
  }

  const { default: puppeteer } = await import('puppeteer')
  return puppeteerCore.launch({
    headless: true,
    executablePath: puppeteer.executablePath(),
    args: baseArgs,
  })
}
