import { dev } from '$app/environment'
import { error, json, type RequestHandler } from '@sveltejs/kit'
import { appendFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'

// Under test-results/, which is gitignored, so traces never reach a commit.
const LOG_DIR = 'test-results/wheel-trace'

/**
 * Appends one recorded wheel gesture from the trace page to a JSONL file on
 * the machine running the dev server, one file per page load, so the trace
 * can be read without copying anything out of the browser.
 *
 * @throws 404 outside `vite dev`: a built app must not write to disk.
 * @throws 400 when the record carries no usable session id.
 */
export const POST: RequestHandler = async ({ request }) => {
    if (!dev) error(404, 'trace logging is only available under vite dev')
    const record = await request.json()
    const session = String(record?.session ?? '').replace(/[^\w-]/g, '')
    if (!session) error(400, 'missing session')
    await mkdir(LOG_DIR, { recursive: true })
    const file = join(LOG_DIR, `${session}.jsonl`)
    await appendFile(file, `${JSON.stringify(record)}\n`)
    return json({ file })
}
