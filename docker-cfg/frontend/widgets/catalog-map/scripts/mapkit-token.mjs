#!/usr/bin/env node
/**
 * Sign a hand-issued MapKit JS token for one page origin, for a project without a django-cfg backend to sign them.
 *
 *   node mapkit-token.mjs --key ~/.secrets/apple/AuthKey_XXXXXXXXXX.p8 --key-id XXXXXXXXXX --team-id YYYYYYYYYY \
 *     --origin http://localhost:3000 [--days 365]
 *
 * Prints the token only. The key file is read here and goes nowhere else; run it yourself, on your own machine.
 * The token is public by design (it ships in the page) and works only on the origin it names; it expires after
 * `--days` (default 365): sign a new one before then. A project with django-cfg uses `tokenUrl` instead (README).
 */
import { createPrivateKey, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";

function option(name) {
  const at = process.argv.indexOf(`--${name}`);
  return at > 0 ? process.argv[at + 1] : undefined;
}

const keyPath = option("key")?.replace(/^~(?=\/)/, homedir());
const keyId = option("key-id");
const teamId = option("team-id");
const origin = option("origin");
const days = Number(option("days") ?? 365);
if (!keyPath || !keyId || !teamId || !origin || !(days > 0)) {
  console.error("usage: mapkit-token.mjs --key <file.p8> --key-id <ID> --team-id <ID> --origin <https://site> [--days 365]");
  process.exit(2);
}
// One exact origin: no wildcard, no "all origins". A token without an origin would work on any site.
let url;
try {
  url = new URL(origin);
} catch {
  url = null;
}
if (
  !url ||
  origin.includes("*") ||
  !["https:", "http:"].includes(url.protocol) ||
  url.origin !== origin.replace(/\/$/, "")
) {
  console.error(`--origin takes one exact origin such as https://example.com (no wildcard), not ${origin}`);
  process.exit(2);
}

const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const body = `${encode({ alg: "ES256", kid: keyId, typ: "JWT" })}.${encode({
  iss: teamId,
  iat: now,
  exp: now + Math.round(days * 86400),
  origin: url.origin,
})}`;
const key = createPrivateKey(readFileSync(keyPath));
const signature = sign("sha256", Buffer.from(body), { key, dsaEncoding: "ieee-p1363" }).toString("base64url");
process.stdout.write(`${body}.${signature}\n`);
