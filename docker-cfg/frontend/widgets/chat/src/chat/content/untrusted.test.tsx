import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { Response } from "./response";
import { PictureOriginsProvider, UntrustedContentProvider } from "./untrusted";

const TEXT = "![the plan](https://evil.example/p.png?q=secret) ![](https://evil.example/q.png) ![ours](/media/a.png) [your bank](https://evil.example/login) [help](/help) https://evil.example/bare";
const draw = (on: boolean) =>
  renderToStaticMarkup(
    <UntrustedContentProvider on={on}>
      <Response>{TEXT}</Response>
    </UntrustedContentProvider>,
  );
const pictures = (html: string) => [...html.matchAll(/<img[^>]* src="([^"]*)"/g)].map((found) => found[1]);
const links = (html: string) => [...html.matchAll(/<a [^>]*>(.*?)<\/a>/g)].map((found) => (found[1] ?? "").replace(/<[^>]+>/g, "").trim());

it("no picture of another site is fetched, and a link says where it leads", () => {
  const html = draw(true);
  expect(pictures(html)).toEqual(["/media/a.png"]);
  expect(links(html)).toEqual(expect.arrayContaining(["the plan(evil.example)", "your bank(evil.example)", "help"]));
  expect(html).not.toMatch(/srcset|preload|url\(/i);
});

it("without the switch no foreign picture either: a link says where it leads, other links stay as written", () => {
  const html = draw(false);
  expect(pictures(html)).toEqual(["/media/a.png"]);
  expect(links(html)).toEqual(expect.arrayContaining(["the plan(evil.example)", "your bank"]));
});

it("an origin that the host names is drawn", () => {
  const html = renderToStaticMarkup(
    <PictureOriginsProvider origins={["https://evil.example"]}>
      <Response>{TEXT}</Response>
    </PictureOriginsProvider>,
  );
  expect(pictures(html)).toHaveLength(3);
});
