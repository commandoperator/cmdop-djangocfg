/**
 * LucideIcon Component
 *
 * Smart component for rendering Lucide icons
 * Supports both string names and icon components
 *
 * Usage:
 * ```tsx
 * // By name (string) — PascalCase or kebab-case
 * <LucideIcon icon="CloudLightning" className="w-4 h-4" />
 *
 * // By component
 * import { CloudLightning } from 'lucide-react';
 * <LucideIcon icon={CloudLightning} className="w-4 h-4" />
 * ```
 *
 * A name loads that one icon on demand, and before it the table of all names
 * (`IconByName`, about 60 KB). So give a component where you can: a page whose
 * icons are all components loads neither.
 */

'use client';

import { CloudLightning } from 'lucide-react';
import React, { lazy, Suspense } from 'react';

import { cn } from '@djangocfg/ui-core/lib';

import type { LucideIcon as LucideIconType } from 'lucide-react';
export interface LucideIconProps extends Omit<React.SVGProps<SVGSVGElement>, 'children'> {
  /**
   * Icon name (string) or icon component (LucideIcon)
   * If string, will be resolved from lucide-react
   * If component, will be used directly
   */
  icon?: LucideIconType | string;
  /**
   * Fallback icon if name not found
   * @default CloudLightning
   */
  fallback?: LucideIconType;
  /**
   * Additional CSS classes
   */
  className?: string;
}

const IconByName = lazy(() => import('./IconByName'));

/**
 * LucideIcon Component
 *
 * Renders a Lucide icon either by name (string) or by component reference.
 * A name renders an empty box of the same size until its icon loads.
 */
export function LucideIcon({
  icon,
  fallback = CloudLightning,
  className,
  ...props
}: LucideIconProps) {
  if (typeof icon === 'string' && icon) {
    const placeholder = <span aria-hidden className={cn('inline-block', className)} />;
    return (
      <Suspense fallback={placeholder}>
        <IconByName {...props} icon={icon} className={cn(className)} unknown={fallback} placeholder={placeholder} />
      </Suspense>
    );
  }

  const IconComponent = icon || fallback;
  return <IconComponent className={cn(className)} {...props} />;
}
