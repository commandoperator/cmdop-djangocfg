import type { MDXComponents } from 'nextra/mdx-components';
import type React from 'react';
import { useMDXComponents as getDocsMDXComponents } from 'nextra-theme-docs';
import { Callout, Tabs } from 'nextra/components';

import { TLDR } from '@components/ui/mdx/TLDR';
import { FaqJsonLd } from '@components/seo/json-ld';
import { DocCard, DocCards } from '@components/mdx/DocCards';
import { Contacts } from '@components/mdx/Contacts';

const docsComponents = getDocsMDXComponents();

/** Code is no text: a reader's browser that translates the page leaves it as it is. */
function Code(props: React.ComponentProps<'code'>) {
  const Shown = docsComponents.code as React.ElementType;
  return <Shown translate="no" {...props} />;
}

// Vercel-style cards: title-first, description below. Allow <Cards.Card> too.
const Cards = Object.assign(DocCards, { Card: DocCard });

export function useMDXComponents(components?: MDXComponents): MDXComponents {
  return {
    ...docsComponents,
    code: Code,
    Tabs,
    Callout,
    Cards,
    Card: DocCard,
    CardGrid: DocCards,
    TLDR,
    Contacts,
    FaqJsonLd,
    ...components,
  };
}
