import { CFG_KEYS, cfgStorage } from '../../runtime/keys';
import type { OAuthProviderId } from './oauthErrors';

const KEY = CFG_KEYS.oauthOffer.key;
/** Long enough to fetch a code from a mailbox. */
const LASTS_MS = 30 * 60 * 1000;

/**
 * A person pressed a provider, and their account does not have it yet (`link_not_allowed`). After they have signed in another way, this tab may
 * offer to connect it. The word is no proof of anything: connecting is a press of the signed-in person and runs the way from inside.
 */
export const rememberOAuthOffer = (provider: OAuthProviderId, now = Date.now()): void => {
  cfgStorage.write(KEY, `${provider} ${now + LASTS_MS}`);
};

export const forgetOAuthOffer = (): void => {
  cfgStorage.remove(KEY);
};

/** The provider to offer, as text: the caller knows which ones it can run. */
export const readOAuthOffer = (now = Date.now()): string | null => {
  const [provider, until] = (cfgStorage.read(KEY) ?? '').split(' ');
  if (!provider) return null;
  if (Number(until) > now) return provider;
  forgetOAuthOffer();
  return null;
};
