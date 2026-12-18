import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  AlertCircle,
  Loader2,
  Eye,
  FileText,
  Paperclip,
} from 'lucide-react';
import { apiFetch, apiUrl } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useProjectSubProjectsQuery, useProjectAssignableMembersQuery } from '../lib/queries.ts';
import { Issue, IssueAttachment, IssueSeverity } from '../types.ts';
import { IssueEvidenceViewer } from './IssueEvidenceViewer.tsx';
import { PdfCanvasViewer } from './PdfCanvasViewer.tsx';
import { SoftSelect } from './SoftSelect.tsx';
import {
  BasketballUploader,
  type SelectedEvidenceFile,
} from './BasketballUploader.tsx';
import {
  ProofVideoUploader,
  type ProofVideoItem,
} from './ProofVideoUploader.tsx';

const MAX_PROOF_IMAGES = 5;

interface RaiseIssueModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (issue: Issue) => void;
  projects: Array<{ id: string; name: string }>;
  initialProjectId?: string;
  fixedProjectId?: string;
  editingIssue?: Issue | null;
}

export const RaiseIssueModal: React.FC<RaiseIssueModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  projects,
  initialProjectId,
  fixedProjectId,
  editingIssue,
}) => {
  const { currentUser } = useAuth();
  const [projectId, setProjectId] = useState<string>('');
  const [subProjectId, setSubProjectId] = useState<string>('');
  const [assigneeId, setAssigneeId] = useState<string>('');
  const [title, setTitle] = useState<string>('');
  const [severity, setSeverity] = useState<IssueSeverity>('Minor');
  const [detail, setDetail] = useState<string>('');
  const [stepsToReproduce, setStepsToReproduce] = useState<string>('');
  const [evidenceFiles, setEvidenceFiles] = useState<SelectedEvidenceFile[]>([]);
  const [proofVideos, setProofVideos] = useState<ProofVideoItem[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [previewExistingAtt, setPreviewExistingAtt] = useState<IssueAttachment | null>(null);
  const [previewLocalFile, setPreviewLocalFile] = useState<SelectedEvidenceFile | null>(null);

  const submittingRef = useRef<boolean>(false);
  const isEditMode = Boolean(editingIssue);
  const existingVideosCount =
    isEditMode && editingIssue
      ? (editingIssue.attachments || []).filter(
          (a) => a.fileType === 'VIDEO' || a.mimeType.startsWith('video/')
        ).length
      : 0;
  const existingAttachmentsCount =
    isEditMode && editingIssue ? (editingIssue.attachments?.length || 0) - existingVideosCount : 0;
  const remainingProofSlots = Math.max(0, MAX_PROOF_IMAGES - existingAttachmentsCount);
  const totalProofCount = existingAttachmentsCount + evidenceFiles.length;
  const isUploadingVideo = proofVideos.some((v) => v.status === 'uploading');

  const handleEvidenceFilesChange: React.Dispatch<
    React.SetStateAction<SelectedEvidenceFile[]>
  > = (updater) => {
    setEvidenceFiles((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      const onlyImages = next.filter((ef) => ef.file.type.startsWith('image/'));
      if (onlyImages.length < next.length) {
        setFormError('Only image files are allowed for proof uploads.');
      }
      if (onlyImages.length > remainingProofSlots) {
        setFormError('Maximum 5 proof images allowed per issue.');
        return onlyImages.slice(0, remainingProofSlots);
      }
      return onlyImages;
    });
  };

  const { data: subProjects = [], isLoading: subProjectsLoading } = useProjectSubProjectsQuery(
    isOpen && projectId ? projectId : undefined,
    currentUser?.id
  );
  const { data: assignableMembers = [], isLoading: membersLoading } = useProjectAssignableMembersQuery(
    isOpen && projectId ? projectId : undefined,
    currentUser?.id
  );

  // Initialize or prefill form when modal opens or editingIssue changes
  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    if (editingIssue) {
      setProjectId(editingIssue.projectId);
      setSubProjectId(editingIssue.subProjectId || '');
      setAssigneeId(editingIssue.assigneeId || '');
      setTitle(editingIssue.title);
      setSeverity(editingIssue.severity);
      setDetail(editingIssue.detail);
      setStepsToReproduce(editingIssue.stepsToReproduce || '');
      setEvidenceFiles([]);
      setProofVideos([]);
    } else {
      const defaultProject = fixedProjectId || initialProjectId || projects[0]?.id || '';
      setProjectId(defaultProject);
      setSubProjectId('');
      setAssigneeId('');
      setTitle('');
      setSeverity('Minor');
      setDetail('');
      setStepsToReproduce('');
      setEvidenceFiles([]);
      setProofVideos([]);
    }
  }, [isOpen, editingIssue, fixedProjectId, initialProjectId, projects]);

  const handleProjectChange = (nextProjectId: string) => {
    setProjectId(nextProjectId);
    setSubProjectId('');
    setAssigneeId('');
  };

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (isUploadingVideo) {
      setFormError('Please wait for proof video upload to finish.');
      return;
    }
    if (proofVideos.some((v) => v.status === 'error')) {
      setFormError('Please remove failed proof video uploads before submitting.');
      return;
    }

    if (!projectId) {
      setFormError('Please select a project for this issue.');
      return;
    }
    if (!title.trim()) {
      setFormError('Issue title is required.');
      return;
    }
    if (!detail.trim()) {
      setFormError('Detailed context is required.');
      return;
    }
    if (!isEditMode && !stepsToReproduce.trim()) {
      setFormError('Steps to reproduce are required. Please describe how to trigger this bug.');
      return;
    }

    // Check if any attached files have validation errors or exceed 5 images
    const invalidFile = evidenceFiles.find((ef) => ef.error);
    if (invalidFile) {
      setFormError(`Please remove invalid attachment "${invalidFile.file.name}": ${invalidFile.error}`);
      return;
    }
    if (totalProofCount > MAX_PROOF_IMAGES) {
      setFormError('Maximum 5 proof images allowed per issue.');
      return;
    }

    if (submittingRef.current || submitting) return;
    submittingRef.current = true;
    setSubmitting(true);

    try {
      let res: Response;
      if (isEditMode && editingIssue) {
        res = await apiFetch(`/api/issues/${editingIssue.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: title.trim(),
            severity,
            detail: detail.trim(),
            ...(stepsToReproduce.trim() ? { stepsToReproduce: stepsToReproduce.trim() } : {}),
            subProjectId: subProjectId || null,
            assigneeId: assigneeId || null,
          }),
        });
      } else {
        const formData = new FormData();
        formData.append('projectId', projectId);
        formData.append('title', title.trim());
        formData.append('severity', severity);
        formData.append('detail', detail.trim());
        formData.append('stepsToReproduce', stepsToReproduce.trim());
        formData.append('subProjectId', subProjectId || '');
        formData.append('assigneeId', assigneeId || '');

        evidenceFiles.forEach((ef) => {
          formData.append('evidence', ef.file);
        });
        const uploadedVideos = proofVideos
          .filter((v) => v.status === 'uploaded' && v.uploaded)
          .map((v) => v.uploaded!);
        if (uploadedVideos.length > 0) {
          formData.append('videos', JSON.stringify(uploadedVideos));
        }

        res = await apiFetch('/api/issues', {
          method: 'POST',
          body: formData,
        });
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || (isEditMode ? 'Failed to update issue' : 'Failed to raise issue'));
      }

      const uploadedVideos = proofVideos
        .filter((v) => v.status === 'uploaded' && v.uploaded)
        .map((v) => v.uploaded!);

      if (isEditMode && editingIssue && (evidenceFiles.length > 0 || uploadedVideos.length > 0)) {
        const uploadForm = new FormData();
        evidenceFiles.forEach((ef) => {
          uploadForm.append('evidence', ef.file);
        });
        if (uploadedVideos.length > 0) {
          uploadForm.append('videos', JSON.stringify(uploadedVideos));
        }
        const uploadRes = await apiFetch(`/api/issues/${editingIssue.id}/attachments`, {
          method: 'POST',
          body: uploadForm,
        });
        const uploadData = await uploadRes.json().catch(() => ({}));
        if (!uploadRes.ok) {
          throw new Error(uploadData.error || 'Failed to upload additional proof attachments');
        }
        if (Array.isArray(uploadData.attachments)) {
          data.attachments = [...(data.attachments || editingIssue.attachments || []), ...uploadData.attachments];
        }
      }

      // Cleanup preview URLs
      evidenceFiles.forEach((ef) => {
        if (ef.previewUrl) URL.revokeObjectURL(ef.previewUrl);
      });

      // Reset form
      setTitle('');
      setDetail('');
      setStepsToReproduce('');
      setEvidenceFiles([]);
      setProofVideos([]);
      setFormError(null);

      onSuccess(data);
      onClose();
    } catch (err: any) {
      setFormError(err.message || 'An error occurred while submitting the issue.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-surface rounded-t-3xl sm:rounded-3xl p-5 sm:p-7 shadow-2xl border-t sm:border border-line space-y-4 max-h-[92vh] sm:max-h-[90vh] overflow-y-auto animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile handle indicator */}
        <div className="w-12 h-1.5 bg-line-strong rounded-full mx-auto sm:hidden mb-1" />

        {/* Modal Header */}
        <div className="flex items-center justify-between pb-3 border-b border-line">
          <div>
            <h4 className="font-display text-xl font-bold text-ink">
              {isEditMode ? 'Edit Issue' : 'Raise New Issue'}
            </h4>
            <p className="text-xs text-muted mt-0.5">
              {isEditMode
                ? 'Update issue details, sub-project component, or assigned project member.'
                : 'Submit a project defect or operational issue with steps to reproduce and supporting evidence.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-black rounded-xl hover:bg-surface-subtle min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer transition-colors"
            aria-label="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Inline Error Banner */}
        {formError && (
          <div className="p-3.5 rounded-2xl bg-[#FEF2F2] border border-[#FCA5A5] text-[#991B1B] text-xs flex items-start gap-2.5 animate-in fade-in duration-150">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <div className="flex-1 font-medium leading-relaxed">{formError}</div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Row 1: Project & Severity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Project field */}
            <div>
              <label htmlFor="issue-project" className="block text-xs font-semibold text-ink mb-1">
                Project <span className="text-red-500">*</span>
              </label>
              <SoftSelect
                id="issue-project"
                disabled={!!fixedProjectId || isEditMode}
                value={projectId}
                onChange={(val) => handleProjectChange(val)}
                placeholder="Select project..."
                className="w-full [&>button]:min-h-[44px] [&>button]:text-sm"
                options={projects.map((p) => ({ value: p.id, label: p.name }))}
              />
            </div>

            {/* Severity field */}
            <div>
              <label htmlFor="issue-severity" className="block text-xs font-semibold text-ink mb-1">
                Severity
              </label>
              <SoftSelect
                id="issue-severity"
                value={severity}
                onChange={(val) => setSeverity(val as IssueSeverity)}
                className="w-full [&>button]:min-h-[44px] [&>button]:text-sm"
                options={[
                  { value: 'Minor', label: 'Minor (Informational / minor annoyance)' },
                  { value: 'Major', label: 'Major (Blocks core feature or team workflow)' },
                  { value: 'Critical', label: 'Critical (Immediate alert to CEO & sets project Off Track)' },
                ]}
              />
            </div>
          </div>

          {/* Row 2: Sub-Project / App & Assign To */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="issue-subproject" className="block text-xs font-semibold text-ink mb-1">
                Sub-Project / App <span className="text-muted font-normal">(Optional)</span>
              </label>
              <SoftSelect
                id="issue-subproject"
                disabled={!projectId || subProjectsLoading || subProjects.length === 0}
                value={subProjectId}
                onChange={(val) => setSubProjectId(val)}
                className="w-full [&>button]:min-h-[44px] [&>button]:text-sm"
                options={
                  subProjectsLoading
                    ? [{ value: '', label: 'Loading sub-projects...' }]
                    : subProjects.length === 0
                    ? [{ value: '', label: 'No sub-projects configured' }]
                    : [
                        { value: '', label: 'Project-wide / None' },
                        ...subProjects.map((sp) => ({ value: sp.id, label: `${sp.name} (${sp.type})` })),
                      ]
                }
              />
            </div>

            <div>
              <label htmlFor="issue-assignee" className="block text-xs font-semibold text-ink mb-1">
                Assign To <span className="text-muted font-normal">(Optional)</span>
              </label>
              <SoftSelect
                id="issue-assignee"
                disabled={!projectId || membersLoading}
                value={assigneeId}
                onChange={(val) => setAssigneeId(val)}
                className="w-full [&>button]:min-h-[44px] [&>button]:text-sm"
                options={[
                  { value: '', label: membersLoading ? 'Loading members...' : 'Unassigned' },
                  ...assignableMembers.map((m) => ({ value: m.id, label: `${m.name} (${m.role})` })),
                ]}
              />
            </div>
          </div>

          {/* Issue Title */}
          <div>
            <label htmlFor="issue-title" className="block text-xs font-semibold text-ink mb-1">
              Issue Title <span className="text-red-500">*</span>
            </label>
            <input
              id="issue-title"
              required
              type="text"
              maxLength={150}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Critical boiler pressure sensor communication failure"
              className="w-full p-2.5 rounded-xl border border-line-strong text-sm min-h-[44px] bg-surface text-ink focus:outline-none focus:border-accent"
            />
          </div>

          {/* Detailed Context */}
          <div>
            <label htmlFor="issue-detail" className="block text-xs font-semibold text-ink mb-1">
              Detailed Context <span className="text-red-500">*</span>
            </label>
            <textarea
              id="issue-detail"
              required
              rows={3}
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              placeholder="Describe the issue, what occurred, and the immediate operational consequence..."
              className="w-full p-2.5 rounded-xl border border-line-strong text-sm bg-surface text-ink focus:outline-none focus:border-accent resize-y"
            />
          </div>

          {/* Steps to Reproduce */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="issue-steps" className="block text-xs font-semibold text-ink">
                Steps to Reproduce <span className="text-red-500">*</span>
              </label>
              <span className="text-[11px] text-muted">Numbered sequence of actions</span>
            </div>
            <textarea
              id="issue-steps"
              required
              rows={4}
              value={stepsToReproduce}
              onChange={(e) => setStepsToReproduce(e.target.value)}
              placeholder={`1. Open the project page\n2. Navigate to the affected module\n3. Perform the action that causes the issue\n4. Observe the unexpected result`}
              className="w-full p-2.5 rounded-xl border border-line-strong text-sm bg-surface text-ink font-mono text-[13px] leading-relaxed focus:outline-none focus:border-accent resize-y"
            />
            <p className="text-[11px] text-muted mt-1">
              Provide exact steps so engineers and team members can independently reproduce and diagnose the bug.
            </p>
          </div>

          {/* Proof / Evidence Files & Images Upload (Create & Edit mode, max 5 total) */}
          <div className="space-y-2.5">
            {totalProofCount >= MAX_PROOF_IMAGES ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-ink">
                    Proof Files / Images <span className="text-muted font-normal">(Optional)</span>
                  </span>
                  <span className="text-[11px] text-muted font-medium tabular-nums">
                    {totalProofCount} of {MAX_PROOF_IMAGES} files
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-surface-subtle border border-line text-xs text-muted text-center">
                  Maximum 5 proof files attached ({MAX_PROOF_IMAGES} of {MAX_PROOF_IMAGES}).
                </div>
              </div>
            ) : (
              <BasketballUploader
                evidenceFiles={evidenceFiles}
                setEvidenceFiles={handleEvidenceFilesChange}
                setFormError={setFormError}
                isSubmitting={submitting}
                maxFiles={MAX_PROOF_IMAGES}
                maxSizeMB={5}
                existingCount={existingAttachmentsCount}
                label="Proof Files / Images"
                showHeader={true}
              />
            )}

            {evidenceFiles.length > 0 && (
              <div className="p-3 rounded-xl bg-surface-subtle border border-line space-y-2">
                <div className="text-[11px] font-semibold text-muted uppercase tracking-wider flex items-center gap-1.5">
                  <Paperclip className="w-3.5 h-3.5 text-accent" />
                  Selected Proof Preview ({evidenceFiles.length})
                </div>
                <div className="flex flex-wrap gap-2">
                  {evidenceFiles.map((ef) => {
                    const isImg = ef.file.type.startsWith('image/') && Boolean(ef.previewUrl);
                    return (
                      <button
                        key={ef.id}
                        type="button"
                        onClick={() => setPreviewLocalFile(ef)}
                        className="group flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-line bg-surface hover:border-accent text-xs cursor-pointer transition-colors"
                        title={`Preview ${ef.file.name}`}
                      >
                        {isImg ? (
                          <img
                            src={ef.previewUrl}
                            alt={ef.file.name}
                            className="w-8 h-8 rounded object-cover border border-line shrink-0"
                          />
                        ) : (
                          <FileText className="w-4 h-4 text-accent shrink-0" />
                        )}
                        <span className="max-w-[140px] truncate text-ink font-medium">{ef.file.name}</span>
                        {isImg && <Eye className="w-3.5 h-3.5 text-muted group-hover:text-accent shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Existing Proof / Evidence Preview (Edit mode) */}
          {isEditMode && editingIssue && editingIssue.attachments && editingIssue.attachments.length > 0 && (
            <div className="p-3.5 rounded-xl bg-surface-subtle border border-line space-y-2">
              <div className="text-[11px] font-semibold text-muted uppercase tracking-wider flex items-center gap-1.5">
                <Paperclip className="w-3.5 h-3.5 text-accent" />
                Proof / Evidence ({editingIssue.attachments.length})
              </div>
              <div className="flex flex-wrap gap-2">
                {editingIssue.attachments.map((att) => {
                  const isImg = att.fileType === 'IMAGE' || att.mimeType.startsWith('image/');
                  return (
                    <button
                      key={att.id}
                      type="button"
                      onClick={() => setPreviewExistingAtt(att)}
                      className="group flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-line bg-surface hover:border-accent text-xs cursor-pointer transition-colors"
                      title={`Preview ${att.fileName}`}
                    >
                      {isImg ? (
                        <img
                          src={apiUrl(`/api/issues/${editingIssue.id}/attachments/${att.id}`)}
                          alt={att.fileName}
                          className="w-8 h-8 rounded object-cover border border-line shrink-0"
                        />
                      ) : (
                        <FileText className="w-4 h-4 text-accent shrink-0" />
                      )}
                      <span className="max-w-[140px] truncate text-ink font-medium">{att.fileName}</span>
                      <Eye className="w-3.5 h-3.5 text-muted group-hover:text-accent shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

            <ProofVideoUploader
              projectId={projectId}
              videos={proofVideos}
              setVideos={setProofVideos}
              setFormError={setFormError}
              existingCount={existingVideosCount}
              disabled={submitting}
            />

          {/* Modal Footer Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-line">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2.5 rounded-full text-xs font-semibold bg-surface-subtle hover:bg-surface-hover text-ink min-h-[44px] cursor-pointer flex-1 sm:flex-none transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || isUploadingVideo}
              className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand-hover min-h-[44px] shadow-xs cursor-pointer active:scale-95 flex-1 sm:flex-none flex items-center justify-center gap-2 transition-all disabled:opacity-60"
            >
              {isUploadingVideo ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Uploading video...</span>
                </>
              ) : submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isEditMode ? 'Saving...' : 'Submitting Issue...'}</span>
                </>
              ) : (
                <span>{isEditMode ? 'Save Changes' : 'Raise Issue'}</span>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Existing Attachment Evidence Viewer */}
      {previewExistingAtt && editingIssue && (
        <IssueEvidenceViewer
          issueId={editingIssue.id}
          attachment={previewExistingAtt}
          attachments={editingIssue.attachments}
          onClose={() => setPreviewExistingAtt(null)}
        />
      )}

      {/* Local Selected File Preview Lightbox */}
      {previewLocalFile && (
        <div
          className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            e.stopPropagation();
            setPreviewLocalFile(null);
          }}
        >
          <div
            className="w-full max-w-4xl h-[90dvh] bg-surface border border-line rounded-2xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 px-4 py-3 border-b border-line flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-ink truncate">{previewLocalFile.file.name}</span>
              <button
                type="button"
                onClick={() => setPreviewLocalFile(null)}
                className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface-hover cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div
              className="flex-1 min-h-0 overflow-y-auto overflow-x-auto overscroll-contain touch-pan-y bg-surface-subtle"
              style={{ WebkitOverflowScrolling: 'touch' }}
            >
              {previewLocalFile.file.type.startsWith('image/') && previewLocalFile.previewUrl ? (
                <div className="p-4">
                  <img
                    src={previewLocalFile.previewUrl}
                    alt={previewLocalFile.file.name}
                    className="max-w-full h-auto block mx-auto rounded-lg"
                  />
                </div>
              ) : previewLocalFile.file.type === 'application/pdf' && previewLocalFile.previewUrl ? (
                <PdfCanvasViewer src={previewLocalFile.previewUrl} />
              ) : (
                <div className="text-center space-y-2 py-8">
                  <FileText className="w-10 h-10 text-accent mx-auto" />
                  <p className="text-xs font-medium text-ink">{previewLocalFile.file.name}</p>
                  <p className="text-[11px] text-muted">
                    Preview is available for images and PDFs. File will be attached on submit.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
