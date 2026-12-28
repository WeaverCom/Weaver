import { Toaster as Sonner, type ToasterProps } from "sonner"
import { useEffect, useRef, type FocusEvent, type RefObject } from "react"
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

/**
 * How much of a phone's bottom edge is taken by what stays there (marked `data-foot`): bars across the screen lift a
 * message, buttons in the corner make it narrower. What stands on a bar counts too, such as a step's "Next".
 */
function footRoom(): { bottom: number; right: number } {
  const across: DOMRect[] = []
  const corner: DOMRect[] = []
  for (const el of document.querySelectorAll("[data-foot]")) {
    const box = el.getBoundingClientRect()
    if (box.width && box.top < window.innerHeight) (box.width > window.innerWidth / 2 ? across : corner).push(box)
  }
  let floor = window.innerHeight
  // From the bottom up; one that isn't at the edge or on another has scrolled away from it.
  for (const box of across.sort((a, b) => b.bottom - a.bottom)) if (box.bottom >= floor - 16) floor = Math.min(floor, box.top)
  const right = Math.max(0, ...corner.filter((box) => box.top < floor).map((box) => window.innerWidth - box.left))
  return { bottom: window.innerHeight - floor, right }
}

/** Keeps `--foot` and `--foot-right` true while a message shows, as pages change under it. */
function useFootRoom(box: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = box.current
    if (!el) return
    let timer: number | undefined
    const place = () => {
      if (!el.querySelector("[data-sonner-toast]")) {
        window.clearInterval(timer)
        timer = undefined
        return
      }
      const { bottom, right } = footRoom()
      el.style.setProperty("--foot", `${bottom}px`)
      el.style.setProperty("--foot-right", `${right}px`)
      timer ??= window.setInterval(place, 250)
    }
    const observer = new MutationObserver(place)
    observer.observe(el, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      window.clearInterval(timer)
    }
  }, [box])
}

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme } = useTheme()
  const focus = useMessageFocus()
  useFootRoom(focus.ref)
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
