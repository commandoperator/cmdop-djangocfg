import type { OAuthTokenResponse } from "../../_api/models";
import { auth } from "../../runtime/auth";
import { authTrace } from "../trace";

/** A second-factor challenge never admits a session, even for a malformed mixed response. */
export function admitOAuthResponse(response: OAuthTokenResponse): string | null {
  if (response.requires_2fa) {
    if (!response.session_id) throw new Error("Missing second-factor challenge");
    return response.session_id;
  }
  if (!response.access || !response.refresh)
    throw new Error("Invalid response from OAuth callback");
  authTrace("oauth.session");
  auth.setSession({ access: response.access, refresh: response.refresh }, { newSession: true });
  return null;
}
