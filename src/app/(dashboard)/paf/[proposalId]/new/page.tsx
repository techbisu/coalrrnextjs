import { redirect } from 'next/navigation'

export default async function NewPafPage({
  params,
}: {
  params: Promise<{ proposalId: string }> | { proposalId: string }
}) {
  const resolved = await Promise.resolve(params)
  redirect(`/paf-census/${encodeURIComponent(resolved.proposalId)}/new`)
}
