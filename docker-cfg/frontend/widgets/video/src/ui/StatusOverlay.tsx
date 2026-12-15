import type { PlayerLabels } from '../labels';
/** What the player shows about its own state: `playing` is nothing, the rest a centred line. */
export type PlayerState = 'loading' | 'busy' | 'playing' | 'error';
import { useStageMessage } from '../stage/StageProvider';

/**
 * What the player says about its own state is one message on the stage (`stage/`), drawn by the one centred layer: a ring and the line while
 * something is being prepared, the line and one pill button when pressing it makes sense. This component only declares it (and renders
 * nothing itself), so it can never sit at its own height or on top of another surface. The skin's `ErrorDialog` is not used: the controller
 * recovers from most fatal errors by itself, and a dialog per fatal event would flash in the middle of a failover.
 */
export function StatusOverlay({ state, labels, onRetry }: { state: PlayerState; labels: PlayerLabels; onRetry?: () => void }) {
  useStageMessage(
    state === 'playing'
      ? null
      : state === 'loading'
        ? { id: 'status', tone: 'busy', text: labels.loading, spinner: true }
        : state === 'busy'
          ? { id: 'status', tone: 'busy', text: labels.busy, spinner: true }
          : { id: 'status', tone: 'error', text: labels.error, ...(onRetry ? { action: { label: labels.retry, onClick: onRetry } } : {}) },
  );
  return null;
}

/** Nothing went wrong, there is just nothing to play yet: the same centred line with its one button. */
export function NoticeOverlay({ label, retry, onRetry }: { label: string; retry: string; onRetry?: () => void }) {
  useStageMessage({ id: 'status', tone: 'error', text: label, ...(onRetry ? { action: { label: retry, onClick: onRetry } } : {}) });
  return null;
}

