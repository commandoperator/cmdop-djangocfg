// Compile the shipped source in a strict Next.js consumer's ambient context.
// This must import the actual package, not a test-local Window declaration.
import { GoogleAnalytics } from '@next/third-parties/google'
import { ga4, type Ga4PrivacyOptions } from '../src'

export function configureGoogle(privacy: Ga4PrivacyOptions) {
  return { component: GoogleAnalytics, transport: ga4({ trackingId: 'G-TEST123', privacy }) }
}
