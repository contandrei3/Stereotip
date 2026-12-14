import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useCollection } from '../data/hooks'
import { addItem } from '../data/store'
import { PageHead, AddButton, Empty, Segmented, Modal, Field, Loading, ErrorNote, Fab, Avatar } from '../components/ui'
import { TabPreview, LyricsView, instrumentLabel } from '../components/writing'
import { INSTRUMENTS, newTab } from '../lib/tab'
import { rid } from '../lib/tab'
import { memberName } from '../config'
import { timeAgo } from '../lib/dates'
import Icon from '../components/Icon'

export default function Write() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('t') === 'lyrics' ? 'lyrics' : 'tabs'
  const setTab = (t) => setParams(t === 'lyrics' ? { t: 'lyrics' } : {}, { replace: true })
  const [creating, setCreating] = useState(false)
  const [songFilter, setSongFilter] = useState('all')
  const { rows: tabs, loading: l1, error } = useCollection('tabs')
  const { rows: lyrics, loading: l2 } = useCollection('lyrics')
  const { rows: songs } = useCollection('songs')
  const navigate = useNavigate()
  const list = (tab === 'tabs' ? tabs : lyrics)
    .filter((x) => songFilter === 'all' || x.songId === songFilter)
    .sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt))
  const usedSongs = songs.filter((s) => [...tabs, ...lyrics].some((x) => x.songId === s.id)).sort((a, b) => a.title.localeCompare(b.title))
  const songTitle = (id) => songs.find((s) => s.id === id)?.title

  return (
    <div className="page">
      <PageHead title="Write" sub="Tabs & lyrics" action={<AddButton label={tab === 'tabs' ? 'Tab' : 'Lyrics'} onClick={() => setCreating(true)} />} />
      <div className="toolbar">
        <Segmented options={[['tabs', `Tabs ${tabs.length}`], ['lyrics', `Lyrics ${lyrics.length}`]]} value={tab} onChange={setTab} />
        {usedSongs.length > 0 && (
          <select className="inline-select" value={songFilter} onChange={(e) => setSongFilter(e.target.value)} aria-label="Filter by song">
            <option value="all">All songs</option>
            {usedSongs.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
          </select>
        )}
      </div>
      <ErrorNote error={error} />
      {(l1 || l2) ? <Loading /> : list.length === 0
        ? <Empty icon={tab === 'tabs' ? 'pen' : 'journal'} action={<AddButton label={tab === 'tabs' ? 'Tab' : 'Lyrics'} onClick={() => setCreating(true)} />}>
          {tab === 'tabs' ? 'No tabs yet. Write down that riff before you forget it.' : 'No lyrics yet.'}</Empty>
        : <div className="grid-cards">
          {list.map((x) => (
            <article key={x.id} className="card write-card" role="button" tabIndex={0}
              onClick={() => navigate(`/write/${tab === 'tabs' ? 'tab' : 'lyrics'}/${x.id}`)}
              onKeyDown={(e) => e.key === 'Enter' && navigate(`/write/${tab === 'tabs' ? 'tab' : 'lyrics'}/${x.id}`)}>
              <div className="write-card-head">
                <span className="cat-pill">{tab === 'tabs' ? instrumentLabel(x.instrument) : 'Lyrics'}</span>
                {x.songId && songTitle(x.songId) && <span className="muted small line"><Icon name="music" size={13} /> {songTitle(x.songId)}</span>}
              </div>
              <h3>{x.title || 'Untitled'}</h3>
              {tab === 'tabs'
                ? <TabPreview tab={x} maxWidth={40} maxSections={1} className="mini" />
                : <LyricsView lyrics={x} maxLines={4} headings={false} className="mini" />}
              <p className="muted small line"><Avatar id={x.editedBy || x.by} size={18} /> {memberName(x.editedBy || x.by)} · {timeAgo(x.updatedAt || x.createdAt)}
                {tab === 'tabs' && <> · {(x.sections || []).length} section{(x.sections || []).length === 1 ? '' : 's'}</>}</p>
            </article>
          ))}
        </div>}
      <Fab label={tab === 'tabs' ? 'New tab' : 'New lyrics'} onClick={() => setCreating(true)} />
      {creating && <CreateModal kind={tab} songs={songs} initialSong={songFilter !== 'all' ? songFilter : ''} onClose={() => setCreating(false)} />}
    </div>
  )
}

export function CreateModal({ kind, songs, initialSong = '', onClose }) {
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [instrument, setInstrument] = useState('guitar')
  const [songId, setSongId] = useState(initialSong)
  const [busy, setBusy] = useState(false)
  const save = async (e) => {
    e.preventDefault()
    setBusy(true)
    const base = { title: title.trim() || 'Untitled', songId: songId || null, notes: '' }
    if (kind === 'tabs') {
      const id = await addItem('tabs', { ...base, ...newTab(instrument) })
      navigate(`/write/tab/${id}`)
    } else {
      const id = await addItem('lyrics', { ...base, sections: [{ id: rid(), name: 'Verse 1', text: '' }, { id: rid(), name: 'Chorus', text: '' }] })
      navigate(`/write/lyrics/${id}`)
    }
  }
  return (
    <Modal title={kind === 'tabs' ? 'New tab' : 'New lyrics'} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <Field label="Title"><input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus placeholder={kind === 'tabs' ? 'e.g. Main riff' : 'e.g. Low Battery – lyrics'} /></Field>
        {kind === 'tabs' && (
          <Field label="Instrument">
            <div className="inst-pick">
              {Object.entries(INSTRUMENTS).map(([k, v]) => (
                <button type="button" key={k} className={`chip ${instrument === k ? 'on-accent' : ''}`} onClick={() => setInstrument(k)}>{v.label}</button>
              ))}
            </div>
          </Field>
        )}
        <Field label="Song (optional)">
          <select value={songId} onChange={(e) => setSongId(e.target.value)}>
            <option value="">— not linked —</option>
            {[...songs].sort((a, b) => a.title.localeCompare(b.title)).map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
          </select>
        </Field>
        <button className="btn primary block" disabled={busy}>{busy ? 'Creating…' : 'Create & start writing'}</button>
      </form>
    </Modal>
  )
}
