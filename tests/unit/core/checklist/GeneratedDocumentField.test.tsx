import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { GeneratedDocumentField } from '@/core/checklist/components/fields/GeneratedDocumentField'

vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (key: string, values?: string | Record<string, unknown>) => {
    const messages: Record<string, string> = {
      'checklist_ui.start': 'Start',
      'checklist_ui.continue_action': 'Continue: {action}',
      'checklist_ui.open_workspace': 'Open Workspace',
      'checklist_ui.view_file': 'View File',
      'checklist_ui.signed_by_you_in_progress': 'Signed by You (In Progress)',
      'checklist_ui.current_stage_signatures': 'Current-stage signatures',
      'checklist_ui.signature_progress': '{completed} of {total} signatures',
    }
    let message = messages[key] || (typeof values === 'string' ? values : key)
    if (values && typeof values === 'object') {
      for (const [name, value] of Object.entries(values)) {
        message = message.replace(`{${name}}`, String(value))
      }
    }
    return message
  },
}))

describe('GeneratedDocumentField actions and signature progress', () => {
  it('uses an honest Start CTA for a document that has not been started', () => {
    const onOpenWorkspace = vi.fn()

    render(
      <GeneratedDocumentField
        ruleId="rule-1"
        title="Form XXII"
        generatedDocInfo={{ templateCode: 'FORM_XXII', status: 'PENDING' }}
        onOpenWorkspace={onOpenWorkspace}
      />,
    )

    const startButton = screen.getByRole('button', { name: 'Start' })
    expect(screen.getAllByRole('button')).toHaveLength(1)
    expect(screen.queryByText(/Generate & Sign|Re-generate|Sign FORM_XXII/)).not.toBeInTheDocument()

    fireEvent.click(startButton)
    expect(onOpenWorkspace).toHaveBeenCalledWith('FORM_XXII')
  })

  it('shows one next-action CTA alongside View File for an actionable draft', () => {
    render(
      <GeneratedDocumentField
        ruleId="rule-1"
        title="Form XXII"
        generatedDocInfo={{
          templateCode: 'FORM_XXII',
          status: 'DRAFT',
          generatedDocId: 'file-1',
          isSignedByCurrentUser: true,
          nextAction: {
            type: 'SIGN',
            label: 'Apply Signatures',
            canCurrentUserAct: true,
          },
        }}
        onOpenWorkspace={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: 'Continue: Apply Signatures' })).toBeInTheDocument()
    expect(screen.getAllByRole('button')).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'View File' })).toHaveAttribute(
      'href',
      '/api/files/file-1/download',
    )
    expect(screen.getByText('Signed by You (In Progress)')).toBeInTheDocument()
  })

  it('offers the workspace rather than promising a retry after failure', () => {
    render(
      <GeneratedDocumentField
        ruleId="rule-1"
        title="Form XXII"
        generatedDocInfo={{ templateCode: 'FORM_XXII', status: 'FAILED' }}
        onOpenWorkspace={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: 'Open Workspace' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /retry|regenerate/i })).not.toBeInTheDocument()
  })

  it('exposes signature progress as an accessible progressbar with solid success fill', () => {
    render(
      <GeneratedDocumentField
        ruleId="rule-1"
        title="Form XXII"
        generatedDocInfo={{
          templateCode: 'FORM_XXII',
          status: 'DRAFT',
          signatureRequirement: {
            completed: 2,
            total: 2,
            allCurrentStageSatisfied: true,
          },
        }}
        onOpenWorkspace={vi.fn()}
      />,
    )

    const progress = screen.getByRole('progressbar', { name: 'Current-stage signatures' })
    expect(progress).toHaveAttribute('aria-valuemin', '0')
    expect(progress).toHaveAttribute('aria-valuemax', '100')
    expect(progress).toHaveAttribute('aria-valuenow', '100')
    expect(progress.firstElementChild).toHaveClass('bg-success')
    expect(progress.firstElementChild).not.toHaveClass('bg-success/10')
  })
})
