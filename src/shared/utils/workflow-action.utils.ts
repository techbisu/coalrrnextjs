/**
 * Human-readable labels for canonical workflow action codes.
 *
 * Action codes are UPPER_SNAKE_CASE (e.g. RE_CAPTURE_FROM_REJECTED). Used as the
 * i18n fallback when no seeded `action_*` translation exists for a code.
 */
export function formatActionLabel(action: string): string {
  return (action || '')
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}
