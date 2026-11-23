import type { Metadata } from 'next'
import { EclRegistrationView } from './EclRegistrationView'

export const metadata: Metadata = {
  title: 'ECL Employee Self-Registration | COALRR',
  description: 'Official self-registration portal for Eastern Coalfields Limited officers and personnel.',
}

export default function EclRegistrationPage() {
  return <EclRegistrationView />
}
