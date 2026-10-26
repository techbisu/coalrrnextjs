import { redirect } from 'next/navigation'

export default async function NewPafPage({
  params,
}: {
  params: Promise<{ proposalId: string }>
}) {
  const { proposalId } = await params
  redirect(`/paf-census/${encodeURIComponent(proposalId)}/new`)
}
