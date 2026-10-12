import { redirect } from 'next/navigation'

export default async function PafFamilyDetailPage({
  params,
}: {
  params: Promise<{ proposalId: string }> | { proposalId: string }
}) {
  const resolved = await Promise.resolve(params)
  redirect(`/paf-census?proposal_id=${encodeURIComponent(resolved.proposalId)}`)
}