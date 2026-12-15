import { Fragment } from 'react'
import { renderSection, sectionHeading, INSTRUMENTS } from '../lib/tab'
import { parseLine, hasChords } from '../lib/lyrics'

/** Monospace tab preview. sectionId = only that section; maxWidth trims long lines. */
export function TabPreview({ tab, sectionId, maxWidth, maxSections = Infinity, headings = true, className = '' }) {
  if (!tab?.sections) return null
  const secs = (sectionId ? tab.sections.filter((s) => s.id === sectionId) : tab.sections).slice(0, maxSections)
  return (
    <pre className={`tab-pre ${className}`}>
      {secs.map((s, i) => (
        <Fragment key={s.id}>
          {i > 0 && '\n\n'}
          {headings && <span className="tab-pre-head">{sectionHeading(s)}{'\n'}</span>}
          {renderSection(tab.tuning, s, maxWidth).join('\n')}
        </Fragment>
      ))}
    </pre>
  )
}

/** One lyric line with chords above the words. */
export function LyricLine({ line }) {
  if (!hasChords(line)) return <div className="lyr-line">{line || ' '}</div>
  return (
    <div className="lyr-line chords">
      {parseLine(line).map((s, i) => (
        <span key={i} className="lyr-seg">
          <span className="lyr-chord">{s.chord || ' '}</span>
          <span className="lyr-text">{s.text || ' '}</span>
        </span>
      ))}
    </div>
  )
}

export function LyricsView({ lyrics, sectionId, maxLines = Infinity, headings = true, className = '' }) {
  if (!lyrics?.sections) return null
  const secs = sectionId ? lyrics.sections.filter((s) => s.id === sectionId) : lyrics.sections
  let left = maxLines
  return (
    <div className={`lyr-view ${className}`}>
      {secs.map((s) => {
        if (left <= 0) return null
        const lines = (s.text || '').split('\n').slice(0, left)
        left -= lines.length
        return (
          <div key={s.id} className="lyr-sec">
            {headings && <div className="lyr-sec-name">{s.name}</div>}
            {lines.map((l, i) => <LyricLine key={i} line={l} />)}
          </div>
        )
      })}
    </div>
  )
}

export const instrumentLabel = (id) => INSTRUMENTS[id]?.label || 'Tab'

/** Small drawn note symbol for a length like "4", "8.", "16t" (no font needed). */
export function NoteIcon({ base, dotted, triplet, size = 20, rest = false }) {
  const hollow = base === '1' || base === '2'
  const flags = { 8: 1, 16: 2, 32: 3 }[base] || 0
  return (
    <svg className={`note-icon ${rest ? 'rest' : ''}`} width={size * 0.8} height={size} viewBox="0 0 16 24" aria-hidden="true">
      <ellipse cx="6" cy="19" rx="4.4" ry="3.2" transform="rotate(-20 6 19)"
        fill={hollow ? 'none' : 'currentColor'} stroke="currentColor" strokeWidth={hollow ? 1.6 : 0} />
      {base !== '1' && <line x1="10.1" y1="18.2" x2="10.1" y2="3" stroke="currentColor" strokeWidth="1.5" />}
      {Array.from({ length: flags }, (_, i) => (
        <path key={i} d={`M10.1 ${3 + i * 4} c 2.6 1.6 4.6 3.4 3.2 7.4`} fill="none" stroke="currentColor" strokeWidth="1.5" />
      ))}
      {dotted && <circle cx="14.2" cy="19.5" r="1.5" fill="currentColor" />}
      {triplet && <text x="0" y="7" fontSize="8" fontWeight="700" fill="currentColor">3</text>}
    </svg>
  )
}
