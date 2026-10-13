import { redirect } from 'next/navigation'

export default async function ListPafFamiliesPage({
  params,
}: {
  params: Promise<{ proposalId: string }>
}) {
  const resolved = await params
  redirect(`/paf-census?proposal_id=${encodeURIComponent(resolved.proposalId)}`)
}