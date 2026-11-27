// Global Dependency Injection Container
// This file acts as an aggregator. To add new dependencies, edit the respective module file in ./modules/
// See .agents/rules/architecture.md for DI rules.

// Force recompile to clear stale Next.js cache
export * from './modules/admin.di'
export * from './modules/auth.di'
export * from './modules/project.di'
export * from './modules/finance.di'
export * from './modules/land.di'
export * from './modules/proposal.di'
export * from './modules/core.di'
export * from './modules/transaction.di'
export * from './modules/file.di'
export * from './modules/captcha.di'
export * from './modules/document-engine.di'
export * from './modules/audit.di'
export * from './modules/dashboard.di'
export * from './modules/paf.di'
export * from './modules/possession.di'
export * from './modules/disbursement.di'
export * from './modules/edx.di'
export * from './modules/workflow.di'
export * from './modules/employment.di'
export * from './modules/citizen.di'
