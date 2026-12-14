import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useDocEditor, SaveStatus } from '../data/useDocEditor'
import { useCollection } from '../data/hooks'
import { removeItem } from '../data/store'
import { Loading, Field, Segmented, Empty, confirmDelete } from '../components/ui'
import { LyricsView } from '../components/writing'
import Icon from '../components/Icon'
import { LYRIC_SECTIONS, nextSectionName } from '../lib/lyrics'
import { rid } from '../lib/tab'

export default function LyricsEditor() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { doc, change, status, loading, undo, canUndo, exists } = useDocEditor('lyrics', id)
  const { rows: songs } = useCollection('songs')
  const [mode, setMode] = useState('edit')
  const [details, setDetails] = useState(false)

  if (!doc) {
    if (loading || exists) return <Loading />
    return <div className="page"><Empty icon="journal" action={<Link className="btn" to="/write?t=lyrics">Back to Write</Link>}>These lyrics don't exist anymore.</Empty></div>
  }
  const secs = doc.sections || []
  const setSecs = (sections, opts) => change({ sections }, opts)
  const upd = (i, patch, opts) => setSecs(secs.map((s, j) => (j === i ? { ...s, ...patch } : s)), opts)
  const add = (base) => setSecs([...secs, { id: rid(), name: nextSectionName(secs, base), text: '' }])
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= secs.length) return; const a = [...secs];[a[i], a[j]] = [a[j], a[i]]; setSecs(a) }
  const dup = (i) => { const a = [...secs]; a.splice(i + 1, 0, { ...secs[i], id: rid() }); setSecs(a) }
  const del = (i) => { if (secs[i].text.trim() && !confirmDelete(`section "${secs[i].name}"`)) return; setSecs(secs.filter((_, j) => j !== i)) }
  const delDoc = async () => { if (confirmDelete('these lyrics')) { await removeItem('lyrics', id); navigate('/write?t=lyrics') } }
  const song = songs.find((s) => s.id === doc.songId)
  const words = secs.reduce((n, s) => n + (s.text.replace(/\[[^\]]*\]/g, '').match(/\S+/g) || []).length, 0)

  return (
    <div className="page editor-page narrow">
      <div className="editor-bar">
        <Link to="/write?t=lyrics" className="icon-btn" aria-label="Back to Write"><Icon name="chevL" /></Link>
        <SaveStatus status={status} />
        <span className="grow" />
        <button className="icon-btn" onClick={undo} disabled={!canUndo} aria-label="Undo"><Icon name="undo" size={18} /></button>
        <Segmented small options={[['edit', 'Edit'], ['preview', 'Preview']]} value={mode} onChange={setMode} />
      </div>
      <input className="title-input" value={doc.title || ''} onChange={(e) => change({ title: e.target.value }, { undoable: false })} placeholder="Title" aria-label="Title" />
      <button className="meta-line" onClick={() => setDetails(!details)}>
        <span className="cat-pill">Lyrics</span>
        {song && <span className="muted small line"><Icon name="music" size={13} /> {song.title}</span>}
        <span className="muted small">{secs.length} sections · {words} words</span>
        <span className="muted small grow-right">{details ? 'Hide details' : 'Details'} <Icon name={details ? 'chevL' : 'chevR'} size={12} /></span>
      </button>
      {details && (
        <div className="card details-card form">
          <Field label="Song">
            <select value={doc.songId || ''} onChange={(e) => change({ songId: e.target.value || null })}>
              <option value="">— not linked —</option>
              {[...songs].sort((a, b) => a.title.localeCompare(b.title)).map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
            </select>
          </Field>
          <Field label="Notes"><textarea rows={2} value={doc.notes || ''} onChange={(e) => change({ notes: e.target.value }, { undoable: false })} placeholder="Ideas, who sings what…" /></Field>
          <button className="btn ghost danger small" onClick={delDoc}><Icon name="trash" size={14} /> Delete lyrics</button>
        </div>
      )}

      {mode === 'preview' ? (
        secs.some((s) => s.text.trim()) ? <LyricsView lyrics={doc} className="full card" /> : <p className="muted">Nothing written yet.</p>
      ) : (
        <>
          <p className="muted small hint">Tip: put chords in brackets right before the word, e.g. <code>[Am]Today is [F]gonna be</code>. They show above the words in Preview.</p>
          <datalist id="lyric-section-names">{LYRIC_SECTIONS.map((x) => <option key={x} value={x} />)}</datalist>
          <div className="lyr-edit">
            {secs.map((s, i) => (
              <section key={s.id} className="card lyr-card">
                <div className="lyr-card-head">
                  <input className="sec-name" value={s.name} list="lyric-section-names" onChange={(e) => upd(i, { name: e.target.value }, { undoable: false })} aria-label="Section name" />
                  <span className="grow" />
                  <button className="icon-btn tiny" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up"><Icon name="chevL" size={14} className="rot90" /></button>
                  <button className="icon-btn tiny" onClick={() => move(i, 1)} disabled={i === secs.length - 1} aria-label="Move down"><Icon name="chevR" size={14} className="rot90" /></button>
                  <button className="icon-btn tiny" onClick={() => dup(i)} aria-label="Duplicate (e.g. repeat the chorus)" title="Duplicate"><Icon name="copy" size={14} /></button>
                  <button className="icon-btn tiny" onClick={() => del(i)} aria-label="Delete section"><Icon name="trash" size={14} /></button>
                </div>
                <textarea className="lyr-text-input" value={s.text} rows={Math.max(3, s.text.split('\n').length + 1)}
                  onChange={(e) => upd(i, { text: e.target.value }, { undoable: false })} placeholder="Write the lines here…" aria-label={`${s.name} lyrics`} />
              </section>
            ))}
          </div>
          <div className="add-sec">
            <span className="muted small">Add section:</span>
            {LYRIC_SECTIONS.map((x) => <button key={x} className="chip" onClick={() => add(x)}>{x}</button>)}
          </div>
        </>
      )}
    </div>
  )
}
