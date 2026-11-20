/**
 * PAF Census Supporting Document Type Tags
 * 
 * Used to categorize uploaded supporting documents in PAF Census registration.
 * These tags enable filtering, search, and automated validation of required documents.
 * 
 * Each tag maps to a specific document type required for PAF Census verification.
 * 
 * @module PAF_CENSUS_DOC_TYPES
 */

export const PAF_CENSUS_DOC_TYPES = {
  // Identity & Verification Documents
  PAN_CARD: 'PAN_CARD',                    // PAN card scan/photo
  AADHAAR_CARD: 'AADHAAR_CARD',            // Aadhaar card scan/photo
  VOTER_ID: 'VOTER_ID',                    // Voter ID card
  
  // Bank & Financial Documents
  BANK_PASSBOOK: 'BANK_PASSBOOK',          // Bank passbook scan
  CANCELLED_CHEQUE: 'CANCELLED_CHEQUE',    // Cancelled cheque
  BANK_STATEMENT: 'BANK_STATEMENT',        // Bank statement (last 6 months)
  
  // Social Category Certificates
  CASTE_CERTIFICATE: 'CASTE_CERTIFICATE',  // SC/ST/OBC caste certificate
  BPL_CERTIFICATE: 'BPL_CERTIFICATE',      // Below Poverty Line certificate
  INCOME_CERTIFICATE: 'INCOME_CERTIFICATE', // Income certificate
  
  // Disability & Special Category
  DISABILITY_CERTIFICATE: 'DISABILITY_CERTIFICATE', // Disability certificate
  FEMALE_HEADED_CERT: 'FEMALE_HEADED_CERT', // Female-headed household certificate
  
  // Land & Property Documents
  LAND_TITLE_DEED: 'LAND_TITLE_DEED',      // Land title deed
  ROR_COPY: 'ROR_COPY',                    // Record of Rights copy
  MUTATION_CERT: 'MUTATION_CERT',          // Mutation certificate
  NOC_FROM_AUTHORITY: 'NOC_FROM_AUTHORITY', // NOC from relevant authority
  
  // Asset & Structure Verification
  STRUCTURE_PHOTO: 'STRUCTURE_PHOTO',      // Geo-tagged photo of surveyed structure
  ASSET_PHOTO: 'ASSET_PHOTO',              // Photo of surveyed asset (tree, crop, water)
  ASSET_VALUATION_DOC: 'ASSET_VALUATION_DOC', // Asset measurement/valuation document

  // Agency Imports
  AGENCY_SURVEY_DATA: 'AGENCY_SURVEY_DATA', // Field agency raw survey data file (CSV/JSON)
  
  // Employment & Income
  EMPLOYMENT_CERT: 'EMPLOYMENT_CERT',      // Employment certificate
  SALARY_SLIP: 'SALARY_SLIP',              // Salary slip
  ITR_COPY: 'ITR_COPY',                    // Income Tax Return copy
  
  // Family & Relationship
  FAMILY_PHOTO: 'FAMILY_PHOTO',            // Family photograph
  RELATIONSHIP_CERT: 'RELATIONSHIP_CERT',  // Relationship certificate (for dependents)
  DEATH_CERT: 'DEATH_CERT',                // Death certificate (for widowed members)
  MARRIAGE_CERT: 'MARRIAGE_CERT',          // Marriage certificate
  
  // Other Supporting Documents
  AFFIDAVIT: 'AFFIDAVIT',                  // Self-declaration affidavit
  RESIDENCE_PROOF: 'RESIDENCE_PROOF',      // Residence proof
  OTHER: 'OTHER',                          // Other supporting document
} as const;

/**
 * Human-readable labels for each document type
 * Used in UI dropdowns and tooltips
 */
export const PAF_CENSUS_DOC_TYPE_LABELS: Record<string, string> = {
  [PAF_CENSUS_DOC_TYPES.PAN_CARD]: 'PAN Card',
  [PAF_CENSUS_DOC_TYPES.AADHAAR_CARD]: 'Aadhaar Card',
  [PAF_CENSUS_DOC_TYPES.VOTER_ID]: 'Voter ID',
  [PAF_CENSUS_DOC_TYPES.BANK_PASSBOOK]: 'Bank Passbook',
  [PAF_CENSUS_DOC_TYPES.CANCELLED_CHEQUE]: 'Cancelled Cheque',
  [PAF_CENSUS_DOC_TYPES.BANK_STATEMENT]: 'Bank Statement',
  [PAF_CENSUS_DOC_TYPES.CASTE_CERTIFICATE]: 'Caste Certificate',
  [PAF_CENSUS_DOC_TYPES.BPL_CERTIFICATE]: 'BPL Certificate',
  [PAF_CENSUS_DOC_TYPES.INCOME_CERTIFICATE]: 'Income Certificate',
  [PAF_CENSUS_DOC_TYPES.DISABILITY_CERTIFICATE]: 'Disability Certificate',
  [PAF_CENSUS_DOC_TYPES.FEMALE_HEADED_CERT]: 'Female-Headed Certificate',
  [PAF_CENSUS_DOC_TYPES.LAND_TITLE_DEED]: 'Land Title Deed',
  [PAF_CENSUS_DOC_TYPES.ROR_COPY]: 'Record of Rights (RoR) Copy',
  [PAF_CENSUS_DOC_TYPES.MUTATION_CERT]: 'Mutation Certificate',
  [PAF_CENSUS_DOC_TYPES.NOC_FROM_AUTHORITY]: 'NOC from Authority',
  [PAF_CENSUS_DOC_TYPES.STRUCTURE_PHOTO]: 'Structure Photo',
  [PAF_CENSUS_DOC_TYPES.ASSET_PHOTO]: 'Asset Photo',
  [PAF_CENSUS_DOC_TYPES.ASSET_VALUATION_DOC]: 'Asset Valuation Document',
  [PAF_CENSUS_DOC_TYPES.AGENCY_SURVEY_DATA]: 'Agency Survey Data',
  [PAF_CENSUS_DOC_TYPES.EMPLOYMENT_CERT]: 'Employment Certificate',
  [PAF_CENSUS_DOC_TYPES.SALARY_SLIP]: 'Salary Slip',
  [PAF_CENSUS_DOC_TYPES.ITR_COPY]: 'Income Tax Return Copy',
  [PAF_CENSUS_DOC_TYPES.FAMILY_PHOTO]: 'Family Photograph',
  [PAF_CENSUS_DOC_TYPES.RELATIONSHIP_CERT]: 'Relationship Certificate',
  [PAF_CENSUS_DOC_TYPES.DEATH_CERT]: 'Death Certificate',
  [PAF_CENSUS_DOC_TYPES.MARRIAGE_CERT]: 'Marriage Certificate',
  [PAF_CENSUS_DOC_TYPES.AFFIDAVIT]: 'Affidavit / Self-Declaration',
  [PAF_CENSUS_DOC_TYPES.RESIDENCE_PROOF]: 'Residence Proof',
  [PAF_CENSUS_DOC_TYPES.OTHER]: 'Other Document',
};

/**
 * Required documents per PAF category (for validation)
 * Maps category -> required document types
 */
export const PAF_CATEGORY_REQUIRED_DOCS: Record<string, PafCensusDocType[]> = {
  LANDOWNER: [
    PAF_CENSUS_DOC_TYPES.PAN_CARD,
    PAF_CENSUS_DOC_TYPES.AADHAAR_CARD,
    PAF_CENSUS_DOC_TYPES.LAND_TITLE_DEED,
    PAF_CENSUS_DOC_TYPES.ROR_COPY,
  ],
  TENANT: [
    PAF_CENSUS_DOC_TYPES.PAN_CARD,
    PAF_CENSUS_DOC_TYPES.AADHAAR_CARD,
    PAF_CENSUS_DOC_TYPES.RESIDENCE_PROOF,
  ],
  AGRICULTURAL_LABOURER: [
    PAF_CENSUS_DOC_TYPES.PAN_CARD,
    PAF_CENSUS_DOC_TYPES.AADHAAR_CARD,
    PAF_CENSUS_DOC_TYPES.EMPLOYMENT_CERT,
  ],
  OTHER: [
    PAF_CENSUS_DOC_TYPES.PAN_CARD,
    PAF_CENSUS_DOC_TYPES.AADHAAR_CARD,
  ],
};

/**
 * UI-friendly grouped document types for dropdowns
 */
export const PAF_CENSUS_DOC_TYPE_GROUPS = [
  {
    group: 'Identity & Verification',
    items: [
      PAF_CENSUS_DOC_TYPES.PAN_CARD,
      PAF_CENSUS_DOC_TYPES.AADHAAR_CARD,
      PAF_CENSUS_DOC_TYPES.VOTER_ID,
    ],
  },
  {
    group: 'Bank & Financial',
    items: [
      PAF_CENSUS_DOC_TYPES.BANK_PASSBOOK,
      PAF_CENSUS_DOC_TYPES.CANCELLED_CHEQUE,
      PAF_CENSUS_DOC_TYPES.BANK_STATEMENT,
    ],
  },
  {
    group: 'Social Category Certificates',
    items: [
      PAF_CENSUS_DOC_TYPES.CASTE_CERTIFICATE,
      PAF_CENSUS_DOC_TYPES.BPL_CERTIFICATE,
      PAF_CENSUS_DOC_TYPES.INCOME_CERTIFICATE,
    ],
  },
  {
    group: 'Special Category',
    items: [
      PAF_CENSUS_DOC_TYPES.DISABILITY_CERTIFICATE,
      PAF_CENSUS_DOC_TYPES.FEMALE_HEADED_CERT,
    ],
  },
  {
    group: 'Land & Property',
    items: [
      PAF_CENSUS_DOC_TYPES.LAND_TITLE_DEED,
      PAF_CENSUS_DOC_TYPES.ROR_COPY,
      PAF_CENSUS_DOC_TYPES.MUTATION_CERT,
      PAF_CENSUS_DOC_TYPES.NOC_FROM_AUTHORITY,
    ],
  },
  {
    group: 'Asset & Structure Verification',
    items: [
      PAF_CENSUS_DOC_TYPES.STRUCTURE_PHOTO,
      PAF_CENSUS_DOC_TYPES.ASSET_PHOTO,
      PAF_CENSUS_DOC_TYPES.ASSET_VALUATION_DOC,
    ],
  },
  {
    group: 'Agency Survey',
    items: [
      PAF_CENSUS_DOC_TYPES.AGENCY_SURVEY_DATA,
    ],
  },
  {
    group: 'Employment & Income',
    items: [
      PAF_CENSUS_DOC_TYPES.EMPLOYMENT_CERT,
      PAF_CENSUS_DOC_TYPES.SALARY_SLIP,
      PAF_CENSUS_DOC_TYPES.ITR_COPY,
    ],
  },
  {
    group: 'Family & Relationship',
    items: [
      PAF_CENSUS_DOC_TYPES.FAMILY_PHOTO,
      PAF_CENSUS_DOC_TYPES.RELATIONSHIP_CERT,
      PAF_CENSUS_DOC_TYPES.DEATH_CERT,
      PAF_CENSUS_DOC_TYPES.MARRIAGE_CERT,
    ],
  },
  {
    group: 'Other',
    items: [
      PAF_CENSUS_DOC_TYPES.AFFIDAVIT,
      PAF_CENSUS_DOC_TYPES.RESIDENCE_PROOF,
      PAF_CENSUS_DOC_TYPES.OTHER,
    ],
  },
] as const;

/**
 * Type for PAF Census document type
 */
export type PafCensusDocType = typeof PAF_CENSUS_DOC_TYPES[keyof typeof PAF_CENSUS_DOC_TYPES];

/**
 * Helper to validate if a tag is a valid PAF Census document type
 */
export function isValidPafCensusDocType(tag: string): tag is PafCensusDocType {
  return Object.values(PAF_CENSUS_DOC_TYPES).includes(tag as PafCensusDocType);
}

/**
 * Helper to get required documents for a PAF category
 */
export function getRequiredDocsForCategory(category: string): PafCensusDocType[] {
  return PAF_CATEGORY_REQUIRED_DOCS[category] || PAF_CATEGORY_REQUIRED_DOCS.OTHER;
}