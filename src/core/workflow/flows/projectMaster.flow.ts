/**
 * src/core/workflow/flows/projectMaster.flow.ts
 *
 * Project Master State Machine (5 states)
 * Module: PROJECT_MASTER
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import { ROLE_NAMES, TIER_PERMISSION_CODES } from '@/core/config/rbac.config'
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
      assignedRole: ROLE_NAMES.PROJECT_AGENT,
      isInitial: true,
    },
    [PROJECT_MASTER_STATES.REVIEW_PENDING]: {
      code: PROJECT_MASTER_STATES.REVIEW_PENDING,
      label: 'Pending Area/HQ Review',
      assignedRole: ROLE_NAMES.AREA_GENERAL_MANAGER,
    },
    [PROJECT_MASTER_STATES.APPROVED]: {
      code: PROJECT_MASTER_STATES.APPROVED,
      label: 'Project Sanction Approved',
      assignedRole: ROLE_NAMES.GM_LRE,
    },
    [PROJECT_MASTER_STATES.ACTIVE]: {
      code: PROJECT_MASTER_STATES.ACTIVE,
      label: 'Active Mining Operations',
      assignedRole: ROLE_NAMES.PROJECT_AGENT,
    },
    [PROJECT_MASTER_STATES.CLOSED]: {
      code: PROJECT_MASTER_STATES.CLOSED,
      label: 'Project Formally Closed',
      assignedRole: ROLE_NAMES.GM_LRE,
      isTerminal: true,
    },
  },
  transitions: [
    {
      action: 'FORWARD',
      from: PROJECT_MASTER_STATES.DRAFT,
      to: PROJECT_MASTER_STATES.REVIEW_PENDING,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.UNIT_SURVEYOR, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Submit for Review', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: PROJECT_MASTER_STATES.REVIEW_PENDING,
      to: PROJECT_MASTER_STATES.DRAFT,
      requiredRoles: [TIER_PERMISSION_CODES.AREA_OFFICE, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Return for Revision', variant: 'warning' },
    },
    {
      action: 'FORWARD',
      from: PROJECT_MASTER_STATES.REVIEW_PENDING,
      to: PROJECT_MASTER_STATES.APPROVED,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Approve Project', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: PROJECT_MASTER_STATES.APPROVED,
      to: PROJECT_MASTER_STATES.ACTIVE,
      requiredRoles: [TIER_PERMISSION_CODES.UNIT_OFFICE, ROLE_NAMES.PROJECT_AGENT, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Activate Project', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: PROJECT_MASTER_STATES.ACTIVE,
      to: PROJECT_MASTER_STATES.CLOSED,
      requiredRoles: [TIER_PERMISSION_CODES.HQ_OFFICE, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.GM_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      metadata: { label: 'Close Project', variant: 'secondary' },
    },
  ],
}
