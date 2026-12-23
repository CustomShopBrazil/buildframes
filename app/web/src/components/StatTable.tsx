import { DAMAGE_LABELS, formatStat, type StatRow } from '../lib/calc'

function delta(row: StatRow) {
  const diff = row.value - row.base
  if (Math.abs(diff) < 1e-9) return ''
  const better = row.lowerIsBetter ? diff < 0 : diff > 0
  return better ? 'up' : 'down'
}

/** Atributos agrupados: base (cinza) e final (colorido se mudou). */
export function StatTable({ rows, showBase = true }: { rows: StatRow[]; showBase?: boolean }) {
  const groups = [...new Set(rows.map((r) => r.group ?? ''))]
  return (
    <table className="stats">
      <tbody>
        {groups.map((g) => [
          g && (
            <tr key={`g-${g}`}>
              <th colSpan={3}>{g}</th>
            </tr>
          ),
          ...rows
            .filter((r) => (r.group ?? '') === g)
            .map((r) => (
              <tr key={r.key}>
                <td>{r.label}</td>
                {showBase && <td className="base">{formatStat(r.base, r.format)}</td>}
                <td className={`v ${delta(r)}`}>{formatStat(r.value, r.format)}</td>
              </tr>
            )),
        ])}
      </tbody>
    </table>
  )
}

export function DamageBars({ damage }: { damage: Record<string, number> }) {
  const entries = Object.entries(damage).sort((a, b) => b[1] - a[1])
  const max = Math.max(1, ...entries.map(([, v]) => v))
  return (
    <div className="damage-bars">
      {entries.map(([k, v]) => (
        <div className="damage-bar" key={k}>
          <span>{DAMAGE_LABELS[k] ?? k}</span>
          <span className="track">
            <span className="fill" style={{ display: 'block', width: `${(v / max) * 100}%` }} />
          </span>
          <span className="v">{formatStat(v, 'dec')}</span>
        </div>
      ))}
    </div>
  )
}
