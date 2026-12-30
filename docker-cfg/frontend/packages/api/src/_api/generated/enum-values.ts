import type { DeviceStatusEnum } from "./models/deviceStatusEnum.zod";
import type { MarketingConsentDefaultEnum } from "./models/marketingConsentDefaultEnum.zod";
import type { OAuthErrorCodeEnum } from "./models/oAuthErrorCodeEnum.zod";
import type { OAuthProviderEnum } from "./models/oAuthProviderEnum.zod";
import type { WebmailLinkProviderEnum } from "./models/webmailLinkProviderEnum.zod";

// The values of each enum, for a list of choices. `XEnum.enum` and `XEnum.options` say the same and bring zod to the page.
export const DeviceStatusEnumValues = [
  "pending",
  "active",
  "disabled",
] as const satisfies readonly DeviceStatusEnum[];
export const MarketingConsentDefaultEnumValues = [
  "checked",
  "unchecked",
] as const satisfies readonly MarketingConsentDefaultEnum[];
export const OAuthErrorCodeEnumValues = [
  "oauth_disabled",
  "github_oauth_disabled",
  "origin_not_allowed",
  "missing_redirect_uri",
  "invalid_state",
  "oauth_exchange_failed",
  "invalid_id_token",
  "email_missing",
  "email_not_verified",
  "hosted_domain_not_allowed",
  "account_inactive",
  "link_not_allowed",
  "registration_closed",
  "rate_limited",
  "provider_unavailable",
  "server_error",
  "not_found",
  "second_factor_required",
  "already_linked",
] as const satisfies readonly OAuthErrorCodeEnum[];
export const OAuthProviderEnumValues = [
  "github",
  "google",
] as const satisfies readonly OAuthProviderEnum[];
export const WebmailLinkProviderEnumValues = [
  "gmail",
  "outlook",
  "yahoo",
  "icloud",
  "proton",
  "zoho",
  "aol",
  "fastmail",
  "gmx",
  "mailcom",
  "mail_ru",
  "yandex",
  "rambler",
  "qq",
  "netease",
  "sina",
  "aliyun",
  "naver",
  "daum",
  "web_de",
  "tonline",
  "seznam",
  "wp_pl",
  "o2_pl",
  "interia",
  "libero",
  "virgilio",
  "orange",
  "laposte",
  "free_fr",
  "sfr",
] as const satisfies readonly WebmailLinkProviderEnum[];
