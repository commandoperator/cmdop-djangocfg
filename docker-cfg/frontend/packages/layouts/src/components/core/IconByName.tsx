'use client';

import { DynamicIcon, iconNames } from 'lucide-react/dynamic';
import React from 'react';

import type { LucideIcon } from 'lucide-react';
import type { IconName } from 'lucide-react/dynamic';

/** Loaded by `LucideIcon` for a name alone: the table of all names and their files weighs about 60 KB. Import it nowhere else. */
interface IconByNameProps extends Omit<React.SVGProps<SVGSVGElement>, 'children' | 'ref' | 'name'> {
  icon: string;
  /** Drawn when no icon is called so. */
  unknown: LucideIcon;
  /** Holds the room until the icon is here. */
  placeholder: React.ReactElement;
}

// "ArrowUp01" and "arrow-up-0-1" both fold to "arrowup01".
let byFolded: Map<string, IconName> | undefined;

function resolveIconName(name: string): IconName | undefined {
  byFolded ??= new Map(iconNames.map((known) => [known.replace(/-/g, ''), known]));
  return byFolded.get(name.replace(/[-_\s]/g, '').toLowerCase());
}

export default function IconByName({ icon, unknown: Unknown, placeholder, ...props }: IconByNameProps) {
  const name = resolveIconName(icon);
  return name ? <DynamicIcon {...props} name={name} fallback={() => placeholder} /> : <Unknown {...props} />;
}
