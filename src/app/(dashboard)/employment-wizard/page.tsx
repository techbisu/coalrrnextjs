import { redirect } from 'next/navigation'

/**
 * @deprecated DEC-3 realm separation: Candidate application intake is strictly in the
 * Citizen Portal (/citizen). Internal ECL staff operate through the Employment Verification
 * Console (/employment).
 */
export default function EmploymentWizardPage() {
  redirect('/employment')
}
