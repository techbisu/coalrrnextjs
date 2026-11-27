import { CitizenGrievanceView } from '@/shared/components/coalrr/views/CitizenGrievanceView'

export const metadata = {
  title: 'Statutory Grievances & Objections | Citizen Portal',
  description: 'Submit and track land acquisition grievances, boundary rectifications, and title disputes.',
}

export default function CitizenGrievancePage() {
  return (
    <div className="mx-auto max-w-5xl py-6 px-4 sm:px-6">
      <CitizenGrievanceView />
    </div>
  )
}
