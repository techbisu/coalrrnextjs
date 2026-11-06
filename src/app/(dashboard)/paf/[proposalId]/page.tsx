import { redirect } from 'next/navigation'

export default async function PafFamilyDetailPage({
  params,
}: {
  params: Promise<{ proposalId: string }>
}) {
  const { proposalId } = await params
  redirect(`/paf-census?proposal_id=${encodeURIComponent(proposalId)}`)
}
