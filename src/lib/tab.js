// Tab model. A tab has rows (strings / drum voices, top to bottom as displayed) and sections.
// Each section has `cols`: one string per column, the cell values joined by "," (row order),
// or "|" for a bar line. Cell values are short tokens like "3", "12", "5h7", "x", "o".
// A column may end with ";<length>" for its note length, e.g. "0,,,,,;8" (eighth note).
// Lengths: 1 2 4 8 16 32, optionally followed by "." (dotted) and/or "t" (triplet).
// A column with no notes but a length is a rest.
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
  const a = (col || '').split(';')[0].split(',')
  while (a.length < n) a.push('')
  return a.slice(0, n)
}
export const joinCells = (cells) => cells.map((v) => String(v || '').replace(/[,|;]/g, '')).join(',')
export const durOf = (col) => (isBar(col) ? '' : (col || '').split(';')[1] || '')
export const buildCol = (cells, dur) => joinCells(cells) + (dur ? `;${dur}` : '')

// ── note lengths ──
export const DURS = [
  { v: '1', label: 'Whole', letter: 'W' },
  { v: '2', label: 'Half', letter: 'H' },
  { v: '4', label: 'Quarter', letter: 'Q' },
  { v: '8', label: 'Eighth', letter: 'E' },
  { v: '16', label: 'Sixteenth', letter: 'S' },
  { v: '32', label: 'Thirty-second', letter: 'T' },
]
export function parseDur(d) {
  const m = /^(1|2|4|8|16|32)(\.?)(t?)$/.exec(d || '')
  return m ? { base: m[1], dotted: Boolean(m[2]), triplet: Boolean(m[3]) } : null
}
export const makeDur = ({ base, dotted, triplet }) => (base ? `${base}${dotted ? '.' : ''}${triplet ? 't' : ''}` : '')
/** Length in beats, where a quarter note = 1 beat. */
export function durBeats(d) {
  const p = parseDur(d)
  if (!p) return 0
  let b = 4 / Number(p.base)
  if (p.dotted) b *= 1.5
  if (p.triplet) b *= 2 / 3
  return b
}
export function durText(d) {
  const p = parseDur(d)
  return p ? DURS.find((x) => x.v === p.base).letter + (p.dotted ? '.' : '') + (p.triplet ? '3' : '') : ''
}
export const TIME_SIGS = ['4/4', '3/4', '2/4', '5/4', '6/8', '7/8', '12/8']
export function beatsPerBar(ts = '4/4') {
  const [a, b] = String(ts).split('/').map(Number)
  return a && b ? (a * 4) / b : 4
}
/** "3½", "2⅔", "4" … for showing beat counts. */
export function fmtBeats(x) {
  const whole = Math.floor(x + 1e-6), frac = x - whole
  const near = (v) => Math.abs(frac - v) < 0.01
  const f = near(0) ? '' : near(0.5) ? '½' : near(0.25) ? '¼' : near(0.75) ? '¾' : near(1 / 3) ? '⅓' : near(2 / 3) ? '⅔' : near(0.125) ? '⅛' : null
  if (f === null) return String(Math.round(x * 100) / 100)
  return whole || !f ? `${whole}${f}` : f
}
/** Bars of a section (split at bar lines) with their beat totals. */
export function measuresOf(sec, ts) {
  const target = beatsPerBar(ts)
  const out = []
  let cur = null
  sec.cols.forEach((c, i) => {
    if (isBar(c)) { cur = null; return }
    if (!cur) { cur = { from: i, to: i, beats: 0, timed: 0, cols: 0 }; out.push(cur) }
    cur.to = i
    const b = durBeats(durOf(c))
    const hasNote = cellsOf(c, 99).some(Boolean)
    if (!b && !hasNote) return // empty grid slot: just spacing, not part of the rhythm
    cur.cols += 1
    if (b) { cur.beats += b; cur.timed += 1 }
  })
  for (const m of out) {
    m.complete = m.timed === m.cols && m.cols > 0
    m.status = !m.timed ? 'none' : m.beats > target + 1e-6 ? 'over' : m.complete && Math.abs(m.beats - target) < 1e-6 ? 'ok' : m.complete ? 'under' : 'partial'
    m.target = target
  }
  return out
}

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
  return sections.map((s) => ({ ...s, cols: s.cols.map((c) => (isBar(c) ? c : buildCol(cellsOf(c, n), durOf(c)))) }))
}

/** ASCII lines for one section (a rhythm line on top when note lengths are set). */
export function renderSection(tuning, sec, maxWidth = Infinity) {
  const n = tuning.length
  const labW = Math.max(...tuning.map((r) => r.length))
  const timed = sec.cols.some((c) => durOf(c))
  const lines = tuning.map((r) => r.padEnd(labW) + '|')
  let rhythm = ' '.repeat(labW + 1)
  let lastBar = true
  for (const c of sec.cols) {
    if (isBar(c)) {
      if (!lastBar) { lines.forEach((l, i) => { lines[i] = l + '-|' }); rhythm += '  ' }
      lastBar = true
      continue
    }
    const cells = cellsOf(c, n)
    const label = durText(durOf(c))
    const w = Math.max(1, label.length, ...cells.map((v) => v.length))
    cells.forEach((v, i) => { lines[i] += '-' + (v || '').padEnd(w, '-') })
    rhythm += ' ' + label.padEnd(w, ' ')
    lastBar = false
    if (lines[0].length > maxWidth) break
  }
  if (!lastBar) lines.forEach((l, i) => { lines[i] = l + '-|' })
  const all = timed ? [rhythm.replace(/\s+$/, ''), ...lines] : lines
  return maxWidth < Infinity ? all.map((l) => (l.length > maxWidth ? l.slice(0, maxWidth - 1) + '…' : l)) : all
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

// ── bars (measures): ranges of non-bar columns between bar lines ──
export function barRanges(cols) {
  const out = []
  let start = null
  cols.forEach((c, i) => {
    if (isBar(c)) { if (start !== null) { out.push({ from: start, to: i - 1 }); start = null } }
    else if (start === null) start = i
  })
  if (start !== null) out.push({ from: start, to: cols.length - 1 })
  return out
}
/** Index of the bar containing column c (a bar line counts as the bar before it). */
export function barIndexAt(ranges, c) {
  const i = ranges.findIndex((r) => c >= r.from && c <= r.to)
  if (i >= 0) return i
  let k = 0
  ranges.forEach((r, j) => { if (r.to < c) k = j })
  return k
}
/** Remove columns from..to together with one neighbouring bar line. */
export function removeSpan(cols, from, to) {
  const out = [...cols]
  if (isBar(out[to + 1])) out.splice(from, to - from + 2)
  else if (from > 0 && isBar(out[from - 1])) out.splice(from - 1, to - from + 2)
  else out.splice(from, to - from + 1)
  return out
}
/** Insert bars after column `at` (separated by a bar line). */
export function insertBarsAfter(cols, at, span) {
  if (!barRanges(cols).length) return [...span]
  const out = [...cols]
  out.splice(at + 1, 0, BAR, ...span)
  return out
}
/** Swap bars a..b with the neighbouring bar (dir -1 / +1). null if there's no neighbour. */
export function moveBars(cols, a, b, dir) {
  const r = barRanges(cols)
  const span = cols.slice(r[a].from, r[b].to + 1)
  if (dir < 0) {
    if (a === 0) return null
    const p = r[a - 1]
    return [...cols.slice(0, p.from), ...span, BAR, ...cols.slice(p.from, p.to + 1), ...cols.slice(r[b].to + 1)]
  }
  if (b === r.length - 1) return null
  const nx = r[b + 1]
  return [...cols.slice(0, r[a].from), ...cols.slice(nx.from, nx.to + 1), BAR, ...span, ...cols.slice(nx.to + 1)]
}
/**
 * How many rows to shift so strings line up by name (e.g. guitar E A D G onto bass E A D G).
 * Returns k where target row i takes source row i + k. Ties prefer lining up the top rows.
 */
export function rowOffset(fromTuning, toTuning) {
  const norm = (x) => String(x || '').toLowerCase()
  let best = 0, bestScore = -1
  for (let k = -(toTuning.length - 1); k <= fromTuning.length - 1; k++) {
    let score = 0
    toTuning.forEach((t, i) => { if (norm(fromTuning[i + k]) === norm(t)) score++ })
    if (score > bestScore || (score === bestScore && Math.abs(k) < Math.abs(best))) { best = k; bestScore = score }
  }
  return bestScore > 0 ? best : 0
}
/** Fit columns written for `fromTuning` to `toTuning` (keeps note lengths). */
export function fitRows(cols, fromTuning, toTuning) {
  const k = rowOffset(fromTuning, toTuning), m = fromTuning.length
  return cols.map((c) => {
    if (isBar(c)) return c
    const src = cellsOf(c, m)
    return buildCol(toTuning.map((_, i) => src[i + k] || ''), durOf(c))
  })
}
/** Fit copied columns to a tab with n rows (keeps note lengths). */
export const adaptCols = (span, n) => span.map((c) => (isBar(c) ? c : buildCol(cellsOf(c, n), durOf(c))))
/**
 * Remove empty positions (no notes and no note length) between columns from..to.
 * Every bar keeps at least one column. Returns { cols, removed }.
 */
export function removeGaps(cols, from, to) {
  const out = []
  let removed = 0
  const ranges = barRanges(cols)
  cols.forEach((c, i) => {
    if (i < from || i > to || isBar(c)) { out.push(c); return }
    const empty = !durOf(c) && !cellsOf(c, 99).some(Boolean)
    if (!empty) { out.push(c); return }
    const r = ranges.find((x) => i >= x.from && i <= x.to)
    const keepers = cols.slice(r.from, r.to + 1).filter((x) => durOf(x) || cellsOf(x, 99).some(Boolean)).length
    // keep the first empty column of a bar that would otherwise vanish
    if (!keepers && i === r.from) { out.push(c); return }
    removed++
  })
  return { cols: out, removed }
}
