import { useCallback, useEffect, useRef, useState } from 'react'
import { useCollection } from './hooks'
import { updateItem } from './store'
import { useAuth } from './auth'

/**
 * Edit one shared document with autosave.
 * Local edits win while you're typing; when someone else saves and you have nothing pending,
 * their version is loaded. Returns { doc, change, status, loading, flush, undo, canUndo }.
 */
export function useDocEditor(col, id, delay = 700) {
  const { memberId } = useAuth()
  const { rows, loading } = useCollection(col)
  const remote = rows.find((r) => r.id === id)
  const [doc, setDoc] = useState(null)
  const [status, setStatus] = useState('saved') // saved | dirty | saving | error
  const session = useRef(Math.random().toString(36).slice(2))
  const pending = useRef({})
  const timer = useRef(null)
  const history = useRef([])
  const [canUndo, setCanUndo] = useState(false)

  useEffect(() => {
    if (!remote) return
    const mine = remote.editSession === session.current
    if (!doc || (!Object.keys(pending.current).length && !mine)) setDoc(remote)
  }, [remote]) // eslint-disable-line react-hooks/exhaustive-deps

  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    const patch = pending.current
    if (!Object.keys(patch).length) return
    pending.current = {}
    setStatus('saving')
    try {
      await updateItem(col, id, { ...patch, editSession: session.current, editedBy: memberId })
      setStatus(Object.keys(pending.current).length ? 'dirty' : 'saved')
    } catch (e) {
      console.error(e)
      pending.current = { ...patch, ...pending.current }
      setStatus('error')
    }
  }, [col, id, memberId])

  const change = useCallback((patch, { undoable = true } = {}) => {
    setDoc((d) => {
      if (undoable && d) {
        history.current.push(Object.fromEntries(Object.keys(patch).map((k) => [k, d[k]])))
        if (history.current.length > 60) history.current.shift()
        setCanUndo(true)
      }
      return { ...d, ...patch }
    })
    pending.current = { ...pending.current, ...patch }
    setStatus('dirty')
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, delay)
  }, [flush, delay])

  const undo = useCallback(() => {
    const prev = history.current.pop()
    setCanUndo(history.current.length > 0)
    if (prev) change(prev, { undoable: false })
  }, [change])

  // save on leave
  const flushRef = useRef(flush)
  flushRef.current = flush
  useEffect(() => {
    const onHide = () => flushRef.current()
    window.addEventListener('pagehide', onHide)
    document.addEventListener('visibilitychange', onHide)
    return () => { window.removeEventListener('pagehide', onHide); document.removeEventListener('visibilitychange', onHide); flushRef.current() }
  }, [])

  return { doc, change, status, loading, flush, undo, canUndo, exists: Boolean(remote) }
}

export function SaveStatus({ status }) {
  const text = { saved: 'Saved', dirty: 'Editing…', saving: 'Saving…', error: 'Not saved – check connection' }[status]
  return <span className={`save-status ${status}`}>{text}</span>
}
