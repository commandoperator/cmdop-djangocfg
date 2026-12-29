import { useLayoutEffect, useRef, useState } from "react";

import type { StepPhrase } from "../../core/run/phrase";

/**
 * A host, always left to right. Where it is too long it loses its beginning: the end says whose site it is.
 * The dots of the cut are ours, by measure: the browser's own leave a gap as wide as the letter they replace.
 */
export function Host({ name }: { name: string }) {
  const room = useRef<HTMLSpanElement>(null);
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    const node = room.current;
    const text = node?.querySelector("bdi");
    if (!node || !text) return;
    const measure = (): void => setCut(text.getBoundingClientRect().width > node.getBoundingClientRect().width + 0.5);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(measure);
    watch.observe(node);
    return () => watch.disconnect();
  }, [name]);
  return (
    <span ref={room} className="chat-run-host" data-cut={cut || undefined}>
      <span className="chat-run-host-end">
        <bdi dir="ltr">{name}</bdi>
      </span>
    </span>
  );
}

/**
 * A step's sentence with its object set apart. `dir="auto"`: the words may be of another
 * direction than the page (English words on a right-to-left page), and must keep their order.
 */
export function Phrase({ phrase: { before, object, after, named, site } }: { phrase: StepPhrase }) {
  return (
    <span className="chat-run-phrase" dir="auto">
      {before === "" ? null : <span className={object === undefined ? "chat-run-cut" : undefined}>{before}</span>}
      {object === undefined ? null : site === true ? (
        <Host name={object} />
      ) : (
        <bdi className="chat-run-object chat-run-cut" data-named={named || undefined}>
          {object}
        </bdi>
      )}
      {after === "" ? null : <span>{after}</span>}
    </span>
  );
}
