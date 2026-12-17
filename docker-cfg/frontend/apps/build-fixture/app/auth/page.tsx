'use client';

import { AuthLayout } from '@djangocfg/layouts';

export default function AuthPage() {
  return <AuthLayout variant="centered" sourceUrl="/" termsUrl="/terms" privacyUrl="/privacy" />;
}
