'use client';

import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent } from '@/shared/components/ui/dialog';
import { Button } from '@/shared/components/ui/button';
import { Loader2, FileText, ChevronRight, ChevronLeft, PenTool, AlertCircle, X, Download, CheckCircle2, ChevronDown, ShieldCheck } from 'lucide-react';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Badge } from '@/shared/components/ui/badge';
import { Separator } from '@/shared/components/ui/separator';
import { DynamicForm } from './DynamicForm';
import { FilePreview } from '@/modules/file-management/components/FilePreview';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { isPrivileged } from '@/core/authorization/privilege';

interface DocumentWorkspaceModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  templateCode: string;
  businessId: string;
  extraData?: Record<string, any>;
  contextId?: string;
}

export function DocumentWorkspaceModal({ isOpen, onOpenChange, templateCode, businessId, extraData, contextId }: DocumentWorkspaceModalProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  const [instanceId, setInstanceId] = useState<string | null>(null);
  const [fileId, setFileId] = useState<string | null>(null);
  const [fields, setFields] = useState<any[]>([]);
  const [savedValues, setSavedValues] = useState<Record<string, any>>({});
  
  const [signatureRules, setSignatureRules] = useState<any[]>([]);
  const [appliedSignatures, setAppliedSignatures] = useState<any[]>([]);
  const [userPermissions, setUserPermissions] = useState<string[]>([]);
  const [userName, setUserName] = useState<string>('');
  const [currentState, setCurrentState] = useState<string>('Drafting');
  const [signatureInput, setSignatureInput] = useState<string>('');
  const [isSigning, setIsSigning] = useState<boolean>(false);
  const [reviews, setReviews] = useState<any[]>([]);
  const [reviewComment, setReviewComment] = useState<string>('');
  const [isReviewing, setIsReviewing] = useState<boolean>(false);

  const [isFormCollapsed, setIsFormCollapsed] = useState<boolean>(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setInstanceId(null);
      setFileId(null);
      setFields([]);
      setSavedValues({});
      setSignatureRules([]);
      setAppliedSignatures([]);
      setUserPermissions([]);
      setSignatureInput('');
      setCurrentState('Drafting');
      setIsFormCollapsed(false);
      setError(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && templateCode && businessId) {
      setLoading(true);
      setError(null);
      fetch('/api/document-engine/workspace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateCode, applicationId: businessId, extraData, contextId })
      })
        .then(async (res) => {
          if (!res.ok) {
            const errText = await res.text().catch(() => '');
            let parsedErr = '';
            try {
              parsedErr = JSON.parse(errText)?.error || errText;
            } catch {
              parsedErr = errText;
            }
            throw new Error(parsedErr || `Failed to fetch workspace (HTTP ${res.status})`);
          }
          return res.json();
        })
        .then((res) => {
          if (res.success && res.instance) {
            setInstanceId(res.instance.id);
            setFileId(res.instance.generated_docx_path || null);
            setFields(res.fields || []);
            setSavedValues((res.instance.form_data as Record<string, any>) || {});
            setSignatureRules(res.signatures || []);
            setAppliedSignatures(res.instance.signature_data || []);
            setUserPermissions(res.userPermissions || []);
            setUserName(res.userName || res.userEmail || 'Authorized Signee');
            setCurrentState(res.currentState || 'Drafting');
            setReviews(res.instance.review_data || []);

            const noFields = !res.fields || res.fields.length === 0;
            if (noFields) {
              setSidebarOpen(false);
              if (!res.instance.generated_docx_path) {
                handleGenerate(res.instance.id);
              }
            } else {
              setSidebarOpen(true);
            }
          } else {
            setError(res.error || "Failed to start workspace");
          }
        })
        .catch((err) => {
          console.error('[DocumentWorkspaceModal] Fetch error:', err);
          setError(err.message || 'Failed to connect to workspace API');
        })
        .finally(() => {
          setLoading(false);
        });
    }
  }, [isOpen, templateCode, businessId]);

  const pollWorkspace = (instId: string, attempt = 1, maxAttempts = 10) => {
    fetch('/api/document-engine/workspace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ templateCode, applicationId: businessId, extraData })
    })
      .then(res => res.json())
      .then(res => {
        if (res.success && res.instance) {
          if (res.instance.status === 'FAILED') {
            setIsGenerating(false);
            toast.error("Document generation failed. Please check proposal data and try again.");
            return;
          }
          const docPath = res.instance.generated_docx_path || res.instance.file_id;
          if (docPath) {
            setFileId(docPath);
            setIsGenerating(false);
            toast.success("Document generated successfully!");
            return;
          }
          if (res.instance.signature_data) {
            setAppliedSignatures(res.instance.signature_data);
          }
        }
        if (attempt < maxAttempts) {
          setTimeout(() => pollWorkspace(instId, attempt + 1, maxAttempts), 1500);
        } else {
          setIsGenerating(false);
          toast.error("Document generation is taking longer than expected. Please refresh or try again.");
        }
      })
      .catch((err) => {
        console.error('[pollWorkspace] Error:', err);
        if (attempt < maxAttempts) {
          setTimeout(() => pollWorkspace(instId, attempt + 1, maxAttempts), 1500);
        } else {
          setIsGenerating(false);
        }
      });
  };

  const handleGenerate = async (idToUse = instanceId) => {
    if (!idToUse) return;
    setIsGenerating(true);
    try {
      const res = await fetch('/api/document-engine/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instanceId: idToUse })
      });
      const data = await res.json();
      if (data.success) {
        if (data.fileId) {
          setFileId(data.fileId);
          setIsGenerating(false);
          toast.success("Document generated successfully");
        } else {
          toast.info("Document generation in progress...");
          setTimeout(() => pollWorkspace(idToUse, 1, 10), 1000);
        }
      } else {
        setIsGenerating(false);
        toast.error("Failed to generate document: " + (data.error || 'Unknown error'));
      }
    } catch (err: any) {
      setIsGenerating(false);
      toast.error("Failed to generate document: " + err.message);
    }
  };

  const handleSignDocument = async (roleToSign: string) => {
    if (!instanceId) return;
    const signText = signatureInput.trim() || userName || 'Signed & Vetted';
    setIsSigning(true);
    try {
      const res = await fetch('/api/document-engine/sign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instanceId, role: roleToSign, signatureText: signText })
      });
      const data = await res.json();
      if (data.success) {
        toast.success(`Document signed as ${roleToSign.replace(/_/g, ' ')}`);
        setAppliedSignatures(data.signatures || []);
        setSignatureInput('');
        if (data.fileId) {
          setFileId(data.fileId);
        } else {
          setTimeout(() => pollWorkspace(instanceId), 1000);
        }
      } else {
        toast.error(data.error || 'Failed to sign document');
      }
    } catch (err: any) {
      toast.error('Failed to sign document: ' + err.message);
    } finally {
      setIsSigning(false);
    }
  };

  const handleReviewDocument = async (decision: 'APPROVED' | 'REVISION_REQUESTED') => {
    if (!instanceId) return;
    setIsReviewing(true);
    try {
      const res = await fetch('/api/document-engine/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instanceId, decision, comment: reviewComment })
      });
      const data = await res.json();
      if (data.success) {
        toast.success(`Document review recorded: ${decision}`);
        setReviews(data.reviews || []);
        setReviewComment('');
      } else {
        toast.error(data.error || 'Failed to record review');
      }
    } catch (err: any) {
      toast.error('Failed to submit review: ' + err.message);
    } finally {
      setIsReviewing(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!fileId) return;
    setIsDownloadingPdf(true);
    try {
      const response = await fetch(`/api/files/${fileId}/download?format=pdf`);
      if (!response.ok) throw new Error('Download failed');
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${templateCode}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err) {
      console.error(err);
      alert('Failed to download PDF.');
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const [isDownloadingDocx, setIsDownloadingDocx] = useState(false);

  const canDownloadDocx =
    userPermissions.includes('document.download_docx') ||
    userPermissions.includes('document.edit') ||
    userPermissions.includes('document.generate') ||
    isPrivileged({ permissions: userPermissions });

  const handleDownloadDocx = async () => {
    if (!fileId) return;
    if (!canDownloadDocx) {
      toast.error('Forbidden: Requires permission document.download_docx to download raw DOCX files');
      return;
    }
    setIsDownloadingDocx(true);
    try {
      const response = await fetch(`/api/files/${fileId}/download`);
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || 'Download failed');
      }
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${templateCode}.docx`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      toast.success('Downloaded DOCX file successfully');
    } catch (err: any) {
      toast.error(err.message || 'Failed to download DOCX');
    } finally {
      setIsDownloadingDocx(false);
    }
  };

  // Exact signature gating — mirrors document-engine/sign server checks.
  const hasSigningPermission = 
    userPermissions.includes('document.sign') ||
    userPermissions.includes('workflow.approve') ||
    userPermissions.includes('proposal.approve') ||
    isPrivileged({ permissions: userPermissions });

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-none sm:max-w-none md:max-w-none w-screen h-screen m-0 p-0 rounded-none overflow-hidden flex flex-col bg-muted border-0">
        
        {/* Header */}
        <header className="h-16 bg-white/95 backdrop-blur border-b flex items-center justify-between px-6 shrink-0 z-10 shadow-sm">
          <div className="flex items-center gap-4">
            <div className="bg-primary/10 p-2 rounded-lg shadow-sm">
              <FileText className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h2 className="font-semibold text-lg tracking-tight text-foreground leading-tight">Document Workspace</h2>
              <div className="flex items-center gap-1 mt-0.5">
                <span className="text-xs text-muted-foreground">Editing</span>
                <Badge variant="secondary" className="font-mono text-xs px-1.5 py-0 shadow-none h-4 bg-muted text-muted-foreground">{templateCode}</Badge>
              </div>
            </div>
          </div>
          
          <div className="flex items-center gap-4">
            {fileId && (
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={handleDownloadPdf} disabled={isDownloadingPdf} className="shadow-sm transition-all duration-200 bg-white text-info-soft-foreground hover:text-info hover:bg-info-soft border-info text-xs">
                  {isDownloadingPdf ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Download className="w-3.5 h-3.5 mr-1.5" />}
                  Download PDF
                </Button>

                {canDownloadDocx && (
                  <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={handleDownloadDocx} 
                    disabled={isDownloadingDocx} 
                    title="Download editable DOCX template"
                    className="shadow-sm transition-all duration-200 text-xs bg-white text-info-soft-foreground hover:text-info-soft-foreground hover:bg-info-soft border-info"
                  >
                    {isDownloadingDocx ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <FileText className="w-3.5 h-3.5 mr-1.5" />}
                    Download DOCX
                  </Button>
                )}

                <Button size="sm" onClick={() => handleGenerate()} disabled={isGenerating} className="shadow-sm transition-all duration-200 text-xs">
                  {isGenerating ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <PenTool className="w-3.5 h-3.5 mr-1.5" />}
                  Regenerate
                </Button>
              </div>
            )}
            
            <Separator orientation="vertical" className="h-8" />
            
            <Button 
              variant="outline" 
              size="icon" 
              onClick={() => setSidebarOpen(!sidebarOpen)}
              title={sidebarOpen ? "Collapse Sidebar" : "Expand Sidebar"}
              className="text-muted-foreground hover:text-foreground bg-muted"
            >
              {sidebarOpen ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </Button>
            
            <Separator orientation="vertical" className="h-6 mx-1" />
            
            <Button 
              variant="ghost" 
              size="icon" 
              onClick={() => onOpenChange(false)}
              title="Close"
              className="text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
            >
              <X className="w-5 h-5" />
            </Button>
          </div>
        </header>

        {/* Body */}
        <div className="flex-1 flex overflow-hidden relative">
          
          {/* Left Area: Document Preview */}
          <div className="flex-1 h-full overflow-hidden bg-muted/50 flex flex-col relative">
            {loading ? (
              <div className="flex-1 flex items-center justify-center">
                <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
              </div>
            ) : error ? (
              <div className="flex-1 flex items-center justify-center p-8">
                <Card className="max-w-md w-full border-destructive/20 shadow-sm">
                  <CardHeader className="text-center pb-4">
                    <div className="mx-auto bg-destructive/10 p-3 rounded-full w-12 h-12 flex items-center justify-center mb-2">
                      <AlertCircle className="w-6 h-6 text-destructive" />
                    </div>
                    <CardTitle className="text-destructive">Workspace Error</CardTitle>
                    <CardDescription>{error}</CardDescription>
                  </CardHeader>
                </Card>
              </div>
            ) : fileId ? (
              <FilePreview 
                file_id={fileId} 
                mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document" 
                original_name={`${templateCode}.docx`}
                className="flex-1 w-full h-full overflow-hidden"
              />
            ) : (
              <div className="flex-1 flex items-center justify-center p-8">
                <Card className="max-w-md w-full shadow-sm text-center border-border/60 bg-white/50 backdrop-blur">
                  <CardContent className="pt-10 pb-8 flex flex-col items-center">
                    <div className="bg-primary/5 p-4 rounded-full mb-4">
                      <FileText className="w-10 h-10 text-primary/40" />
                    </div>
                    <h3 className="font-semibold text-xl mb-2 text-foreground">No Document Generated Yet</h3>
                    <p className="text-sm text-muted-foreground mb-6">
                      {fields.length > 0 
                        ? "Please fill out the required information in the sidebar and click Generate when ready."
                        : "Click the generate button below to create your document."}
                    </p>
                    <Button onClick={() => handleGenerate()} disabled={isGenerating} className="shadow-sm">
                      {isGenerating ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <PenTool className="w-4 h-4 mr-2" />}
                      Generate Document
                    </Button>
                  </CardContent>
                </Card>
              </div>
            )}
          </div>

          {/* Right Area: Form & Signatures */}
          <div 
            className={cn(
              "h-full bg-muted/30 border-l shadow-[inset_1px_0_0_0_rgba(0,0,0,0.05)] transition-all duration-300 ease-in-out shrink-0 z-10 flex flex-col relative overflow-hidden",
              sidebarOpen ? "w-[450px]" : "w-0 overflow-hidden opacity-0"
            )}
          >
            <div className="flex-1 overflow-y-auto p-6 space-y-6 max-h-full [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:bg-muted300 [&::-webkit-scrollbar-thumb]:rounded">
              
              {/* Dynamic Form Section (Collapsible) */}
              {fields.length > 0 && instanceId && (
                <Card className="shadow-sm overflow-hidden border-border/60 bg-white transition-all duration-200">
                  <CardHeader 
                    className="p-4 bg-muted/80 border-b flex flex-row items-center justify-between cursor-pointer hover:bg-muted/80 transition-colors select-none"
                    onClick={() => setIsFormCollapsed(!isFormCollapsed)}
                  >
                    <div>
                      <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
                        <span>Additional Information</span>
                        {isFormCollapsed && <Badge variant="outline" className="text-xs text-success-soft-foreground bg-success-soft border-success font-normal">Submitted</Badge>}
                      </CardTitle>
                      <CardDescription className="text-xs mt-0.5">
                        {isFormCollapsed ? "Click to expand and modify form fields" : "Required inputs for generating document placeholders"}
                      </CardDescription>
                    </div>
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground shrink-0">
                      {isFormCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4 rotate-90" />}
                    </Button>
                  </CardHeader>
                  
                  {!isFormCollapsed && (
                    <CardContent className="p-5">
                      <DynamicForm 
                        instanceId={instanceId} 
                        fields={fields}
                        defaultValues={savedValues}
                        onSuccess={() => {
                          toast.success('Form saved successfully. Auto-collapsing section…');
                          setIsFormCollapsed(true);
                          handleGenerate();
                        }} 
                      />
                    </CardContent>
                  )}
                </Card>
              )}

              {/* Document Review & Vetting Section */}
              {fileId && (
                <Card className="shadow-sm overflow-hidden border-info/80 bg-white">
                  <CardHeader className="p-4 bg-info-soft/60 border-b border-info">
                    <CardTitle className="text-base font-semibold text-info-soft-foreground flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-info-soft-foreground" />
                        <span>Document Review & Approval</span>
                      </div>
                      <Badge variant="outline" className={cn(
                        "text-xs font-mono",
                        reviews.some((r: any) => r.decision === 'APPROVED') 
                          ? "bg-success-soft text-success-soft-foreground border-success"
                          : "bg-info-soft text-info-soft-foreground border-info"
                      )}>
                        {reviews.some((r: any) => r.decision === 'APPROVED') ? 'Approved' : 'Pending Review'}
                      </Badge>
                    </CardTitle>
                    <CardDescription className="text-xs text-info-soft-foreground mt-1">
                      Official document vetting stage. Authorized reviewers approve content prior to signing.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-4 space-y-3">
                    {/* Review Decision History */}
                    {reviews.length > 0 && (
                      <div className="space-y-2 mb-3">
                        <span className="text-xs font-semibold text-foreground uppercase tracking-wide">Review History</span>
                        {reviews.map((rev: any, idx: number) => (
                          <div key={idx} className={cn(
                            "p-2.5 rounded-lg border text-xs space-y-1",
                            rev.decision === 'APPROVED' ? "bg-success-soft/50 border-success text-success-soft-foreground900" :
                            rev.decision === 'REVISION_REQUESTED' ? "bg-warning-soft/50 border-warning text-warning-soft-foreground" :
                            "bg-muted border-border text-foreground"
                          )}>
                            <div className="flex items-center justify-between font-medium">
                              <span>{rev.reviewerName || 'Reviewer'}</span>
                              <Badge variant="outline" className="text-xs uppercase font-mono">
                                {rev.decision}
                              </Badge>
                            </div>
                            {rev.comment && <p className="text-xs italic opacity-90">"{rev.comment}"</p>}
                            <div className="text-xs opacity-60 text-right">
                              {rev.timestamp ? new Date(rev.timestamp).toLocaleString('en-IN') : ''}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Reviewer Action Form */}
                    {(
                      userPermissions.includes(`${templateCode.toLowerCase()}.review`) ||
                      userPermissions.includes('document.review') ||
                      userPermissions.includes('workflow.approve') ||
                      isPrivileged({ permissions: userPermissions })
                    ) ? (
                      <div className="space-y-2 pt-2 border-t border-info">
                        <textarea
                          value={reviewComment}
                          onChange={(e) => setReviewComment(e.target.value)}
                          placeholder="Optional review remarks / notes…"
                          className="w-full text-xs p-2.5 rounded-md border border-border focus:outline-none focus:ring-1 focus:ring-info min-h-[60px] resize-none"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-xs border-warning text-warning hover:bg-warning-soft h-8"
                            disabled={isReviewing}
                            onClick={() => handleReviewDocument('REVISION_REQUESTED')}
                          >
                            Request Revision
                          </Button>
                          <Button
                            size="sm"
                            className="text-xs bg-info-solid hover:bg-info-soft text-white h-8 shadow-sm"
                            disabled={isReviewing}
                            onClick={() => handleReviewDocument('APPROVED')}
                          >
                            Approve Document
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground italic">
                        Requires permission <code className="bg-muted px-1 py-0.5 rounded font-mono text-xs ">{templateCode.toLowerCase()}.review</code> to submit review.
                      </p>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* Authorized Signatures & Vetting Section (Sequential Role-Based Execution) */}
              {signatureRules.length > 0 && (
                <Card className="shadow-sm overflow-hidden border-info/80 bg-white">
                  <CardHeader className="p-4 bg-info-soft/60 border-b border-info">
                    <CardTitle className="text-base font-semibold text-info flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-info" />
                        <span>Workflow Signatures</span>
                      </div>
                      <Badge variant="outline" className="bg-white text-info border-info text-xs font-mono">
                        {appliedSignatures.length}/{signatureRules.length} Signed
                      </Badge>
                    </CardTitle>
                    <CardDescription className="text-xs text-info mt-1">
                      Sequential approval workflow ({templateCode}). Previous signatures must be completed before next role can sign.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-4 space-y-3">
                    {(() => {
                      // Sort rules by display_order sequentially
                      const sortedRules = [...signatureRules].sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
                      
                      return sortedRules.map((rule: any, index: number) => {
                        const isSigned = appliedSignatures.some((s: any) => s.role === rule.role || s.sig_permission === rule.sig_permission);
                        const signedEntry = appliedSignatures.find((s: any) => s.role === rule.role || s.sig_permission === rule.sig_permission);

                        // Check if this signature belongs to the current workflow stage
                        const isRuleForCurrentStage = !rule.workflow_state || !currentState || rule.workflow_state.toLowerCase() === currentState.toLowerCase();

                        // Check if all previous required steps are completed
                        let isUnlocked = true;
                        let blockedByRole = '';
                        for (let k = 0; k < index; k++) {
                          const prev = sortedRules[k];
                          const prevPerm = prev.sig_permission || prev.role;
                          if (prev.is_required && !appliedSignatures.some((s: any) => (s.sig_permission || s.role) === prevPerm)) {
                            isUnlocked = false;
                            blockedByRole = prevPerm;
                            break;
                          }
                        }

                        // rule.sig_permission maintains the exact permission name (e.g. form_xxii.sign.area_land_cell_member)
                        const permName = rule.sig_permission || rule.role;
                        const labelText = permName.includes('.sign.') 
                          ? permName.split('.sign.')[1].replace(/_/g, ' ') 
                          : permName.replace(/_/g, ' ');
                        
                        const canCurrentUserSign = 
                          isRuleForCurrentStage && (
                            userPermissions.includes(permName) ||
                            userPermissions.includes('document.sign') ||
                            isPrivileged({ permissions: userPermissions })
                          );

                        return (
                          <div 
                            key={rule.id || rule.role} 
                            className={cn(
                              "p-3.5 rounded-lg border transition-all flex flex-col gap-2",
                              isSigned 
                                ? "border-success bg-success-soft/40" 
                                : !isRuleForCurrentStage
                                  ? "border-border bg-muted/50 opacity-80"
                                  : isUnlocked && canCurrentUserSign
                                    ? "border-info bg-info-soft/30 shadow-sm ring-1 ring-info/20"
                                    : isUnlocked
                                      ? "border-border bg-muted/50"
                                      : "border-border bg-muted/60 opacity-75"
                            )}
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className="w-5 h-5 rounded-full bg-muted200 text-foreground font-mono text-xs flex items-center justify-center font-bold">
                                  {index + 1}
                                </span>
                                <span className="font-semibold text-xs text-foreground uppercase tracking-wide">
                                  {labelText}
                                </span>
                              </div>

                              {isSigned ? (
                                <Badge className="bg-success-soft text-success-soft-foreground hover:bg-success-soft text-xs gap-1 font-normal border border-success">
                                  <CheckCircle2 className="w-3 h-3 text-success" /> Signed
                                </Badge>
                              ) : !isRuleForCurrentStage ? (
                                <Badge variant="outline" className="text-xs text-muted-foreground border-border bg-muted font-normal">
                                  Stage: {rule.workflow_state}
                                </Badge>
                              ) : !isUnlocked ? (
                                <Badge variant="outline" className="text-xs text-muted-foreground border-border bg-muted200/50 font-normal">
                                  Locked (Step {index} Pending)
                                </Badge>
                              ) : canCurrentUserSign ? (
                                <Badge className="bg-info-solid text-info-foreground text-xs font-normal animate-pulse">
                                  Action Required
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-xs text-brand-foreground-strong border-warning bg-warning-soft font-normal">
                                  Awaiting Signee
                                </Badge>
                              )}
                            </div>

                            {/* Status Body */}
                            {isSigned && signedEntry ? (
                              <div className="text-xs text-foreground bg-white/90 p-2.5 rounded border border-success mt-1 whitespace-pre-line font-medium leading-relaxed shadow-xs">
                                {signedEntry.signatureText || `Digitally Signed By\n${signedEntry.userName}\n${signedEntry.userDesignation || 'Officer'}, ECL\n${new Date(signedEntry.signedAt).toISOString()}`}
                              </div>
                            ) : !isRuleForCurrentStage ? (
                              <p className="text-xs text-muted-foreground italic mt-0.5">
                                This signature is configured for the stage <code className="bg-muted px-1 py-0.5 rounded font-mono text-xs text-foreground">{rule.workflow_state}</code> (Current stage: {currentState}).
                              </p>
                            ) : !isUnlocked ? (
                              <p className="text-xs text-muted-foreground italic mt-0.5 flex items-center gap-1">
                                <span>🔒 Unlocks after step {index} signature.</span>
                              </p>
                            ) : canCurrentUserSign ? (
                              <div className="space-y-2 mt-1 pt-2 border-t border-info/60">
                                <div className="text-xs text-muted-foreground bg-info-soft/70 p-2 rounded border border-info/60 flex items-center justify-between">
                                  <span className="text-muted-foreground text-xs ">Authenticated Signee:</span>
                                  <span className="font-medium text-foreground text-xs">{userName}</span>
                                </div>
                                <Button 
                                  size="sm" 
                                  className="w-full text-xs bg-info hover:bg-info text-white h-8 shadow-sm font-medium"
                                  disabled={isSigning}
                                  onClick={() => handleSignDocument(rule.role)}
                                >
                                  {isSigning ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <PenTool className="w-3.5 h-3.5 mr-1.5" />}
                                  Sign Document as {labelText}
                                </Button>
                              </div>
                            ) : (
                              <p className="text-xs text-muted-foreground italic mt-0.5">
                                Requires permission <code className="bg-muted px-1 py-0.5 rounded font-mono text-xs text-foreground">{permName}</code> to sign this step.
                              </p>
                            )}
                          </div>
                        );
                      });
                    })()}
                  </CardContent>
                </Card>
              )}
              
            </div>
          </div>
          
        </div>
      </DialogContent>
    </Dialog>
  );
}

