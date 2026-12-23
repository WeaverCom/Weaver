import { Toaster as Sonner, type ToasterProps } from "sonner"
import { useEffect, useRef, type FocusEvent } from "react"
import { useTheme } from "@/ui/theme"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

/**
 * Looks after focus in place of Sonner, which sends it back to where it came from whenever it leaves a message, even
 * when the person tabbed on: Tab then goes round between the message and the control before it until the message
 * fades. Here focus only goes back when the message that has it is closed or fades, so it isn't lost.
 */
function useMessageFocus() {
  const box = useRef<HTMLDivElement>(null)
  const from = useRef<HTMLElement | null>(null)
  const inside = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!box.current) return
    const observer = new MutationObserver(() => {
      if (!inside.current || inside.current.isConnected) return
      inside.current = null
      if (document.activeElement === document.body) from.current?.focus({ preventScroll: true })
    })
    observer.observe(box.current, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [])

  return {
    ref: box,
    onFocusCapture: (event: FocusEvent<HTMLElement>) => {
      // Sonner never hears that focus came in, so it doesn't send it back.
      event.stopPropagation()
      const before = event.relatedTarget
      if (before instanceof HTMLElement && !event.currentTarget.contains(before)) from.current = before
      inside.current = event.target
    },
    onBlurCapture: (event: FocusEvent<HTMLElement>) => {
      const left = event.target
      // Still there: the person moved on. Gone: the message was removed, which the observer deals with.
      queueMicrotask(() => {
        if (left.isConnected && inside.current === left) inside.current = null
      })
    },
  }
}

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme } = useTheme()
  const focus = useMessageFocus()
  return (
    <div className="contents" {...focus}>
      <Sonner
        theme={theme}
        className="toaster group"
        icons={{
          success: (
            <CircleCheckIcon className="size-4" />
          ),
          info: (
            <InfoIcon className="size-4" />
          ),
          warning: (
            <TriangleAlertIcon className="size-4" />
          ),
          error: (
            <OctagonXIcon className="size-4" />
          ),
          loading: (
            <Loader2Icon className="size-4 animate-spin" />
          ),
        }}
        style={
          {
            fontFamily: "inherit",
          "--normal-bg": "var(--popover)",
            "--normal-text": "var(--popover-foreground)",
            "--normal-border": "var(--border)",
            "--border-radius": "var(--radius)",
          } as React.CSSProperties
        }
        toastOptions={{
          classNames: {
            toast: "cn-toast !pr-9",
            // A plain X in the top right corner, big enough to hit, instead of the small badge on the corner.
            closeButton:
              "!left-auto !right-1.5 !top-1.5 !transform-none !size-6 !border-0 !bg-transparent !text-muted-foreground hover:!bg-muted hover:!text-foreground",
          },
        }}
        {...props}
      />
    </div>
  )
}

export { Toaster }
