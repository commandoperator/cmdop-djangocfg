import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { internalDjangoOrigin } from './origin';

export async function checkStaticOrigin(staticDir: string, origin?: string): Promise<string[]> {
  const hostname = internalDjangoOrigin(origin).hostname.toLowerCase();
  const files: string[] = [];

  async function scan(directory: string): Promise<void> {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) await scan(path);
      else if (entry.isFile() && (await readFile(path, 'latin1')).toLowerCase().includes(hostname)) {
        files.push(relative(staticDir, path));
      }
    }
  }

  await scan(staticDir);
  return files.sort();
}
