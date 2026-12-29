import { Check, Copy, Globe } from "lucide-react";
import { useEffect, useRef, useState, type ComponentProps, type FocusEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";

import { defaultAdapter, useRouterAdapter } from "@djangocfg/ui-core/hooks";

import { internalPath, linkHost, linkLabel, opensInNewTab, safeIcon, usableTitle } from "../core/links";
import { useRoomCopy } from "../../i18n";
import { useLinkPreview } from "./link-preview";
import { useUntrustedContent } from "./untrusted";

export interface ChatLinkProps extends Omit<ComponentProps<"a">, "href" | "children"> {
  /** Already checked with `safeHref`: the caller never passes an unsafe one. */
  href: string;
  /**
   * The author's own label (`[the docs](…)`). Absent for a bare address, which
   * is drawn as a chip with the short form of the url.
   */
  children?: ReactNode;
}

/**
 * A link in a message, in any bubble.
 *
 * - A bare address becomes a chip: the globe, then host and the start and end of
 *   the path (`linkLabel`). The whole address is the `title`, the click target
 *   and what the copy control writes.
 * - A labelled link keeps its label and gets the same behaviour.
 * - Web links open in a new tab with `noopener noreferrer`; a mail link does not.
 * - With `untrustedContent` a labelled link of another site says where it leads, and no title is looked up.
 * - The copy control comes over the text at the link's end on hover or focus, and
 *   stands beside the link on touch (`.chat-link-copy` in markdown.css).
 */
export function ChatLink({ href, children, className, target: givenTarget, rel: givenRel, ...rest }: ChatLinkProps) {
  const bare = children === undefined;
  const web = opensInNewTab(href);
  const inApp = internalPath(href);
  const untrusted = useUntrustedContent();
  const router = useRouterAdapter();
  // A page of this app opens in place through the app's router (BaseApp mounts the Next.js one), so there is no reload.
  // Without a mounted router the plain link navigates in the same tab. Cmd, Ctrl, Shift, Alt and middle clicks keep
  // their browser meaning.
  const onInternalClick =
    inApp !== undefined && router !== defaultAdapter
      ? (event: MouseEvent<HTMLAnchorElement>) => {
          rest.onClick?.(event);
          if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          router.push(inApp);
        }
      : rest.onClick;
  const copy = useRoomCopy();
  const { ref, preview } = useLinkPreview(href, bare && !untrusted); // the title is fetched too, by the server
  const title = usableTitle(preview);
  const reveal = useCopyReveal();
  const icon = preview ? safeIcon(preview.favicon) : undefined;
  return (
    <span className="chat-link-wrap" ref={ref} {...reveal}>
      <a
        {...rest}
        href={href}
        className={
          bare
            ? "chat-chip chat-link-chip inline-flex h-auto min-w-0 gap-1 align-baseline whitespace-nowrap"
            : `chat-link${className ? ` ${className}` : ""}`
        }
        title={rest.title ?? (title ? `${title}\n${href}\n${copy.opensInNewTab}` : href)}
        // The markdown renderer hands every link `target="_blank"`. Only a web link of another site keeps a new tab; a page of
        // this app drops it, so a middle or Cmd click is the browser's own choice, not a forced tab.
        {...(web ? { target: "_blank", rel: "noopener noreferrer" } : inApp !== undefined ? {} : { target: givenTarget, rel: givenRel })}
        onClick={onInternalClick}
      >
        {bare ? (
          <>
            <ChipIcon src={icon} />
            {title ? (
              <>
                <span className="chat-link-title truncate">{title}</span>
                <span className="chat-link-host truncate">{linkHost(href)}</span>
              </>
            ) : (
              <span className="truncate">{linkLabel(href)}</span>
            )}
          </>
        ) : (
          <>
            {children}
            {untrusted && web && inApp === undefined ? <span className="chat-link-where ms-1">({linkHost(href)})</span> : null}
          </>
        )}
      </a>
      <CopyLinkButton href={href} />
    </span>
  );
}

const RTL_LETTER = /^[^\p{L}]*[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/u;

/**
 * Shows the copy control while the link is wanted (`data-copy`, read by markdown.css) and puts it behind the link's last
 * letter, or over the link's end where the bubble leaves no room. Measured: the place that CSS gives it goes wrong after a
 * link that fills its line, and in a line of mixed directions. Written to the element: a hover must not render the answer again.
 */
function useCopyReveal() {
  const show = (wrap: HTMLElement): void => {
    const link = wrap.querySelector("a");
    const button = wrap.querySelector<HTMLElement>(".chat-link-copy");
    const end = link ? [...link.getClientRects()].at(-1) : undefined;
    if (!link || !button || !end) return;
    wrap.dataset.copy = "";
    // A finger's control stands in the text.
    if (getComputedStyle(button).position !== "absolute") return;
    button.style.translate = "";
    const box = button.getBoundingClientRect();
    const bubble = (wrap.closest("[data-message-id] > * > *") ?? wrap.parentElement ?? wrap).getBoundingClientRect();
    const left = RTL_LETTER.test(link.textContent ?? "") ? Math.max(end.left - box.width, bubble.left) : Math.min(end.right, bubble.right - box.width);
    button.style.translate = `${left - box.left}px ${end.top + end.height / 2 - box.top - box.height / 2}px`;
  };
  return {
    onPointerEnter: (event: PointerEvent<HTMLElement>) => show(event.currentTarget),
    // Pointer and keyboard each let go of it only when the other does not hold it.
    onPointerLeave: (event: PointerEvent<HTMLElement>) => {
      if (!event.currentTarget.querySelector(":focus-visible")) delete event.currentTarget.dataset.copy;
    },
    onFocus: (event: FocusEvent<HTMLElement>) => {
      if (event.target.matches(":focus-visible")) show(event.currentTarget);
    },
    onBlur: (event: FocusEvent<HTMLElement>) => {
      const wrap = event.currentTarget;
      if (!wrap.contains(event.relatedTarget) && !wrap.matches(":hover")) delete wrap.dataset.copy;
    },
  };
}

/** The site's own icon when the server sent a usable one; the globe when not, or when the image fails to decode. */
function ChipIcon({ src }: { src: string | undefined }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) return <Globe aria-hidden />;
  return <img src={src} alt="" aria-hidden onError={() => setBroken(true)} />;
}

function CopyLinkButton({ href }: { href: string }) {
  const copy = useRoomCopy();
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const label = done ? copy.linkCopied : copy.copyLink;
  return (
    <button
      type="button"
      className="chat-link-copy"
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        void navigator.clipboard?.writeText(href).then(
          () => {
            setDone(true);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => setDone(false), 1500);
          },
          () => undefined,
        );
      }}
    >
      {done ? <Check aria-hidden /> : <Copy aria-hidden />}
    </button>
  );
}
