import { key } from './login.js'
import { publishedVersion, versionPattern } from './catalog-version.js'
import snapshot from './catalog-version.json' with { type: 'json' }

export const provider = 'openai-codex'
// The server filters models by Codex client version before returning the catalog.
const catalogURL = 'https://chatgpt.com/backend-api/codex/models'
const supported = new Set(['minimal', 'low', 'medium', 'high', 'xhigh', 'max'])

/** Keep the provider's wire spelling and only advertise efforts supported by Harness. */
export function accountModels(payload) {
  if (!Array.isArray(payload?.models)) throw new Error('catalog')
  const rows = new Map()
  for (const item of payload.models) {
    if (item?.visibility !== 'list' || typeof item.slug !== 'string' || !item.slug) continue
    const map = {}
    for (const level of item.supported_reasoning_levels ?? []) {
      if (supported.has(level?.effort)) map[level.effort] = level.effort
      else if (level?.effort === 'none') map.off = 'none'
    }
    const modalities = item.input_modalities?.filter(v => v === 'text' || v === 'image')
    const window = Number.isSafeInteger(item.context_window) && item.context_window > 0 ? item.context_window : null
    rows.set(item.slug, {
      id: item.slug, name: item.display_name || item.slug,
      ...(window ? { contextWindow: window } : {}),
      ...(modalities?.length ? { inputModalities: modalities } : {}),
      ...(Array.isArray(item.supported_reasoning_levels) ? {
        reasoningEfforts: Object.keys(map).some(k => k !== 'off') ? map : false,
      } : {}),
    })
  }
  return [...rows.values()]
}

async function requestCatalog(request, grant, version, signal) {
  const url = new URL(catalogURL)
  url.searchParams.set('client_version', version)
  return request(url.href, {
    headers: { Authorization: 'Bearer ' + grant.access,
      ...(grant.accountId ? { 'ChatGPT-Account-Id': grant.accountId } : {}) },
    signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]), redirect: 'error',
  })
}

/** Cache only the public version per Host, never grants or model lists. */
export function createModelLoader(mode = 'auto', { request = fetch, now = Date.now } = {}) {
  const auto = mode === 'auto'
  let version = auto || mode === 'bundled' ? snapshot.version : mode
  if (typeof version !== 'string' || !versionPattern.test(version)) throw new Error('Invalid catalogClientVersion')
  let refreshAt = 0
  let pending
  const retryDelay = 5 * 60_000

  async function refresh() {
    try {
      version = await publishedVersion(request, AbortSignal.timeout(2000))
      refreshAt = now() + 6 * 60 * 60_000
    } catch {
      // Offline or filtered network: keep the last version, initially the release snapshot.
      refreshAt = now() + retryDelay
    } finally {
      pending = undefined
    }
  }

  return async function fetchAccountModels(credentials, signal) {
    signal.throwIfAborted()
    const record = await credentials.readRecord(key)
    const grant = record?.kind === 'grant' && record.payload
    if (typeof grant?.access !== 'string' || !grant.access) throw new Error('signin')
    signal.throwIfAborted()
    if (auto && now() >= refreshAt) {
      // A cancelled editor must not abort another caller's shared metadata request.
      await (pending ??= refresh())
      signal.throwIfAborted()
    }
    const selected = version
    let response = await requestCatalog(request, grant, selected, signal)
    if (auto && selected !== snapshot.version && response.status === 400) {
      // The catalog may not accept a newly published client yet.
      await response.body?.cancel()
      signal.throwIfAborted()
      if (version === selected) {
        version = snapshot.version
        refreshAt = now() + retryDelay
      }
      response = await requestCatalog(request, grant, snapshot.version, signal)
    }
    if (response.status === 401) throw new Error('signin')
    if (response.status === 403) throw new Error('forbidden')
    if (!response.ok) throw new Error('catalog')
    return accountModels(await response.json())
  }
}
