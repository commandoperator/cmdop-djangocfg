import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { X } from 'lucide-react';
import {
  FileUpload,
  FileUploadDropzone,
  FileUploadList,
  FileUploadItem,
  FileUploadItemPreview,
  FileUploadItemMetadata,
  FileUploadItemProgress,
  FileUploadItemDelete,
  FileUploadClear,
} from '.';
import type { FileUploadProps } from '.';

const meta = {
  title: 'Widgets/Forms/FileUpload',
  component: FileUpload,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'A file upload component with drag-and-drop, preview, progress, and validation.',
      },
    },
  },
} satisfies Meta<typeof FileUpload>;

export default meta;
type Story = StoryObj<typeof meta>;

function FileUploadHost(props: {
  multiple?: boolean;
  maxFiles?: number;
  accept?: string;
  maxSize?: number;
}) {
  const [files, setFiles] = useState<File[]>([]);
  return (
    <div className="w-96 space-y-4">
      <FileUpload
        value={files}
        onValueChange={setFiles}
        multiple={props.multiple}
        maxFiles={props.maxFiles}
        accept={props.accept}
        maxSize={props.maxSize}
      >
        <FileUploadDropzone className="h-40">
          <div className="flex flex-col items-center gap-2 text-sm text-muted-foreground">
            <span>Drag & drop files here</span>
            <span>or click to browse</span>
          </div>
        </FileUploadDropzone>
        <FileUploadList>
          {files.map((file) => (
            <FileUploadItem key={file.name} value={file}>
              <FileUploadItemPreview />
              <FileUploadItemMetadata />
              <FileUploadItemProgress />
              <FileUploadItemDelete>
                <X className="h-4 w-4" />
              </FileUploadItemDelete>
            </FileUploadItem>
          ))}
        </FileUploadList>
        {files.length > 0 && (
          <FileUploadClear className="text-sm text-destructive hover:underline">
            Clear all
          </FileUploadClear>
        )}
      </FileUpload>
    </div>
  );
}

export const Default: Story = {
  render: () => <FileUploadHost multiple />,
};

export const SingleFile: Story = {
  render: () => <FileUploadHost />,
};

export const ImagesOnly: Story = {
  render: () => <FileUploadHost multiple accept="image/*" maxSize={5 * 1024 * 1024} />,
};

export const MaxThreeFiles: Story = {
  render: () => <FileUploadHost multiple maxFiles={3} />,
};

// ─── Safety (widgets/@dev/completed/complex-widgets-safety, step 1) ─────────────

const fileOf = (name: string, type = 'text/plain', size = 4) =>
  new File(['x'.repeat(size)], name, { type });

function fileInput(canvasElement: HTMLElement): HTMLInputElement {
  return canvasElement.querySelector('input[type="file"]') as HTMLInputElement;
}

function ReRenderButton({ tick, onTick }: { tick: number; onTick: () => void }) {
  return (
    <button type="button" onClick={onTick}>
      Re-render parent {tick}
    </button>
  );
}

const valueChanges: File[][] = [];

/**
 * Controlled: one pick reports the new list once (it reported it twice), the list shows it, a re-render with the
 * same files keeps them, and removing one reports the shorter list.
 */
export const ControlledSafety: Story = {
  tags: ['contract'],
  parameters: { a11y: { test: 'error' } },
  render: () => {
    function Parent() {
      const [tick, setTick] = useState(0);
      const [files, setFiles] = useState<File[]>([]);
      return (
        <div className="w-96 space-y-2">
          <ReRenderButton tick={tick} onTick={() => setTick((t) => t + 1)} />
          <FileUpload
            multiple
            value={files}
            onValueChange={(next) => {
              valueChanges.push(next);
              setFiles(next);
            }}
          >
            <FileUploadDropzone className="h-24">Drop files</FileUploadDropzone>
            <FileUploadList>
              {files.map((file) => (
                <FileUploadItem key={file.name} value={file}>
                  <FileUploadItemMetadata />
                  <FileUploadItemDelete aria-label={`Remove ${file.name}`}>
                    <X className="h-4 w-4" />
                  </FileUploadItemDelete>
                </FileUploadItem>
              ))}
            </FileUploadList>
          </FileUpload>
        </div>
      );
    }
    return <Parent />;
  },
  play: async ({ canvasElement }) => {
    valueChanges.length = 0;
    const canvas = within(canvasElement);
    await userEvent.upload(fileInput(canvasElement), [fileOf('a.txt'), fileOf('b.txt')]);
    await waitFor(() => expect(canvas.getAllByRole('listitem')).toHaveLength(2));
    await expect(valueChanges).toHaveLength(1);
    await expect(valueChanges[0]!.map((f) => f.name)).toEqual(['a.txt', 'b.txt']);

    for (let i = 0; i < 3; i++) await userEvent.click(canvas.getByRole('button', { name: /Re-render parent/ }));
    await expect(canvas.getAllByRole('listitem')).toHaveLength(2);
    await expect(valueChanges).toHaveLength(1);

    await userEvent.click(canvas.getByRole('button', { name: 'Remove a.txt' }));
    await waitFor(() => expect(canvas.getAllByRole('listitem')).toHaveLength(1));
    await expect(valueChanges.at(-1)!.map((f) => f.name)).toEqual(['b.txt']);
  },
};

const seeded = [fileOf('seed.txt')];

/**
 * Uncontrolled: `defaultValue` is the starting list only. After the visitor clears it, a parent re-render that
 * passes the default again (an inline array is a new one each time) must not bring the files back.
 */
export const DefaultValueSafety: Story = {
  tags: ['contract'],
  parameters: { a11y: { test: 'error' } },
  render: () => {
    function Parent() {
      const [tick, setTick] = useState(0);
      return (
        <div className="w-96 space-y-2">
          <ReRenderButton tick={tick} onTick={() => setTick((t) => t + 1)} />
          <FileUpload defaultValue={[...seeded]}>
            <FileUploadDropzone className="h-24">Drop files</FileUploadDropzone>
            <FileUploadList>
              <FileUploadItem value={seeded[0]!}>
                <FileUploadItemMetadata />
              </FileUploadItem>
            </FileUploadList>
            <FileUploadClear>Clear all</FileUploadClear>
          </FileUpload>
        </div>
      );
    }
    return <Parent />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole('list')).toBeInTheDocument());
    await userEvent.click(canvas.getByRole('button', { name: 'Clear all' }));
    await waitFor(() => expect(canvas.queryByRole('list')).not.toBeInTheDocument());
    for (let i = 0; i < 3; i++) await userEvent.click(canvas.getByRole('button', { name: /Re-render parent/ }));
    await expect(canvas.queryByRole('list')).not.toBeInTheDocument();
  },
};

/**
 * Rejections: a wrong type, a file over the size limit and one past `maxFiles` are each reported once with a
 * reason, and the zone is marked invalid for a moment. The limit counts valid files only: the wrong-type file must
 * not take the one slot (it did, so the good `extra.png` was refused as over the limit while `ok.png` was too).
 */
export const RejectionSafety: Story = {
  tags: ['contract'],
  parameters: { a11y: { test: 'error' } },
  render: () => {
    function Host() {
      const [rejected, setRejected] = useState<string[]>([]);
      return (
        <div className="w-96 space-y-2">
          <FileUpload
            multiple
            accept="image/*"
            maxSize={100}
            maxFiles={1}
            onFileReject={(file, message) => setRejected((r) => [...r, `${file.name}: ${message}`])}
          >
            <FileUploadDropzone className="h-24">Drop images</FileUploadDropzone>
          </FileUpload>
          <ul aria-label="Rejected">
            {rejected.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      );
    }
    return <Host />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = fileInput(canvasElement);
    // The input's own accept filter would drop the wrong type before the component sees it.
    await userEvent.upload(
      input,
      [fileOf('ok.png', 'image/png'), fileOf('doc.txt'), fileOf('big.png', 'image/png', 500), fileOf('extra.png', 'image/png')],
      { applyAccept: false },
    );
    const rejected = within(canvas.getByRole('list', { name: 'Rejected' }));
    await waitFor(() => expect(rejected.getAllByRole('listitem')).toHaveLength(3));
    await expect(rejected.getByText('doc.txt: File type not accepted')).toBeInTheDocument();
    await expect(rejected.getByText('big.png: File too large')).toBeInTheDocument();
    await expect(rejected.getByText('extra.png: Maximum 1 files allowed')).toBeInTheDocument();
    const zone = canvasElement.querySelector('[data-slot="file-upload-dropzone"]')!;
    await expect(zone).toHaveAttribute('data-invalid');
    await waitFor(() => expect(zone).not.toHaveAttribute('data-invalid'), { timeout: 3000 });
  },
};

const refused = fn();

/** Text pasted in the zone goes where it was pasted; a file is taken. Why a file was not taken comes as a word that a project can translate. */
export const PasteAndReasons: Story = {
  tags: ['contract'],
  render: () => (
    <FileUpload multiple accept="image/*" maxSize={100} maxFiles={1} onFileValidate={(file) => (file.name === 'odd.png' ? 'Odd' : null)} onFileReject={(file, message, reason) => refused(file.name, message, reason)}>
      <FileUploadDropzone className="h-24">
        <input aria-label="Reply" />
      </FileUploadDropzone>
    </FileUpload>
  ),
  play: async ({ canvasElement }) => {
    refused.mockClear();
    const field = within(canvasElement).getByRole('textbox', { name: 'Reply' });
    const text = new DataTransfer();
    text.setData('text/plain', 'Dear Ana');
    // A real event (Testing Library's copy of a clipboard is empty); the answer is whether the browser may go on with its own paste.
    const paste = (clipboardData: DataTransfer) => field.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
    await expect(paste(text)).toBe(true);

    const files = new DataTransfer();
    for (const file of [fileOf('ok.png', 'image/png'), fileOf('odd.png', 'image/png'), fileOf('doc.txt'), fileOf('big.png', 'image/png', 500), fileOf('extra.png', 'image/png')]) files.items.add(file);
    await expect(paste(files)).toBe(false);
    await waitFor(() => expect(refused.mock.calls.map(([name, , reason]) => [name, reason])).toEqual([['odd.png', 'custom'], ['doc.txt', 'type'], ['big.png', 'too_large'], ['extra.png', 'too_many']]));
  },
};

const uploadCalls: string[] = [];

/**
 * Unmount mid-work: a file picked right before the uploader goes away must not start an upload afterwards, and an
 * upload still running at unmount must not throw when it reports progress or success later.
 */
export const UnmountSafety: Story = {
  tags: ['contract'],
  parameters: { a11y: { test: 'error' } },
  render: () => {
    function Parent() {
      const [shown, setShown] = useState(true);
      const onUpload: NonNullable<FileUploadProps['onUpload']> = async (files, { onProgress, onSuccess }) => {
        uploadCalls.push(...files.map((f) => f.name));
        await new Promise((resolve) => setTimeout(resolve, 150));
        for (const file of files) {
          onProgress(file, 50);
          onSuccess(file);
        }
      };
      return (
        <div className="w-96 space-y-2">
          <button type="button" onClick={() => setShown(false)}>
            Remove uploader
          </button>
          {shown && (
            <FileUpload multiple onUpload={onUpload}>
              <FileUploadDropzone className="h-24">Drop files</FileUploadDropzone>
            </FileUpload>
          )}
        </div>
      );
    }
    return <Parent />;
  },
  play: async ({ canvasElement }) => {
    uploadCalls.length = 0;
    const canvas = within(canvasElement);
    // Upload one, let it start, then pick another and unmount in the same task, before the next frame.
    await userEvent.upload(fileInput(canvasElement), [fileOf('first.txt')]);
    await waitFor(() => expect(uploadCalls).toEqual(['first.txt']));
    const input = fileInput(canvasElement);
    const picked = new DataTransfer();
    picked.items.add(fileOf('late.txt'));
    input.files = picked.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    canvas.getByRole('button', { name: 'Remove uploader' }).click();
    await new Promise((resolve) => setTimeout(resolve, 400));
    await expect(uploadCalls).toEqual(['first.txt']);
  },
};

/** Keyboard: the zone is a tab stop, and Enter or Space opens the file dialog (the hidden input is clicked). */
export const KeyboardSafety: Story = {
  tags: ['contract'],
  parameters: { a11y: { test: 'error' } },
  render: () => (
    <div className="w-96">
      <FileUpload>
        <FileUploadDropzone className="h-24">Drop files</FileUploadDropzone>
      </FileUpload>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const input = fileInput(canvasElement);
    let opened = 0;
    input.addEventListener('click', (event) => {
      event.preventDefault();
      opened += 1;
    });
    await userEvent.tab();
    const zone = canvasElement.querySelector('[data-slot="file-upload-dropzone"]')!;
    await expect(zone).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    await expect(opened).toBe(2);
  },
};
