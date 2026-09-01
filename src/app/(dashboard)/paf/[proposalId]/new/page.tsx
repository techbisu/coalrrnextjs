import { redirect } from 'next/navigation'

export default async function NewPafPage({ params }: { params: { proposalId: string } }) {
  redirect(`/paf-census/${params.proposalId}/new`)
}
