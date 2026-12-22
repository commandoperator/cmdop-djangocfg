import { PWA_CAPTURE_SCRIPT } from './store';

/** Keeps an install event that comes before React. Server-rendered into the HTML; React does not run it again. */
export function PwaInstallCapture() {
  return <script dangerouslySetInnerHTML={{ __html: PWA_CAPTURE_SCRIPT }} suppressHydrationWarning />;
}
