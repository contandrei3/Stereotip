import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useCollection } from '../data/hooks'
import { addItem, removeItem } from '../data/store'
import { PageHead, AddButton, Empty, Modal, Field, Loading, ErrorNote, Fab, Avatar, confirmDelete } from '../components/ui'
import { memberName } from '../config'
import { timeAgo } from '../lib/dates'
import Icon from '../components/Icon'

export const liveNodes = (space) => Object.entries(space?.nodes || {}).filter(([, n]) => n).map(([id, n]) => ({ ...n, id }))
export const liveEdges = (space) => Object.entries(space?.edges || {})
  .filter(([, e]) => e && space.nodes?.[e.from] && space.nodes?.[e.to]).map(([id, e]) => ({ ...e, id }))

export default function Spaces() {
  const { rows: spaces, loading, error } = useCollection('spaces')
  const [creating, setCreating] = useState(false)
  const navigate = useNavigate()
  const list = [...spaces].sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt))
  return (
    <div className="page">
      <PageHead title="Spaces" sub="Connect tabs, lyrics and ideas" action={<AddButton label="Space" onClick={() => setCreating(true)} />} />
      <ErrorNote error={error} />
      {loading ? <Loading /> : list.length === 0
        ? <Empty icon="graph" action={<AddButton label="Space" onClick={() => setCreating(true)} />}>
          No spaces yet. A space is a board where you place tabs, lyrics and notes and draw how they connect, e.g. how a new song fits together.</Empty>
        : <div className="grid-cards">
          {list.map((s) => {
            const nodes = liveNodes(s), edges = liveEdges(s)
            return (
              <article key={s.id} className="card space-card" role="button" tabIndex={0} onClick={() => navigate(`/spaces/${s.id}`)} onKeyDown={(e) => e.key === 'Enter' && navigate(`/spaces/${s.id}`)}>
                <MiniGraph nodes={nodes} edges={edges} />
                <div className="space-card-head">
                  <h3>{s.name}</h3>
                  <button className="icon-btn tiny" aria-label={`Delete space ${s.name}`} title="Delete space"
                    onClick={(e) => { e.stopPropagation(); if (confirmDelete(`the space "${s.name}" (the tabs and lyrics in it are kept)`)) removeItem('spaces', s.id) }}>
                    <Icon name="trash" size={15} />
                  </button>
                </div>
                {s.description && <p className="muted small">{s.description}</p>}
                <p className="muted small line"><Avatar id={s.editedBy || s.by} size={18} /> {memberName(s.editedBy || s.by)} · {timeAgo(s.updatedAt || s.createdAt)} · {nodes.length} cards · {edges.length} links</p>
              </article>
            )
          })}
        </div>}
      <Fab label="New space" onClick={() => setCreating(true)} />
      {creating && <CreateSpace onClose={() => setCreating(false)} />}
    </div>
  )
}

function MiniGraph({ nodes, edges }) {
  if (!nodes.length) return <div className="mini-graph empty"><Icon name="graph" size={28} /></div>
  const xs = nodes.map((n) => n.x), ys = nodes.map((n) => n.y)
  const minX = Math.min(...xs), minY = Math.min(...ys)
  const w = Math.max(...xs) - minX + 240, h = Math.max(...ys) - minY + 120
  const pos = Object.fromEntries(nodes.map((n) => [n.id, { x: n.x - minX + 120, y: n.y - minY + 60 }]))
  return (
    <svg className="mini-graph" viewBox={`${-20} ${-20} ${w + 40} ${h + 40}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      {edges.map((e) => <line key={e.id} x1={pos[e.from].x} y1={pos[e.from].y} x2={pos[e.to].x} y2={pos[e.to].y} />)}
      {nodes.map((n) => <rect key={n.id} className={`k-${n.kind}`} x={pos[n.id].x - 100} y={pos[n.id].y - 45} width="200" height="90" rx="18" />)}
    </svg>
  )
}

function CreateSpace({ onClose }) {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const save = async (e) => {
    e.preventDefault()
    const id = await addItem('spaces', { name: name.trim() || 'New space', description: description.trim(), nodes: {}, edges: {} })
    navigate(`/spaces/${id}`)
  }
  return (
    <Modal title="New space" onClose={onClose}>
      <form className="form" onSubmit={save}>
        <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="e.g. New song: Neon Highway" /></Field>
        <Field label="What is it for? (optional)"><textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Putting the riffs and the chorus lyrics together" /></Field>
        <button className="btn primary block">Create space</button>
      </form>
    </Modal>
  )
}
