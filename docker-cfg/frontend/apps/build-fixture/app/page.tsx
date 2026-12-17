import * as ogimage from '@djangocfg/widget-ogimage';

import { Gallery } from './gallery';

/** The gallery: every published package's main entry, imported the way a consumer imports it. */
export default function Page() {
  return <Gallery server={{ '@djangocfg/widget-ogimage': Object.keys(ogimage).length }} />;
}
