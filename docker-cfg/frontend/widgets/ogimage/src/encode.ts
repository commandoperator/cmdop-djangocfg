/**
 * PNG in, JPEG out: the step between satori and the crawler for cards that carry a photograph.
 *
 * `next/og` draws PNG only. A lossless 1200x630 photograph is around 1 MB, which costs disk where cards are cached and is
 * often over the 600 KB WhatsApp documents for a link preview. The same card as JPEG is a fifth of that or less.
 */

export type OgFormat = 'png' | 'jpeg';
export type OgContentType = 'image/png' | 'image/jpeg';

export const OG_CONTENT_TYPES = { png: 'image/png', jpeg: 'image/jpeg' } as const satisfies Record<OgFormat, OgContentType>;

/** Text and marks stay clean here at 1200x630; lower starts to show around small type. */
export const DEFAULT_JPEG_QUALITY = 80;

/** 1..100, whole; anything that is not a number is the default. */
export function jpegQuality(quality: number | undefined): number {
  if (quality === undefined || !Number.isFinite(quality)) return DEFAULT_JPEG_QUALITY;
  return Math.min(100, Math.max(1, Math.round(quality)));
}

let warned = false;

/**
 * Re-encodes a rendered card as JPEG, keeping its status and headers (caching) and correcting the content type.
 *
 * Never throws for the encoder: where `sharp` fails or cannot load (a platform without its binary) the PNG goes out under its own
 * type, because a heavy card is better than none, and the server log says so once.
 */
export async function toJpeg(png: Response, quality?: number): Promise<Response> {
  const bytes = Buffer.from(await png.arrayBuffer());
  const headers = new Headers(png.headers);
  headers.delete('content-length');
  let body: Buffer = bytes;
  try {
    const { default: sharp } = await import('sharp');
    // 4:4:4: the default halves the colour resolution, which smears the edges of coloured type (the accent eyebrow, the mark).
    body = await sharp(bytes).flatten({ background: '#000' }).jpeg({ quality: jpegQuality(quality), chromaSubsampling: '4:4:4', mozjpeg: true }).toBuffer();
    headers.set('content-type', OG_CONTENT_TYPES.jpeg);
  } catch (error) {
    headers.set('content-type', OG_CONTENT_TYPES.png);
    if (!warned) {
      warned = true;
      console.warn('[widget-ogimage] could not encode the card as JPEG, sending PNG instead.', error);
    }
  }
  return new Response(new Uint8Array(body), { status: png.status, statusText: png.statusText, headers });
}
