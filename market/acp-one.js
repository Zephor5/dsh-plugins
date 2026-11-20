export const acpOneName = '@zephor/dsh-acp-one'
const repository = 'https://github.com/Zephor5/dsh-acp-one'

// The fork publishes independently. Only advertise a version npm can install.
export async function publishedAcpOne() {
  const name = acpOneName
  const response = await fetch(`https://registry.npmjs.org/${encodeURIComponent(name)}`)
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`npm lookup for ${name}: HTTP ${response.status}`)
  const metadata = await response.json()
  const version = metadata['dist-tags']?.latest
  if (version === '0.0.0-stage') return null
  const manifest = metadata.versions?.[version]
  if (manifest?.name !== name || manifest.version !== version || !manifest.dsh?.bundle) {
    throw new Error(`Invalid npm bundle metadata for ${name}@${version}`)
  }
  const timestamp = Math.floor(Date.parse(metadata.time?.[version]) / 1000)
  if (!Number.isFinite(timestamp)) throw new Error(`Missing publish time for ${name}@${version}`)
  return {
    name,
    title: { zh: 'ACP One · 可续聊子代理', en: 'ACP One · Resumable subagents' },
    description: {
      zh: '与 kiro-cli、agy 或 Codex 子代理持续对话，并在进程重启后恢复会话。',
      en: 'Continue conversations with kiro-cli, agy, or Codex subagents and resume sessions after a process restart.',
    },
    homepage: repository + '#readme',
    repository: { url: repository },
    versions: [{
      version, publishTimestamp: timestamp, source: { type: 'npm' },
      ...(manifest.engines?.dsh && { engines: { dsh: manifest.engines.dsh } }),
    }],
  }
}
