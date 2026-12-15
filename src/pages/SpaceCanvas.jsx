import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useCollection } from '../data/hooks'
import { updateItem, removeItem } from '../data/store'
import { useAuth } from '../data/auth'
import { Loading, Modal, Field, Segmented, Empty, confirmDelete } from '../components/ui'
import { TabPreview, LyricsView, instrumentLabel } from '../components/writing'
import Icon from '../components/Icon'
import { liveNodes, liveEdges } from './Spaces'
import { rid } from '../lib/tab'
import { stripChords } from '../lib/lyrics'
import { fmtDuration } from '../lib/dates'
import { SONG_STATUS } from '../config'

const NODE_W = 240
const NODE_ROLES = ['Intro', 'Verse', 'Pre-chorus', 'Chorus', 'Bridge', 'Solo', 'Riff', 'Outro', 'Idea', 'Alternative']
const LINK_ROLES = ['leads into', 'played over', 'goes with', 'variation of', 'answers', 'transition', 'replaces']
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const clip = (t = '', n) => (t.length > n ? t.slice(0, n - 1) + '…' : t)
const KIND = { tab: { icon: 'pen', label: 'Tab' }, lyrics: { icon: 'journal', label: 'Lyrics' }, song: { icon: 'music', label: 'Song' }, note: { icon: 'comment', label: 'Note' } }

/** What a card shows, resolved from the tab / lyrics / song it points to. */
function describe(node, refs) {
  if (node.kind === 'tab') {
    const t = refs.tabs.find((x) => x.id === node.refId)
    const sec = node.sectionId ? t?.sections?.find((s) => s.id === node.sectionId) : null
    if (node.sectionId) return { doc: t, section: sec, title: sec?.name || 'Deleted section', sub: t ? `${t.title || 'Untitled'} · ${instrumentLabel(t.instrument)}` : 'Deleted tab', missing: !t || !sec, link: t && `/write/tab/${t.id}` }
    return { doc: t, title: t?.title || 'Deleted tab', sub: t ? `${instrumentLabel(t.instrument)} · whole tab` : '', missing: !t, link: t && `/write/tab/${t.id}` }
  }
  if (node.kind === 'lyrics') {
    const l = refs.lyrics.find((x) => x.id === node.refId)
    const sec = node.sectionId ? l?.sections?.find((s) => s.id === node.sectionId) : null
    if (node.sectionId) return { doc: l, section: sec, title: sec?.name || 'Deleted section', sub: l ? (l.title || 'Untitled') : 'Deleted lyrics', missing: !l || !sec, link: l && `/write/lyrics/${l.id}` }
    return { doc: l, title: l?.title || 'Deleted lyrics', sub: l ? `all ${(l.sections || []).length} sections` : '', missing: !l, link: l && `/write/lyrics/${l.id}` }
  }
  if (node.kind === 'song') {
    const s = refs.songs.find((x) => x.id === node.refId)
    return { doc: s, title: s?.title || 'Deleted song', sub: s ? [s.key, s.bpm && `${s.bpm} bpm`, s.duration && fmtDuration(s.duration)].filter(Boolean).join(' · ') : '', missing: !s, link: '/songs' }
  }
  return { title: '', sub: '' }
}
/** "Verse 2" → "Verse": the part a section plays in the song structure. */
export const sectionRole = (name = '') => name.replace(/\s*\d+$/, '').trim() || name

function lyricPreview(doc, sectionId, lines = 3) {
  const secs = sectionId ? doc.sections.filter((s) => s.id === sectionId) : doc.sections
  return secs.map((s) => stripChords(s.text)).join('\n').split('\n').filter((l) => l.trim()).slice(0, lines).join('\n')
}

function edgeGeometry(a, b, sa, sb) {
  const A = { ...a, w: sa?.w || NODE_W, h: sa?.h || 120 }, B = { ...b, w: sb?.w || NODE_W, h: sb?.h || 120 }
  const ac = { x: A.x + A.w / 2, y: A.y + A.h / 2 }, bc = { x: B.x + B.w / 2, y: B.y + B.h / 2 }
  const dx = bc.x - ac.x, dy = bc.y - ac.y
  let p1, p2, c1, c2
  if (Math.abs(dx) > (A.w + B.w) / 2 * 0.9 || Math.abs(dx) * 0.6 > Math.abs(dy)) {
    const s = Math.sign(dx) || 1
    p1 = { x: s > 0 ? A.x + A.w : A.x, y: ac.y }; p2 = { x: s > 0 ? B.x : B.x + B.w, y: bc.y }
    const off = Math.max(40, Math.abs(p2.x - p1.x) / 2)
    c1 = { x: p1.x + s * off, y: p1.y }; c2 = { x: p2.x - s * off, y: p2.y }
  } else {
    const s = Math.sign(dy) || 1
    p1 = { x: ac.x, y: s > 0 ? A.y + A.h : A.y }; p2 = { x: bc.x, y: s > 0 ? B.y : B.y + B.h }
    const off = Math.max(40, Math.abs(p2.y - p1.y) / 2)
    c1 = { x: p1.x, y: p1.y + s * off }; c2 = { x: p2.x, y: p2.y - s * off }
  }
  return {
    d: `M${p1.x},${p1.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${p2.x},${p2.y}`,
    mid: { x: (p1.x + 3 * c1.x + 3 * c2.x + p2.x) / 8, y: (p1.y + 3 * c1.y + 3 * c2.y + p2.y) / 8 },
  }
}

/** First place near (x, y) where a new card doesn't overlap an existing one. */
function freeSpot(nodes, sizes, x, y) {
  const W = NODE_W + 40, H = 200
  const hits = (px, py) => nodes.some((n) => {
    const w = sizes[n.id]?.w || NODE_W, h = sizes[n.id]?.h || 160
    return px < n.x + w + 30 && px + NODE_W + 30 > n.x && py < n.y + h + 30 && py + 160 + 30 > n.y
  })
  for (let ring = 0; ring < 6; ring++) {
    const cells = []
    for (let j = -ring; j <= ring; j++) for (let i = -ring; i <= ring; i++) if (Math.max(Math.abs(i), Math.abs(j)) === ring) cells.push([i, j])
    // prefer to the right, then below, so new cards stay in view next to the others
    cells.sort((a, b) => (a[1] < 0) - (b[1] < 0) || (a[0] < 0) - (b[0] < 0) || Math.abs(a[1]) - Math.abs(b[1]) || Math.abs(a[0]) - Math.abs(b[0]))
    for (const [i, j] of cells) {
      const px = x + i * W, py = y + j * H
      if (!hits(px, py)) return { x: px, y: py }
    }
  }
  return { x: x + 30, y: y + 30 }
}

export default function SpaceCanvas() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { memberId } = useAuth()
  const { rows: spaces, loading } = useCollection('spaces')
  const { rows: tabs } = useCollection('tabs')
  const { rows: lyrics } = useCollection('lyrics')
  const { rows: songs } = useCollection('songs')
  const refs = { tabs, lyrics, songs }
  const space = spaces.find((s) => s.id === id)
  const nodes = useMemo(() => liveNodes(space), [space])
  const edges = useMemo(() => liveEdges(space), [space])

  const wrap = useRef(null)
  const viewKey = `stereotip:view:${id}`
  const [view, setView] = useState(() => { try { return JSON.parse(localStorage.getItem(viewKey)) } catch { return null } })
  const viewRef = useRef(view); viewRef.current = view
  const [drag, setDrag] = useState(null)
  const dragRef = useRef(null); dragRef.current = drag
  const [link, setLink] = useState(null)
  const [sizes, setSizes] = useState({})
  const [openNode, setOpenNode] = useState(null)
  const [openEdge, setOpenEdge] = useState(null)
  const [adding, setAdding] = useState(false)
  const [menu, setMenu] = useState(false)
  const gesture = useRef(null)
  const pointers = useRef(new Map())
  const ro = useRef(null)

  const save = (patch) => updateItem('spaces', id, { ...patch, editedBy: memberId })
  const pos = (n) => (drag && drag.id === n.id ? { x: drag.x, y: drag.y } : { x: n.x, y: n.y })

  useEffect(() => { if (view) try { localStorage.setItem(viewKey, JSON.stringify(view)) } catch { /* ignore */ } }, [view, viewKey])

  // measure cards so links attach to their edges
  useLayoutEffect(() => {
    if (!ro.current && typeof ResizeObserver !== 'undefined') {
      ro.current = new ResizeObserver((entries) => setSizes((prev) => {
        let next = prev
        for (const e of entries) {
          const nid = e.target.dataset.node, w = e.target.offsetWidth, h = e.target.offsetHeight
          if (!prev[nid] || prev[nid].w !== w || prev[nid].h !== h) { if (next === prev) next = { ...prev }; next[nid] = { w, h } }
        }
        return next
      }))
    }
    wrap.current?.querySelectorAll('[data-node]').forEach((el) => ro.current?.observe(el))
  })
  useEffect(() => () => ro.current?.disconnect(), [])

  const nodesRef = useRef(nodes); nodesRef.current = nodes
  const sizesRef = useRef(sizes); sizesRef.current = sizes
  const fit = () => {
    const el = wrap.current
    if (!el) return
    const nodes = nodesRef.current, sizes = sizesRef.current
    const W = el.clientWidth, H = el.clientHeight
    if (!nodes.length) { setView({ x: W / 2 - NODE_W / 2, y: H / 3, k: 1 }); return }
    const minX = Math.min(...nodes.map((n) => n.x)), minY = Math.min(...nodes.map((n) => n.y))
    const maxX = Math.max(...nodes.map((n) => n.x + (sizes[n.id]?.w || NODE_W))), maxY = Math.max(...nodes.map((n) => n.y + (sizes[n.id]?.h || 140)))
    const k = clamp(Math.min((W - 48) / (maxX - minX), (H - 140) / (maxY - minY)), 0.12, 1.2)
    setView({ k, x: (W - (maxX - minX) * k) / 2 - minX * k, y: 70 + (H - 140 - (maxY - minY) * k) / 2 - minY * k })
  }
  useEffect(() => { if (!view && space && wrap.current) fit() }, [space?.id, view]) // eslint-disable-line react-hooks/exhaustive-deps

  const zoomAt = (cx, cy, factor) => setView((v) => {
    const r = wrap.current.getBoundingClientRect()
    const k = clamp(v.k * factor, 0.12, 2.5), px = cx - r.left, py = cy - r.top
    return { k, x: px - (px - v.x) * k / v.k, y: py - (py - v.y) * k / v.k }
  })
  const zoomCenter = (f) => { const r = wrap.current.getBoundingClientRect(); zoomAt(r.left + r.width / 2, r.top + r.height / 2, f) }
  const toWorld = (cx, cy) => { const r = wrap.current.getBoundingClientRect(), v = viewRef.current; return { x: (cx - r.left - v.x) / v.k, y: (cy - r.top - v.y) / v.k } }

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const onWheel = (e) => {
      e.preventDefault()
      if (e.ctrlKey || e.metaKey) zoomAt(e.clientX, e.clientY, Math.exp(-clamp(e.deltaY, -120, 120) * 0.0025))
      else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [space?.id, !!view]) // eslint-disable-line react-hooks/exhaustive-deps

  const addEdge = (from, to) => {
    if (edges.some((e) => e.from === from && e.to === to)) return
    const eid = rid()
    save({ [`edges.${eid}`]: { from, to, label: '', notes: '', by: memberId, createdAt: Date.now() } })
    setOpenEdge(eid)
  }

  const onPointerDown = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    // buttons, links and fields on top of the canvas handle their own clicks (no pan / capture)
    if (e.target.closest('[data-edge], button, a, input, textarea, select')) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    try { wrap.current.setPointerCapture(e.pointerId) } catch { /* ignore */ }
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      gesture.current = { type: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y) || 1, view: viewRef.current, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
      setDrag(null); setLink(null)
      return
    }
    if (gesture.current) return
    const nodeEl = e.target.closest('[data-node]')
    if (e.target.closest('[data-handle]') && nodeEl) {
      gesture.current = { type: 'link', from: nodeEl.dataset.node }
      setLink({ from: nodeEl.dataset.node, ...toWorld(e.clientX, e.clientY) })
      return
    }
    if (nodeEl) {
      const n = nodes.find((x) => x.id === nodeEl.dataset.node)
      if (n) gesture.current = { type: 'node', id: n.id, sx: e.clientX, sy: e.clientY, x: n.x, y: n.y, moved: false }
      return
    }
    gesture.current = { type: 'pan', sx: e.clientX, sy: e.clientY, vx: viewRef.current.x, vy: viewRef.current.y }
  }
  const onPointerMove = (e) => {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const g = gesture.current
    if (!g) return
    if (g.type === 'pinch') {
      if (pointers.current.size < 2) return
      const [a, b] = [...pointers.current.values()]
      const r = wrap.current.getBoundingClientRect()
      const k = clamp(g.view.k * Math.hypot(a.x - b.x, a.y - b.y) / g.d, 0.12, 2.5)
      const wx = (g.mid.x - r.left - g.view.x) / g.view.k, wy = (g.mid.y - r.top - g.view.y) / g.view.k
      const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top
      setView({ k, x: mx - wx * k, y: my - wy * k })
    } else if (g.type === 'pan') {
      setView((v) => ({ ...v, x: g.vx + e.clientX - g.sx, y: g.vy + e.clientY - g.sy }))
    } else if (g.type === 'node') {
      if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < 6) return
      g.moved = true
      const k = viewRef.current.k
      setDrag({ id: g.id, x: Math.round(g.x + (e.clientX - g.sx) / k), y: Math.round(g.y + (e.clientY - g.sy) / k) })
    } else if (g.type === 'link') {
      setLink((l) => l && { ...l, ...toWorld(e.clientX, e.clientY) })
    }
  }
  const endPointer = (e, cancelled) => {
    pointers.current.delete(e.pointerId)
    const g = gesture.current
    if (!g) return
    if (g.type === 'pinch') { if (pointers.current.size === 0) gesture.current = null; return }
    gesture.current = null
    if (cancelled) { setDrag(null); setLink(null); return }
    if (g.type === 'node') {
      const d = dragRef.current
      if (g.moved && d) save({ [`nodes.${g.id}.x`]: d.x, [`nodes.${g.id}.y`]: d.y })
      else setOpenNode(g.id)
      setDrag(null)
    } else if (g.type === 'link') {
      const to = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-node]')?.dataset.node
      if (to && to !== g.from) addEdge(g.from, to)
      setLink(null)
    }
  }

  if (!space) {
    if (loading) return <Loading />
    return <div className="page"><Empty icon="graph" action={<Link className="btn" to="/spaces">Back to Spaces</Link>}>This space doesn't exist anymore.</Empty></div>
  }

  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]))
  const v = view || { x: 0, y: 0, k: 1 }
  const linkFrom = link && byId[link.from]
  const nodeForPanel = openNode && byId[openNode]
  const edgeForPanel = openEdge && space.edges?.[openEdge] && { ...space.edges[openEdge], id: openEdge }

  const addNode = (data) => {
    const r = wrap.current.getBoundingClientRect()
    const c = toWorld(r.left + r.width / 2, r.top + r.height / 2)
    const spot = freeSpot(nodes, sizes, Math.round(c.x - NODE_W / 2), Math.round(c.y - 70))
    const nid = rid()
    save({ [`nodes.${nid}`]: { role: '', notes: '', text: '', refId: null, sectionId: null, ...data, ...spot, by: memberId, createdAt: Date.now() } })
    return nid
  }
  /** Where a new row of cards goes: below everything, or in the middle of the screen. */
  const rowStart = () => {
    if (!nodes.length) {
      const r = wrap.current.getBoundingClientRect(), c = toWorld(r.left + r.width / 2, r.top + r.height / 2)
      return { x: Math.round(c.x - NODE_W / 2), y: Math.round(c.y - 70) }
    }
    return { x: Math.min(...nodes.map((n) => n.x)), y: Math.max(...nodes.map((n) => n.y + (sizes[n.id]?.h || 160))) + 90 }
  }
  /** Cards for every section of a tab/lyrics, side by side in song order, optionally linked. */
  const sectionCards = (kind, doc, start, link) => {
    const patch = {}, ids = []
    doc.sections.forEach((sec, i) => {
      const nid = rid(); ids.push(nid)
      patch[`nodes.${nid}`] = { kind, refId: doc.id, sectionId: sec.id, role: sectionRole(sec.name), notes: '', text: '', x: start.x + i * (NODE_W + 70), y: start.y, by: memberId, createdAt: Date.now() }
    })
    if (link) for (let i = 1; i < ids.length; i++) patch[`edges.${rid()}`] = { from: ids[i - 1], to: ids[i], label: 'leads into', notes: '', by: memberId, createdAt: Date.now() }
    return { patch, ids }
  }
  const addAllSections = (kind, doc, link) => {
    if (!doc.sections?.length) return
    save(sectionCards(kind, doc, rowStart(), link).patch)
    setTimeout(fit, 350)
  }
  const splitNode = (node) => {
    const doc = describe(node, refs).doc
    if (!doc?.sections?.length) return
    const { patch, ids } = sectionCards(node.kind, doc, { x: node.x, y: node.y }, true)
    patch[`nodes.${node.id}`] = null
    for (const e of edges) { // keep existing links: into the first section, out of the last one
      if (e.to === node.id) patch[`edges.${e.id}.to`] = ids[0]
      if (e.from === node.id) patch[`edges.${e.id}.from`] = ids[ids.length - 1]
    }
    save(patch)
    setOpenNode(null)
    setTimeout(fit, 350)
  }
  const duplicateNode = (node) => {
    const { id: _id, ...rest } = node
    const nid = rid()
    const spot = freeSpot(nodes, sizes, node.x, node.y + (sizes[node.id]?.h || 140) + 50)
    save({ [`nodes.${nid}`]: { ...rest, ...spot, by: memberId, createdAt: Date.now() } })
    setOpenNode(null)
  }
  const removeNode = (nid) => {
    const patch = { [`nodes.${nid}`]: null }
    for (const e of edges) if (e.from === nid || e.to === nid) patch[`edges.${e.id}`] = null
    save(patch)
    setOpenNode(null)
  }

  return (
    <div className="space-page">
      <div className="space-canvas" ref={wrap}
        style={{ backgroundPosition: `${v.x}px ${v.y}px`, backgroundSize: `${24 * v.k}px ${24 * v.k}px` }}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove}
        onPointerUp={(e) => endPointer(e, false)} onPointerCancel={(e) => endPointer(e, true)}>
        <div className="space-world" style={{ transform: `translate(${v.x}px, ${v.y}px) scale(${v.k})` }}>
          <svg className="space-edges" aria-hidden="true">
            <defs>
              <marker id="sp-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" className="sp-arrow" />
              </marker>
            </defs>
            {edges.map((e) => {
              const g = edgeGeometry(pos(byId[e.from]), pos(byId[e.to]), sizes[e.from], sizes[e.to])
              return <path key={e.id} d={g.d} className={`sp-edge ${openEdge === e.id ? 'sel' : ''}`} markerEnd="url(#sp-arrow)" />
            })}
            {linkFrom && (() => {
              const p = pos(linkFrom), s = sizes[linkFrom.id] || { w: NODE_W, h: 120 }
              return <path d={`M${p.x + s.w},${p.y + s.h / 2} L${link.x},${link.y}`} className="sp-edge temp" />
            })()}
          </svg>
          {nodes.map((n) => {
            const info = describe(n, refs)
            const p = pos(n)
            return (
              <div key={n.id} data-node={n.id} className={`snode k-${n.kind} ${info.missing ? 'missing' : ''} ${drag?.id === n.id ? 'dragging' : ''} ${link && link.from !== n.id ? 'droppable' : ''}`}
                style={{ transform: `translate(${p.x}px, ${p.y}px)`, width: NODE_W }}>
                <div className="snode-head">
                  <span className="snode-kind"><Icon name={KIND[n.kind]?.icon} size={13} /> {KIND[n.kind]?.label}</span>
                  {n.role && !(info.title || '').toLowerCase().startsWith(n.role.toLowerCase()) && <span className="role-pill">{n.role}</span>}
                </div>
                {info.title && <div className={`snode-title ${n.sectionId ? 'is-section' : ''}`}>{info.title}</div>}
                {info.sub && <div className="snode-sub">{info.sub}</div>}
                {n.kind === 'tab' && info.doc && !info.missing && <TabPreview tab={info.doc} sectionId={n.sectionId || info.doc.sections?.[0]?.id} maxWidth={30} headings={false} className="snode-tab" />}
                {n.kind === 'lyrics' && info.doc && !info.missing && <p className="snode-lyrics">{lyricPreview(info.doc, n.sectionId) || '…'}</p>}
                {n.kind === 'song' && info.doc && <p className="snode-sub">{SONG_STATUS[info.doc.status]}</p>}
                {n.kind === 'note' && <p className={`snode-note ${n.text ? '' : 'is-blank'}`}>{n.text || 'Empty note – tap to write'}</p>}
                {n.notes && <p className="snode-notes"><Icon name="comment" size={12} /> {clip(n.notes, 90)}</p>}
                <span className="snode-handle" data-handle title="Drag to another card to connect" />
              </div>
            )
          })}
          {edges.map((e) => {
            const g = edgeGeometry(pos(byId[e.from]), pos(byId[e.to]), sizes[e.from], sizes[e.to])
            return (
              <button key={e.id} data-edge={e.id} className={`sp-edge-label ${e.label ? '' : 'empty'} ${e.notes ? 'has-notes' : ''}`}
                style={{ transform: `translate(${g.mid.x}px, ${g.mid.y}px) translate(-50%, -50%)` }} onClick={() => setOpenEdge(e.id)}>
                {e.label || '+ role'}{e.notes ? ' 💬' : ''}
              </button>
            )
          })}
        </div>
        {nodes.length === 0 && (
          <div className="space-empty">
            <p><b>This space is empty.</b></p>
            <p className="muted small">Add tabs, lyrics, songs or notes with <b>+ Add</b>. Then drag from the <span className="dot-demo" /> on the side of a card onto another card to connect them. Tap a card or a link to give it a role and observations.</p>
            <button className="btn primary small" onClick={() => setAdding(true)}><Icon name="plus" size={16} /> Add</button>
          </div>
        )}
      </div>

      <div className="space-toolbar">
        <button className="icon-btn" onClick={() => navigate('/spaces')} aria-label="Back to Spaces"><Icon name="chevL" /></button>
        <button className="space-name" onClick={() => setMenu(true)} title="Rename or delete">{space.name}</button>
        <button className="icon-btn" onClick={() => setMenu(true)} aria-label="Space options: rename or delete" title="Rename or delete"><Icon name="more" size={18} /></button>
        <button className="btn small" onClick={() => setOpenNode(addNode({ kind: 'note', text: '' }))} title="Add an empty note"><Icon name="plus" size={16} /> Note</button>
        <button className="btn primary small" onClick={() => setAdding(true)}><Icon name="plus" size={16} /> Add</button>
      </div>
      <div className="space-zoom">
        <button className="icon-btn" onClick={() => zoomCenter(1 / 1.25)} aria-label="Zoom out"><Icon name="minus" size={18} /></button>
        <button className="zoom-val" onClick={() => setView((x) => ({ ...x, k: 1 }))} title="Reset zoom">{Math.round(v.k * 100)}%</button>
        <button className="icon-btn" onClick={() => zoomCenter(1.25)} aria-label="Zoom in"><Icon name="plus" size={18} /></button>
        <button className="icon-btn" onClick={fit} aria-label="Fit everything" title="Fit"><Icon name="fit" size={18} /></button>
      </div>

      {adding && <AddPicker refs={refs} onClose={() => setAdding(false)} onAdd={(d) => { addNode(d); setAdding(false) }}
        onAddAll={(kind, doc, link) => { addAllSections(kind, doc, link); setAdding(false) }} />}
      {nodeForPanel && <NodePanel node={nodeForPanel} info={describe(nodeForPanel, refs)} nodes={nodes} edges={edges} refs={refs}
        onClose={() => setOpenNode(null)} save={save} onRemove={() => removeNode(nodeForPanel.id)}
        onConnect={(to) => { setOpenNode(null); addEdge(nodeForPanel.id, to) }} onOpenEdge={(eid) => { setOpenNode(null); setOpenEdge(eid) }}
        onSplit={() => splitNode(nodeForPanel)} onDuplicate={() => duplicateNode(nodeForPanel)} />}
      {edgeForPanel && byId[edgeForPanel.from] && byId[edgeForPanel.to] && (
        <EdgePanel edge={edgeForPanel} from={byId[edgeForPanel.from]} to={byId[edgeForPanel.to]} refs={refs} save={save} onClose={() => setOpenEdge(null)} />
      )}
      {menu && <SpaceMenu space={space} save={save} onClose={() => setMenu(false)} onDelete={async () => {
        if (!confirmDelete(`the space "${space.name}" (the tabs and lyrics themselves are kept)`)) return
        await removeItem('spaces', id); navigate('/spaces')
      }} />}
    </div>
  )
}

const nodeLabel = (n, refs) => {
  const info = describe(n, refs)
  return `${n.role ? `${n.role}: ` : ''}${info.title || clip(n.text || 'Note', 30)}${info.sub && n.kind !== 'song' ? ` (${info.sub})` : ''}`
}

function RoleChips({ value, options, onPick }) {
  return <div className="role-chips">{options.map((r) => <button type="button" key={r} className={`chip ${value === r ? 'on-accent' : ''}`} onClick={() => onPick(value === r ? '' : r)}>{r}</button>)}</div>
}

function NodePanel({ node, info, nodes, edges, refs, onClose, save, onRemove, onConnect, onOpenEdge, onSplit, onDuplicate }) {
  const [role, setRole] = useState(node.role || '')
  const [notes, setNotes] = useState(node.notes || '')
  const [text, setText] = useState(node.text || '')
  const [sectionId, setSectionId] = useState(node.sectionId || '')
  const [connectTo, setConnectTo] = useState('')
  const mine = edges.filter((e) => e.from === node.id || e.to === node.id)
  const others = nodes.filter((n) => n.id !== node.id)
  const doc = info.doc
  const submit = () => {
    save({ [`nodes.${node.id}.role`]: role.trim(), [`nodes.${node.id}.notes`]: notes.trim(), [`nodes.${node.id}.text`]: text, [`nodes.${node.id}.sectionId`]: sectionId || null })
    onClose()
  }
  return (
    <Modal title={info.title || 'Note'} onClose={onClose}
      footer={<>
        <button className="btn ghost danger" onClick={onRemove}><Icon name="trash" size={16} /> Remove</button>
        <button className="btn primary" onClick={submit}>Save</button>
      </>}>
      <div className="form">
        {info.sub && <p className="muted small">{KIND[node.kind].label} · {info.sub}</p>}
        {(node.kind === 'tab' || node.kind === 'lyrics') && doc && (
          <Field label="Which part">
            <select value={sectionId} onChange={(e) => setSectionId(e.target.value)}>
              <option value="">{node.kind === 'tab' ? 'Whole tab' : 'All lyrics'}</option>
              {(doc.sections || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
        )}
        {node.kind === 'tab' && doc && <TabPreview tab={doc} sectionId={sectionId || undefined} className="panel-preview" />}
        {node.kind === 'lyrics' && doc && <LyricsView lyrics={doc} sectionId={sectionId || undefined} className="panel-preview" />}
        {node.kind === 'song' && doc && <p className="muted small">{SONG_STATUS[doc.status]}{doc.notes ? ` · ${doc.notes}` : ''}</p>}
        {node.kind === 'note' && <Field label="Note"><textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} autoFocus={!node.text} placeholder="Write something, or leave it empty" /></Field>}
        <div className="row-actions start wrap">
          {(node.kind === 'tab' || node.kind === 'lyrics') && !node.sectionId && (doc?.sections || []).length > 1 && (
            <button type="button" className="btn small primary" onClick={onSplit}>Split into {doc.sections.length} section cards</button>
          )}
          <button type="button" className="btn small" onClick={onDuplicate}><Icon name="copy" size={14} /> Duplicate card</button>
          {info.link && <Link className="btn small ghost" to={info.link}><Icon name="pen" size={14} /> Open {node.kind === 'song' ? 'Songs' : 'in editor'}</Link>}
        </div>

        <Field label="Role">
          <input value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Chorus, Riff, Idea" />
        </Field>
        <RoleChips value={role} options={NODE_ROLES} onPick={setRole} />
        <Field label="Observations"><textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Play it softer the second time, Mihai doubles it" /></Field>

        <div className="field">
          <span className="field-label">Links ({mine.length})</span>
          {mine.length === 0 && <span className="muted small">Not connected yet.</span>}
          {mine.map((e) => {
            const other = nodes.find((n) => n.id === (e.from === node.id ? e.to : e.from))
            return (
              <button key={e.id} type="button" className="link-row" onClick={() => onOpenEdge(e.id)}>
                <span className="muted small">{e.from === node.id ? 'to' : 'from'}</span>
                <span className="grow">{nodeLabel(other, refs)}</span>
                <span className="role-pill">{e.label || 'no role'}</span>
              </button>
            )
          })}
          {others.length > 0 && (
            <div className="connect-row">
              <select value={connectTo} onChange={(e) => setConnectTo(e.target.value)} aria-label="Connect to">
                <option value="">Connect to…</option>
                {others.map((n) => <option key={n.id} value={n.id}>{nodeLabel(n, refs)}</option>)}
              </select>
              <button className="btn small" disabled={!connectTo} onClick={() => { submit(); onConnect(connectTo) }}>Connect</button>
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}

function EdgePanel({ edge, from, to, refs, save, onClose }) {
  const [label, setLabel] = useState(edge.label || '')
  const [notes, setNotes] = useState(edge.notes || '')
  const submit = () => { save({ [`edges.${edge.id}.label`]: label.trim(), [`edges.${edge.id}.notes`]: notes.trim() }); onClose() }
  return (
    <Modal title="Link" onClose={onClose}
      footer={<>
        <button className="btn ghost danger" onClick={() => { save({ [`edges.${edge.id}`]: null }); onClose() }}><Icon name="trash" size={16} /> Delete link</button>
        <button className="btn primary" onClick={submit}>Save</button>
      </>}>
      <div className="form">
        <div className="link-ends">
          <span>{nodeLabel(from, refs)}</span>
          <Icon name="arrowR" size={18} />
          <span>{nodeLabel(to, refs)}</span>
        </div>
        <button type="button" className="btn ghost small" onClick={() => { save({ [`edges.${edge.id}.from`]: edge.to, [`edges.${edge.id}.to`]: edge.from }); onClose() }}>⇄ Reverse direction</button>
        <Field label="Role of this link"><input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. leads into, played over" autoFocus /></Field>
        <RoleChips value={label} options={LINK_ROLES} onPick={setLabel} />
        <Field label="Observations"><textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Drum fill before the switch, 2 bars of silence" /></Field>
      </div>
    </Modal>
  )
}

function AddPicker({ refs, onClose, onAdd, onAddAll }) {
  const [kind, setKind] = useState('lyrics')
  const [q, setQ] = useState('')
  const [text, setText] = useState('')
  const [link, setLink] = useState(true)
  const match = (t) => (t || '').toLowerCase().includes(q.toLowerCase())
  const docs = (kind === 'tab' ? refs.tabs : kind === 'lyrics' ? refs.lyrics : refs.songs).filter((d) => match(d.title))
    .sort((a, b) => (a.title || '').localeCompare(b.title || ''))
  return (
    <Modal title="Add to space" onClose={onClose}>
      <div className="form">
        <Segmented options={[['lyrics', 'Lyrics'], ['tab', 'Tabs'], ['song', 'Songs'], ['note', 'Note']]} value={kind} onChange={setKind} />
        {kind === 'note' ? (
          <>
            <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="An idea, a question, a structure… (or leave it empty and fill it in later)" autoFocus />
            <button className="btn primary block" onClick={() => onAdd({ kind: 'note', text: text.trim() })}>{text.trim() ? 'Add note' : 'Add empty note'}</button>
          </>
        ) : (
          <>
            {docs.length > 4 && <input className="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" />}
            {docs.length === 0 && <p className="muted small">{kind === 'song' ? 'No songs.' : <>Nothing here yet. Write one in <Link to="/write">Write</Link> first.</>}</p>}
            {kind !== 'song' && docs.length > 0 && (
              <label className="check small"><input type="checkbox" checked={link} onChange={(e) => setLink(e.target.checked)} /> When adding all sections, link them in order (“leads into”)</label>
            )}
            <ul className="pick-tree">
              {docs.map((d) => {
                const secs = kind === 'song' ? [] : (d.sections || [])
                return (
                  <li key={d.id}>
                    <div className="pick-head">
                      <Icon name={KIND[kind].icon} size={16} />
                      <span className="grow"><b>{d.title || 'Untitled'}</b>
                        <span className="muted small"> {kind === 'tab' ? instrumentLabel(d.instrument) : kind === 'lyrics' ? `${secs.length} section${secs.length === 1 ? '' : 's'}` : [d.key, d.bpm && `${d.bpm} bpm`].filter(Boolean).join(' · ')}</span></span>
                      {kind === 'song' && <button type="button" className="btn small" onClick={() => onAdd({ kind, refId: d.id })}><Icon name="plus" size={14} /> Add</button>}
                    </div>
                    {secs.length > 0 && (
                      <>
                        <div className="pick-secs">
                          {secs.map((s) => (
                            <button key={s.id} type="button" className="sec-chip" onClick={() => onAdd({ kind, refId: d.id, sectionId: s.id, role: sectionRole(s.name) })}>
                              <Icon name="plus" size={13} /> {s.name}
                            </button>
                          ))}
                        </div>
                        <div className="pick-actions">
                          {secs.length > 1 && <button type="button" className="btn small primary" onClick={() => onAddAll(kind, d, link)}>All {secs.length} sections as cards</button>}
                          <button type="button" className="btn small ghost" onClick={() => onAdd({ kind, refId: d.id })}>Whole {kind === 'tab' ? 'tab' : 'lyrics'} as one card</button>
                        </div>
                      </>
                    )}
                    {kind !== 'song' && !secs.length && <div className="pick-actions"><button type="button" className="btn small" onClick={() => onAdd({ kind, refId: d.id })}>Add</button></div>}
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </div>
    </Modal>
  )
}

function SpaceMenu({ space, save, onClose, onDelete }) {
  const [name, setName] = useState(space.name)
  const [description, setDescription] = useState(space.description || '')
  return (
    <Modal title="Space" onClose={onClose}
      footer={<>
        <button className="btn ghost danger" onClick={onDelete}><Icon name="trash" size={16} /> Delete space</button>
        <button className="btn primary" onClick={() => { save({ name: name.trim() || space.name, description: description.trim() }); onClose() }}>Save</button>
      </>}>
      <div className="form">
        <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Description"><textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <p className="muted small">Tip: drag the background to move around, pinch or Ctrl + scroll to zoom.</p>
      </div>
    </Modal>
  )
}
