'use client';

import { Accessibility, Feedback, KeyboardSensor, PointerActivationConstraints, PointerSensor, type DragDropManagerInput } from '@dnd-kit/dom';

const INTERACTIVE = 'button, input, select, textarea, [contenteditable="true"], [role="button"], [role="menuitem"]';

const pointer = PointerSensor.configure({
  // A mouse drags after a few pixels, so a click stays a click. A finger holds first, so a swipe scrolls.
  activationConstraints: (event) =>
    event.pointerType === 'touch'
      ? [new PointerActivationConstraints.Delay({ value: 450, tolerance: 8 })]
      : [new PointerActivationConstraints.Distance({ value: 4 })],
  // A link may be dragged with what it stands in; a button or a field inside keeps its press.
  preventActivation: (event, source) => {
    const control = event.target instanceof Element ? event.target.closest(INTERACTIVE) : null;
    return control !== null && control !== source.element && (source.element?.contains(control) ?? false);
  },
});

/**
 * What every drag surface of the package gives to `<DragDropProvider>`.
 *
 * The library's keyboard sensor and its Accessibility plugin stay out: the plugin gives each element a button's role and a tab stop, which breaks a tree and nests
 * controls in a card. The keyboard has its own way in both: cut and paste in the tree, the "Move" menu on a board.
 *
 * `clone`: the element follows the pointer and a copy keeps its place. `none`: the element stays, the surface draws its own marks.
 */
export function dragOptions(feedback: 'clone' | 'none'): Pick<DragDropManagerInput, 'sensors' | 'plugins'> {
  return {
    sensors: (defaults) => [...defaults.filter((sensor) => sensor !== PointerSensor && sensor !== KeyboardSensor), pointer],
    plugins: (defaults) => [
      ...defaults.filter((plugin) => plugin !== Accessibility && plugin !== Feedback),
      Feedback.configure({ feedback, dropAnimation: null }),
    ],
  };
}
