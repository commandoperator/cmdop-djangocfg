import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

const page = vi.hoisted(() => ({ language: "de-AT" }));
vi.mock("../page-language", () => ({ usePageLanguage: () => page.language }));

import { ActionsBlock } from "./actions-block";

const DATA = {
  links: [{ href: "/en/prices", label: "Prices", hrefs: { en: "/en/prices", de: "/de/prices" }, labels: { en: "Prices", de: "Preise" } }],
  note: "Next",
  notes: { en: "Next", de: "Weiter" },
};

it("a button speaks the language of the page and leads into it, else the first one sent", () => {
  const german = renderToStaticMarkup(<ActionsBlock data={DATA} />);
  expect(german).toContain("Preise");
  expect(german).toContain('href="/de/prices"');
  expect(german).toContain("Weiter");
  page.language = "ja";
  const other = renderToStaticMarkup(<ActionsBlock data={DATA} />);
  expect(other).toContain("Prices");
  expect(other).toContain('href="/en/prices"');
});
