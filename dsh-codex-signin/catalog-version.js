const registry = 'https://registry.npmjs.org/@openai%2fcodex/latest'
export const versionPattern = /^(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})$/

// No account headers, cookies, registry credentials or redirects on this request.
export async function publishedVersion(request, signal) {
  const response = await request(registry, { signal, credentials: 'omit', redirect: 'error' })
  if (!response.ok) throw new Error('registry')
  const { name, version } = await response.json()
  if (name !== '@openai/codex' || typeof version !== 'string' || !versionPattern.test(version)) {
    throw new Error('invalid Codex release')
  }
  return version
}
