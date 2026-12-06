import type { Metadata } from 'next';
import { settings } from '@core/settings';
import { generateStaticParamsFor, importPage } from 'nextra/pages';
import { useMDXComponents as getMDXComponents } from '@mdx-components';

export const generateStaticParams = generateStaticParamsFor('mdxPath');

export async function generateMetadata(props: {
  params: Promise<{ mdxPath?: string[] }>;
}) {
  const params = await props.params;
  const { metadata } = await importPage(params.mdxPath);
  const pathname = '/' + (params.mdxPath ?? []).map(encodeURIComponent).join('/');
  const canonical = new URL(pathname, settings.app.docsUrl).href;
  const pageMetadata: Metadata = metadata;
  return {
    ...pageMetadata,
    alternates: { ...pageMetadata.alternates, canonical },
    openGraph: {
      ...pageMetadata.openGraph,
      url: canonical,
      siteName: settings.app.brand,
      images: pageMetadata.openGraph?.images ?? settings.app.socialImage,
    },
  };
}

const Wrapper = getMDXComponents().wrapper!;

export default async function Page(props: {
  params: Promise<{ mdxPath?: string[] }>;
}) {
  const params = await props.params;
  const result = await importPage(params.mdxPath);
  const { default: MDXContent, toc, metadata, sourceCode } = result;
  return (
    <Wrapper toc={toc} metadata={metadata} sourceCode={sourceCode}>
      <MDXContent {...props} params={params} />
    </Wrapper>
  );
}
