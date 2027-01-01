import { afterEach, describe, expect, it, vi } from 'vitest';
import { dialogStore, showDialog } from './store';

afterEach(() => dialogStore.setState({ current: null, queue: [] }));

describe('dialog queue', () => {
  it('ignores a second close from the previous question', async () => {
    const first = showDialog('confirm', 'First');
    const second = showDialog('confirm', 'Second');
    const third = showDialog('prompt', 'Third');
    const { current, queue, resolve } = dialogStore.getState();
    const [next, last] = queue;
    resolve(true, current!.id);
    resolve(false, current!.id);
    expect(dialogStore.getState().current).toBe(next);
    expect(dialogStore.getState().queue).toEqual([last]);
    resolve(false, next!.id);
    resolve(true, current!.id);
    expect(dialogStore.getState().current).toBe(last);
    resolve('answer', last!.id);
    await expect(Promise.all([first, second, third])).resolves.toEqual([true, false, 'answer']);
    expect(dialogStore.getState().current).toBeNull();
  });

  it('keeps the one-argument store API for an explicit answer to the current request', () => {
    const resolve = vi.fn();
    const store = dialogStore.getState();
    store.enqueue({ id: 'test', type: 'confirm', options: { message: 'Continue?' }, resolve });
    store.resolve(false, 'expired');
    expect(resolve).not.toHaveBeenCalled();
    store.resolve(true);
    expect(resolve).toHaveBeenCalledExactlyOnceWith(true);
  });
});
