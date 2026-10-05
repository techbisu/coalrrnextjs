/**
 * EdxWalkGate — CR3-a harness entry gate.
 *
 * The T2/T3 walk suites refuse to run while any EDX guard bypass is active:
 * a green walk over bypassed statutory gates is the vacuous-pass class
 * (M2 readiness mission, CR3-a). Call `assertGuardBypassOff()` in suite
 * setup (beforeAll) — it throws and fails the file when a bypass flag is on.
 */

const BYPASS_FLAGS = ['EDX_BYPASS_GUARDS', 'EDX_MOCK_ALL_SUCCESS'] as const

export function assertGuardBypassOff(): void {
  const active = BYPASS_FLAGS.filter(flag => process.env[flag] === 'true')
  if (active.length > 0) {
    throw new Error(
      `EDX guard bypass active: ${active.join(', ')}=true. ` +
        'The walk suites must exercise the REAL gates — unset these flags before running the M2 walks (CR3-a).'
    )
  }
}
