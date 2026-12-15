import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { DynamicForm } from '@/shared/components/coalrr/DynamicForm'

describe('DynamicForm', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    if (!Element.prototype.hasPointerCapture) {
      Element.prototype.hasPointerCapture = () => false
    }
    if (!Element.prototype.setPointerCapture) {
      Element.prototype.setPointerCapture = () => {}
    }
    if (!Element.prototype.releasePointerCapture) {
      Element.prototype.releasePointerCapture = () => {}
    }
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = () => {}
    }
  })

  afterEach(() => {
    global.fetch = originalFetch
    vi.restoreAllMocks()
  })

  it('binds id, label htmlFor, aria-invalid, aria-describedby, and fixed-height role="alert" error slots', async () => {
    render(
      <DynamicForm
        instanceId="inst-1"
        fields={[
          { field_key: 'applicant_name', label: 'Applicant Name', field_type: 'text', is_required: true },
          { field_key: 'remarks', label: 'Remarks', field_type: 'textarea', is_required: true },
          {
            field_key: 'category',
            label: 'Category',
            field_type: 'select',
            is_required: true,
            options: [
              { value: 'GENERAL', label: 'General' },
              { value: 'OBC', label: 'OBC' },
            ],
          },
        ]}
      />,
    )

    const textInput = screen.getByLabelText(/Applicant Name/i)
    const textarea = screen.getByLabelText(/Remarks/i)
    const selectTrigger = screen.getByRole('combobox', { name: /Category/i })

    expect(textInput).toHaveAttribute('aria-invalid', 'false')
    expect(textInput).not.toHaveAttribute('aria-describedby')
    expect(textarea).toHaveAttribute('aria-invalid', 'false')
    expect(selectTrigger).toHaveAttribute('aria-invalid', 'false')
    expect(selectTrigger.className).toContain('bg-background')
    expect(selectTrigger.className).toContain('text-foreground')

    // Reserve fixed height slot even before errors appear
    const errorSlot = textInput.parentElement?.querySelector('.min-h-\\[1\\.25rem\\]')
    expect(errorSlot).not.toBeNull()

    // Submit empty form to trigger validation
    fireEvent.click(screen.getByRole('button', { name: /Save & Update Document/i }))

    await waitFor(() => {
      const alerts = screen.getAllByRole('alert')
      expect(alerts).toHaveLength(3)
    })

    const textErrorId = `${textInput.getAttribute('id')}-error`
    const textareaErrorId = `${textarea.getAttribute('id')}-error`
    const selectErrorId = `${selectTrigger.getAttribute('id')}-error`

    expect(textInput).toHaveAttribute('aria-invalid', 'true')
    expect(textInput).toHaveAttribute('aria-describedby', textErrorId)
    expect(document.getElementById(textErrorId)).toHaveAttribute('role', 'alert')

    expect(textarea).toHaveAttribute('aria-invalid', 'true')
    expect(textarea).toHaveAttribute('aria-describedby', textareaErrorId)
    expect(document.getElementById(textareaErrorId)).toHaveAttribute('role', 'alert')

    expect(selectTrigger).toHaveAttribute('aria-invalid', 'true')
    expect(selectTrigger).toHaveAttribute('aria-describedby', selectErrorId)
    expect(document.getElementById(selectErrorId)).toHaveAttribute('role', 'alert')
  })

  it('submits selected shadcn Select value along with input and textarea values', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    })
    global.fetch = fetchMock as unknown as typeof fetch
    const onSuccess = vi.fn()

    render(
      <DynamicForm
        instanceId="inst-2"
        onSuccess={onSuccess}
        fields={[
          { field_key: 'applicant_name', label: 'Applicant Name', field_type: 'text', is_required: true },
          { field_key: 'remarks', label: 'Remarks', field_type: 'textarea', is_required: true },
          {
            field_key: 'category',
            label: 'Category',
            field_type: 'select',
            is_required: true,
            options: ['Alpha', 'Beta'],
          },
        ]}
      />,
    )

    fireEvent.change(screen.getByLabelText(/Applicant Name/i), { target: { value: 'Ramesh' } })
    fireEvent.change(screen.getByLabelText(/Remarks/i), { target: { value: 'Verified claim' } })

    const trigger = screen.getByRole('combobox', { name: /Category/i })
    fireEvent.click(trigger)
    const option = await screen.findByRole('option', { name: 'Beta' })
    fireEvent.click(option)

    fireEvent.click(screen.getByRole('button', { name: /Save & Update Document/i }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    const [, init] = fetchMock.mock.calls[0]
    expect(JSON.parse(init.body)).toEqual({
      instanceId: 'inst-2',
      formData: {
        applicant_name: 'Ramesh',
        remarks: 'Verified claim',
        category: 'Beta',
      },
    })
    expect(onSuccess).toHaveBeenCalledTimes(1)
  })
})
