// The sources import each other without an extension, as a bundler reads them; plain Node asks for one.
import { register } from 'node:module'

register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(specifier, context, next) {
  try { return await next(specifier, context) } catch (error) {
    if (!specifier.startsWith('.') || error.code !== 'ERR_MODULE_NOT_FOUND') throw error
    return next(specifier + '.ts', context)
  }
}`))
