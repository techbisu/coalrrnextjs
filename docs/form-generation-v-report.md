# Form-Generation Audit V-Report

**Date:** 2026-09-24
**Scope:** Full-Application Form-Generation Audit
**Focus:** Resolvers, Templates, Instance Lifecycles, and DocxEngine Usage

## Executive Summary

The document-engine architecture correctly implements the `GenerateDocumentUseCase` workflow, cleanly separating database state (instances), template configuration, and document payload generation. However, the system is burdened by a vast amount of "dead" code—numerous resolvers exist in the codebase but are entirely unused, unregistered, or lacking the necessary database configuration to function.

## 1. Resolver and Template Matrix

Based on graph analysis (`in_degree` metrics) and a live DB census:
- **Total Resolvers Found:** 60 implementation classes matching `.*Resolver$`.
- **Configured Templates in DB:** 33 total templates.
- **Actively Used/Configured:** Only 3 templates (`FORM_VII`, `FORM_XVI`, `FORM_XXII`) possess field and signature configurations.
- **Generated Instances:** Only 2 templates (`FORM_VII` and `FORM_XVI`) have any generated instances in the database.
- **Dead Resolvers:** Approximately 24+ resolver classes (e.g., `FormAResolver`, `FormBResolver`) are completely decoupled (0 `in_degree`), not registered in `ResolverRegistry`, and have no corresponding fields or signatures in the database. 
- **Duplication:** There is a duplicate resolver (`FormXVResolver.ts` and `Form-XVResolver.ts`) which needs cleanup.

*(See `docs/form-generation-matrix.md` for the exhaustive mapping.)*

## 2. DocxEngine Usage & Lifecycle Analysis

### Implementation Correctness
The `DocxEngine` is used **PROPERLY** for the templates that are active. 
The lifecycle enforced by `GenerateDocumentUseCase.ts` follows the standard pattern:
1. **Resolution:** It queries `ResolverRegistry` for the specific `IDocumentResolver` based on `template_code`.
2. **Data Gathering:** It resolves fields and injects signatures based on the template's rules in the DB.
3. **State Management:** It creates/updates a `document_instance` in the database, preserving snapshots of the resolved data (`resolver_fields_json`, `resolver_signatures_json`).
4. **Generation:** It delegates the buffer generation to `DocxGeneratorEngine` using the structured data.
5. **Persistence:** It finalizes the process by cleaning up or uploading the generated document.

### Architecture Adherence
- **Pros:** The separation of concerns is maintained. The use cases do not leak ORM logic into the engine, and the engine solely relies on the standard JSON structure provided by the resolvers.
- **Cons:** The `ResolverRegistry` currently contains hardcoded mappings or relies on manual wiring. Because so many resolvers have an `in_degree` of 0, the registry is clearly incomplete or those resolvers are deprecated remnants.

## 3. Recommendations

1. **Purge Dead Resolvers:** Remove all resolver classes that have an `in_degree` of 0 and no backing configuration in the database (e.g., `FormAResolver`, `FormXResolver`). This will significantly reduce the maintenance surface.
2. **Remove Duplicates:** Delete the redundant `Form-XVResolver.ts`.
3. **Registry Automation:** Consider automating the `ResolverRegistry` via metadata reflection or decorators to prevent the disconnect between a resolver existing and it being wired up for use.
4. **Template DB Sync:** A large number of templates exist in the database with 0 fields and 0 signatures. These should be removed if they are not intended to be used, or formally configured if they are upcoming features.
