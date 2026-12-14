// Tab model. A tab has rows (strings / drum voices, top to bottom as displayed) and sections.
// Each section has `cols`: one string per column, the cell values joined by "," (row order),
// or "|" for a bar line. Cell values are short tokens like "3", "12", "5h7", "x", "o".
export const BAR = '|'

export const INSTRUMENTS = {
  guitar: { label: 'Guitar', rows: ['e', 'B', 'G', 'D', 'A', 'E'], kind: 'fret' },
  guitar7: { label: '7-string guitar', rows: ['e', 'B', 'G', 'D', 'A', 'E', 'B'], kind: 'fret' },
  bass: { label: 'Bass', rows: ['G', 'D', 'A', 'E'], kind: 'fret' },
  bass5: { label: '5-string bass', rows: ['G', 'D', 'A', 'E', 'B'], kind: 'fret' },
  drums: { label: 'Drums', rows: ['CR', 'RD', 'HH', 'SN', 'T1', 'T2', 'FT', 'BD'], kind: 'drum' },
}

export const TUNINGS = {
  guitar: { Standard: ['e', 'B', 'G', 'D', 'A', 'E'], 'Drop D': ['e', 'B', 'G', 'D', 'A', 'D'], 'Half step down': ['eb', 'Bb', 'Gb', 'Db', 'Ab', 'Eb'], 'D standard': ['d', 'A', 'F', 'C', 'G', 'D'], 'Drop C': ['d', 'A', 'F', 'C', 'G', 'C'] },
  guitar7: { Standard: ['e', 'B', 'G', 'D', 'A', 'E', 'B'], 'Drop A': ['e', 'B', 'G', 'D', 'A', 'E', 'A'] },
  bass: { Standard: ['G', 'D', 'A', 'E'], 'Drop D': ['G', 'D', 'A', 'D'], 'Half step down': ['Gb', 'Db', 'Ab', 'Eb'] },
  bass5: { Standard: ['G', 'D', 'A', 'E', 'B'] },
  drums: { Standard: ['CR', 'RD', 'HH', 'SN', 'T1', 'T2', 'FT', 'BD'] },
}

export const KEYS = {
  fret: { values: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'], marks: ['h', 'p', '/', '\\', 'b', 'r', '~', 'x', '(', ')'] },
  drum: { values: ['x', 'X', 'o', 'O', 'g', 'f', 'r', '#'], marks: [] },
}
export const SECTION_NAMES = ['Intro', 'Riff', 'Verse', 'Pre-chorus', 'Chorus', 'Bridge', 'Solo', 'Breakdown', 'Outro']

export const rid = () => Math.random().toString(36).slice(2, 10)
export const isBar = (c) => c === BAR
export const emptyCol = (n) => Array(n).fill('').join(',')
export function cellsOf(col, n) {
  const a = (col || '').split(',')
  while (a.length < n) a.push('')
  return a.slice(0, n)
}
export const joinCells = (cells) => cells.map((v) => String(v || '').replace(/[,|]/g, '')).join(',')

export function newSection(name, n, measures = 2, perMeasure = 8) {
  const cols = []
  for (let m = 0; m < measures; m++) {
    if (m) cols.push(BAR)
    for (let i = 0; i < perMeasure; i++) cols.push(emptyCol(n))
  }
  return { id: rid(), name, repeat: 1, cols }
}

export function newTab(instrument = 'guitar') {
  const inst = INSTRUMENTS[instrument] || INSTRUMENTS.guitar
  return { instrument, tuning: [...inst.rows], sections: [newSection(inst.kind === 'drum' ? 'Groove' : 'Riff', inst.rows.length)] }
}

/** Change the number of rows of every column (when the instrument changes). */
export function resizeRows(sections, n) {
  return sections.map((s) => ({ ...s, cols: s.cols.map((c) => (isBar(c) ? c : joinCells(cellsOf(c, n)))) }))
}

/** ASCII lines for one section. */
export function renderSection(tuning, sec, maxWidth = Infinity) {
  const n = tuning.length
  const labW = Math.max(...tuning.map((r) => r.length))
  const lines = tuning.map((r) => r.padEnd(labW) + '|')
  let lastBar = true
  for (const c of sec.cols) {
    if (isBar(c)) { if (!lastBar) lines.forEach((l, i) => { lines[i] = l + '-|' }); lastBar = true; continue }
    const cells = cellsOf(c, n)
    const w = Math.max(1, ...cells.map((v) => v.length))
    cells.forEach((v, i) => { lines[i] += '-' + (v || '').padEnd(w, '-') })
    lastBar = false
    if (lines[0].length > maxWidth) break
  }
  if (!lastBar) lines.forEach((l, i) => { lines[i] = l + '-|' })
  return maxWidth < Infinity ? lines.map((l) => (l.length > maxWidth ? l.slice(0, maxWidth - 1) + '…' : l)) : lines
}

export function sectionHeading(sec) {
  return `[${sec.name || 'Section'}]${sec.repeat > 1 ? ` x${sec.repeat}` : ''}`
}

/** Whole tab as plain text (for copying / sharing). */
export function renderTab(tab, sectionId) {
  const secs = sectionId ? tab.sections.filter((s) => s.id === sectionId) : tab.sections
  return secs.map((s) => [sectionHeading(s), ...renderSection(tab.tuning, s)].join('\n')).join('\n\n')
}

/**
 * Import an ASCII tab (e.g. copied from a website). Every block of consecutive lines that look like
 * "e|---3---|" becomes a section. Returns { tuning, sections } or null if nothing was recognised.
 */
export function importAscii(text) {
  const LINE = /^\s*([A-Za-z#b]{1,3})\s*[|:]([-\d\w/\\|~()^.*<>=+ ]*)$/
  const blocks = []
  let cur = null, lastLabel = null
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const m = LINE.exec(raw)
    const isTabLine = m && (m[2].match(/-/g) || []).length >= Math.max(3, m[2].trim().length * 0.3)
    if (isTabLine) {
      if (!cur) { cur = { name: lastLabel, labels: [], bodies: [] }; blocks.push(cur) }
      cur.labels.push(m[1]); cur.bodies.push(m[2].replace(/\s+$/, ''))
    } else {
      cur = null
      const t = raw.trim()
      if (t) lastLabel = t.replace(/^\[|\]$|:$/g, '').slice(0, 24)
    }
  }
  const good = blocks.filter((b) => b.labels.length >= 3)
  if (!good.length) return null
  const n = good[0].labels.length
  const sections = []
  for (const b of good.filter((x) => x.labels.length === n)) {
    const len = Math.max(...b.bodies.map((s) => s.length))
    const rows = b.bodies.map((s) => s.padEnd(len, '-'))
    const cols = []
    let i = 0
    while (i < len) {
      if (rows.every((r) => r[i] === '|')) { if (cols.length && !isBar(cols.at(-1))) cols.push(BAR); i++; continue }
      const starts = rows.map((r) => r[i] !== '-' && r[i] !== '|' && r[i] !== ' ')
      if (!starts.some(Boolean)) { i++; continue }
      let end = i + 1
      const cells = rows.map((r, ri) => {
        if (!starts[ri]) return ''
        let j = i
        while (j < len && r[j] !== '-' && r[j] !== '|' && r[j] !== ' ') j++
        end = Math.max(end, j)
        return r.slice(i, j)
      })
      cols.push(joinCells(cells))
      i = end
    }
    while (cols.length && isBar(cols.at(-1))) cols.pop()
    if (cols.length) sections.push({ id: rid(), name: b.name || `Part ${sections.length + 1}`, repeat: 1, cols })
  }
  return sections.length ? { tuning: good[0].labels, sections } : null
}

export function guessInstrument(tuning) {
  if (tuning.length === 4) return 'bass'
  if (tuning.length === 5) return 'bass5'
  if (tuning.length === 7) return 'guitar7'
  if (tuning.length >= 8 || tuning.some((t) => /^(HH|SN|SD|BD|CR|RD)$/i.test(t))) return 'drums'
  return 'guitar'
}
