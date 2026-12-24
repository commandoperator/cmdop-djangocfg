import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { ChatAnchor } from "./anchor";
import { SitePagesProvider } from "./site-pages";

const draw = (href: string, pages?: string[]) =>
  renderToStaticMarkup(
    <SitePagesProvider pages={pages}>
      <ChatAnchor href={href}>the page</ChatAnchor>
    </SitePagesProvider>,
  );

it("a path the site does not have is its label, not a link into a 404", () => {
  expect(draw("/en/prices", ["/pricing"])).toBe("<span>the page</span>");
  expect(draw("/en/pricing", ["/pricing"])).toContain('href="/en/pricing"');
});

it("another site stays a link, and without a list every path does", () => {
  expect(draw("https://example.com/x", ["/pricing"])).toContain("href=");
  expect(draw("/en/prices")).toContain("href=");
});
