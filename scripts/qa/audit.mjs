// mise run audit — vulnerabilidades nas dependências do front (npm audit) e do back (cargo audit).
// Lista todos os pacotes com risco; sai com código 1 se houver risco >= AUDIT_LEVEL (padrão: high).
import { RUST_SERVICES, WEB, c, codeBlock, details, ensureWebDeps, mdTable, run, tail, title, writeReport } from './lib.mjs'

const LEVELS = ['info', 'low', 'moderate', 'high', 'critical']
const ICON = { critical: '🟣', high: '🔴', moderate: '🟠', low: '🟡', info: '⚪', unknown: '⚫' }
const LEVEL = process.env.AUDIT_LEVEL ?? 'high'
if (!LEVELS.includes(LEVEL)) {
  console.error(`AUDIT_LEVEL inválido: ${LEVEL} (use ${LEVELS.join(', ')})`)
  process.exit(2)
}
// Severidade desconhecida (advisory sem CVSS) bloqueia: sem nota, não dá para garantir que é baixa.
const isBlocking = (sev) => sev === 'unknown' || LEVELS.indexOf(sev) >= LEVELS.indexOf(LEVEL)
const rank = (sev) => (sev === 'unknown' ? 5 : LEVELS.indexOf(sev))

/** Nota base CVSS v3.x a partir do vetor (ex.: CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H). */
export function cvss3Score(vector) {
  const m = Object.fromEntries(vector.split('/').slice(1).map((p) => p.split(':')))
  const changed = m.S === 'C'
  const W = {
    AV: { N: 0.85, A: 0.62, L: 0.55, P: 0.2 },
    AC: { L: 0.77, H: 0.44 },
    PR: { N: 0.85, L: changed ? 0.68 : 0.62, H: changed ? 0.5 : 0.27 },
    UI: { N: 0.85, R: 0.62 },
    CIA: { H: 0.56, L: 0.22, N: 0 },
  }
  const iss = 1 - (1 - W.CIA[m.C]) * (1 - W.CIA[m.I]) * (1 - W.CIA[m.A])
  const impact = changed ? 7.52 * (iss - 0.029) - 3.25 * (iss - 0.02) ** 15 : 6.42 * iss
  const exploit = 8.22 * W.AV[m.AV] * W.AC[m.AC] * W.PR[m.PR] * W.UI[m.UI]
  if (impact <= 0) return 0
  const roundUp = (x) => Math.ceil(x * 10 - 1e-9) / 10
  return roundUp(Math.min(changed ? 1.08 * (impact + exploit) : impact + exploit, 10))
}

function severityFromCvss(vector) {
  if (!vector?.startsWith('CVSS:3')) return { severity: 'unknown', score: null }
  const score = cvss3Score(vector)
  const severity = score >= 9 ? 'critical' : score >= 7 ? 'high' : score >= 4 ? 'moderate' : score > 0 ? 'low' : 'info'
  return { severity, score }
}

/** Item: { project, package, version, severity, score, refs: [{id, url}], title, fix } */
const uniq = (xs) => [...new Set(xs)]

async function webAudit() {
  await ensureWebDeps()
  title('[web] npm audit')
  const { out } = await run('npm', ['audit', '--json'], { cwd: WEB, echo: false })
  let json
  try {
    json = JSON.parse(out)
  } catch {
    return { project: 'web', error: tail(out), items: [] }
  }
  if (json.error) return { project: 'web', error: json.error.summary ?? JSON.stringify(json.error), items: [] }

  const items = Object.values(json.vulnerabilities ?? {}).map((v) => {
    // "via" mistura advisories (objetos) e nomes de pacotes intermediários (strings)
    const advisories = v.via.filter((x) => typeof x === 'object')
    const viaPkgs = v.via.filter((x) => typeof x === 'string')
    const fix = v.fixAvailable === false ? 'sem correção' : v.fixAvailable === true ? '`npm audit fix`' : `atualizar \`${v.fixAvailable.name}\` para ${v.fixAvailable.version}${v.fixAvailable.isSemVerMajor ? ' (major)' : ''}`
    return {
      project: 'web',
      package: v.name,
      version: v.range,
      severity: v.severity,
      score: Math.max(0, ...advisories.map((a) => a.cvss?.score ?? 0)) || null,
      refs: uniq(advisories.map((a) => a.url).filter(Boolean)).map((url) => ({ id: url.split('/').pop(), url })),
      // sem advisory próprio: a vulnerabilidade vem de uma dependência dele
      title: uniq(advisories.map((a) => a.title)).join('; ') || `vulnerável por depender de ${viaPkgs.join(', ')}`,
      fix,
      direct: v.isDirect,
    }
  })
  console.log(items.length ? `  ${items.length} pacote(s) com vulnerabilidade` : c.green('  nenhuma vulnerabilidade'))
  return { project: 'web', items }
}

async function rustAudit(service) {
  const project = service.name
  title(`[${project}] cargo audit`)
  const { out } = await run('cargo', ['audit', '--json'], { cwd: service.dir, echo: false })
  let json
  try {
    json = JSON.parse(out.slice(out.indexOf('{')))
  } catch {
    return { project, error: tail(out), items: [] }
  }
  const items = json.vulnerabilities.list.map((v) => {
    const { severity, score } = severityFromCvss(v.advisory.cvss)
    return {
      project,
      package: v.package.name,
      version: v.package.version,
      severity,
      score,
      refs: [{ id: v.advisory.id, url: `https://rustsec.org/advisories/${v.advisory.id}` }],
      title: v.advisory.title,
      fix: v.versions.patched.length ? `atualizar para ${v.versions.patched.join(' ou ')}` : 'sem correção',
    }
  })
  // avisos (crate sem manutenção, versão removida etc.) — informativos, não bloqueiam
  const warnings = Object.entries(json.warnings ?? {}).flatMap(([kind, list]) =>
    list.map((w) => ({ project, kind, package: w.package.name, version: w.package.version, id: w.advisory?.id ?? '', title: w.advisory?.title ?? kind })),
  )
  console.log(items.length ? `  ${items.length} vulnerabilidade(s)` : c.green('  nenhuma vulnerabilidade'))
  if (warnings.length) console.log(c.yellow(`  ${warnings.length} aviso(s) (não bloqueiam)`))
  return { project, items, warnings }
}

const reports = [await webAudit()]
for (const service of RUST_SERVICES) reports.push(await rustAudit(service))
const all = reports.flatMap((r) => r.items).sort((a, b) => rank(b.severity) - rank(a.severity))
const blocking = all.filter((i) => isBlocking(i.severity))
const errors = reports.filter((r) => r.error)
const warnings = reports.flatMap((r) => r.warnings ?? [])

// ---------- terminal ----------
const sevColor = (s) => (s === 'critical' || s === 'high' || s === 'unknown' ? c.red : s === 'moderate' ? c.yellow : c.dim)
title(`Resumo da auditoria (bloqueia a partir de: ${LEVEL})`)
for (const r of errors) console.log(c.red(`  ✗ [${r.project}] a auditoria não rodou:\n${r.error}`))
if (!all.length && !errors.length) console.log(c.green('  ✓ nenhum pacote com vulnerabilidade conhecida'))
for (const i of all) {
  const sev = `${i.severity}${i.score ? ` ${i.score}` : ''}`.padEnd(13)
  console.log(`  ${isBlocking(i.severity) ? c.red('✗') : c.yellow('!')} ${sevColor(i.severity)(sev)} [${i.project}] ${c.bold(`${i.package} ${i.version}`)} — ${i.title}`)
  for (const ref of i.refs) console.log(c.dim(`      ${ref.url}`))
  console.log(c.dim(`      correção: ${i.fix.replaceAll('`', '')}`))
}
for (const w of warnings) console.log(c.yellow(`  ! aviso [${w.project}] ${w.package} ${w.version} — ${w.kind}: ${w.title} ${w.id}`))
const failed = blocking.length > 0 || errors.length > 0
console.log(failed ? c.red(`\n${blocking.length} pacote(s) com risco ${LEVEL} ou maior.`) : c.green(`\nNenhum risco ${LEVEL} ou maior.`))

// ---------- markdown ----------
const count = (project, sev) => all.filter((i) => i.project === project && i.severity === sev).length
const sevs = ['critical', 'high', 'moderate', 'low', 'unknown']
const summary = mdTable(
  ['Projeto', ...sevs.map((s) => `${ICON[s]} ${s}`), 'Resultado'],
  reports.map((r) => [
    `\`${r.project}\``,
    ...sevs.map((s) => count(r.project, s)),
    r.error ? '💥 não rodou' : r.items.some((i) => isBlocking(i.severity)) ? '❌ bloqueia' : '✅ ok',
  ]),
)
const list = all.length
  ? mdTable(
      ['Severidade', 'Projeto', 'Pacote', 'Problema', 'Correção'],
      all.map((i) => [
        `${ICON[i.severity]} ${i.severity}${i.score ? ` (${i.score})` : ''}`,
        `\`${i.project}\``,
        `\`${i.package}\` ${i.version}`,
        `${i.title}${i.refs.length ? `<br>${i.refs.map((r) => `[${r.id}](${r.url})`).join(' · ')}` : ''}`,
        i.fix,
      ]),
    )
  : '_Nenhum pacote com vulnerabilidade conhecida._'

writeReport(`
### ${failed ? '❌' : '✅'} Auditoria de dependências

Bloqueia a partir de **${LEVEL}**. \`unknown\` = advisory sem nota CVSS (também bloqueia).

${summary}

${list}

${warnings.length ? details(`⚠️ ${warnings.length} aviso(s) do cargo audit (não bloqueiam)`, mdTable(['Projeto', 'Tipo', 'Pacote', 'Aviso'], warnings.map((w) => [`\`${w.project}\``, w.kind, `\`${w.package}\` ${w.version}`, `${w.id} ${w.title}`]))) : ''}
${errors.map((r) => details(`💥 [${r.project}] a auditoria não rodou`, codeBlock(r.error))).join('\n')}
`)

process.exit(failed ? 1 : 0)
