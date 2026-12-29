import { useEffect, useState, type ReactNode } from "react";

import { StoryAuth } from "./auth";

const CODE = { code: "ABCD-EFGH-JKLM", expires_in: 600 };

export interface StoryServerProps {
  /** The answer to a press. */
  code?: { status: number; body: unknown };
  /** The connected programs; `null`: the list fails. */
  rows?: readonly unknown[] | null;
  /** The browser refuses to copy. */
  blocked?: boolean;
  signedIn?: boolean;
  /** Ten minutes pass in a moment. */
  hurry?: boolean;
  children: ReactNode;
}

/** A session, the server's answers in the page itself, and a clipboard that always takes the text or never does. */
export function StoryServer({ code = { status: 200, body: CODE }, rows = [], blocked = false, signedIn = true, hurry = false, children }: StoryServerProps) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const real = window.fetch;
    const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    const writeText = async () => {
      if (blocked) throw new Error("denied");
    };
    window.fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith("/agent-setup/code")) return Response.json(code.body, { status: code.status });
      if (!url.includes("/cfg/mcp/connections/")) return real(input, init);
      if (init?.method === "DELETE") return new Response(null, { status: 204 });
      return rows ? Response.json({ connections: rows }) : new Response(null, { status: 503 });
    };
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    // The old way to copy would get past the refusal.
    if (blocked) Object.defineProperty(document, "execCommand", { configurable: true, value: () => false });
    const timeout = window.setTimeout;
    if (hurry) window.setTimeout = ((run: () => void, ms = 0) => timeout(run, ms > 60_000 ? 50 : ms)) as typeof window.setTimeout;
    setReady(true);
    return () => {
      window.fetch = real;
      window.setTimeout = timeout;
      if (clipboard) Object.defineProperty(navigator, "clipboard", clipboard);
      else Reflect.deleteProperty(navigator, "clipboard");
      Reflect.deleteProperty(document, "execCommand");
    };
  }, [code.status, code.body, rows, blocked, hurry]);
  return ready ? <StoryAuth session={signedIn ? "signedIn" : "signedOut"}>{children}</StoryAuth> : null;
}
