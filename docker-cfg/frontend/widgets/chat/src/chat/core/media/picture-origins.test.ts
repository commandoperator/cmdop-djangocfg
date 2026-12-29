import { describe, expect, it } from "vitest";

import { isPictureAllowed } from "./picture-origins";

describe("which pictures are fetched by themselves", () => {
  it("ours, and what is in the page already", () => {
    for (const src of ["/media/a.png", "media/a.png", "blob:https://x.example/1", "data:image/png;base64,AA"]) expect(isPictureAllowed(src), src).toBe(true);
  });

  it("no other site, however it is written", () => {
    for (const src of ["https://evil.example/a.png", "http://evil.example/a", "//evil.example/a", "/\\evil.example/a", "\\\\evil.example/a", "/\t/evil.example/a", " https://evil.example/a", "https:/\\evil.example/a", "HTTPS://EVIL.example/a"]) {
      expect(isPictureAllowed(src), JSON.stringify(src)).toBe(false);
    }
    for (const src of ["javascript:alert(1)", "data:text/html,x", "ftp://evil.example/a", "file:///etc/passwd"]) expect(isPictureAllowed(src, "any"), src).toBe(false);
  });

  it("an origin that the host names, and only that one", () => {
    const origins = ["https://cdn.example.com/"];
    expect(isPictureAllowed("https://cdn.example.com/a.png?w=2", origins)).toBe(true);
    for (const src of ["http://cdn.example.com/a.png", "https://cdn.example.com.evil.example/a.png", "https://cdn.example.com@evil.example/a.png", "https://example.com/a.png"]) expect(isPictureAllowed(src, origins), src).toBe(false);
    expect(isPictureAllowed("https://evil.example/a.png", ["*", "", "https://"])).toBe(false);
  });
});
