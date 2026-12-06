import mermaid from 'mermaid';
import { afterEach, describe, expect, it } from 'vitest';

import { initializeMermaid } from './useMermaidRenderer';

const diagram = 'sequenceDiagram\nA->>B: hello';
const overrides = {
    securityLevel: 'loose',
    secure: [],
    htmlLabels: true,
    dompurifyConfig: { ADD_TAGS: ['example'] },
    themeCSS: '.sample { color: red; }',
};
const sources = [
    ['frontmatter', '---\nconfig: ' + JSON.stringify(overrides) + '\n---\n' + diagram],
    ['inline init', '%%{init: ' + JSON.stringify(overrides) + '}%%\n' + diagram],
] as const;

afterEach(() => mermaid.mermaidAPI.globalReset());

describe('Mermaid renderer trust policy', () => {
    it.each(sources)('rejects trust changes from %s while parsing ordinary source', async (_, source) => {
        initializeMermaid({});
        const baseline = mermaid.mermaidAPI.getConfig();
        const protectedKeys = [...(mermaid.mermaidAPI.defaultConfig.secure ?? []),
            'htmlLabels', 'dompurifyConfig', 'themeCSS'];
        expect(baseline.securityLevel).toBe('strict');
        expect(baseline.htmlLabels).toBe(false);
        expect(baseline.secure).toEqual(expect.arrayContaining(protectedKeys));
        const sanitizer = structuredClone(baseline.dompurifyConfig);
        const stylesheet = baseline.themeCSS;

        await mermaid.parse(source);
        const effective = mermaid.mermaidAPI.getConfig();
        expect(effective.securityLevel).toBe('strict');
        expect(effective.htmlLabels).toBe(false);
        expect(effective.secure).toEqual(expect.arrayContaining(protectedKeys));
        expect(effective.dompurifyConfig).toEqual(sanitizer);
        expect(effective.themeCSS).toBe(stylesheet);

        initializeMermaid({});
        expect((await mermaid.parse(diagram)).diagramType).toBe('sequence');
    });
});
