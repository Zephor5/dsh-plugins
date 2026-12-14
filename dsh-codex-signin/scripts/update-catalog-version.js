import { writeFile } from 'node:fs/promises'
import { publishedVersion } from '../catalog-version.js'

// Keep the fallback in the release commit so CI retries pack identical files.
const version = await publishedVersion(fetch, AbortSignal.timeout(10_000))
await writeFile(new URL('../catalog-version.json', import.meta.url),
  JSON.stringify({ name: '@openai/codex', version }, null, 2) + '\n')
