import type { OAuthTokenResponse } from "../../_api/models";
import { auth } from "../../runtime/auth";
import { authTrace } from "../trace";
import { secondFactorSession } from "./useTwoFactorChallenge";

/** A second-factor challenge never admits a session, even for a malformed mixed response. */
export function admitOAuthResponse(response: OAuthTokenResponse): string | null {
  if (response.requires_2fa || response.requires_2fa_setup) {
    const session = secondFactorSession(response);
    if (!session) throw new Error("Missing second-factor challenge");
    return session;
  }
  if (!response.access || !response.refresh)
    throw new Error("Invalid response from OAuth callback");
  authTrace("oauth.session");
  auth.setSession({ access: response.access, refresh: response.refresh }, { newSession: true });
  return null;
}
