/** A drag as the browser reports it: pointer events at real places, a frame between them for the library to follow. */
const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

type Spot = Element | { x: number; y: number };
/** The middle of an element, or `at` of its height. */
export const spot = (el: Element, at = 0.5) => {
  const { left, top, width, height } = el.getBoundingClientRect();
  return { x: left + width / 2, y: top + height * at };
};

export async function pick(el: Element, pointerType: 'mouse' | 'touch' = 'mouse') {
  let last = spot(el);
  const doc = el.ownerDocument;
  const fire = (target: EventTarget, type: string) =>
    target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 1, isPrimary: true, pointerType, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, clientX: last.x, clientY: last.y }));
  fire(el, 'pointerdown');
  await frame();
  return {
    async to(target: Spot) {
      const end = target instanceof Element ? spot(target) : target;
      const start = last;
      for (let i = 1; i <= 6; i += 1) {
        last = { x: start.x + ((end.x - start.x) * i) / 6, y: start.y + ((end.y - start.y) * i) / 6 };
        fire(doc, 'pointermove');
        await frame();
      }
      await frame();
    },
    async drop() {
      fire(doc, 'pointerup');
      await frame();
      await frame();
    },
    async cancel() {
      doc.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
      await frame();
      await frame();
    },
  };
}
