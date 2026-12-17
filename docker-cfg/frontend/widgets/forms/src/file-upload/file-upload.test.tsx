import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import {
  FileUpload,
  FileUploadClear,
  FileUploadDropzone,
  FileUploadItem,
  FileUploadItemMetadata,
  FileUploadList,
  FileUploadTrigger,
} from './FileUpload';

// Server render (complex-widgets-safety, step 1): the uploader renders on the server with its defaults and with a
// starting list, and touches no browser API at import or in render.
describe('FileUpload on the server', () => {
  it('renders with required props only', () => {
    const html = renderToString(
      <FileUpload>
        <FileUploadDropzone>Drop files</FileUploadDropzone>
        <FileUploadTrigger>Browse</FileUploadTrigger>
        <FileUploadList />
        <FileUploadClear>Clear</FileUploadClear>
      </FileUpload>,
    );
    expect(html).toContain('data-slot="file-upload-dropzone"');
    expect(html).toContain('type="file"');
  });

  it('renders a controlled list and bad limits without throwing', () => {
    const file = new File(['x'], 'a.txt', { type: 'text/plain' });
    const html = renderToString(
      <FileUpload value={[file]} maxFiles={0} maxSize={-1} accept="">
        <FileUploadList forceMount>
          <FileUploadItem value={file}>
            <FileUploadItemMetadata />
          </FileUploadItem>
        </FileUploadList>
      </FileUpload>,
    );
    expect(html).toContain('a.txt');
  });
});
