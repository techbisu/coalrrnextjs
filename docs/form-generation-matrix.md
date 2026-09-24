# Form Generation Matrix

This matrix correlates the document templates found in the database with their respective resolvers in the codebase.

## 1. Active & Configured Templates

These templates have active configurations in the database and corresponding resolvers that are wired in the application (in_degree > 0).

| Template Code | Resolver | In-Degree | DB Fields | DB Signatures | Instances | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `FORM_VII` | `FormVIIResolver` | 2 | 5 | 28 | 2 | Active |
| `FORM_XVI` | `FormXVIResolver` | 1 | 6 | 7 | 3 | Active |
| `FORM_XXII` | `FormXXIIResolver` | 1 | 14 | 7 | 0 | Active (No Instances) |
| `FORM_I` | `FormIResolver` | 1 | 0 | 0 | 0 | Active (No config/instances) |

## 2. Inactive / Dead Resolvers

These resolvers exist in the codebase but have an `in_degree` of 0 in the dependency graph, indicating they are not registered in the `ResolverRegistry` or used anywhere. The database templates also lack configuration fields and signature rules.

| Template Code | Resolver Class | DB Fields | DB Signatures | Instances |
| :--- | :--- | :--- | :--- | :--- |
| `FORM_A` | `FormAResolver` | 0 | 0 | 0 |
| `FORM_B` | `FormBResolver` | 0 | 0 | 0 |
| `FORM_C` | `FormCResolver` | 0 | 0 | 0 |
| `FORM_D` | `FormDCompensationRegisterResolver` | 0 | 0 | 0 |
| `FORM_II` | `FormIIResolver` | 0 | 0 | 0 |
| `FORM_III` | `FormIIIResolver` | 0 | 0 | 0 |
| `FORM_IV` | `FormIVResolver` | 0 | 0 | 0 |
| `FORM_V` | `FormVResolver` | 0 | 0 | 0 |
| `FORM_VI` | `FormVIResolver` | 0 | 0 | 0 |
| `FORM_VIII` | `FormVIIIResolver` | 0 | 0 | 0 |
| `FORM_IX` | `FormIXResolver` | 0 | 0 | 0 |
| `FORM_X` | `FormXResolver` | 0 | 0 | 0 |
| `FORM_XI` | `FormXIResolver` | 0 | 0 | 0 |
| `FORM_XII` | `FormXIIResolver` | 0 | 0 | 0 |
| `FORM_XIII` | `FormXIIIResolver` | 0 | 0 | 0 |
| `FORM_XIV` | `FormXIVResolver` | 0 | 0 | 0 |
| `FORM_XV` | `FormXVResolver` | 0 | 0 | 0 |
| `FORM_XVII` | `FormXVIIResolver` | 0 | 0 | 0 |
| `FORM_XVIII` | `FormXVIIIResolver` | 0 | 0 | 0 |
| `FORM_XXI` | `FormXXIResolver` | 0 | 0 | 0 |
| `FORM_XXIII` | `FormXXIIIResolver` | 0 | 0 | 0 |
| `FORM_XXIV` | `FormXXIVResolver` | 0 | 0 | 0 |
| `FORM_XXVI` | `FormXXVIResolver` | - | - | - |
| `ATTESTATION_FORM` | `AttestationFormResolver` | 0 | 0 | 0 |

*(Note: There is a duplicate `FormXVResolver` in `src/modules/document-engine/application/resolvers/Form-XVResolver.ts` and `FormXVResolver.ts`. Neither is used.)*

## 3. Database Templates Without Resolvers

These template codes exist in the database, but no specific resolver class was found for them in the graph analysis (or they might use a generic resolver).

| Template Code | DB Fields | DB Signatures | Instances |
| :--- | :--- | :--- | :--- |
| `FORM_XX` | 0 | 0 | 0 |
| `FORM_1A` | 0 | 0 | 0 |
| `FORM_1B` | 0 | 0 | 0 |
| `FORM_XIX` | 0 | 0 | 0 |
| `FORM_IV_POSSESSION` | 0 | 0 | 0 |
| `FORM_XVA` | 0 | 0 | 0 |

## Observations

1. **Only 3 templates** (`FORM_VII`, `FORM_XVI`, `FORM_XXII`) are fully configured in the DB with fields and signatures.
2. **Only 2 templates** have generated instances (`FORM_VII`, `FORM_XVI`).
3. There is a large amount of "dead" resolver code for forms that are not actively registered or used.
