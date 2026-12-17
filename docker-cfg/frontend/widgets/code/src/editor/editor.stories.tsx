import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Editor, DiffEditor } from './lazy';

// ---------------------------------------------------------------------------
// Samples
// ---------------------------------------------------------------------------

const TS_SAMPLE = `import { useState, useCallback, useMemo } from 'react';

interface User {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'user' | 'viewer';
}

export function useUsers() {
  const [users, setUsers] = useState<User[]>([]);

  const addUser = useCallback((user: Omit<User, 'id'>) => {
    setUsers((prev) => [...prev, { ...user, id: crypto.randomUUID() }]);
  }, []);

  const admins = useMemo(
    () => users.filter((u) => u.role === 'admin'),
    [users],
  );

  return { users, admins, addUser };
}
`;

const JS_SAMPLE = `export function debounce(fn, ms = 200) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}
`;

const PY_SAMPLE = `from dataclasses import dataclass, field
from datetime import datetime
from typing import Iterable


@dataclass
class User:
    id: str
    name: str
    email: str
    role: str = "user"
    created_at: datetime = field(default_factory=datetime.utcnow)


def admins(users: Iterable[User]) -> list[User]:
    return [u for u in users if u.role == "admin"]
`;

const JSON_SAMPLE = `{
  "name": "@djangocfg/ui-tools",
  "version": "2.1.0",
  "dependencies": {
    "monaco-editor": "^0.55.1",
    "react": "^19.1.0"
  },
  "exports": {
    ".": "./src/index.ts",
    "./code-editor": "./src/tools/CodeEditor/index.ts"
  }
}
`;

const CSS_SAMPLE = `:root {
  --radius: 0.5rem;
  --shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1);
}

.editor-container {
  position: relative;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  overflow: hidden;
}

.editor-container:focus-within {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}
`;

const HTML_SAMPLE = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Hello</title>
  </head>
  <body>
    <main>
      <h1>Hello world</h1>
    </main>
  </body>
</html>
`;

const MARKDOWN_SAMPLE = `# CodeEditor

Monaco-based editor wrapped for React.

- Syntax highlighting
- Diff view
- Auto-height

\`\`\`ts
const x: number = 1;
\`\`\`
`;

const SQL_SAMPLE = `SELECT u.id, u.name, count(o.id) AS orders
FROM users AS u
LEFT JOIN orders AS o ON o.user_id = u.id
WHERE u.created_at > now() - interval '30 days'
GROUP BY u.id, u.name
ORDER BY orders DESC
LIMIT 50;
`;

const YAML_SAMPLE = `version: "3.9"
services:
  api:
    image: ghcr.io/djangocfg/api:latest
    ports:
      - "8000:8000"
    environment:
      DATABASE_URL: postgresql://demo:example@db:5432/app
  db:
    image: postgres:16
    volumes:
      - pgdata:/var/lib/postgresql/data
volumes:
  pgdata: {}
`;

const DOCKERFILE_SAMPLE = `FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN corepack enable && pnpm install --frozen-lockfile

FROM node:20-alpine AS runner
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
CMD ["pnpm", "start"]
`;

const SAMPLES: Record<string, string> = {
  typescript: TS_SAMPLE,
  javascript: JS_SAMPLE,
  python: PY_SAMPLE,
  json: JSON_SAMPLE,
  css: CSS_SAMPLE,
  html: HTML_SAMPLE,
  markdown: MARKDOWN_SAMPLE,
  sql: SQL_SAMPLE,
  yaml: YAML_SAMPLE,
  dockerfile: DOCKERFILE_SAMPLE,
};

// 200+ line sample for LargeFile preset.
const LARGE_SAMPLE = Array.from({ length: 220 }, (_, i) => {
  const n = i + 1;
  if (n % 20 === 0) return `// ── section ${n / 20} ──────────────────────────────`;
  if (n % 5 === 0) return `export const value${n} = computeValue(${n});`;
  return `const line${n} = ${n} * Math.PI; // line ${n}`;
}).join('\n');

const DIFF_ORIGINAL = `function greet(name: string) {
  console.log("Hello, " + name);
}

greet("World");
`;

const DIFF_MODIFIED = `function greet(name: string, greeting = "Hello") {
  console.log(\`\${greeting}, \${name}!\`);
}

function farewell(name: string) {
  console.log(\`Goodbye, \${name}!\`);
}

greet("World");
farewell("World");
`;

// ---------------------------------------------------------------------------
// Meta
// ---------------------------------------------------------------------------

/**
 * The playground flattens Monaco's nested `options` into top-level controls —
 * Storybook cannot drive a nested object with radios and number inputs. Those
 * knobs are therefore the props of a real harness component rather than a
 * story-only args type, so `satisfies Meta<typeof EditorPlayground>` checks them.
 */
interface EditorPlaygroundProps {
  language: keyof typeof SAMPLES;
  theme: 'vs-dark' | 'vs-light';
  readOnly: boolean;
  minimap: boolean;
  lineNumbers: 'on' | 'off' | 'relative' | 'interval';
  wordWrap: 'off' | 'on' | 'wordWrapColumn' | 'bounded';
  fontSize: number;
}

function EditorPlayground({
  language,
  theme,
  readOnly,
  minimap,
  lineNumbers,
  wordWrap,
  fontSize,
}: EditorPlaygroundProps) {
  return (
    <div className="h-[460px] w-[760px] overflow-hidden rounded-md border">
      <Editor
        language={language}
        value={SAMPLES[language]}
        options={{ theme, readOnly, minimap, lineNumbers, wordWrap, fontSize }}
      />
    </div>
  );
}

const meta = {
  title: 'Widgets/Code/Editor',
  component: EditorPlayground,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Monaco-based code editor (~550KB). Heavy — load behind a route or lazy boundary in real apps. Wrap in a fixed-height container unless `autoHeight` is set.',
      },
    },
  },
  argTypes: {
    language: {
      control: 'select',
      options: Object.keys(SAMPLES),
      table: { category: 'Content' },
    },
    theme: {
      control: 'inline-radio',
      options: ['vs-dark', 'vs-light'],
      table: { category: 'Appearance' },
    },
    fontSize: {
      control: { type: 'number', min: 10, max: 24, step: 1 },
      table: { category: 'Appearance' },
    },
    minimap: { control: 'boolean', table: { category: 'Appearance' } },
    lineNumbers: {
      control: 'inline-radio',
      options: ['on', 'off', 'relative', 'interval'],
      table: { category: 'Appearance' },
    },
    wordWrap: {
      control: 'inline-radio',
      options: ['off', 'on', 'wordWrapColumn', 'bounded'],
      table: { category: 'Behaviour' },
    },
    readOnly: { control: 'boolean', table: { category: 'Behaviour' } },
  },
  args: {
    language: 'typescript',
    theme: 'vs-dark',
    readOnly: false,
    minimap: true,
    lineNumbers: 'on',
    wordWrap: 'on',
    fontSize: 14,
  },
} satisfies Meta<typeof EditorPlayground>;

export default meta;

type Story = StoryObj<typeof meta>;

// ---------------------------------------------------------------------------
// Playground
// ---------------------------------------------------------------------------

export const Playground: Story = {};

// ---------------------------------------------------------------------------
// Curated presets
// ---------------------------------------------------------------------------

export const TypeScript: Story = {
  render: () => (
    <div className="h-[420px] w-[760px] overflow-hidden rounded-md border">
      <Editor language="typescript" value={TS_SAMPLE} />
    </div>
  ),
};

export const Json: Story = {
  render: () => (
    <div className="h-[360px] w-[760px] overflow-hidden rounded-md border">
      <Editor language="json" value={JSON_SAMPLE} />
    </div>
  ),
};

export const Python: Story = {
  render: () => (
    <div className="h-[420px] w-[760px] overflow-hidden rounded-md border">
      <Editor language="python" value={PY_SAMPLE} />
    </div>
  ),
};

export const ReadOnly: Story = {
  render: () => (
    <div className="h-[420px] w-[760px] overflow-hidden rounded-md border">
      <Editor
        language="typescript"
        value={TS_SAMPLE}
        options={{ readOnly: true, lineNumbers: 'on' }}
      />
    </div>
  ),
};

export const LargeFile: Story = {
  parameters: {
    docs: {
      description: {
        story: '220-line file — minimap and scroll behaviour become relevant.',
      },
    },
  },
  render: () => (
    <div className="h-[520px] w-[760px] overflow-hidden rounded-md border">
      <Editor
        language="typescript"
        value={LARGE_SAMPLE}
        options={{ minimap: true, lineNumbers: 'on' }}
      />
    </div>
  ),
};

export const Diff: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Side-by-side diff view via `DiffEditor`. Always read-only.',
      },
    },
  },
  render: () => (
    <div className="h-[420px] w-[920px] overflow-hidden rounded-md border">
      <DiffEditor
        original={DIFF_ORIGINAL}
        modified={DIFF_MODIFIED}
        language="typescript"
      />
    </div>
  ),
};

export const Minimal: Story = {
  parameters: {
    docs: {
      description: {
        story: 'No minimap, no line numbers, no word-wrap — minimal chrome for embeds.',
      },
    },
  },
  render: () => (
    <div className="h-[300px] w-[640px] overflow-hidden rounded-md border">
      <Editor
        language="markdown"
        value={MARKDOWN_SAMPLE}
        options={{
          minimap: false,
          lineNumbers: 'off',
          wordWrap: 'off',
        }}
      />
    </div>
  ),
};

// ---------------------------------------------------------------------------
// Safety (widgets/@dev/completed/complex-widgets-safety, step 2)
// ---------------------------------------------------------------------------

type MonacoInstance = Parameters<NonNullable<React.ComponentProps<typeof Editor>['onMount']>>[0];
const editorLog = { changes: [] as string[], mounts: 0, editor: null as MonacoInstance | null };

function ControlledEditorHost() {
  const [code, setCode] = useState('const a = 1;');
  const [tick, setTick] = useState(0);
  const [shown, setShown] = useState(true);
  return (
    <div style={{ width: 640 }} className="space-y-2">
      <div className="flex gap-2">
        <button type="button" onClick={() => setTick((t) => t + 1)}>
          Re-render parent {tick}
        </button>
        <button type="button" onClick={() => setCode('// reset')}>
          Reset from outside
        </button>
        <button type="button" onClick={() => setShown(false)}>
          Remove editor
        </button>
      </div>
      <output aria-label="Parent value">{code}</output>
      {shown && (
        <div style={{ height: 200 }}>
          <Editor
            value={code}
            language="typescript"
            onChange={(next) => {
              editorLog.changes.push(next);
              setCode(next);
            }}
            onMount={(instance) => {
              editorLog.mounts += 1;
              editorLog.editor = instance;
            }}
            options={{ minimap: false, fontSize: 13 }}
          />
        </div>
      )}
    </div>
  );
}

/**
 * Controlled echo and re-init: typing reports one change per keystroke and the parent's echo does not move the
 * cursor; a parent re-render with a new `options` object keeps the one Monaco instance; a value set from outside
 * shows in the editor without being reported back as the visitor's edit; unmount leaves nothing behind.
 */
export const ControlledSafety: StoryObj = {
  tags: ['contract'],
  parameters: { layout: 'padded' },
  // Reset before render: with Monaco already loaded, the editor mounts before `play` starts.
  beforeEach: () => {
    editorLog.changes = [];
    editorLog.mounts = 0;
    editorLog.editor = null;
  },
  render: () => <ControlledEditorHost />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(editorLog.editor).not.toBeNull(), { timeout: 10000 });
    await expect(editorLog.mounts).toBe(1);
    const editor = editorLog.editor!;

    // Chromium's Monaco reads keys through EditContext, which synthetic events cannot drive; the 'type' command is
    // the path a real keystroke takes after it.
    editor.focus();
    editor.setPosition({ lineNumber: 1, column: 13 });
    for (const key of 'xyz') editor.trigger('keyboard', 'type', { text: key });
    const parentValue = canvas.getByRole('status', { name: 'Parent value' });
    await waitFor(() => expect(parentValue).toHaveTextContent('const a = 1;xyz'));
    await expect(editorLog.changes).toHaveLength(3);
    // The parent's echo of each keystroke leaves the cursor after the typed text.
    await expect(editor.getPosition()).toMatchObject({ lineNumber: 1, column: 16 });

    for (let i = 0; i < 3; i++) await userEvent.click(canvas.getByRole('button', { name: /Re-render parent/ }));
    await expect(editorLog.mounts).toBe(1);

    const before = editorLog.changes.length;
    await userEvent.click(canvas.getByRole('button', { name: 'Reset from outside' }));
    await waitFor(() =>
      expect(canvasElement.querySelector('.monaco-editor .view-lines')).toHaveTextContent('// reset'),
    );
    await expect(editorLog.changes).toHaveLength(before);

    await userEvent.click(canvas.getByRole('button', { name: 'Remove editor' }));
    await waitFor(() => expect(canvasElement.querySelector('.monaco-editor')).toBeNull());
  },
};

/** The diff editor unmounts cleanly, with new texts set just before it goes (the console gate sees any throw). */
export const DiffUnmountSafety: StoryObj = {
  tags: ['contract'],
  parameters: { layout: 'padded' },
  render: () => {
    function Host() {
      const [shown, setShown] = useState(true);
      const [modified, setModified] = useState('const a = 2;');
      return (
        <div style={{ width: 640 }} className="space-y-2">
          <button type="button" onClick={() => setModified('const a = 3;')}>
            Change text
          </button>
          <button type="button" onClick={() => setShown(false)}>
            Remove diff
          </button>
          {shown && (
            <div style={{ height: 160 }}>
              <DiffEditor original="const a = 1;" modified={modified} language="typescript" />
            </div>
          )}
        </div>
      );
    }
    return <Host />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvasElement.querySelector('.monaco-diff-editor')).not.toBeNull(), { timeout: 10000 });
    await userEvent.click(canvas.getByRole('button', { name: 'Change text' }));
    await waitFor(() => expect(canvasElement.querySelector('.monaco-diff-editor')).toHaveTextContent('const a = 3;'));
    await userEvent.click(canvas.getByRole('button', { name: 'Remove diff' }));
    await waitFor(() => expect(canvasElement.querySelector('.monaco-diff-editor')).toBeNull());
    await new Promise((resolve) => setTimeout(resolve, 300));
  },
};
