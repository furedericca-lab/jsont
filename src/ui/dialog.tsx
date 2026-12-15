import { useEffect, useRef, type PropsWithChildren } from 'react'
export function Dialog({
  title,
  close,
  children,
  label = '关闭',
  wide = false,
}: PropsWithChildren<{
  title: string
  close: () => void
  label?: string
  wide?: boolean
}>) {
  const d = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = d.current!,
      previous = document.activeElement as HTMLElement | null
    el.showModal()
    el.querySelector<HTMLElement>('[data-initial-focus]')?.focus()
    return () => {
      el.close()
      if (previous?.isConnected) previous.focus()
    }
  }, [])
  return (
    <dialog
      ref={d}
      className={wide ? 'wide' : ''}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <div className="dialog-title">
        <h2>{title}</h2>
        <button type="button" onClick={close} aria-label={label}>
          ×
        </button>
      </div>
      <div className="dialog-body">{children}</div>
    </dialog>
  )
}
