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
