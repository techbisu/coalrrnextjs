/**
 * src/core/workflow/flows/projectMaster.flow.ts
 *
 * Project Master State Machine (5 states)
 * Module: PROJECT_MASTER
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import type { FlowDefinition } from '../spine/types'

export const PROJECT_MASTER_STATES = {
  DRAFT: 'DRAFT',
  REVIEW_PENDING: 'REVIEW_PENDING',
  APPROVED: 'APPROVED',
  ACTIVE: 'ACTIVE',
  CLOSED: 'CLOSED',
} as const

export type ProjectMasterState = (typeof PROJECT_MASTER_STATES)[keyof typeof PROJECT_MASTER_STATES]

export const projectMasterFlow: FlowDefinition = {
  flowCode: 'PROJECT_MASTER',
  moduleCode: MODULE_CODES.PROJECT_MASTER,
  initialState: PROJECT_MASTER_STATES.DRAFT,
  states: {
    [PROJECT_MASTER_STATES.DRAFT]: {
      code: PROJECT_MASTER_STATES.DRAFT,
      label: 'Draft Project Baseline',
      assignedRole: 'ProjectOfficer',
      isInitial: true,
    },
    [PROJECT_MASTER_STATES.REVIEW_PENDING]: {
      code: PROJECT_MASTER_STATES.REVIEW_PENDING,
      label: 'Pending Area/HQ Review',
      assignedRole: 'GeneralManager',
    },
    [PROJECT_MASTER_STATES.APPROVED]: {
      code: PROJECT_MASTER_STATES.APPROVED,
      label: 'Project Sanction Approved',
      assignedRole: 'DirectorTechnical',
    },
    [PROJECT_MASTER_STATES.ACTIVE]: {
      code: PROJECT_MASTER_STATES.ACTIVE,
      label: 'Active Mining Operations',
      assignedRole: 'ProjectOfficer',
    },
    [PROJECT_MASTER_STATES.CLOSED]: {
      code: PROJECT_MASTER_STATES.CLOSED,
      label: 'Project Formally Closed',
      assignedRole: 'GeneralManager',
      isTerminal: true,
    },
  },
  transitions: [
    {
      action: 'FORWARD',
      from: PROJECT_MASTER_STATES.DRAFT,
      to: PROJECT_MASTER_STATES.REVIEW_PENDING,
      requiredRoles: ['ProjectOfficer', 'Surveyor', 'Admin'],
      metadata: { label: 'Submit for Review', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: PROJECT_MASTER_STATES.REVIEW_PENDING,
      to: PROJECT_MASTER_STATES.DRAFT,
      requiredRoles: ['GeneralManager', 'DirectorTechnical', 'Admin'],
      metadata: { label: 'Return for Revision', variant: 'warning' },
    },
    {
      action: 'FORWARD',
      from: PROJECT_MASTER_STATES.REVIEW_PENDING,
      to: PROJECT_MASTER_STATES.APPROVED,
      requiredRoles: ['GeneralManager', 'DirectorTechnical', 'Admin'],
      metadata: { label: 'Approve Project', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: PROJECT_MASTER_STATES.APPROVED,
      to: PROJECT_MASTER_STATES.ACTIVE,
      requiredRoles: ['ProjectOfficer', 'GeneralManager', 'Admin'],
      metadata: { label: 'Activate Project', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: PROJECT_MASTER_STATES.ACTIVE,
      to: PROJECT_MASTER_STATES.CLOSED,
      requiredRoles: ['GeneralManager', 'DirectorTechnical', 'Admin'],
      metadata: { label: 'Close Project', variant: 'secondary' },
    },
  ],
}
