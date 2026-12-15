import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useDocEditor, SaveStatus } from '../data/useDocEditor'
import { useCollection } from '../data/hooks'
import { removeItem } from '../data/store'
import { Loading, Modal, Field, Segmented, Empty, confirmDelete } from '../components/ui'
import { TabPreview, NoteIcon } from '../components/writing'
import Icon from '../components/Icon'
import {
  INSTRUMENTS, TUNINGS, KEYS, SECTION_NAMES, BAR, isBar, cellsOf, joinCells, emptyCol, newSection,
  renderTab, importAscii, rid, guessInstrument,
  DURS, parseDur, makeDur, durOf, buildCol, measuresOf, fmtBeats, TIME_SIGS,
  barRanges, barIndexAt, removeSpan, insertBarsAfter, moveBars, fitRows, renderSection, removeGaps,
} from '../lib/tab'

// Bars copied in any tab can be pasted in any other tab (kept on this device).
const CLIP_KEY = 'stereotip:tab-clipboard'
const readClip = () => { try { return JSON.parse(localStorage.getItem(CLIP_KEY)) } catch { return null } }

export default function TabEditor() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { doc, change, status, loading, undo, canUndo, exists } = useDocEditor('tabs', id)
  const { rows: songs } = useCollection('songs')
  const [cur, setCur] = useState({ s: 0, c: 0, r: 0 })
  const [mode, setMode] = useState('edit')
  // note length applied to new notes ("" = don't set lengths automatically)
  const [len, setLen] = useState('')
  const [kpMode, setKpMode] = useState('notes') // notes | bars
  const [rangeOn, setRangeOn] = useState(false)
  const [anchor, setAnchor] = useState(null) // { s, bar } start of a multi-bar selection
  const [clip, setClip] = useState(readClip)
  const [barMsg, setBarMsg] = useState('')
  const msgTimer = useRef(null)
  const [details, setDetails] = useState(false)
  const [importing, setImporting] = useState(false)
  const [copied, setCopied] = useState(false)
  const gridRef = useRef(null)

  useEffect(() => {
    gridRef.current?.querySelector('.tab-cell.sel')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [cur])

  if (!doc) {
    if (loading || exists) return <Loading />
    return <div className="page"><Empty icon="pen" action={<Link className="btn" to="/write">Back to Write</Link>}>This tab doesn't exist anymore.</Empty></div>
  }

  const n = doc.tuning.length
  const kind = INSTRUMENTS[doc.instrument]?.kind || 'fret'
  const secs = doc.sections || []
  const sec = secs[cur.s]
  const col = sec?.cols[cur.c]
  const onBar = col !== undefined && isBar(col)
  const setSecs = (sections) => change({ sections })
  const updateSec = (si, fn) => setSecs(secs.map((s, i) => (i === si ? fn(s) : s)))
  const cellVal = () => (col !== undefined && !onBar ? cellsOf(col, n)[cur.r] : '')
  const setCell = (val) => {
    if (!sec || col === undefined || onBar) return
    updateSec(cur.s, (s) => {
      const cols = [...s.cols]
      const cells = cellsOf(cols[cur.c], n)
      cells[cur.r] = val
      let d = durOf(cols[cur.c])
      if (!d && len && val) d = len // new note takes the chosen length
      cols[cur.c] = buildCol(cells, d)
      return { ...s, cols }
    })
  }
  const setColDur = (d) => {
    if (!sec || col === undefined || onBar) return
    updateSec(cur.s, (s) => {
      const cols = [...s.cols]
      cols[cur.c] = buildCol(cellsOf(cols[cur.c], n), d)
      return { ...s, cols }
    })
  }
  const curDur = parseDur(durOf(col)) || parseDur(len)
  const pickLength = (base) => {
    const d = makeDur({ base, dotted: curDur?.dotted, triplet: curDur?.triplet })
    setLen(d); setColDur(d)
  }
  const toggleMod = (key) => {
    const p = curDur || { base: '4' }
    const d = makeDur({ ...p, [key]: !p[key] })
    setLen(d); setColDur(d)
  }
  const clearLength = () => { setLen(''); setColDur('') }
  const bars = sec ? measuresOf(sec, doc.timeSig) : []
  const curBar = bars.findIndex((m) => cur.c >= m.from && cur.c <= m.to)

  // ── bar selection & operations ──
  const ranges = sec ? barRanges(sec.cols) : []
  const curBarIdx = ranges.length ? barIndexAt(ranges, cur.c) : -1
  const multi = rangeOn && anchor && anchor.s === cur.s
  const selA = multi ? Math.min(anchor.bar, curBarIdx) : curBarIdx
  const selB = multi ? Math.max(anchor.bar, curBarIdx) : curBarIdx
  const selFrom = ranges[selA]?.from ?? -1
  const selTo = ranges[selB]?.to ?? -2
  const selCount = selB - selA + 1
  const flash = (m) => { setBarMsg(m); clearTimeout(msgTimer.current); msgTimer.current = setTimeout(() => setBarMsg(''), 2500) }
  const barWord = (k) => `${k} bar${k === 1 ? '' : 's'}`
  /** Select bars a..b of section si after a change to its columns. */
  const selectBars = (si, cols, a, b) => {
    const rs = barRanges(cols)
    if (!rs.length) { setCur({ s: si, c: 0, r: cur.r }); return }
    const A = Math.max(0, Math.min(a, rs.length - 1)), B = Math.max(A, Math.min(b, rs.length - 1))
    setCur({ s: si, c: rs[B].from, r: cur.r })
    if (B > A) { setRangeOn(true); setAnchor({ s: si, bar: A }) } else setAnchor(rangeOn ? { s: si, bar: A } : null)
  }
  const emptyBar = () => newSection('', n, 1).cols
  const span = () => sec.cols.slice(selFrom, selTo + 1)
  const hasSel = Boolean(sec) && curBarIdx >= 0

  const copyBars = (cut = false) => {
    if (!hasSel) return
    const cols = span()
    const data = { n, kind, tuning: doc.tuning, cols, bars: selCount, title: doc.title, at: Date.now() }
    try { localStorage.setItem(CLIP_KEY, JSON.stringify(data)) } catch { /* ignore */ }
    setClip(data)
    try { navigator.clipboard?.writeText(renderSection(doc.tuning, { cols }).join('\n')).catch(() => {}) } catch { /* ignore */ }
    if (cut) deleteBars(`Cut ${barWord(selCount)} – paste them anywhere`)
    else flash(`Copied ${barWord(selCount)}`)
  }
  const deleteBars = (msg) => {
    if (!hasSel) return
    let cols = removeSpan(sec.cols, selFrom, selTo)
    if (!barRanges(cols).length) cols = emptyBar()
    updateSec(cur.s, (x) => ({ ...x, cols }))
    setRangeOn(false); setAnchor(null)
    selectBars(cur.s, cols, Math.max(0, selA - 1), Math.max(0, selA - 1))
    flash(msg || `Deleted ${barWord(selCount)}`)
  }
  const duplicateBars = () => {
    if (!hasSel) return
    const cols = insertBarsAfter(sec.cols, selTo, span())
    updateSec(cur.s, (x) => ({ ...x, cols }))
    selectBars(cur.s, cols, selB + 1, selB + selCount)
    flash(`Duplicated ${barWord(selCount)}`)
  }
  const pasteBars = () => {
    const c = readClip() || clip
    if (!c || !sec) return
    if (c.kind && c.kind !== kind && !window.confirm(`These bars were copied from a ${c.kind === 'drum' ? 'drum' : 'string'} tab. Paste anyway?`)) return
    const pasted = fitRows(c.cols, c.tuning || Array.from({ length: c.n || n }, (_, i) => doc.tuning[i] || `r${i}`), doc.tuning)
    const k = barRanges(pasted).length
    const cols = hasSel ? insertBarsAfter(sec.cols, selTo, pasted) : pasted
    updateSec(cur.s, (x) => ({ ...x, cols }))
    const start = hasSel ? selB + 1 : 0
    selectBars(cur.s, cols, start, start + k - 1)
    flash(`Pasted ${barWord(k)}${c.title && c.title !== doc.title ? ` from “${c.title}”` : ''}`)
  }
  const moveSel = (dir) => {
    if (!hasSel) return
    const moved = moveBars(sec.cols, selA, selB, dir)
    if (moved) {
      updateSec(cur.s, (x) => ({ ...x, cols: moved }))
      selectBars(cur.s, moved, selA + dir, selB + dir)
      return
    }
    // at the edge of the section: move into the neighbouring section
    const t = cur.s + dir
    if (t < 0 || t >= secs.length) { flash(dir < 0 ? 'Already the first bar' : 'Already the last bar'); return }
    const chunk = span()
    let src = removeSpan(sec.cols, selFrom, selTo)
    if (!barRanges(src).length) src = emptyBar()
    const tgt = secs[t].cols
    const hasBars = barRanges(tgt).length > 0
    const dst = dir < 0 ? (hasBars ? [...tgt, BAR, ...chunk] : chunk) : (hasBars ? [...chunk, BAR, ...tgt] : chunk)
    setSecs(secs.map((x, i) => (i === cur.s ? { ...x, cols: src } : i === t ? { ...x, cols: dst } : x)))
    const total = barRanges(dst).length
    if (dir < 0) selectBars(t, dst, total - selCount, total - 1)
    else selectBars(t, dst, 0, selCount - 1)
    flash(`Moved to “${secs[t].name}”`)
  }
  const removeGapsSel = () => {
    if (!hasSel) return
    const { cols, removed } = removeGaps(sec.cols, selFrom, selTo)
    if (!removed) { flash('No empty positions to remove'); return }
    updateSec(cur.s, (x) => ({ ...x, cols }))
    selectBars(cur.s, cols, selA, selB)
    flash(`Removed ${removed} empty position${removed === 1 ? '' : 's'}`)
  }
  const toggleRange = () => {
    if (rangeOn) { setRangeOn(false); setAnchor(null) } else { setRangeOn(true); setAnchor({ s: cur.s, bar: curBarIdx }) }
  }
  /** Tap on the grid; extends the selection in range mode or with Shift. */
  const pick = (si, ci, ri, e) => {
    if (e?.shiftKey && !rangeOn) { setRangeOn(true); setAnchor({ s: cur.s, bar: curBarIdx }) }
    else if (rangeOn && anchor && anchor.s !== si) setAnchor({ s: si, bar: barIndexAt(barRanges(secs[si].cols), ci) })
    setCur({ s: si, c: ci, r: ri })
  }

  const go = (dc, dr = 0) => {
    if (!sec) return
    let s = cur.s, c = cur.c + dc
    const r = Math.max(0, Math.min(n - 1, cur.r + dr))
    if (c < 0) { if (s > 0) { s -= 1; c = secs[s].cols.length - 1 } else c = 0 }
    if (c >= secs[s].cols.length) {
      if (dc > 0) updateSec(s, (x) => ({ ...x, cols: [...x.cols, ...Array(4).fill(emptyCol(n))] }))
      else c = secs[s].cols.length - 1
    }
    setCur({ s, c, r })
  }
  const type = (ch) => {
    if (onBar) return go(1)
    const v = cellVal()
    if (kind === 'drum') setCell(v === ch ? '' : ch)
    else setCell((v + ch).slice(0, 6))
  }
  const back = () => { const v = cellVal(); if (v) setCell(v.slice(0, -1)); else go(-1) }
  const insertCol = () => {
    if (!sec) return
    updateSec(cur.s, (s) => { const cols = [...s.cols]; cols.splice(cur.c + 1, 0, emptyCol(n)); return { ...s, cols } })
    setCur({ ...cur, c: cur.c + 1 })
  }
  const deleteCol = () => {
    if (!sec || sec.cols.length <= 1) return
    updateSec(cur.s, (s) => { const cols = [...s.cols]; cols.splice(cur.c, 1); return { ...s, cols } })
    setCur({ ...cur, c: Math.min(cur.c, sec.cols.length - 2) })
  }
  const insertBar = () => {
    if (!sec) return
    updateSec(cur.s, (s) => {
      const cols = [...s.cols]
      cols.splice(cur.c + 1, 0, BAR)
      if (cur.c + 2 >= cols.length) cols.push(...Array(8).fill(emptyCol(n)))
      return { ...s, cols }
    })
    setCur({ ...cur, c: cur.c + 2 })
  }
  const addSection = (name) => {
    setSecs([...secs, newSection(name, n)])
    setCur({ s: secs.length, c: 0, r: 0 })
    setTimeout(() => gridRef.current?.querySelector('.tab-sec:last-of-type')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
  }
  const moveSec = (si, d) => {
    const j = si + d
    if (j < 0 || j >= secs.length) return
    const a = [...secs];[a[si], a[j]] = [a[j], a[si]]
    setSecs(a); setCur({ ...cur, s: j })
  }
  const dupSec = (si) => {
    const a = [...secs]
    a.splice(si + 1, 0, { ...secs[si], id: rid(), name: `${secs[si].name}` })
    setSecs(a)
  }
  const delSec = (si) => {
    if (!confirmDelete(`section "${secs[si].name}"`)) return
    setSecs(secs.filter((_, i) => i !== si)); setCur({ s: Math.max(0, si - 1), c: 0, r: 0 })
  }

  const onKeyDown = (e) => {
    if (e.target.closest('input, textarea, select')) return
    const k = e.key
    if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z') { e.preventDefault(); undo(); return }
    const mod = e.ctrlKey || e.metaKey
    if (mod && !e.shiftKey && ['c', 'x', 'v', 'd'].includes(k.toLowerCase())) {
      e.preventDefault()
      ;({ c: () => copyBars(), x: () => copyBars(true), v: pasteBars, d: duplicateBars })[k.toLowerCase()]()
      return
    }
    if (e.altKey && (k === 'ArrowLeft' || k === 'ArrowRight')) { e.preventDefault(); moveSel(k === 'ArrowLeft' ? -1 : 1); return }
    if (mod || e.altKey) return
    const allowed = kind === 'drum' ? KEYS.drum.values : [...KEYS.fret.values, ...KEYS.fret.marks]
    if (allowed.includes(k)) { e.preventDefault(); type(k); return }
    const map = {
      ArrowRight: () => go(1), ArrowLeft: () => go(-1), ArrowUp: () => go(0, -1), ArrowDown: () => go(0, 1),
      ' ': () => go(1), Tab: () => go(e.shiftKey ? -1 : 1), Backspace: back, Delete: () => setCell(''), '|': insertBar,
      Enter: () => go(0, 1), '-': () => setCell(''), '.': () => toggleMod('dotted'),
    }
    if (map[k]) { e.preventDefault(); map[k]() }
  }

  const tuningText = [...doc.tuning].reverse().join(' ')
  const presets = TUNINGS[doc.instrument] || {}
  const presetName = Object.keys(presets).find((p) => presets[p].join() === doc.tuning.join()) || 'Custom'
  const setInstrument = (inst) => {
    const rows = INSTRUMENTS[inst].rows
    if (rows.length !== n && !window.confirm('Changing the instrument changes the number of strings. Notes on removed strings will be lost. Continue?')) return
    change({ instrument: inst, tuning: [...rows], sections: secs.map((x) => ({ ...x, cols: fitRows(x.cols, doc.tuning, rows) })) })
    setCur({ s: 0, c: 0, r: 0 })
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(`${doc.title}\n\n${renderTab(doc)}`); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* ignore */ }
  }
  const del = async () => { if (confirmDelete('this tab')) { await removeItem('tabs', id); navigate('/write') } }
  const song = songs.find((s) => s.id === doc.songId)
  const key = (label, onClick, cls = '', title) => (
    <button type="button" className={`kp ${cls}`} title={title || label} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>{label}</button>
  )

  return (
    <div className="page editor-page">
      <div className="editor-bar">
        <Link to="/write" className="icon-btn" aria-label="Back to Write"><Icon name="chevL" /></Link>
        <SaveStatus status={status} />
        <span className="grow" />
        <button className="icon-btn" onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)"><Icon name="undo" size={18} /></button>
        <Segmented small options={[['edit', 'Edit'], ['text', 'Text']]} value={mode} onChange={setMode} />
      </div>
      <input className="title-input" value={doc.title || ''} onChange={(e) => change({ title: e.target.value }, { undoable: false })} placeholder="Tab title" aria-label="Title" />
      <button className="meta-line" onClick={() => setDetails(!details)}>
        <span className="cat-pill">{INSTRUMENTS[doc.instrument]?.label}</span>
        <span className="muted small">{kind === 'drum' ? 'Drum kit' : `Tuning: ${presetName === 'Custom' ? tuningText : presetName}`} · {doc.timeSig || '4/4'}</span>
        {song && <span className="muted small line"><Icon name="music" size={13} /> {song.title}</span>}
        <span className="muted small grow-right">{details ? 'Hide details' : 'Details'} <Icon name={details ? 'chevL' : 'chevR'} size={12} /></span>
      </button>
      {details && (
        <div className="card details-card form">
          <div className="row2">
            <Field label="Instrument">
              <select value={doc.instrument} onChange={(e) => setInstrument(e.target.value)}>
                {Object.entries(INSTRUMENTS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </Field>
            {kind !== 'drum' && (
              <Field label="Tuning">
                <select value={presetName} onChange={(e) => presets[e.target.value] && change({ tuning: [...presets[e.target.value]] })}>
                  {Object.keys(presets).map((p) => <option key={p}>{p}</option>)}
                  {presetName === 'Custom' && <option>Custom</option>}
                </select>
              </Field>
            )}
          </div>
          <Field label="Time signature" hint="Used to check that each bar adds up">
            <select value={doc.timeSig || '4/4'} onChange={(e) => change({ timeSig: e.target.value })}>
              {TIME_SIGS.map((t) => <option key={t}>{t}</option>)}
            </select>
          </Field>
          <Field label={kind === 'drum' ? 'Rows (bottom → top)' : 'Strings (low → high)'} hint={`${n} names separated by spaces`}>
            <input defaultValue={tuningText} key={tuningText} onBlur={(e) => {
              const parts = e.target.value.trim().split(/\s+/).filter(Boolean)
              if (parts.length === n) change({ tuning: parts.reverse() })
              else e.target.value = tuningText
            }} />
          </Field>
          <Field label="Song">
            <select value={doc.songId || ''} onChange={(e) => change({ songId: e.target.value || null })}>
              <option value="">— not linked —</option>
              {[...songs].sort((a, b) => a.title.localeCompare(b.title)).map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
            </select>
          </Field>
          <Field label="Notes"><textarea rows={2} value={doc.notes || ''} onChange={(e) => change({ notes: e.target.value }, { undoable: false })} placeholder="Tempo, feel, who plays it…" /></Field>
          <button className="btn ghost danger small" onClick={del}><Icon name="trash" size={14} /> Delete tab</button>
        </div>
      )}

      {mode === 'text' ? (
        <div className="text-mode">
          <div className="row-actions start">
            <button className="btn small" onClick={copy}><Icon name={copied ? 'check' : 'list'} size={14} /> {copied ? 'Copied' : 'Copy as text'}</button>
            <button className="btn small ghost" onClick={() => setImporting(true)}>Import text tab</button>
          </div>
          {secs.length ? <TabPreview tab={doc} className="full" /> : <p className="muted">Empty tab.</p>}
        </div>
      ) : (
        <>
          <div className="tab-editor" ref={gridRef} tabIndex={0} onKeyDown={onKeyDown} aria-label="Tab editor. Type frets, use arrows to move.">
            {secs.length === 0 && <p className="muted">No sections. Add one below.</p>}
            {secs.map((s, si) => (
              <section key={s.id} className={`tab-sec ${si === cur.s ? 'active' : ''}`}>
                <div className="tab-sec-head">
                  <input className="sec-name" value={s.name} list="tab-section-names" onChange={(e) => updateSec(si, (x) => ({ ...x, name: e.target.value }))} aria-label="Section name" />
                  <select className="sec-repeat" value={s.repeat || 1} onChange={(e) => updateSec(si, (x) => ({ ...x, repeat: Number(e.target.value) }))} aria-label="Repeat">
                    {[1, 2, 3, 4, 6, 8].map((r) => <option key={r} value={r}>{r === 1 ? 'Play once' : `x${r}`}</option>)}
                  </select>
                  <span className="sec-tools">
                  <button className="icon-btn tiny" onClick={() => moveSec(si, -1)} disabled={si === 0} aria-label="Move section up"><Icon name="chevL" size={14} className="rot90" /></button>
                  <button className="icon-btn tiny" onClick={() => moveSec(si, 1)} disabled={si === secs.length - 1} aria-label="Move section down"><Icon name="chevR" size={14} className="rot90" /></button>
                  <button className="icon-btn tiny" onClick={() => dupSec(si)} aria-label="Duplicate section" title="Duplicate"><Icon name="copy" size={14} /></button>
                  <button className="icon-btn tiny" onClick={() => delSec(si)} aria-label="Delete section"><Icon name="trash" size={14} /></button>
                  </span>
                </div>
                <div className={`tab-grid ${kind}`}>
                  <div className="tab-labels"><span className="dur-label" title="Note lengths"><NoteIcon base="4" size={14} /></span>{doc.tuning.map((t, ri) => <span key={ri}>{t}</span>)}</div>
                  <div className="tab-cols">
                    {(() => { const ms = measuresOf(s, doc.timeSig); return s.cols.map((c, ci) => { const bar = ms.find((m) => ci >= m.from && ci <= m.to); const d = parseDur(durOf(c)); return (isBar(c) ? (
                      <button key={ci} className={`tab-bar ${si === cur.s && ci === cur.c ? 'sel' : ''} ${kpMode === 'bars' && si === cur.s && ci > selFrom && ci < selTo ? 'in-sel' : ''}`} style={{ height: `${(n + 1) * 28}px` }}
                        onClick={(e) => pick(si, ci, cur.r, e)} aria-label="Bar line" />
                    ) : (
                      <div key={ci} className={`tab-col ${si === cur.s && ci === cur.c ? 'cur' : ''} ${kpMode === 'bars' && si === cur.s && ci >= selFrom && ci <= selTo ? `in-sel${ci === selFrom ? ' sel-start' : ''}${ci === selTo ? ' sel-end' : ''}` : ''}`}>
                        <button className={`tab-dur bar-${bar?.status || 'none'}`} onClick={(e) => pick(si, ci, cur.r, e)}
                          aria-label={d ? `${DURS.find((x) => x.v === d.base).label}${d.dotted ? ', dotted' : ''}${d.triplet ? ', triplet' : ''}` : 'No length'}
                          title={bar && bar.status !== 'none' ? `Bar: ${fmtBeats(bar.beats)} of ${fmtBeats(bar.target)} beats` : undefined}>
                          {d && <NoteIcon {...d} size={18} rest={cellsOf(c, n).every((v) => !v)} />}
                        </button>
                        {cellsOf(c, n).map((v, ri) => (
                          <button key={ri} className={`tab-cell ${v ? 'has' : ''} ${si === cur.s && ci === cur.c && ri === cur.r ? 'sel' : ''}`}
                            onClick={(e) => pick(si, ci, ri, e)} aria-label={`${doc.tuning[ri]} position ${ci + 1}${v ? `: ${v}` : ''}`}>
                            <span>{v}</span>
                          </button>
                        ))}
                      </div>
                    )) }) })()}
                    <button className="tab-more" onClick={() => { updateSec(si, (x) => ({ ...x, cols: [...x.cols, BAR, ...Array(8).fill(emptyCol(n))] })) }} title="Add a bar" style={{ height: `${(n + 1) * 28}px` }}>+</button>
                  </div>
                </div>
              </section>
            ))}
            <datalist id="tab-section-names">{SECTION_NAMES.map((x) => <option key={x} value={x} />)}</datalist>
            <div className="add-sec">
              <span className="muted small">Add section:</span>
              {SECTION_NAMES.slice(0, 7).map((x) => <button key={x} className="chip" onClick={() => addSection(x)}>{x}</button>)}
            </div>
          </div>

          <div className="keypad" aria-label="Keypad">
            <div className="kp-top">
              <Segmented small options={[['notes', 'Notes'], ['bars', 'Bars']]} value={kpMode} onChange={(m) => { setKpMode(m); if (m === 'notes') { setRangeOn(false); setAnchor(null) } }} />
              {kpMode === 'notes' ? (
                <div className="kp-status">
                  {curBar >= 0 && bars[curBar].status !== 'none'
                    ? <span className={`bar-${bars[curBar].status}`}>Bar {curBar + 1}: {fmtBeats(bars[curBar].beats)} / {fmtBeats(bars[curBar].target)} beats
                      {bars[curBar].status === 'ok' ? ' ✓' : bars[curBar].status === 'over' ? ' – too long' : bars[curBar].status === 'under' ? ' – too short' : ''}</span>
                    : <span className="muted">{len ? 'New notes get the selected length' : 'Pick a note length (optional)'}</span>}
                </div>
              ) : (
                <div className="kp-status">
                  {barMsg ? <span className="bar-ok">{barMsg}</span>
                    : hasSel ? <span>{sec.name}: {selCount > 1 ? `bars ${selA + 1}–${selB + 1}` : `bar ${selA + 1}`} selected</span>
                      : <span className="muted">Tap a bar</span>}
                </div>
              )}
            </div>
            {kpMode === 'bars' ? (
              <div className="bar-pad">
                <button type="button" className="kp bp" onMouseDown={(e) => e.preventDefault()} onClick={duplicateBars} disabled={!hasSel} title="Duplicate (Ctrl+D)"><Icon name="copy" size={16} /> Duplicate</button>
                <button type="button" className="kp bp" onMouseDown={(e) => e.preventDefault()} onClick={() => copyBars()} disabled={!hasSel} title="Copy (Ctrl+C)">Copy</button>
                <button type="button" className="kp bp" onMouseDown={(e) => e.preventDefault()} onClick={() => copyBars(true)} disabled={!hasSel} title="Cut (Ctrl+X)">Cut</button>
                <button type="button" className="kp bp" onMouseDown={(e) => e.preventDefault()} onClick={pasteBars} disabled={!clip} title={clip ? `Paste ${barWord(clip.bars)} after the selection (Ctrl+V)` : 'Copy some bars first'}>
                  Paste{clip ? ` (${clip.bars})` : ''}</button>
                <button type="button" className="kp bp" onMouseDown={(e) => e.preventDefault()} onClick={() => moveSel(-1)} disabled={!hasSel} title="Move left (Alt+←)"><Icon name="chevL" size={16} /> Move</button>
                <button type="button" className="kp bp" onMouseDown={(e) => e.preventDefault()} onClick={() => moveSel(1)} disabled={!hasSel} title="Move right (Alt+→)">Move <Icon name="chevR" size={16} /></button>
                <button type="button" className={`kp bp ${rangeOn ? 'on' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={toggleRange} aria-pressed={rangeOn}
                  title="Select several bars: turn on, then tap the last bar">{rangeOn ? 'Range ✓' : 'Select range'}</button>
                <button type="button" className="kp bp" onMouseDown={(e) => e.preventDefault()} onClick={removeGapsSel} disabled={!hasSel} title="Remove empty positions in the selected bars (notes and rests stay)">Remove gaps</button>
                <button type="button" className="kp bp danger" onMouseDown={(e) => e.preventDefault()} onClick={() => deleteBars()} disabled={!hasSel} title="Delete"><Icon name="trash" size={16} /> Delete</button>
                <p className="bar-hint muted">{rangeOn ? 'Tap the last bar of the range. ' : ''}Paste goes after the selected bar{clip?.title && clip.title !== doc.title ? `; clipboard is from “${clip.title}”` : ''}.</p>
              </div>
            ) : <>
            <div className="kp-row lengths" role="group" aria-label="Note length">
              {DURS.map((d) => (
                <button key={d.v} type="button" title={d.label} aria-label={d.label} aria-pressed={curDur?.base === d.v}
                  className={`kp len ${curDur?.base === d.v ? (durOf(col) ? 'on' : 'auto') : ''}`}
                  onMouseDown={(e) => e.preventDefault()} onClick={() => pickLength(d.v)}>
                  <NoteIcon base={d.v} size={20} />
                </button>
              ))}
              <button type="button" title="Dotted (+½ length)" aria-label="Dotted" aria-pressed={Boolean(curDur?.dotted)} className={`kp len ${curDur?.dotted ? 'on' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={() => toggleMod('dotted')}>•</button>
              <button type="button" title="Triplet" aria-label="Triplet" aria-pressed={Boolean(curDur?.triplet)} className={`kp len small ${curDur?.triplet ? 'on' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={() => toggleMod('triplet')}>3</button>
              <button type="button" title="No length" aria-label="Remove length" className="kp len small" onMouseDown={(e) => e.preventDefault()} onClick={clearLength}>✕</button>
            </div>
            <div className="kp-row">
              {(kind === 'drum' ? KEYS.drum.values : KEYS.fret.values).map((v) => key(v, () => type(v), 'val'))}
            </div>
            {kind !== 'drum' && <div className="kp-row">{KEYS.fret.marks.map((v) => key(v, () => type(v), 'mark', { h: 'hammer-on', p: 'pull-off', '/': 'slide up', '\\': 'slide down', b: 'bend', r: 'release', '~': 'vibrato', x: 'muted' }[v]))}</div>}
            <div className="kp-row nav">
              {key(<Icon name="chevL" size={18} />, () => go(-1), '', 'Left')}
              {key(<Icon name="chevL" size={18} className="rot90" />, () => go(0, -1), '', 'Up a string')}
              {key(<Icon name="chevR" size={18} className="rot90" />, () => go(0, 1), '', 'Down a string')}
              {key('⌫', back, '', 'Delete')}
              {key('|', insertBar, '', 'Bar line')}
              {key('+col', insertCol, 'small', 'Insert column')}
              {key('−col', deleteCol, 'small', 'Delete column')}
              {key(<>Next <Icon name="chevR" size={16} /></>, () => go(1), 'next', 'Next position')}
            </div>
            </>}
          </div>
        </>
      )}
      {importing && <ImportModal onClose={() => setImporting(false)} onImport={(res, how) => {
        const inst = res.tuning.length === n ? doc.instrument : guessInstrument(res.tuning)
        change({ instrument: inst, tuning: res.tuning, sections: how === 'replace' || res.tuning.length !== n ? res.sections : [...secs, ...res.sections] })
        setImporting(false); setMode('edit'); setCur({ s: 0, c: 0, r: 0 })
      }} />}
    </div>
  )
}

function ImportModal({ onClose, onImport }) {
  const [text, setText] = useState('')
  const [how, setHow] = useState('append')
  const res = text.trim() ? importAscii(text) : null
  return (
    <Modal title="Import a text tab" onClose={onClose}>
      <div className="form">
        <p className="muted small">Paste a tab copied from a website or a chat. Lines like <code>e|---3---5h7---|</code> are recognised; section names are taken from the line above each block.</p>
        <textarea rows={8} className="mono" value={text} onChange={(e) => setText(e.target.value)} placeholder={'e|-----------------|\nB|-----5-----5-----|\nG|---5---5-----5---|\n…'} />
        {text.trim() && (res
          ? <p className="ok-text small">Found {res.sections.length} section{res.sections.length > 1 ? 's' : ''} with {res.tuning.length} rows ({[...res.tuning].reverse().join(' ')}).</p>
          : <p className="error-text small">No tab lines found. Each line should start with a string name and "|".</p>)}
        <Segmented options={[['append', 'Add to this tab'], ['replace', 'Replace everything']]} value={how} onChange={setHow} />
        <button className="btn primary block" disabled={!res} onClick={() => onImport(res, how)}>Import</button>
      </div>
    </Modal>
  )
}
