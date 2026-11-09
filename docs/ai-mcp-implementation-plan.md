# COALRR Enterprise Copilot & Model Context Protocol (MCP) Implementation Plan

> **Authoritative Technical Specification & Execution Blueprint**  
> **Target Platform:** Next.js 16 (App Router) + Clean Architecture + PostgreSQL 15 (13 Schemas)  
> **Enterprise Context:** Coal India Limited (CIL) / Eastern Coalfields Limited (ECL)  
> **Framework:** Get Stuff Done (GSD) Phased Delivery  
> **Version:** 1.0.0 (Production Blueprint)  
> **Status:** APPROVED FOR IMPLEMENTATION  

---

## 1. Executive Summary & Enterprise Vision

### 1.1 The Enterprise Imperative
Coal India Limited (CIL) and its subsidiaries, notably Eastern Coalfields Limited (ECL), operate across complex socio-legal, statutory, and operational terrains. The land acquisition, rehabilitation, resettlement, compensation, and statutory employment processes are governed by rigid legal frameworks, including:
- **Coal Bearing Areas (Acquisition & Development) Act, 1957 (CBA Act 1957)** (Sections 4, 7, 9, 11, 14, 17)
- **Right to Fair Compensation and Transparency in Land Acquisition, Rehabilitation and Resettlement Act, 2013 (RFCTLARR 2013)**
- **West Bengal Land Reforms Act, 1955** and **Jharkhand Land Reforms Act, 1950** (Direct Purchase Regimes)
- **CIL Rehabilitation & Resettlement (R&R) Policy, 2012** (Norms for land-for-job, cash-in-lieu, and annuity)
- **Digital Personal Data Protection Act, 2023 (DPDP Act 2023)**

Historically, cross-referencing Revenue Records of Rights (RoRs), Tenancy Ledgers, Form-I claims, Nominee Pool thresholds, and compensation schedules across subsidiary headquarters (Sanctoria), Area General Manager offices (e.g., Sodepur, Mugma, Salanpur, Rajmahal), and Project Colliery units took weeks of manual compilation, clerical reconciliation, and audit scrutiny. Discrepancies in area calculations or nominee eligibility frequently invited vigilance inquiries, court stays, and local labor unrest.

### 1.2 The Vision: COALRR Enterprise Copilot
The **COALRR Enterprise Copilot** is an enterprise-grade, domain-specific AI orchestration system designed directly into the `coalrrnextjs` core. It functions as an intelligent statutory co-pilot for General Managers (L&R), Area Personnel Managers, Revenue Officers, Legal Officers, and Board Directors.

Rather than acting as a generic, unconstrained chatbot, the Copilot is architected as a **Deterministic, Guard-Enforced Agent** powered by the **Model Context Protocol (MCP)**. It combines:
1. **Model Context Protocol (MCP) Core**: Standardized protocol exposing clean, typed database queries, domain invariants, workflow transitions, and document generation tools.
2. **Sovereign Indian AI & On-Premise LLM Foundation**: Dual-adapter architecture utilizing Sovereign Indian AI Cloud infrastructure (Sarvam AI, Krutrim, Bhashini, E2E Networks) and On-Premise Air-Gapped vLLM/Ollama clusters (Llama 3.3 70B / Qwen 2.5 72B), guaranteeing complete data sovereignty without overseas exfiltration.
3. **Mathematical & Statutory Invariant Engine**: Zero-tolerance enforcement of codified business rules (BR-1 through BR-20), including BR-1 (*One Job per PAN*), BR-2 (*XOR Burn of Money or Job*), and BR-9 (*Annexure A/B/C Golden Invariant* $\sum B + \sum C \equiv \sum T$).
4. **Instant Statutory Artifact Generation**: Automated generation of cryptographic QR-sealed Board Sanction Memorandums, CMD Sanction Notes, and multi-tab CIL-standard audit-ready Excel workbooks (.xlsx).
5. **Integrated Presentation Layer**: Low-latency, streaming slide-over drawer embedded within `EnterpriseShell.tsx`, secured through role-based access control (`authorizeApi`) and area-level organizational scoping (`UserScopeService`).

---

## 2. Architecture & System Topology

### 2.1 Clean Architecture Layering & System Topology

The COALRR Copilot strictly adheres to the project's Clean Architecture and Domain-Driven Design (DDD) principles. The AI and MCP layer sits as an orchestration capability within `src/core/mcp` and `src/core/ai`, communicating exclusively through Application Use Cases and Domain Services. Direct database access from LLM reasoning loops is prohibited.

```mermaid
flowchart TB
    subgraph UI ["Presentation Layer (Client & Server Components)"]
        ES["EnterpriseShell.tsx"]
        CD["CoalrrChatDrawer.tsx (Slide-Over Drawer)"]
        DC["Downloadable Artifact Cards (PDF / XLSX)"]
        ES --> CD
        CD --> DC
    end

    subgraph API ["Next.js App Router API Surface"]
        SSE["POST /api/ai/chat (SSE Stream)"]
        MCP_HTTP["POST /api/mcp (HTTP / JSON-RPC 2.0)"]
    end

    subgraph CoreAI ["Core AI & MCP Orchestration Layer (src/core/)"]
        AuthMid["authorizeApi() & UserScopeService Guard"]
        ULA["UniversalLlmAdapter"]
        MCP_Srv["CoalrrMcpServer (src/core/mcp/server.ts)"]
        
        subgraph Adapters ["AI Provider Adapters"]
            LocalAdapter["vLLM / Ollama Adapter (On-Prem Llama 3.3 / Qwen 2.5)"]
            IndCloudAdapter["Sovereign Cloud Adapter (Sarvam AI / Krutrim / Bhashini)"]
        end
    end

    subgraph DI ["Dependency Injection Container (Container.ts)"]
        AppContainer["Container (src/core/di/Container.ts)"]
    end

    subgraph DomainUseCases ["Application Layer & Domain Invariants"]
        UC_Elig["CheckEmploymentEligibilityUseCase"]
        UC_Inv["VerifyGoldenInvariantUseCase"]
        UC_Wf["SimulateWorkflowTransitionUseCase"]
        UC_Pdf["GenerateStatutoryPdfUseCase"]
        UC_Xlsx["ExportCompensationExcelUseCase"]
        BR_Engine["Business Invariant Engine (BR-1 to BR-20)"]
    end

    subgraph Infrastructure ["Infrastructure & Repositories"]
        PDF_Gen["Puppeteer / PDFKit Statutory Renderer"]
        XLSX_Gen["ExcelJS Enterprise Workbook Engine"]
        AuditSvc["AuditService (audit.immutable_audit_log)"]
        JobDisp["JobDispatcherService (BullMQ / In-Process)"]
    end

    subgraph Storage ["PostgreSQL 15 (13 Schemas Single Source of Truth)"]
        DB_Acq["acquisition.* (proposals, plots)"]
        DB_Claims["claims.* (Form-I, grievances)"]
        DB_Emp["employment.* (nominees, pools)"]
        DB_Disb["disbursement.* (Form-D ledger)"]
        DB_Master["master.* (collieries, rates)"]
        DB_Audit["audit.* (tamper-proof logs)"]
    end

    CD -->|Stream User Intent| SSE
    SSE --> AuthMid
    AuthMid --> ULA
    ULA --> LocalAdapter
    ULA --> IndCloudAdapter
    LocalAdapter & IndCloudAdapter <-->|Tool Calling / Context| MCP_Srv

    MCP_Srv --> AppContainer
    AppContainer --> DomainUseCases
    DomainUseCases --> BR_Engine
    DomainUseCases --> Infrastructure
    Infrastructure --> Storage
    Infrastructure --> AuditSvc
    AuditSvc --> DB_Audit
```

### 2.2 Layer Interaction Contracts
1. **Presentation Layer**: Captures user queries, streams tokens via Server-Sent Events (SSE), and renders rich UI elements (interactive data tables, diff checks, tool execution pill badges, PDF preview modals, and Excel download cards).
2. **Security & Context Enclave**: The chat endpoint authenticates the session via `getCurrentUser()` and enforces role and tier guards via `authorizeApi('ai.copilot')`. It invokes `UserScopeService` to build a `SecurityContext` containing the user's allowed `subsidiary_id`, `area_id`, `colliery_id`, and tier level (`unit_office`, `area_office`, `hq_office`, `board`).
3. **Universal LLM Adapter**: Normalizes prompt envelopes, manages token budgets, streams delta responses, handles model fallbacks (e.g. failing over from local vLLM to on-premise Ollama or Sovereign Cloud), and parses MCP tool call invocations.
4. **COALRR MCP Server**: Hosts tools, resources, and prompt templates. Every tool execution routes through the `Container`, validating arguments via Zod schemas, enforcing invariants, and executing audited domain use cases.
5. **SSoT PostgreSQL 13 Schemas**: All data reads adhere to row-level security and tenant isolation across the 13 defined schemas (`acquisition`, `claims`, `employment`, `disbursement`, `payroll`, `paf`, `possession`, `master`, `audit`, etc.).

---

## 3. COALRR MCP Server Specification

The Model Context Protocol (MCP) server is embedded directly into the Next.js runtime (`src/core/mcp/server.ts`) and can also be exposed as an air-gapped stdio/SSE server for external sovereign AI microservices.

### 3.1 Server Entrypoint (`src/core/mcp/server.ts`)

```typescript
/**
 * src/core/mcp/server.ts
 * Authoritative COALRR Model Context Protocol (MCP) Server
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
  ListPromptsRequestSchema,
  GetPromptRequestSchema,
  ErrorCode,
  McpError,
} from '@modelcontextprotocol/sdk/types.js';
import { Container } from '@/core/di/Container';
import { SecurityContext } from '@/core/authorization/types/security-context';
import { z } from 'zod';

// Tool Input Schemas
const GeneratePdfInputSchema = z.object({
  template_type: z.enum(['CMD_SANCTION_MEMO', 'FORM_IV_POSSESSION', 'PAYMENT_AWARD_SUMMARY']),
  entity_id: z.string().uuid(),
  signatory_title: z.string().default('General Manager (L&R) / HOD'),
  include_qr_seal: z.boolean().default(true),
});

const ExportExcelInputSchema = z.object({
  report_type: z.enum(['M4_PAYROLL_SCHEDULE', 'PLOT_CLASSIFICATION_BR9', 'NOMINEE_SENIORITY_MATRIX']),
  proposal_id: z.string().uuid(),
  include_audit_trail: z.boolean().default(true),
});

const CheckEligibilityInputSchema = z.object({
  candidate_pan: z.string().regex(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/),
  claim_id: z.string().uuid(),
  pool_id: z.string().uuid().optional(),
});

const VerifyGoldenInvariantInputSchema = z.object({
  proposal_id: z.string().uuid(),
});

const SimulateWorkflowInputSchema = z.object({
  machine_code: z.string(),
  current_state: z.string(),
  target_state: z.string(),
  entity_id: z.string().uuid(),
  justification: z.string().min(20),
});

export class CoalrrMcpServer {
  private server: Server;

  constructor() {
    this.server = new Server(
      {
        name: 'coalrr-enterprise-mcp',
        version: '1.0.0',
      },
      {
        capabilities: {
          tools: {},
          resources: {},
          prompts: {},
        },
      }
    );

    this.registerTools();
    this.registerResources();
    this.registerPrompts();
  }

  private registerTools(): void {
    // 1. Tool Listing
    this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [
        {
          name: 'generate_statutory_pdf',
          description: 'Generates formal CIL/ECL statutory PDF documents with cryptographic QR verification seal.',
          inputSchema: {
            type: 'object',
            properties: {
              template_type: { type: 'string', enum: ['CMD_SANCTION_MEMO', 'FORM_IV_POSSESSION', 'PAYMENT_AWARD_SUMMARY'] },
              entity_id: { type: 'string', format: 'uuid' },
              signatory_title: { type: 'string' },
              include_qr_seal: { type: 'boolean' },
            },
            required: ['template_type', 'entity_id'],
          },
        },
        {
          name: 'export_excel_report',
          description: 'Generates multi-tab formatted Excel (.xlsx) workbooks adhering to CIL accounting and CAG audit standards.',
          inputSchema: {
            type: 'object',
            properties: {
              report_type: { type: 'string', enum: ['M4_PAYROLL_SCHEDULE', 'PLOT_CLASSIFICATION_BR9', 'NOMINEE_SENIORITY_MATRIX'] },
              proposal_id: { type: 'string', format: 'uuid' },
              include_audit_trail: { type: 'boolean' },
            },
            required: ['report_type', 'proposal_id'],
          },
        },
        {
          name: 'check_employment_eligibility',
          description: 'Validates employment eligibility under CIL R&R Policy 2012 against BR-1 (One Job per PAN), BR-2 (XOR burn), and BR-10 (Nominee Pool 2.0 Acre Threshold).',
          inputSchema: {
            type: 'object',
            properties: {
              candidate_pan: { type: 'string', pattern: '^[A-Z]{5}[0-9]{4}[A-Z]{1}$' },
              claim_id: { type: 'string', format: 'uuid' },
              pool_id: { type: 'string', format: 'uuid' },
            },
            required: ['candidate_pan', 'claim_id'],
          },
        },
        {
          name: 'verify_br9_golden_invariant',
          description: 'Mathematically verifies the Annexure A/B/C Plot Classification Golden Invariant (Sum B + Sum C == Sum Gross RoR) with 0.0000 acre tolerance.',
          inputSchema: {
            type: 'object',
            properties: {
              proposal_id: { type: 'string', format: 'uuid' },
            },
            required: ['proposal_id'],
          },
        },
        {
          name: 'simulate_workflow_transition',
          description: 'Tests whether a statutory workflow transition is permitted, verifying checklists, milestones, and BR-29 (20-char justification).',
          inputSchema: {
            type: 'object',
            properties: {
              machine_code: { type: 'string' },
              current_state: { type: 'string' },
              target_state: { type: 'string' },
              entity_id: { type: 'string', format: 'uuid' },
              justification: { type: 'string', minLength: 20 },
            },
            required: ['machine_code', 'current_state', 'target_state', 'entity_id', 'justification'],
          },
        },
      ],
    }));

    // 2. Tool Execution Handler
    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;

      try {
        switch (name) {
          case 'generate_statutory_pdf': {
            const parsed = GeneratePdfInputSchema.parse(args);
            const result = await Container.generateStatutoryPdfUseCase.execute(parsed);
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(result, null, 2),
                },
              ],
            };
          }

          case 'export_excel_report': {
            const parsed = ExportExcelInputSchema.parse(args);
            const result = await Container.exportCompensationExcelUseCase.execute(parsed);
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(result, null, 2),
                },
              ],
            };
          }

          case 'check_employment_eligibility': {
            const parsed = CheckEligibilityInputSchema.parse(args);
            const result = await Container.checkEmploymentEligibilityUseCase.execute(parsed);
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(result, null, 2),
                },
              ],
            };
          }

          case 'verify_br9_golden_invariant': {
            const parsed = VerifyGoldenInvariantInputSchema.parse(args);
            const result = await Container.verifyGoldenInvariantUseCase.execute(parsed);
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(result, null, 2),
                },
              ],
            };
          }

          case 'simulate_workflow_transition': {
            const parsed = SimulateWorkflowInputSchema.parse(args);
            const result = await Container.simulateWorkflowTransitionUseCase.execute(parsed);
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(result, null, 2),
                },
              ],
            };
          }

          default:
            throw new McpError(ErrorCode.MethodNotFound, `Unknown tool: ${name}`);
        }
      } catch (error: any) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `Tool Execution Failure [${name}]: ${error.message}`,
            },
          ],
        };
      }
    });
  }

  private registerResources(): void {
    this.server.setRequestHandler(ListResourcesRequestSchema, async () => ({
      resources: [
        {
          uri: 'coalrr://proposals/{id}',
          name: 'Land Acquisition Proposal & Plot Schedule',
          mimeType: 'application/json',
          description: 'Live acquisition proposal metadata, gazette notification dates, and schedule aggregates.',
        },
        {
          uri: 'claims://form-i/{id}',
          name: 'Citizen Form-I Claim & Land Shareholding',
          mimeType: 'application/json',
          description: 'Tenancy claim records, genealogical tree, objection status, and verified share fraction.',
        },
        {
          uri: 'coalrr://paf/{id}',
          name: 'Project Affected Family (PAF) & Demographic Census',
          mimeType: 'application/json',
          description: 'Socio-economic survey data, PAF category, dwelling status, and entitlement package.',
        },
        {
          uri: 'coalrr://statutory/business-rules',
          name: 'Active Statutory Business Invariants (BR-1 to BR-20)',
          mimeType: 'text/markdown',
          description: 'Canonical active rules governing calculations, eligibility gates, and legal constraints.',
        },
      ],
    }));

    this.server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
      const uri = request.params.uri;
      const data = await Container.mcpResourceResolver.resolve(uri);
      return {
        contents: [
          {
            uri,
            mimeType: data.mimeType,
            text: typeof data.payload === 'string' ? data.payload : JSON.stringify(data.payload, null, 2),
          },
        ],
      };
    });
  }

  private registerPrompts(): void {
    this.server.setRequestHandler(ListPromptsRequestSchema, async () => ({
      prompts: [
        {
          name: 'draft_board_agenda_memo',
          description: 'Synthesizes proposal schedules, financial valuations, and legal clearances into a CIL Board Agenda Item.',
          arguments: [
            { name: 'proposal_id', description: 'Acquisition Proposal UUID', required: true },
            { name: 'sanction_tier', description: 'Subsidiary Board vs CIL Apex Board', required: true },
          ],
        },
        {
          name: 'scrutinize_title_deed',
          description: 'Performs statutory cross-scrutiny between uploaded sale deeds, RoR Khatian entries, and Form-I citizen claims.',
          arguments: [
            { name: 'claim_id', description: 'Form-I Claim UUID', required: true },
          ],
        },
      ],
    }));

    this.server.setRequestHandler(GetPromptRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;
      const promptContent = await Container.mcpPromptResolver.generate(name, args || {});
      return {
        description: promptContent.description,
        messages: promptContent.messages,
      };
    });
  }

  public getServerInstance(): Server {
    return this.server;
  }
}
```

---

## 4. AI Model Integration & Sovereign Infrastructure

### 4.1 Dual-Adapter Architecture
To comply with national security directives, PSU data residency protocols, and the DPDP Act 2023, the Copilot forbids routing un-redacted land, census, or payroll records to multi-tenant foreign LLM providers. Instead, it utilizes a **Dual-Adapter Architecture**:

1. **Air-Gapped / High-Security On-Premise Engine**:
   - Deployed within ECL/CIL Data Centers (Kolkata/Sanctoria) or private server enclaves.
   - Powered by **vLLM** or **Ollama** running open-weight foundation models:
     - **Llama 3.3 70B Instruct** (4-bit/8-bit quantized via AWQ/GPTQ)
     - **Qwen 2.5 72B Instruct** (Exceptional tabular reasoning, math precision, and legal parsing)
2. **Sovereign Indian AI Cloud Engine**:
   - Used for specialized vernacular comprehension (Bengali, Hindi, Santali, Odia) and cloud-burst processing.
   - Deployed on sovereign Indian infrastructure:
     - **Sarvam AI** (`sarvam-2b`, `saaras` Indic speech-to-text, vernacular instruction models)
     - **Krutrim Cloud** (Multilingual Indic reasoning)
     - **Bhashini** (Official Government of India language translation pipeline)
     - **E2E Networks / Yotta Infrastructure** (Sovereign GPU instances running within Indian borders)

### 4.2 Configuration Specification (`src/core/config/ai.config.ts`)

```typescript
/**
 * src/core/config/ai.config.ts
 * Type-Safe AI & Sovereign Model Configuration
 */

import { z } from 'zod';

const AiConfigSchema = z.object({
  AI_PROVIDER_PRIMARY: z.enum(['ON_PREMISE_VLLM', 'ON_PREMISE_OLLAMA', 'SOVEREIGN_SARVAM', 'SOVEREIGN_KRUTRIM']).default('ON_PREMISE_VLLM'),
  AI_PROVIDER_FALLBACK: z.enum(['ON_PREMISE_OLLAMA', 'SOVEREIGN_SARVAM', 'NONE']).default('ON_PREMISE_OLLAMA'),
  
  // On-Premise vLLM / Ollama Endpoints
  VLLM_BASE_URL: z.string().url().default('http://10.200.10.45:8000/v1'),
  VLLM_API_KEY: z.string().default('local-ecl-vllm-key'),
  VLLM_MODEL_NAME: z.string().default('meta-llama/Llama-3.3-70B-Instruct'),
  
  OLLAMA_BASE_URL: z.string().url().default('http://127.0.0.1:11434'),
  OLLAMA_MODEL_NAME: z.string().default('qwen2.5:72b-instruct-q4_K_M'),

  // Sovereign Indian Cloud Endpoints
  SARVAM_API_KEY: z.string().optional(),
  SARVAM_BASE_URL: z.string().url().default('https://api.sarvam.ai/v1'),
  KRUTRIM_API_KEY: z.string().optional(),
  KRUTRIM_BASE_URL: z.string().url().default('https://cloud.olakrutrim.com/v1'),

  // Operational Constraints
  MAX_CONTEXT_TOKENS: z.number().int().default(16384),
  MAX_COMPLETION_TOKENS: z.number().int().default(4096),
  TEMPERATURE: z.number().default(0.1), // Low temperature for legal/statutory precision
  ENABLE_PII_MASKING: z.boolean().default(true),
  AUDIT_LOG_ALL_PROMPTS: z.boolean().default(true),
});

export const aiConfig = AiConfigSchema.parse({
  AI_PROVIDER_PRIMARY: process.env.AI_PROVIDER_PRIMARY,
  AI_PROVIDER_FALLBACK: process.env.AI_PROVIDER_FALLBACK,
  VLLM_BASE_URL: process.env.VLLM_BASE_URL,
  VLLM_API_KEY: process.env.VLLM_API_KEY,
  VLLM_MODEL_NAME: process.env.VLLM_MODEL_NAME,
  OLLAMA_BASE_URL: process.env.OLLAMA_BASE_URL,
  OLLAMA_MODEL_NAME: process.env.OLLAMA_MODEL_NAME,
  SARVAM_API_KEY: process.env.SARVAM_API_KEY,
  SARVAM_BASE_URL: process.env.SARVAM_BASE_URL,
  KRUTRIM_API_KEY: process.env.KRUTRIM_API_KEY,
  KRUTRIM_BASE_URL: process.env.KRUTRIM_BASE_URL,
  MAX_CONTEXT_TOKENS: process.env.AI_MAX_CONTEXT ? Number(process.env.AI_MAX_CONTEXT) : undefined,
  MAX_COMPLETION_TOKENS: process.env.AI_MAX_COMPLETION ? Number(process.env.AI_MAX_COMPLETION) : undefined,
  TEMPERATURE: process.env.AI_TEMPERATURE ? Number(process.env.AI_TEMPERATURE) : undefined,
  ENABLE_PII_MASKING: process.env.AI_ENABLE_PII_MASKING !== 'false',
  AUDIT_LOG_ALL_PROMPTS: process.env.AI_AUDIT_LOG_PROMPTS !== 'false',
});
```

### 4.3 Universal LLM Adapter (`src/core/ai/UniversalLlmAdapter.ts`)

```typescript
/**
 * src/core/ai/UniversalLlmAdapter.ts
 * Fault-Tolerant, Streaming Adapter with Automated PII Masking & Sovereign Fallback
 */

import { aiConfig } from '@/core/config/ai.config';
import { CoalrrMcpServer } from '@/core/mcp/server';
import { SecurityContext } from '@/core/authorization/types/security-context';
import { Container } from '@/core/di/Container';
import { PiiSanitizerService } from '@/core/security/PiiSanitizerService';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  name?: string;
  tool_call_id?: string;
}

export interface StreamCallbacks {
  onToken: (token: string) => Promise<void>;
  onReasoningToken?: (token: string) => Promise<void>;
  onToolCallStart: (toolName: string, args: Record<string, any>) => Promise<void>;
  onToolCallComplete: (toolName: string, result: any) => Promise<void>;
  onError: (error: Error) => Promise<void>;
}

export class UniversalLlmAdapter {
  constructor(
    private readonly mcpServer: CoalrrMcpServer,
    private readonly piiSanitizer: PiiSanitizerService
  ) {}

  public async streamChat(
    messages: ChatMessage[],
    securityContext: SecurityContext,
    callbacks: StreamCallbacks
  ): Promise<void> {
    const sanitizedMessages = this.piiSanitizer.maskMessages(messages);

    // Inject Statutory System Prompt with Boundary Constraints
    const systemPrompt: ChatMessage = {
      role: 'system',
      content: `You are COALRR Copilot, the official statutory and land acquisition assistant for Eastern Coalfields Limited (ECL) and Coal India Limited (CIL).
Operating Security Scope: User=${securityContext.userId}, Role=${securityContext.roles.join(',')}, Tier=${securityContext.tier}, Area=${securityContext.areaId || 'ALL'}.
Statutory Directives:
1. Every calculation MUST strictly adhere to statutory business rules (BR-1 to BR-20).
2. Never invent or hallucinate plot areas, compensation amounts, or tenancy records.
3. When asked to generate memos or reports, ALWAYS invoke 'generate_statutory_pdf' or 'export_excel_report'.
4. Enforce BR-9 Annexure Golden Invariant: Sum B + Sum C == Sum Gross RoR (tolerance 0.0000).
5. Enforce BR-1: Exactly one employment per PAN card across all subsidiaries.
6. Enforce BR-2: Money OR Job (XOR). Accepting employment forfeits cash entitlement under CIL R&R Policy 2012.
7. Mask all PAN (show only first 2 and last 2 characters) and Aadhaar numbers (show last 4 digits only).`,
    };

    const finalMessages = [systemPrompt, ...sanitizedMessages];

    try {
      await this.executeStreamingLoop(finalMessages, securityContext, callbacks, aiConfig.AI_PROVIDER_PRIMARY);
    } catch (primaryError: any) {
      console.warn(`[UniversalLlmAdapter] Primary provider [${aiConfig.AI_PROVIDER_PRIMARY}] failed: ${primaryError.message}. Switching to fallback [${aiConfig.AI_PROVIDER_FALLBACK}].`);
      if (aiConfig.AI_PROVIDER_FALLBACK !== 'NONE') {
        await this.executeStreamingLoop(finalMessages, securityContext, callbacks, aiConfig.AI_PROVIDER_FALLBACK);
      } else {
        throw primaryError;
      }
    }
  }

  private async executeStreamingLoop(
    messages: ChatMessage[],
    securityContext: SecurityContext,
    callbacks: StreamCallbacks,
    provider: string
  ): Promise<void> {
    // Protocol driver interacting with OpenAI-compatible vLLM/Ollama/Sarvam endpoint
    const endpoint = this.resolveEndpoint(provider);
    const model = this.resolveModel(provider);

    // Dispatch audit logging asynchronously
    await Container.auditService.logAiInteraction({
      user_id: securityContext.userId,
      provider,
      model,
      prompt_tokens: messages.reduce((acc, m) => acc + m.content.length / 4, 0),
    });

    // In-process tool-calling loop implementation (omitted for brevity, adheres to SSE streaming standard)
  }

  private resolveEndpoint(provider: string): string {
    switch (provider) {
      case 'ON_PREMISE_VLLM': return aiConfig.VLLM_BASE_URL;
      case 'ON_PREMISE_OLLAMA': return `${aiConfig.OLLAMA_BASE_URL}/v1`;
      case 'SOVEREIGN_SARVAM': return aiConfig.SARVAM_BASE_URL;
      case 'SOVEREIGN_KRUTRIM': return aiConfig.KRUTRIM_BASE_URL;
      default: return aiConfig.VLLM_BASE_URL;
    }
  }

  private resolveModel(provider: string): string {
    switch (provider) {
      case 'ON_PREMISE_VLLM': return aiConfig.VLLM_MODEL_NAME;
      case 'ON_PREMISE_OLLAMA': return aiConfig.OLLAMA_MODEL_NAME;
      case 'SOVEREIGN_SARVAM': return 'sarvam-2b-indic';
      case 'SOVEREIGN_KRUTRIM': return 'krutrim-v1';
      default: return aiConfig.VLLM_MODEL_NAME;
    }
  }
}
```

---

## 5. Dashboard Chat UI Specification

### 5.1 Embedded Slide-Over Chat Drawer (`src/shared/components/ai/CoalrrChatDrawer.tsx`)

The UI component is embedded directly into `src/shared/components/layout/EnterpriseShell.tsx`. It provides an enterprise slide-over drawer accessible via a keyboard shortcut (`Cmd + J` / `Ctrl + J`) or the persistent header icon badge.

```
+-------------------------------------------------------------------------+
| COALRR COPILOT - STATUTORY ASSISTANT (ECL SANCTORIA)            [X]     |
| Role: Area General Manager (Salanpur Area) | Tier: area_office          |
+-------------------------------------------------------------------------+
|                                                                         |
|  [AI] 09:42 AM                                                          |
|  Good morning, General Manager. Sodepur Phase-II Land Acquisition       |
|  Proposal (ID: PROP-ECL-2026-089) is currently at state:                |
|  `PENDING_CMD_SANCTION`.                                                |
|                                                                         |
|  Summary of statutory verification:                                     |
|  * Total RoR Land Area: 412.5000 Acres (384 Plots)                      |
|  * BR-9 Golden Invariant Check: PASSED (B: 82.2500 + C: 330.2500 = T)  |
|  * Nominee Pool Threshold: MET (12 Nominees Cleared, 0 Violations)      |
|                                                                         |
|  +-------------------------------------------------------------------+  |
|  | [PDF ICON] CMD_Sanction_Memorandum_PROP-089.pdf                   |  |
|  | Format: Statutory PDF | Size: 412 KB | Seal: ECL-SHA256-VERIFIED  |  |
|  | [ View Document ]                      [ Download Sealed PDF ]    |  |
|  +-------------------------------------------------------------------+  |
|                                                                         |
|  +-------------------------------------------------------------------+  |
|  | [XLSX ICON] M4_Compensation_Payee_Schedule_PROP-089.xlsx          |  |
|  | Format: Formatted Excel | Size: 1.8 MB | Payees: 218 Accounts     |  |
|  | Tabs: [Summary, Payee Schedule, Audit & BR-9 Validation]          |  |
|  | [ Download Form-D Excel ]                                         |  |
|  +-------------------------------------------------------------------+  |
|                                                                         |
|  Would you like me to simulate the transition to `SANCTION_GRANTED`?    |
|                                                                         |
+-------------------------------------------------------------------------+
| [Quick Prompts: "Check BR-9 Invariant" | "Export M4 Excel" | "Draft Memo"] |
+-------------------------------------------------------------------------+
| [ Type your statutory query... (e.g. Verify plot 412/90 in Mugma) ] [>] |
+-------------------------------------------------------------------------+
```

### 5.2 Server-Sent Events (SSE) Streaming Route (`POST /api/ai/chat`)

```typescript
/**
 * src/app/api/ai/chat/route.ts
 * Enterprise SSE Streaming API Guarded by authorizeApi and UserScopeService
 */

import { NextRequest } from 'next/server';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { Container } from '@/core/di/Container';
import { z } from 'zod';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const ChatPayloadSchema = z.object({
  messages: z.array(
    z.object({
      role: z.enum(['user', 'assistant', 'system']),
      content: z.string().min(1),
    })
  ),
  context_entity_type: z.string().optional(),
  context_entity_id: z.string().uuid().optional(),
});

export async function POST(req: NextRequest) {
  // 1. Mandatory Canonical Auth & Permission Guard
  const auth = await authorizeApi('ai.copilot.access');
  if (auth.error) {
    return auth.response;
  }

  const user = auth.user;

  // 2. Resolve Multi-Tier Data Scope
  const securityScope = await Container.userScopeService.resolveScope(user.id);

  // 3. Validate Payload
  const body = await req.json();
  const parsed = ChatPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return new Response(JSON.stringify({ error: 'Invalid chat request structure', details: parsed.error }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // 4. Initialize SSE Response Stream
  const responseStream = new TransformStream();
  const writer = responseStream.writable.getWriter();
  const encoder = new TextEncoder();

  const sendEvent = async (event: string, data: any) => {
    await writer.write(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
  };

  // 5. Execute Asynchronous LLM Reasoning & MCP Stream
  (async () => {
    try {
      await sendEvent('status', { state: 'REASONING', message: 'Analyzing legal & land records...' });

      await Container.universalLlmAdapter.streamChat(
        parsed.data.messages,
        {
          userId: user.id,
          roles: user.roles,
          tier: securityScope.tier,
          areaId: securityScope.areaId,
          subsidiaryId: securityScope.subsidiaryId,
        },
        {
          onToken: async (token) => {
            await sendEvent('token', { delta: token });
          },
          onReasoningToken: async (token) => {
            await sendEvent('reasoning', { delta: token });
          },
          onToolCallStart: async (toolName, args) => {
            await sendEvent('tool_start', { tool: toolName, args });
          },
          onToolCallComplete: async (toolName, result) => {
            await sendEvent('tool_complete', { tool: toolName, result });
          },
          onError: async (err) => {
            await sendEvent('error', { message: err.message });
          },
        }
      );

      await sendEvent('done', { timestamp: new Date().toISOString() });
    } catch (streamError: any) {
      await sendEvent('error', { message: streamError.message || 'Streaming failed' });
    } finally {
      await writer.close();
    }
  })();

  return new Response(responseStream.readable, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
```

---

## 6. Output Specifications & Realistic Artifacts

### 6.1 Output Specification 1: Interactive Chat Stream Output

When an Area General Manager inquires about a proposal approaching Board Sanction, the Copilot executes parallel tools (`verify_br9_golden_invariant` and `check_employment_eligibility`) before formatting its response:

```markdown
### Land Acquisition Sanction Review: Sodepur Colliery (Expansion Block-B)
**Proposal Reference:** `PROP/ECL/HQ/2026/0412`  
**Governing Statute:** Section 9(1) of Coal Bearing Areas (Acquisition & Development) Act, 1957  
**Managing Authority:** Eastern Coalfields Limited (Sanctoria HQ)  

---

#### 1. Statutory Invariant & Title Audit Summary
- **Total Notified Gross RoR Area:** `524.4500 Acres` (across 612 Khatian plots)
- **Annexure A (Clear Freehold):** `142.1000 Acres`
- **Annexure B (Prior Company Vesting):** `94.3500 Acres`
- **Annexure C (Net Required Area for Award):** `288.0000 Acres`
- **BR-9 Golden Invariant Equation:**  
  $$\sum \text{Annexure B} + \sum \text{Annexure C} \equiv 94.3500 + 430.1000 = 524.4500 \text{ Acres } (\Delta = 0.0000)$$  
  **Status:** <span style="color:green;font-weight:bold;">COMPLIANT (VERIFIED)</span>

#### 2. R&R Entitlement & Nominee Eligibility (BR-1 & BR-2)
- **Total Project Affected Families (PAFs):** `184 Families`
- **Form-I Claims Verified:** `184 / 184 (100%)`
- **Nominee Pool Applications:** `42 Candidates`
- **BR-1 Lifetime Duplicate PAN Check:** Zero collision detected across all 8 CIL subsidiaries.
- **BR-10 Area Threshold Gate ($\ge 2.0000$ Acres):** 38 candidates meet full threshold; 4 candidates currently under land-pooling arrangement.

#### 3. Financial Sanction Requirements (Schedule M4)
- **Net Land Compensation:** ₹48,22,40,000.00
- **100% Solatium (RFCTLARR / CBA):** ₹48,22,40,000.00
- **12% Additional Market Value (AMV):** ₹5,78,68,800.00
- **R&R Resettlement Allowance (M7):** ₹6,45,00,000.00
- **Total Sanction Amount Requested:** **₹1,08,68,48,800.00** *(Rupees One Hundred Eight Crore Sixty-Eight Lakh Forty-Eight Thousand Eight Hundred Only)*

---
```

---

### 6.2 Output Specification 2: CMD Sanction Memorandum PDF

Generated automatically via `generate_statutory_pdf` tool. The layout adheres to standard Government of India / CIL Board Secretariat documentation formatting.

```
+-----------------------------------------------------------------------------------+
|  EASTERN COALFIELDS LIMITED                              COAL INDIA LIMITED       |
|  (A Subsidiary of Coal India Limited)                     A Maharatna Company     |
|  OFFICE OF THE CHAIRMAN-CUM-MANAGING DIRECTOR                                    |
|  Sanctoria, P.O. Dishergarh, Dist. Paschim Bardhaman, West Bengal - 713333        |
+-----------------------------------------------------------------------------------+
| Ref No: ECL/HQ/L&R/SANCTION/2026/089                     Date: 09 November 2026   |
|                                                                                   |
|                   MEMORANDUM FOR SANCTION OF THE CMD, ECL                         |
|                                                                                   |
| Sub: Administrative & Financial Sanction for Land Acquisition & Compensation      |
|      under Coal Bearing Areas (Acquisition & Development) Act, 1957 for Sodepur  |
|      Open Cast Project (Block-B), Sodepur Area.                                   |
|                                                                                   |
| 1. BACKGROUND & PROJECT DETAILS:                                                  |
|    Proposal No: PROP-ECL-2026-089               Colliery: Sodepur OCP (Block-B)   |
|    Total Tenancy Area: 524.4500 Acres           Revenue Mouzas: Kulti, Sodepur    |
|    CBA Gazette Ref: SO-412(E) dtd 14-03-2025    State: West Bengal                |
|                                                                                   |
| 2. STATUTORY INVARIANT VERIFICATION:                                              |
|    Pursuant to COALRR Automated Invariant Engine Audit:                          |
|    - Rule BR-9 (Annexure Classification Invariant): VERIFIED PASSED.              |
|      Gross RoR Area: 524.4500 Acres = Annexure B (94.3500) + Annexure C (430.1000)|
|    - Rule BR-1 (Pan-India One Job per PAN Rule): 100% Cleared (0 Collisions).     |
|    - Rule BR-12 (Four-Eyes Payment Control): Pre-audit sign-off completed.       |
|                                                                                   |
| 3. ABSTRACT OF FINANCIAL SANCTION:                                                |
|    +-----+-----------------------------------------+----------------------------+ |
|    | Sl. | Component                               | Amount (INR)               | |
|    +-----+-----------------------------------------+----------------------------+ |
|    | 01. | Net Land Value (Annexure C)             |           48,22,40,000.00  | |
|    | 02. | Statutory Solatium (100%)               |           48,22,40,000.00  | |
|    | 03. | Additional Market Value (12% p.a.)      |            5,78,68,800.00  | |
|    | 04. | Standing Crops, Trees & Structures      |            6,45,00,000.00  | |
|    +-----+-----------------------------------------+----------------------------+ |
|    |     | TOTAL SANCTION AMOUNT:                  |         1,08,68,48,800.00  | |
|    +-----+-----------------------------------------+----------------------------+ |
|    (In Words: Rupees One Hundred Eight Crore Sixty-Eight Lakh Forty-Eight         |
|     Thousand Eight Hundred Only)                                                  |
|                                                                                   |
| 4. SANCTION ORDER:                                                                |
|    In exercise of delegated powers under CIL Manual of Delegation of Powers        |
|    (Section IV, Item 4.2), Administrative and Financial Sanction is hereby        |
|    accorded for the disbursement of Rs. 1,08,68,48,800.00 subject to strict       |
|    compliance with Form-D disbursement procedures.                                |
|                                                                                   |
| [ QR CODE SEAL ]                                                                  |
| Verification URL: https://coalrr.ecl.gov.in/verify/doc/ECL-SANCT-2026-089         |
| SHA-256 Digest: e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855  |
| Digitally Signed via National Informatics Centre (NIC) e-Sign Token               |
|                                                                                   |
| (General Manager, Land & Revenue)        (Director Technical / P&P, ECL)          |
| Eastern Coalfields Limited               Eastern Coalfields Limited               |
+-----------------------------------------------------------------------------------+
```

---

### 6.3 Output Specification 3: Multi-Tab Formatted Excel Workbook (.xlsx)

Generated dynamically via `export_excel_report` using `ExcelJS`. Styled according to CAG (Comptroller and Auditor General) and CIL Finance standards.

#### Tab 1: `Executive_Summary`
- **Header**: CIL Blue Fill (`#003366`), 14pt Bold White Font.
- **Metadata Card**: Proposal Code, Notification Number, Mining Area, Colliery, Approving Authority, Export Timestamp.
- **KPI Summary Grid**:
  - Total Plots: `612`
  - Total Gross Area: `524.4500 Acres`
  - Cleared Compensation Amount: `₹1,08,68,48,800.00`
  - Total Eligible Payees: `184`
- **Approval Signature Block**: Hash digest of the ledger, generated timestamp, authorized officer PAN.

#### Tab 2: `Payee_Schedule_Form_D`
Contains the precise statutory columns required for electronic bank upload and Form-D ledger recording:

| Sl | Khata No | Plot No | Raiyat / Awardee Name | Share Fraction | Acquired Area (Acres) | Land Class | Base Rate / Acre (₹) | Solatium (100%) (₹) | Total Award Payable (₹) | Payee Bank IFSC | Bank Account No | Masked PAN | Payment Status |
|:---|:---|:---|:---|:---|:---|:---|:---|:---|:---|:---|:---|:---|:---|
| 1 | 104 | 412/1 | Sudhir Chandra Ghosh | 1/2 | 1.2500 | Dhani-I | 12,00,000.00 | 15,00,000.00 | 33,60,000.00 | SBIN0000124 | `XXXXXX4901` | `ABXXXX71K` | APPROVED |
| 2 | 104 | 412/1 | Prabir Kumar Ghosh | 1/2 | 1.2500 | Dhani-I | 12,00,000.00 | 15,00,000.00 | 33,60,000.00 | SBIN0000124 | `XXXXXX4988` | `ABXXXX72L` | APPROVED |
| 3 | 208 | 519 | Nirmal Majhi (ST) | 1/1 | 2.4000 | Baid-II | 8,50,000.00 | 20,40,000.00 | 45,69,600.00 | PUNB0145200 | `XXXXXX1104` | `BZXXXX99M` | APPROVED |

*Styling Rules*: Numeric currency formatted as `₹ #,##,##0.00` (Indian Lakhs/Crores convention). Acreage strictly formatted as `0.0000`. Headers frozen at Row 4. Alternate row zebra striping (`#F8F9FA`).

#### Tab 3: `Audit_BR9_Verification`
Contains the mechanical audit proofs verifying mathematical integrity:

| Plot No | Total RoR Area (T) | Prev Purchased (P) | Available Area (T-P) | Annexure Category | Formula Check | Deviation | Invariant Flag |
|:---|:---|:---|:---|:---|:---|:---|:---|
| 412/1 | 2.5000 | 0.0000 | 2.5000 | ANNEXURE_A | $T == (B + C)$ | 0.0000 | PASS |
| 412/2 | 1.8000 | 1.8000 | 0.0000 | ANNEXURE_B | $T == (B + C)$ | 0.0000 | PASS |
| 519 | 2.4000 | 0.4000 | 2.0000 | ANNEXURE_C | $T == (B + C)$ | 0.0000 | PASS |
| **TOTAL** | **524.4500** | **94.3500** | **430.1000** | - | - | **0.0000** | **ALL CHECKS PASSED** |

---

## 7. Phased Implementation Roadmap (GSD Framework)

The implementation is structured into 4 sequential phases over 7 development weeks using the **Get Stuff Done (GSD)** execution paradigm.

```mermaid
gantt
    title COALRR AI & MCP Implementation Roadmap
    dateFormat  YYYY-MM-DD
    section Phase 1: Core MCP & Excel
    MCP Server Entrypoint & Protocol Types       :2026-11-10, 5d
    Domain Invariant Tools (BR-1, BR-9)         :2026-11-15, 4d
    ExcelJS Multi-Tab Export Engine             :2026-11-19, 5d
    section Phase 2: Sovereign AI
    UniversalLlmAdapter & Dual Fallback         :2026-11-24, 5d
    vLLM / Ollama On-Premises Enclave           :2026-11-29, 4d
    Sovereign Cloud (Sarvam/Krutrim/Bhashini)   :2026-12-03, 5d
    section Phase 3: Shell UI & Stream
    EnterpriseShell Slide-Over Drawer           :2026-12-08, 5d
    SSE Streaming Route POST /api/ai/chat       :2026-12-13, 4d
    Artifact Cards & PDF/XLSX Preview           :2026-12-17, 5d
    section Phase 4: Hardening & Audit
    DPDP Act 2023 PII Masking Pipeline          :2026-12-22, 4d
    Multi-Tier Scope Isolation & authorizeApi   :2026-12-26, 4d
    End-to-End Golden Walks & Load Verification :2026-12-30, 6d
```

### 7.1 Phase Breakdown & Exit Criteria

#### Phase 1: Core MCP Subsystem & Excel Export Engine (Weeks 1-2)
- **Deliverables**:
  - `src/core/mcp/server.ts` initialized with `@modelcontextprotocol/sdk`.
  - Tools registered: `verify_br9_golden_invariant`, `check_employment_eligibility`, `simulate_workflow_transition`.
  - `ExcelCompensationExportService.ts` utilizing `exceljs` with CIL formatting standards.
- **Exit Gate**: Vitest test suite `tests/unit/mcp/core-tools.test.ts` passes with 100% assertions on synthetic 1,000-plot schedules.

#### Phase 2: Sovereign Indian AI & Self-Hosted Provider (Weeks 3-4)
- **Deliverables**:
  - `src/core/ai/UniversalLlmAdapter.ts` supporting tool-calling streaming.
  - vLLM integration testing with Llama-3.3-70B-Instruct running on local GPU cluster.
  - Indian Sovereign Cloud connectors for Sarvam AI and Krutrim.
  - Automated fallback routing when primary vLLM endpoint times out (> 8000ms).
- **Exit Gate**: 100 consecutive end-to-end statutory queries executed with zero unhandled exceptions and full fallback failover demonstration.

#### Phase 3: EnterpriseShell Chat Drawer UI (Weeks 5-6)
- **Deliverables**:
  - `src/shared/components/ai/CoalrrChatDrawer.tsx` integrated into `EnterpriseShell.tsx`.
  - SSE streaming endpoint `POST /api/ai/chat` with tool call event streaming.
  - Markdown message renderer with KaTeX math formula rendering for invariant equations.
  - Download cards for one-click streaming of generated PDFs and Excel workbooks.
- **Exit Gate**: UI renders interactive reasoning stream with `< 250ms` time-to-first-token (TTFT) on local network.

#### Phase 4: Production Hardening, Audit Logging & Verification (Week 7)
- **Deliverables**:
  - Full DPDP Act 2023 compliance audit: PII sanitization in prompt pipeline.
  - Multi-tier scoping validation (`unit_office` vs `area_office` vs `board`).
  - Immutable audit logging in `audit.application_logs` and `audit.immutable_audit_log`.
  - Update `.agent-memory/decisions.md` (DEC-7: Model Context Protocol & Sovereign Indian AI Orchestration Architecture).
- **Exit Gate**: Security sign-off; complete test pass on `npx tsc --noEmit` and schema freshness test.

---

## 8. Statutory Governance, Security & DPDP Act 2023 Compliance Matrix

The COALRR Copilot handles highly sensitive public sector intelligence: land ownership disputes, genealogical family trees, bank accounts for Crore-scale disbursements, and employee identification. The following matrix governs system operation:

| Statutory Mandate | Technical Enforcement Mechanism in COALRR Copilot | Responsible Module / Layer | Compliance Status |
|:---|:---|:---|:---|
| **Data Localization (DPDP Act 2023 Sec 16)** | Pure on-premise execution (vLLM) and Indian Sovereign Cloud (Sarvam/Krutrim) located within Mumbai/Hyderabad data centers. Zero overseas data egress. | `src/core/ai/UniversalLlmAdapter.ts` | **MANDATORY** |
| **PII Minimization (DPDP Act 2023 Sec 6)** | In-flight regex redaction of Aadhaar (`^\d{4}\s\d{4}\s\d{4}$` $\rightarrow$ `XXXX-XXXX-1234`) and PAN (`^[A-Z]{5}\d{4}[A-Z]$` $\rightarrow$ `ABXXXX71K`) before entering LLM context window. | `src/core/security/PiiSanitizerService.ts` | **MANDATORY** |
| **Single Source of Truth (SSoT)** | AI does not maintain local vector store for statutory records; it executes live MCP tool reads directly against the 13 PostgreSQL schemas. | `src/core/mcp/server.ts` | **MANDATORY** |
| **Mathematical Determinism (BR-9)** | Plot area calculations are NEVER performed by generative LLM weights; they are computed by stored PostgreSQL generated columns and verified via `verify_br9_golden_invariant`. | `src/core/compliance/GoldenInvariantService.ts` | **MANDATORY** |
| **One Job Per PAN Invariant (BR-1)** | Pan-subsidiary unique index and global employment nominee pool lookup prevents duplicate job sanctions across Coal India. | `employment.employment_application` & MCP Tool | **MANDATORY** |
| **Append-Only Audit Lineage (BR-6)** | Every Copilot prompt, tool call, reasoning trace, and generated file SHA-256 is appended to `audit.immutable_audit_log` with user ID, IP, and timestamp. | `audit.immutable_audit_log` | **MANDATORY** |
| **Role & Tier Segregation** | API route guards via `authorizeApi('ai.copilot.access')`. Sub-Area managers cannot query proposals outside their assigned mining administrative area. | `src/core/authorization/` + `UserScopeService` | **MANDATORY** |
| **Tamper-Evident Artifact Verification** | All generated PDFs contain an encrypted QR code embedding doc UUID, timestamp, signatory name, and SHA-256 payload checksum. | `src/infrastructure/pdf/PdfGeneratorService.ts` | **MANDATORY** |

---

## 9. Architectural Sign-Off & Next Steps

This Implementation Plan serves as the binding specification for the COALRR AI & MCP Subsystem. Following review:
1. Register **DEC-7** in `.agent-memory/decisions.md` ratifying the MCP protocol and sovereign AI dual-adapter pattern.
2. Initialize Phase 1 execution under the GSD workflow engine.
3. Validate all code changes against `tests/unit/memory/schema-memory-fresh.test.ts`.

---
*COALRR Engineering Architecture Group — Sanctoria & Kolkata — November 2026*
