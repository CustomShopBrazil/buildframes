import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { api } from '../api'
import { POLARITIES, POLARITY_LABEL, PolarityIcon, Placeholder } from '../components/Icons'
import { CATEGORY_LABEL, itemLink } from '../components/labels'
import { ModCard } from '../components/ModCard'
import { DamageBars, StatTable } from '../components/StatTable'
import { ErrorBox, Loading, Toast } from '../components/ui'
import {
  canPlace,
  capacity,
  computeStats,
  damageBreakdown,
  drain,
  emptyBuild,
  modText,
  placed,
  slot,
  slotIds,
} from '../lib/calc'
import type { BuildData, Item, Mod, Polarity, SlotId } from '../types'

type Loaded = { item: Item; mods: Mod[]; id?: string; name: string; data: BuildData }

/** Carrega a build existente (/build/:id) ou começa uma nova (/build/new?u=...). */
function useBuildSource(): { loaded?: Loaded; error?: unknown } {
  const { id } = useParams()
  const [params] = useSearchParams()
  const u = params.get('u')
  const [state, setState] = useState<{ loaded?: Loaded; error?: unknown }>({})
  useEffect(() => {
    let alive = true
    setState({})
    ;(async () => {
      const build = id ? await api.build(id) : undefined
      const unique = build?.item_unique_name ?? u
      if (!unique) throw new Error('nenhum item escolhido')
      const [item, mods] = await Promise.all([api.item(unique), api.modsFor(unique)])
      return {
        item,
        mods,
        id: build?.id,
        name: build?.name ?? `${item.name} — build`,
        data: build?.data ?? emptyBuild(),
      }
    })().then(
      (loaded) => alive && setState({ loaded }),
      (error: unknown) => alive && setState({ error }),
    )
    return () => {
      alive = false
    }
  }, [id, u])
  return state
}

export default function BuildEditor() {
  const { loaded, error } = useBuildSource()
  if (error) return <ErrorBox error={error} />
  if (!loaded) return <Loading />
  return <Editor key={loaded.id ?? loaded.item.unique_name} initial={loaded} />
}

const SLOT_LABEL: Record<SlotId, string> = {
  aura: 'Aura',
  exilus: 'Exilus',
  '0': 'Slot 1',
  '1': 'Slot 2',
  '2': 'Slot 3',
  '3': 'Slot 4',
  '4': 'Slot 5',
  '5': 'Slot 6',
  '6': 'Slot 7',
  '7': 'Slot 8',
}

function Editor({ initial }: { initial: Loaded }) {
  const navigate = useNavigate()
  const { item, mods } = initial
  const [buildId, setBuildId] = useState(initial.id)
  const [name, setName] = useState(initial.name)
  const [data, setData] = useState<BuildData>(initial.data)
  const [selected, setSelected] = useState<SlotId | null>(null)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [polFilter, setPolFilter] = useState<Polarity | ''>('')
  const [onlyFits, setOnlyFits] = useState(true)

  const modMap = useMemo(() => new Map(mods.map((m) => [m.unique_name, m])), [mods])
  const ids = slotIds(item.category)
  const list = placed(data, item.category, modMap)
  const cap = capacity(item, data, modMap)
  const stats = computeStats(item, list)
  const equipped = new Set(list.map((p) => p.mod.name))

  const update = useCallback((fn: (d: BuildData) => BuildData) => {
    setData((d) => fn(d))
    setDirty(true)
  }, [])

  const setSlot = (id: SlotId, patch: Partial<ReturnType<typeof slot>>) =>
    update((d) => ({ ...d, slots: { ...d.slots, [id]: { ...slot(d, id), ...patch } } }))

  /** Equipa no slot pedido, no selecionado ou no primeiro vazio que aceite o mod. */
  const equip = (mod: Mod, target?: SlotId) => {
    if (equipped.has(mod.name) && !(target && slot(data, target).mod === mod.unique_name)) {
      setToast('Este mod já está equipado')
      return
    }
    const free = (id: SlotId) => canPlace(mod, id) && !slot(data, id).mod
    const dest =
      (target && canPlace(mod, target) ? target : undefined) ??
      (selected && canPlace(mod, selected) ? selected : undefined) ??
      ids.filter((id) => id !== 'exilus').find(free) ??
      ids.find(free)
    if (!dest) {
      setToast(target ? 'Esse mod não vai neste slot' : 'Sem slot livre para este mod')
      return
    }
    setSlot(dest, { mod: mod.unique_name, rank: mod.fusion_limit })
    // o próximo clique vai para o próximo slot livre (não substitui este)
    setSelected(null)
  }

  const save = async () => {
    setSaving(true)
    try {
      const input = { name, item_unique_name: item.unique_name, data }
      const saved = buildId ? await api.updateBuild(buildId, input) : await api.createBuild(input)
      setDirty(false)
      setToast('Build salva')
      if (!buildId) {
        setBuildId(saved.id)
        navigate(`/build/${saved.id}`, { replace: true })
      }
    } catch (e) {
      setToast(e instanceof Error ? e.message : 'Erro ao salvar')
    } finally {
      setSaving(false)
    }
  }

  const q = query.trim().toLowerCase()
  const visibleMods = mods.filter(
    (m) =>
      (!q || m.name.toLowerCase().includes(q) || modText(m, m.fusion_limit).join(' ').toLowerCase().includes(q)) &&
      (!polFilter || m.polarity === polFilter) &&
      (!onlyFits || !selected || canPlace(m, selected)),
  )

  const renderSlot = (id: SlotId) => {
    const s = slot(data, id)
    const mod = s.mod ? modMap.get(s.mod) : undefined
    const rank = mod ? Math.min(s.rank, mod.fusion_limit) : 0
    const state = mod && s.polarity ? (s.polarity === mod.polarity ? 'match' : 'mismatch') : ''
    return (
      <button
        key={id}
        type="button"
        className={['slot', mod ? 'filled' : '', selected === id ? 'selected' : ''].join(' ')}
        aria-label={`${SLOT_LABEL[id]}${mod ? `: ${mod.name}` : ' vazio'}`}
        aria-pressed={selected === id}
        onClick={() => setSelected(selected === id ? null : id)}
        onDragOver={(e) => {
          e.preventDefault()
          e.currentTarget.classList.add('drop')
        }}
        onDragLeave={(e) => e.currentTarget.classList.remove('drop')}
        onDrop={(e) => {
          e.preventDefault()
          e.currentTarget.classList.remove('drop')
          const m = modMap.get(e.dataTransfer.getData('text/mod'))
          if (m) equip(m, id)
        }}
      >
        {mod ? (
          <ModCard mod={mod} rank={rank} drain={drain(mod, rank, s.polarity)} drainState={state} compact />
        ) : (
          <span className="slot-empty">
            <span className="slot-pol">
              <PolarityIcon polarity={s.polarity} size={26} />
            </span>
            <span className="label">{SLOT_LABEL[id]}</span>
          </span>
        )}
        {mod && s.polarity && (
          <span className="slot-badge" title="Polaridade do slot">
            <PolarityIcon polarity={s.polarity} size={12} />
          </span>
        )}
      </button>
    )
  }

  const sel = selected ? slot(data, selected) : null
  const selMod = sel?.mod ? modMap.get(sel.mod) : undefined

  return (
    <div className="editor">
      <aside className="side">
        <section className="panel item-info">
          <div className="item-art">{item.image ? <img src={item.image} alt="" /> : <Placeholder size={120} />}</div>
          <div className="kicker">
            <Link to={itemLink(item.unique_name)}>{CATEGORY_LABEL[item.category]}</Link>
          </div>
          <h1 className="item-name">{item.name}</h1>
          <input
            className="input build-name"
            aria-label="Nome da build"
            value={name}
            maxLength={80}
            onChange={(e) => {
              setName(e.target.value)
              setDirty(true)
            }}
          />
          <div className="actions">
            <button className="btn" onClick={save} disabled={saving || (!dirty && !!buildId) || !name.trim()}>
              {saving ? 'Salvando…' : buildId && !dirty ? 'Salva' : 'Salvar'}
            </button>
            <button className="btn ghost" onClick={() => update((d) => ({ ...d, slots: {} }))}>
              Limpar
            </button>
          </div>
        </section>
        <section className="panel">
          <h3>Atributos</h3>
          <StatTable rows={stats} />
        </section>
        {item.kind === 'weapon' && (
          <section className="panel">
            <h3>Dano por tipo</h3>
            <DamageBars damage={damageBreakdown(item, list)} />
          </section>
        )}
        <p className="note">
          Cálculo simplificado: soma os bônus dos mods sobre os valores base da DE. Efeitos condicionais (ao mirar, ao
          matar…) aparecem só no texto do mod.
        </p>
      </aside>

      <div className="workbench">
        <section className="panel">
          <div className={`capacity${cap.free < 0 ? ' over' : ''}`}>
            <span className="kicker">Capacidade</span>
            <span className="num" aria-label="Capacidade livre">
              {cap.free}/{cap.total}
            </span>
            <span className="bar" aria-hidden="true">
              <i style={{ width: `${Math.min(100, (cap.used / Math.max(1, cap.total)) * 100)}%` }} />
            </span>
            <label className="toggle">
              <input
                type="checkbox"
                checked={data.reactor}
                onChange={(e) => update((d) => ({ ...d, reactor: e.target.checked }))}
              />
              {item.kind === 'weapon' ? 'Orokin Catalyst' : 'Orokin Reactor'} (x2)
            </label>
            <span className="muted" title="Slots com polaridade">
              Forma: {cap.forma}
            </span>
          </div>

          <div className="slots-top">{ids.filter((id) => id === 'aura' || id === 'exilus').map(renderSlot)}</div>
          <div className="slots">{ids.filter((id) => id !== 'aura' && id !== 'exilus').map(renderSlot)}</div>

          {selected && sel && (
            <div className="inspector" aria-label="Slot selecionado">
              <div>
                <div className="kicker" style={{ marginBottom: 6 }}>
                  {SLOT_LABEL[selected]} · polaridade (Forma)
                </div>
                <div className="polarity-picker">
                  <button aria-pressed={sel.polarity === null} title="Sem polaridade" onClick={() => setSlot(selected, { polarity: null })}>
                    –
                  </button>
                  {POLARITIES.map((p) => (
                    <button
                      key={p}
                      aria-pressed={sel.polarity === p}
                      title={POLARITY_LABEL[p]}
                      aria-label={POLARITY_LABEL[p]}
                      onClick={() => setSlot(selected, { polarity: p })}
                    >
                      <PolarityIcon polarity={p} size={18} />
                    </button>
                  ))}
                </div>
              </div>
              {selMod ? (
                <label className="rank">
                  <span className="kicker">Rank</span>
                  <input
                    type="range"
                    min={0}
                    max={selMod.fusion_limit}
                    value={Math.min(sel.rank, selMod.fusion_limit)}
                    onChange={(e) => setSlot(selected, { rank: Number(e.target.value) })}
                  />
                  <b>
                    {Math.min(sel.rank, selMod.fusion_limit)}/{selMod.fusion_limit}
                  </b>
                </label>
              ) : (
                <span className="muted">Escolha um mod na lista abaixo para este slot.</span>
              )}
              {selMod && (
                <button className="btn ghost danger" onClick={() => setSlot(selected, { mod: null, rank: 0 })}>
                  Remover mod
                </button>
              )}
            </div>
          )}
          <p className="note">
            Clique num slot para escolher a polaridade e o rank. Clique num mod (ou arraste) para equipar. A DE não
            publica as polaridades de fábrica: aplique as suas com Forma.
          </p>
        </section>

        <section className="panel mods-browser">
          <h3>Mods compatíveis ({visibleMods.length})</h3>
          <div className="toolbar">
            <input
              className="input"
              type="search"
              placeholder="Buscar mod ou efeito…"
              aria-label="Buscar mod"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="polarity-picker" role="group" aria-label="Filtrar por polaridade">
              <button aria-pressed={polFilter === ''} title="Todas" onClick={() => setPolFilter('')}>
                ∗
              </button>
              {POLARITIES.map((p) => (
                <button
                  key={p}
                  aria-pressed={polFilter === p}
                  title={`Só ${POLARITY_LABEL[p]}`}
                  aria-label={`Filtrar ${POLARITY_LABEL[p]}`}
                  onClick={() => setPolFilter(polFilter === p ? '' : p)}
                >
                  <PolarityIcon polarity={p} size={18} />
                </button>
              ))}
            </div>
            {selected && (
              <label className="toggle">
                <input type="checkbox" checked={onlyFits} onChange={(e) => setOnlyFits(e.target.checked)} />
                Só os que cabem em “{SLOT_LABEL[selected]}”
              </label>
            )}
          </div>
          <div className="mod-list">
            {visibleMods.map((m) => (
              <ModCard key={m.unique_name} mod={m} used={equipped.has(m.name)} onPick={(mod) => equip(mod)} />
            ))}
          </div>
        </section>
      </div>
      {toast && <Toast message={toast} onDone={() => setToast(null)} />}
    </div>
  )
}
