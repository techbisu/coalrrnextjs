'use client';

import * as React from 'react';

export interface WizardFormData {
  claimant_name: string;
  father_husband_name: string;
  gender: string;
  date_of_birth: string;
  epic_no: string;
  state_lgd: string;
  district_lgd: string;
  block_lgd: string;
  village_lgd: string;
  ps_name: string;
  present_address: string;
  permanent_address: string;
  occupation: string;
  nationality: string;
  religion: string;
  pincode: string;
  caste_category: string;
  bank_name: string;
  bank_branch: string;
  bank_account_number: string;
  bank_ifsc: string;
  prior_compensation_received: boolean;
  prior_compensation_details: string;
  prior_employment_linked: boolean;
  prior_employment_details: string;
  is_free_from_disputes: boolean;
  dispute_details: string;
  dispute_doc_id: string;
  dispute_doc_type: string;
  is_free_from_encumbrances: boolean;
  encumbrance_details: string;
  can_handover_possession: boolean;
  possession_handover_reasons: string;
  opted_monetary_in_lieu_of_employment: boolean;
  monetary_opt_reason: string;
  certified_accurate: boolean;
  state_name?: string;
  district_name?: string;
  block_name?: string;
  ps_name_lgd?: string;
  village_name?: string;
  [key: string]: any;
}

export interface WizardContextType {
  form: WizardFormData;
  setForm: React.Dispatch<React.SetStateAction<WizardFormData>>;
  step: number;
  setStep: React.Dispatch<React.SetStateAction<number>>;
  maxVisited: number;
  setMaxVisited: React.Dispatch<React.SetStateAction<number>>;
  submitting: boolean;
  setSubmitting: React.Dispatch<React.SetStateAction<boolean>>;
  authType: 'pan' | 'aadhaar' | 'epic';
  setAuthType: React.Dispatch<React.SetStateAction<'pan' | 'aadhaar' | 'epic'>>;
  identifier: string;
  setIdentifier: React.Dispatch<React.SetStateAction<string>>;
  otpVerified: boolean;
  setOtpVerified: React.Dispatch<React.SetStateAction<boolean>>;
  showPan: boolean;
  setShowPan: React.Dispatch<React.SetStateAction<boolean>>;
  citizenProfile: any;
  setCitizenProfile: React.Dispatch<React.SetStateAction<any>>;
  touched: Record<string, boolean>;
  setTouched: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  plotEntries: any[];
  setPlotEntries: React.Dispatch<React.SetStateAction<any[]>>;
  fetchedPlots: any[];
  isFetchingPlots: boolean;
  filteredPlots: any[];
  handleSelectPlotFromSearch: (plot: any, preferredSlice?: any) => void;
  removePlotEntry: (index: number) => void;
  updatePlotEntry: (index: number, field: string, value: any) => void;
  uploadedDocs: any;
  setUploadedDocs: React.Dispatch<React.SetStateAction<any>>;
  isFileUploading: boolean;
  setIsFileUploading: React.Dispatch<React.SetStateAction<boolean>>;
  // Plot filter & discovery state (owned by FormIWizardForm.tsx)
  plotFilterNotification: string;
  setPlotFilterNotification: React.Dispatch<React.SetStateAction<string>>;
  plotFilterState: string;
  setPlotFilterState: React.Dispatch<React.SetStateAction<string>>;
  plotFilterDistrict: string;
  setPlotFilterDistrict: React.Dispatch<React.SetStateAction<string>>;
  plotFilterBlock: string;
  setPlotFilterBlock: React.Dispatch<React.SetStateAction<string>>;
  plotFilterMouza: string;
  setPlotFilterMouza: React.Dispatch<React.SetStateAction<string>>;
  plotSearchQuery: string;
  setPlotSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  // Document upload state
  selectedUploadDocType: string;
  setSelectedUploadDocType: React.Dispatch<React.SetStateAction<string>>;
  // Callbacks
  handleProfileDetected: (profile: any) => void;
  DOC_TYPES: Array<{ key: string; label: string; isMandatory: boolean }>;
}

export const WizardContext = React.createContext<WizardContextType | null>(null);

// WizardProvider is a thin pass-through: FormIWizardForm.tsx owns all state and
// passes it in via the `value` prop. This keeps state in one place while making
// it available to lazy-loaded step components through useWizard().
export function WizardProvider({
  value,
  children,
}: {
  value: WizardContextType;
  children: React.ReactNode;
}) {
  return (
    <WizardContext.Provider value={value}>
      {children}
    </WizardContext.Provider>
  );
}

export function useWizard() {
  const ctx = React.useContext(WizardContext);
  if (!ctx) {
    throw new Error('useWizard must be used within a WizardProvider');
  }
  return ctx;
}
