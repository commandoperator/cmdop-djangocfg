import { recoverProgress, recoverShown, type RecoverInfo } from '../../core/recover';
import { useStageMessage } from '../../stage/StageProvider';

/**
 * The reconnect while the player takes the film back after a long pause or a break (plan `player-resume-after-pause`): a ring that fills and
 * "Reconnecting…" (no count of tries: the viewer does not need the mechanics). One message on the stage, so it is centred and never under another
 * surface. Nothing for a silent check (the viewer waits for nothing).
 */
export function RecoverOverlay({ info, label }: { info: RecoverInfo; label: string; /** No longer drawn: the viewer is not told how many tries. */ tryLabel?: string }) {
  useStageMessage(recoverShown(info) ? { id: 'recover', tone: 'recover', text: label, progress: recoverProgress(info) } : null);
  return null;
}
