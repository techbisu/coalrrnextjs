// GET /api/citizen/capabilities — what the logged-in citizen can do in the portal.
// Computes persona-adaptive metadata: DUAL, PURE_NOMINEE, PURE_LANDOWNER, PAF_MEMBER, UNLINKED.
import { ok, serverError } from '@/app/api/_lib'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { citizenCapabilitiesService } from '@/infrastructure/di/Container'

export async function GET() {
  try {
    const citizen = await getCurrentCitizen()
    if (!citizen) return ok({ citizen: null, capabilities: null })

    const result = await citizenCapabilitiesService.getCapabilities(citizen)
    return ok(result)
  } catch (e) {
    return serverError('Failed to load capabilities', e instanceof Error ? e.message : String(e))
  }
}
