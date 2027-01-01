'use client';

/**
 * SidePanel — a non-modal side drawer.
 *
 * Use for inspector panels, playgrounds, filters — anywhere you want a
 * slide-in surface that does NOT lock out the rest of the page. The
 * surrounding UI stays clickable, focusable and scrollable.
 *
 * Esc, the close button and a click outside all dismiss it. Having no backdrop
 * says the page stays usable; it does not say the click should do nothing —
 * a reader who clicks beside the panel expects it to close, and with only Esc
 * and a small `×` they had to hunt for the way out.
 *
 * Built without a dialog library on purpose. The one before (vaul) takes ``modal={false}`` and does not hand it to its dialog: while the
 * panel was open, Tab stayed inside it, the page was hidden from screen readers, and a panel that was open at the first render left the
 * page dead to the mouse. So: no focus trap, no scroll lock, nothing written on ``<body>``, no scaling of the page.
 *
 * The focus goes to the panel when it opens, and back to what opened it when it closes, unless the reader has moved it elsewhere.
 * On a touch screen a swipe toward its own edge closes it.
 */

import * as React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

import { useComposedRefs } from '../../../lib/compose-refs';
import { cn } from '../../../lib/utils';

// ─── Root ─────────────────────────────────────────────────────────────────────

// A menu, popover or listbox opened from inside the panel is portalled to <body>, so it is "outside" the panel in the DOM. While one is
// open, a press or Esc belongs to that layer (it closes itself); the panel must not also go. Without this, closing a "..." menu by
// clicking away or pressing Esc took the whole panel with it. A closing layer keeps `data-state="closed"` for its exit animation.
const NESTED_LAYER =
    '[data-slot="popover-content"],[role="menu"],[role="listbox"],[role="alertdialog"][data-state="open"],[data-radix-popper-content-wrapper]';
function nestedLayerOpen(): boolean {
    return Array.from(document.querySelectorAll(NESTED_LAYER)).some(
        (el) => el.getAttribute('data-state') !== 'closed' && !el.closest('[data-state="closed"]'),
    );
}

export interface SidePanelProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    children: React.ReactNode;
    /** ``'right'`` (default) slides in from the right edge; ``'left'`` from the left. */
    side?: 'right' | 'left';
    /** Close when the user presses Escape. Default ``true``. Disable when
     *  the parent wants custom handling or Esc is bound to something else. */
    closeOnEsc?: boolean;
    /**
     * Close when the user clicks or taps outside the panel. Default ``true``.
     *
     * Having no backdrop is a statement about the PAGE — it stays readable and
     * clickable — not about the click. Without this the only ways out were Esc
     * and a small ``×``, so a reader who clicked beside the panel, as every
     * other overlay has taught them to, got nothing and had to go hunting for
     * the button.
     *
     * Turn it off for a panel the reader works ALONGSIDE — an inspector kept
     * open while editing the page behind it, where a stray click on the canvas
     * must not dismiss the thing they are reading from.
     */
    closeOnOutsideClick?: boolean;
    /**
     * Dim the page behind the panel. Default ``false`` (the page stays legible and live).
     *
     * For a panel that covers content the reader is not meant to work in while it is open (a chat that
     * slides over the page because the window has no room for a column): the dimming says the page is
     * behind it. It is a plain layer, not a modal: no focus trap, no scroll lock; a press on it closes
     * the panel through ``closeOnOutsideClick``.
     */
    backdrop?: boolean;
}

const SidePanel: React.FC<SidePanelProps> & {
    Content: typeof SidePanelContent;
    Header: typeof SidePanelHeader;
    Title: typeof SidePanelTitle;
    Description: typeof SidePanelDescription;
    Body: typeof SidePanelBody;
    Footer: typeof SidePanelFooter;
    Close: typeof SidePanelClose;
} = ({ open, onOpenChange, children, side = 'right', closeOnEsc = true, closeOnOutsideClick = true, backdrop = false }) => {
    // The panel element, so the outside-click listener can ask "was this click
    // inside?" — there is no backdrop to catch it for us.
    const contentRef = React.useRef<HTMLDivElement | null>(null);

    // Gated on ``open``, so that Esc is not swallowed for the whole page while the panel is closed.
    React.useEffect(() => {
        if (!open || !closeOnEsc) return;
        const handler = (e: KeyboardEvent) => {
            // Radix layers handle Esc first (capture phase) and mark it handled.
            if (e.key === 'Escape' && !e.defaultPrevented && !nestedLayerOpen()) onOpenChange(false);
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [open, closeOnEsc, onOpenChange]);

    // `pointerdown` rather than `click`, so a press that begins outside closes
    // even if the pointer travels onto the panel before release. The listener
    // is added on a later task, otherwise the very click that OPENED the panel
    // finishes propagating into it and closes it again immediately.
    React.useEffect(() => {
        if (!open || !closeOnOutsideClick) return;

        let armed = false;
        const arm = () => { armed = true; };
        const id = window.setTimeout(arm, 0);

        const handler = (event: PointerEvent) => {
            if (!armed) return;
            if (nestedLayerOpen()) return;
            const target = event.target as Node | null;
            if (!target || contentRef.current?.contains(target)) return;
            // A click inside any overlay the panel itself opened — a Select's
            // popover, a dialog — lands outside the panel in the DOM, because
            // both are portalled to <body>. Closing on those would dismiss the
            // panel the moment a reader picked a value in it.
            if (
                target instanceof Element &&
                target.closest('[data-slot="popover-content"],[role="dialog"],[role="alertdialog"],[role="listbox"],[role="menu"]')
            ) {
                return;
            }
            onOpenChange(false);
        };

        document.addEventListener('pointerdown', handler, true);
        return () => {
            window.clearTimeout(id);
            document.removeEventListener('pointerdown', handler, true);
        };
    }, [open, closeOnOutsideClick, onOpenChange]);

    const titleId = React.useId();
    const [titled, setTitled] = React.useState(false);
    const contextValue = React.useMemo(
        () => ({ open, onOpenChange, side, contentRef, backdrop, titleId, titled, setTitled }),
        [open, onOpenChange, side, backdrop, titleId, titled],
    );

    return <SidePanelContext.Provider value={contextValue}>{children}</SidePanelContext.Provider>;
};
SidePanel.displayName = 'SidePanel';

interface SidePanelContextValue {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    side: 'right' | 'left';
    contentRef: React.MutableRefObject<HTMLDivElement | null>;
    backdrop: boolean;
    titleId: string;
    titled: boolean;
    setTitled: (titled: boolean) => void;
}

const SidePanelContext = React.createContext<SidePanelContextValue | null>(null);

function useSidePanel(part: string): SidePanelContextValue {
    const context = React.useContext(SidePanelContext);
    if (!context) throw new Error(`<${part}> stands outside of <SidePanel>`);
    return context;
}

/** In the page while it is open and until its way out has been drawn. False on the server and in the first render there: a portal needs a document. */
function useStays(open: boolean, element: React.RefObject<HTMLElement | null>): boolean {
    const [stays, setStays] = React.useState(false);
    React.useEffect(() => {
        if (open) {
            setStays(true);
            return;
        }
        const leaving = (element.current?.getAnimations?.() ?? []).filter((one) => one.playState === 'running');
        let gone = false;
        const leave = () => { if (!gone) setStays(false); };
        // `finished` rejects when an animation is cancelled; the clock is for a tab in the background, where none runs.
        const clock = window.setTimeout(leave, leaving.length ? 600 : 0);
        void Promise.allSettled(leaving.map((one) => one.finished)).then(() => { if (leaving.length) leave(); });
        return () => { gone = true; window.clearTimeout(clock); };
    }, [open, element]);
    return stays;
}

type FocusHandler = (event: Event) => void;

/** Focus into the panel when it opens, and back when it goes. The host's own handler may say no with `preventDefault()`, as with a dialog. */
function usePanelFocus(shown: boolean, element: React.RefObject<HTMLElement | null>, onOpen?: FocusHandler, onClose?: FocusHandler) {
    const handlers = React.useRef({ onOpen, onClose });
    React.useEffect(() => { handlers.current = { onOpen, onClose }; });
    React.useEffect(() => {
        const panel = element.current;
        if (!shown || !panel) return;
        const active = document.activeElement;
        const opener = active instanceof HTMLElement && active !== document.body ? active : null;
        const opening = new Event('sidepanel.open', { cancelable: true });
        handlers.current.onOpen?.(opening);
        // Something in it may have taken the focus by itself (`autoFocus`): that is where the reader wants to be.
        if (!opening.defaultPrevented && !panel.contains(document.activeElement)) panel.focus({ preventScroll: true });
        return () => {
            const now = document.activeElement;
            const wasHere = !now || now === document.body || panel.contains(now);
            const closing = new Event('sidepanel.close', { cancelable: true });
            handlers.current.onClose?.(closing);
            if (!closing.defaultPrevented && wasHere && opener?.isConnected) opener.focus({ preventScroll: true });
        };
    }, [shown, element]);
}

/** A swipe toward the panel's own edge closes it. Not one that begins in something that scrolls sideways itself, nor one that selects text or scrolls down. */
function useSwipeAway(side: 'right' | 'left', close: () => void) {
    const from = React.useRef<{ x: number; y: number } | null>(null);
    return {
        onTouchStart: (event: React.TouchEvent) => {
            const touch = event.touches[0];
            let node = event.target as HTMLElement | null;
            while (node && node !== event.currentTarget && node.scrollWidth <= node.clientWidth) node = node.parentElement;
            from.current = touch && event.touches.length === 1 && node === event.currentTarget ? { x: touch.clientX, y: touch.clientY } : null;
        },
        onTouchEnd: (event: React.TouchEvent) => {
            const start = from.current;
            from.current = null;
            const touch = event.changedTouches[0];
            if (!start || !touch || window.getSelection()?.toString()) return;
            const away = (touch.clientX - start.x) * (side === 'right' ? 1 : -1);
            if (away > 80 && away > 2 * Math.abs(touch.clientY - start.y)) close();
        },
        onTouchCancel: () => { from.current = null; },
    };
}

// ─── Content ──────────────────────────────────────────────────────────────────

export interface SidePanelContentProps extends React.HTMLAttributes<HTMLDivElement> {
    /** CSS width (any valid value: ``'440px'``, ``'32rem'``, ``'min(440px, 90vw)'``).
     *  Default ``'440px'``. Override via ``className`` with ``w-*`` if you
     *  prefer Tailwind. */
    width?: string;
    /** Before the focus goes into the panel. ``event.preventDefault()`` leaves it where it is. */
    onOpenAutoFocus?: FocusHandler;
    /** Before the focus goes back to what opened the panel. ``event.preventDefault()`` when the host puts it somewhere itself. */
    onCloseAutoFocus?: FocusHandler;
}

const SidePanelContent = React.forwardRef<HTMLDivElement, SidePanelContentProps>((props, ref) => {
    const { open, contentRef } = useSidePanel('SidePanelContent');
    const stays = useStays(open, contentRef);
    // On opening it is drawn one render later than `open`, on closing it stays until the slide has ended.
    return stays && typeof document !== 'undefined' ? createPortal(<SidePanelSurface ref={ref} {...props} />, document.body) : null;
});
SidePanelContent.displayName = 'SidePanelContent';

const SidePanelSurface = React.forwardRef<HTMLDivElement, SidePanelContentProps>((
    { className, children, width = '440px', style, onOpenAutoFocus, onCloseAutoFocus, onTouchStart, onTouchEnd, onTouchCancel, ...props }, ref,
) => {
    const { open, onOpenChange, side, contentRef, backdrop, titleId, titled } = useSidePanel('SidePanelContent');
    // Both refs always compose: the caller's, and the panel's own, which the
    // outside-click listener measures against.
    const composedRef = useComposedRefs(ref, contentRef);
    usePanelFocus(open, contentRef, onOpenAutoFocus, onCloseAutoFocus);
    const swipe = useSwipeAway(side, () => onOpenChange(false));
    const state = open ? 'open' : 'closed';

    return (
        <>
            {backdrop ? <div aria-hidden="true" data-slot="side-panel-backdrop" data-state={state} className="fixed inset-0 z-499 bg-overlay animate-in fade-in-0 data-[state=closed]:hidden" /> : null}
            <div
                ref={composedRef}
                role="dialog"
                aria-labelledby={titled && !props['aria-label'] ? titleId : undefined}
                data-slot="side-panel-content"
                data-state={state}
                tabIndex={-1}
                className={cn(
                    'fixed z-500 flex flex-col bg-background shadow-2xl shadow-black/20 outline-none',
                    'h-full max-w-[95vw]',
                    'duration-300 ease-out data-[state=open]:animate-in data-[state=closed]:animate-out motion-reduce:animate-none',
                    side === 'right'
                        ? 'inset-y-0 right-0 border-l data-[state=open]:slide-in-from-right data-[state=closed]:slide-out-to-right'
                        : 'inset-y-0 left-0 border-r data-[state=open]:slide-in-from-left data-[state=closed]:slide-out-to-left',
                    className,
                )}
                style={{
                    width,
                    // For callers that swap the width to reveal more; the slide itself is an animation.
                    transition: 'width 250ms cubic-bezier(0.32, 0.72, 0, 1)',
                    ...style,
                }}
                onTouchStart={(event) => { onTouchStart?.(event); swipe.onTouchStart(event); }}
                onTouchEnd={(event) => { onTouchEnd?.(event); swipe.onTouchEnd(event); }}
                onTouchCancel={(event) => { onTouchCancel?.(event); swipe.onTouchCancel(); }}
                {...props}
            >
                {children}
            </div>
        </>
    );
});
SidePanelSurface.displayName = 'SidePanelSurface';

// ─── Header / Title / Description ─────────────────────────────────────────────

const SidePanelHeader = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
    ({ className, ...props }, ref) => (
        <div
            ref={ref}
            className={cn(
                'shrink-0 flex items-center gap-3 px-4 h-12 border-b bg-muted/20',
                className,
            )}
            {...props}
        />
    ),
);
SidePanelHeader.displayName = 'SidePanelHeader';

const SidePanelTitle = React.forwardRef<HTMLHeadingElement, React.HTMLAttributes<HTMLHeadingElement>>(({ className, ...props }, ref) => {
    const { titleId, setTitled } = useSidePanel('SidePanelTitle');
    React.useEffect(() => {
        setTitled(true);
        return () => setTitled(false);
    }, [setTitled]);
    return (
        <h2
            ref={ref}
            className={cn(
                'text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/60',
                className,
            )}
            {...props}
            id={titleId} // the panel is named by it
        />
    );
});
SidePanelTitle.displayName = 'SidePanelTitle';

const SidePanelDescription = React.forwardRef<HTMLParagraphElement, React.HTMLAttributes<HTMLParagraphElement>>(({ className, ...props }, ref) => (
    <p
        ref={ref}
        className={cn('text-xs text-muted-foreground', className)}
        {...props}
    />
));
SidePanelDescription.displayName = 'SidePanelDescription';

// ─── Body / Footer ────────────────────────────────────────────────────────────

const SidePanelBody = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
    ({ className, ...props }, ref) => (
        <div
            ref={ref}
            className={cn('flex-1 min-h-0 overflow-y-auto', className)}
            {...props}
        />
    ),
);
SidePanelBody.displayName = 'SidePanelBody';

const SidePanelFooter = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
    ({ className, ...props }, ref) => (
        <div
            ref={ref}
            className={cn('shrink-0 border-t px-4 py-3 bg-background/95', className)}
            {...props}
        />
    ),
);
SidePanelFooter.displayName = 'SidePanelFooter';

// ─── Close ────────────────────────────────────────────────────────────────────

export interface SidePanelCloseProps
    extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'children'> {
    /** Accessible label. Default ``"Close panel"``. */
    label?: string;
    /** Replace the default ``X`` icon with custom content. */
    children?: React.ReactNode;
}

const SidePanelClose = React.forwardRef<HTMLButtonElement, SidePanelCloseProps>(
    ({ className, label = 'Close panel', children, onClick, ...props }, ref) => {
        const { onOpenChange } = useSidePanel('SidePanelClose');
        return (
            <button
                ref={ref}
                type="button"
                aria-label={label}
                title={`${label} (Esc)`}
                className={cn(
                    'shrink-0 h-7 w-7 inline-flex items-center justify-center rounded-[var(--radius-sm)]',
                    'text-muted-foreground hover:text-foreground hover:bg-muted transition-colors',
                    className,
                )}
                {...props}
                onClick={(event) => {
                    onClick?.(event);
                    if (!event.defaultPrevented) onOpenChange(false);
                }}
            >
                {children ?? <X className="h-4 w-4" />}
            </button>
        );
    },
);
SidePanelClose.displayName = 'SidePanelClose';

// Attach subcomponents to the root for ergonomic dot-access.
SidePanel.Content = SidePanelContent;
SidePanel.Header = SidePanelHeader;
SidePanel.Title = SidePanelTitle;
SidePanel.Description = SidePanelDescription;
SidePanel.Body = SidePanelBody;
SidePanel.Footer = SidePanelFooter;
SidePanel.Close = SidePanelClose;

export {
    SidePanel,
    SidePanelContent,
    SidePanelHeader,
    SidePanelTitle,
    SidePanelDescription,
    SidePanelBody,
    SidePanelFooter,
    SidePanelClose,
};
