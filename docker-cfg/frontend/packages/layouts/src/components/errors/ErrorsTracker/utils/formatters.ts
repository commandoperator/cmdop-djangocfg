/**
 * Error Formatters
 *
 * Format different error types for display and copying
 */

import type { ZodError } from 'zod';
import type { ValidationErrorDetail, CORSErrorDetail, NetworkErrorDetail, RuntimeErrorDetail, ErrorDetail } from '../types';
import type { DevtoolsEvent } from '@djangocfg/devtools';
import { EventType, EventLevel } from '@djangocfg/devtools';
import { fill } from '@djangocfg/i18n/copy';
import { en } from '../../../../shared/shell-copy/locales/en';
import type { ShellCopy } from '../../../../shared/shell-copy/types';

/**
 * Safely read Zod issues. The error toast must never crash itself, so we
 * tolerate a missing/malformed `error` (e.g. a non-ZodError slipping through)
 * instead of throwing `Cannot read properties of undefined (reading 'issues')`.
 */
export function safeZodIssues(error: ZodError | null | undefined): ZodError['issues'] {
  const issues = (error as ZodError | undefined)?.issues;
  return Array.isArray(issues) ? issues : [];
}

/**
 * Format Zod error issues for display
 */
export function formatZodIssues(error: ZodError, maxIssues: number = 3): string {
  const allIssues = safeZodIssues(error);
  if (allIssues.length === 0) return '';

  const issues = allIssues.slice(0, maxIssues);
  const formatted = issues.map((issue) => {
    const path = issue.path.join('.') || 'root';
    return `${path}: ${issue.message}`;
  });

  if (allIssues.length > maxIssues) {
    formatted.push(`... and ${allIssues.length - maxIssues} more`);
  }

  return formatted.join(', ');
}

/**
 * Format validation error for clipboard
 */
export function formatValidationErrorForClipboard(detail: ValidationErrorDetail): string {
  const issues = safeZodIssues(detail.error);
  const errorData = {
    type: 'validation',
    timestamp: detail.timestamp.toISOString(),
    operation: detail.operation,
    endpoint: {
      method: detail.method,
      path: detail.path,
    },
    validation_errors: issues.map((issue) => ({
      path: issue.path.join('.') || 'root',
      message: issue.message,
      code: issue.code,
      ...(('expected' in issue) && { expected: issue.expected }),
      ...(('received' in issue) && { received: issue.received }),
      ...(('minimum' in issue) && { minimum: issue.minimum }),
      ...(('maximum' in issue) && { maximum: issue.maximum }),
    })),
    response: detail.response,
    total_errors: issues.length,
  };

  return JSON.stringify(errorData, null, 2);
}

/**
 * Format CORS error for clipboard
 */
export function formatCORSErrorForClipboard(detail: CORSErrorDetail): string {
  const errorData = {
    type: 'cors',
    timestamp: detail.timestamp.toISOString(),
    url: detail.url,
    method: detail.method,
    error: detail.error,
  };

  return JSON.stringify(errorData, null, 2);
}

/**
 * Format network error for clipboard
 */
export function formatNetworkErrorForClipboard(detail: NetworkErrorDetail): string {
  const errorData = {
    type: 'network',
    timestamp: detail.timestamp.toISOString(),
    url: detail.url,
    method: detail.method,
    error: detail.error,
    ...(detail.statusCode && { statusCode: detail.statusCode }),
  };

  return JSON.stringify(errorData, null, 2);
}

/**
 * Extract domain from URL
 */
export function extractDomain(url: string): string {
  try {
    const urlObj = new URL(url);
    return urlObj.origin;
  } catch {
    return url;
  }
}

/**
 * Format runtime error for clipboard
 */
export function formatRuntimeErrorForClipboard(detail: RuntimeErrorDetail): string {
  const errorData = {
    type: 'runtime',
    timestamp: detail.timestamp.toISOString(),
    source: detail.source,
    message: detail.message,
    ...(detail.error && {
      errorName: detail.error.name,
      errorMessage: detail.error.message,
      stack: detail.error.stack,
    }),
    ...(detail.context && { context: detail.context }),
  };

  return JSON.stringify(errorData, null, 2);
}

/**
 * Convert ErrorDetail to DevtoolsEvent for forwarding to the backend ingest.
 * Use via ErrorTrackingProvider.onMonitorCapture.
 */
export function errorDetailToDevtoolsEvent(detail: ErrorDetail): DevtoolsEvent {
  const url = typeof window !== 'undefined' ? window.location.href : ''
  switch (detail.type) {
    case 'validation':
      return { event_type: EventType.ERROR, level: EventLevel.WARNING, message: `Validation: ${detail.operation} ${detail.path}`, url }
    case 'cors':
      return { event_type: EventType.NETWORK_ERROR, level: EventLevel.ERROR, message: `CORS: ${detail.method} ${detail.url}`, http_method: detail.method, http_url: detail.url, url }
    case 'network':
      return { event_type: EventType.NETWORK_ERROR, level: detail.statusCode && detail.statusCode >= 500 ? EventLevel.ERROR : EventLevel.WARNING, message: `${detail.method} ${detail.url} → ${detail.statusCode ?? 'ERR'}`, http_method: detail.method, http_url: detail.url, http_status: detail.statusCode, url }
    case 'runtime':
      return { event_type: EventType.JS_ERROR, level: EventLevel.ERROR, message: detail.message, stack_trace: detail.error?.stack, url }
  }
}

/**
 * Format error title based on type (dev/debug mode — full details)
 */
export function formatErrorTitle(detail: ValidationErrorDetail | CORSErrorDetail | NetworkErrorDetail | RuntimeErrorDetail): string {
  switch (detail.type) {
    case 'validation':
      return `❌ Validation Error in ${detail.operation}`;
    case 'cors':
      return '⚠️ Server Unavailable';
    case 'network':
      return detail.statusCode
        ? `⚠️ Network Error (${detail.statusCode})`
        : '⚠️ Network Error';
    case 'runtime':
      return `⚠️ ${detail.source} Error`;
    default:
      return '❌ Error';
  }
}

/**
 * Generate short error ID for support reference
 * Format: ERR-XXXXX (base36, derived from timestamp + counter)
 */
let prodErrorCounter = 0;
export function generateShortErrorId(): string {
  const id = ((Date.now() % 1_000_000) + (++prodErrorCounter)).toString(36).toUpperCase().slice(-5);
  return `ERR-${id.padStart(5, '0')}`;
}

/**
 * Production-safe toast content: no internal details, in the visitor's language,
 * with the error number to give to support.
 */
export function getProductionToast(detail: ErrorDetail, errorId: string, copy: ShellCopy['errors'] = en.errors): { title: string; description: string } {
  const say = (title: string, text: string) => ({ title, description: `${text} ${fill(copy.reference, { id: errorId })}` });
  switch (detail.type) {
    case 'validation':
      return say(copy.badAnswer, copy.tryAgain);
    case 'cors':
      return say(copy.serverDown, copy.unreachable);
    case 'network': {
      const status = detail.statusCode;
      if (status && status >= 200 && status < 300) return say(copy.badAnswer, copy.tryAgain);
      if (status && status >= 500) return say(copy.serverError, copy.workingOnIt);
      if (status === 403) return say(copy.denied, copy.noPermission);
      if (status === 404) return say(copy.notFound, copy.missing);
      return say(copy.connection, copy.checkConnection);
    }
    case 'runtime':
      return say(copy.wrong, copy.unexpected);
    default:
      return say(copy.wrong, copy.tryAgain);
  }
}
