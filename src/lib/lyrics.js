// Lyrics with inline chords in brackets: "[Am]Today is [F]gonna be".
export const LYRIC_SECTIONS = ['Intro', 'Verse', 'Pre-chorus', 'Chorus', 'Bridge', 'Solo', 'Outro']
const CHORD = /\[([^\]\n]{1,12})\]/g

/** Split a line into segments { chord, text } (chord sits above the start of text). */
export function parseLine(line) {
  const segs = []
  let last = 0, chord = null, m
  CHORD.lastIndex = 0
  while ((m = CHORD.exec(line))) {
    if (m.index > last || chord !== null) segs.push({ chord, text: line.slice(last, m.index) })
    chord = m[1]; last = m.index + m[0].length
  }
  segs.push({ chord, text: line.slice(last) })
  return segs.filter((s, i) => i > 0 || s.text || s.chord)
}
export const hasChords = (text) => /\[[^\]\n]{1,12}\]/.test(text || '')
export const stripChords = (text) => (text || '').replace(CHORD, '')

export function nextSectionName(sections, base) {
  if (base !== 'Verse') return base
  const n = sections.filter((s) => /^Verse/i.test(s.name)).length
  return `Verse ${n + 1}`
}
