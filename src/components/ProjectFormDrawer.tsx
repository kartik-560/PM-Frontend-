import React, { useState, useEffect, useRef } from 'react';
import {
  AlertOctagon,
  Briefcase,
  Loader2,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiFetch } from '../lib/api.ts';
import { CURRENCY_SYMBOL } from '../lib/currency.ts';
import { invalidateProjectQueries } from '../lib/queries.ts';
import { queryClient } from '../lib/queryClient.ts';
import { Project, SubProjectType } from '../types.ts';
import { uploadProjectLogo } from '../utils/projectLogo.ts';
import { ProjectLogoBadge } from './ProjectLogoBadge.tsx';
import { SoftSelect } from './SoftSelect.tsx';

interface ProjectFormDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (project: Project) => void;
  editingProject?: Project | null;
}

function toDateInput(value?: string | null): string {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export const ProjectFormDrawer: React.FC<ProjectFormDrawerProps> = ({
  isOpen,
  onClose,
  onSuccess,
  editingProject = null,
}) => {
  const { currentUser, isCEO, directory, canAccessBudget } = useAuth();
  const isEditMode = Boolean(editingProject);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [subProjects, setSubProjects] = useState<Array<{ name: string; type: SubProjectType }>>([]);
  const [formData, setFormData] = useState({
    name: '',
    goal: '',
    sponsor: '',
    startDate: '',
    endDate: '',
    ownerId: '',
    plannedBudget: 0,
    contingency: 0,
  });

  const isSubmittingRef = useRef(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setLogoError(null);
    setLogoUploading(false);
    if (editingProject) {
      setFormData({
        name: editingProject.name || '',
        goal: editingProject.goal || '',
        sponsor: editingProject.sponsor || '',
        startDate: toDateInput(editingProject.startDate),
        endDate: toDateInput(editingProject.endDate),
        ownerId: editingProject.ownerId || '',
        plannedBudget: Number(editingProject.plannedBudget) || 0,
        contingency: Number(editingProject.contingency) || 0,
      });
      setLogoUrl(editingProject.logoUrl || null);
      setSubProjects([]);
    } else {
      setFormData({
        name: '',
        goal: '',
        sponsor: '',
        startDate: '',
        endDate: '',
        ownerId: '',
        plannedBudget: 0,
        contingency: 0,
      });
      setLogoUrl(null);
      setSubProjects([]);
    }
  }, [isOpen, editingProject]);

  if (!isOpen) return null;

  const resetLogoState = () => {
    setLogoUrl(null);
    setLogoUploading(false);
    setLogoError(null);
    if (logoInputRef.current) {
      logoInputRef.current.value = '';
    }
  };

  const handleClose = () => {
    if (loading) return;
    setError(null);
    onClose();
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoError(null);
    setLogoUploading(true);
    try {
      const uploadedUrl = await uploadProjectLogo(file);
      setLogoUrl(uploadedUrl);
    } catch (err: any) {
      setLogoError(err?.message || 'Failed to upload logo.');
    } finally {
      setLogoUploading(false);
      if (logoInputRef.current) {
        logoInputRef.current.value = '';
      }
    }
  };

  const handleInputChange = (field: string, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (error) setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current || loading) return;

    if (formData.startDate && formData.endDate && formData.endDate < formData.startDate) {
      setError('End date cannot be earlier than start date.');
      return;
    }

    const cleanedSubProjects = subProjects
      .map((sp) => ({ name: sp.name.trim(), type: sp.type }))
      .filter((sp) => sp.name.length > 0);

    if (!isEditMode) {
      const seenSubNames = new Set<string>();
      for (const sp of cleanedSubProjects) {
        const lower = sp.name.toLowerCase();
        if (seenSubNames.has(lower)) {
          setError(`Duplicate sub-project name "${sp.name}". Please use unique names.`);
          return;
        }
        seenSubNames.add(lower);
      }
    }

    isSubmittingRef.current = true;
    setLoading(true);
    setError(null);

    try {
      const payload: any = {
        name: formData.name.trim(),
        goal: formData.goal.trim(),
        sponsor: formData.sponsor.trim(),
        startDate: formData.startDate,
        endDate: formData.endDate,
        ...(canAccessBudget
          ? {
              plannedBudget: Number(formData.plannedBudget) || 0,
              contingency: Number(formData.contingency) || 0,
            }
          : {}),
        logoUrl: logoUrl || null,
        ...(!isEditMode && isCEO && formData.ownerId ? { ownerId: formData.ownerId } : {}),
        ...(!isEditMode && cleanedSubProjects.length > 0
          ? { subProjects: cleanedSubProjects }
          : {}),
      };

      const res = await apiFetch(
        isEditMode ? `/api/projects/${editingProject!.id}` : '/api/projects',
        {
          method: isEditMode ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.error || (isEditMode ? 'Failed to update project' : 'Failed to create project')
        );
      }

      invalidateProjectQueries(queryClient, currentUser?.id, editingProject?.id, {
        charter: isEditMode,
      });
      onSuccess?.(data);
      onClose();
    } catch (err: any) {
      setError(
        err.message || (isEditMode ? 'Failed to update project' : 'Failed to create project')
      );
    } finally {
      setLoading(false);
      isSubmittingRef.current = false;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-xs"
      onClick={handleClose}
    >
      <div
        className="fixed inset-y-0 right-0 w-full max-w-xl crest-drawer flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Drawer Header */}
        <div className="shrink-0 flex items-center justify-between px-6 py-4 bg-surface-subtle/90 border-b border-line">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-ink">
              {isEditMode ? 'Edit Project Details' : 'Create New Project'}
            </h2>
            <p className="text-xs text-muted mt-0.5">
              {isEditMode
                ? 'Update initiative scope, timeline, budget, and branding.'
                : 'Configure initiative scope, timeline, owner, and modules.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-2 rounded-lg text-muted hover:text-ink hover:bg-surface-hover transition-colors cursor-pointer"
            aria-label="Close drawer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <form
          id="project-drawer-form"
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-6 space-y-5"
        >
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 [[data-theme='dark']_&]:text-rose-300 text-xs sm:text-sm flex items-center gap-2">
              <AlertOctagon className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Project Logo (Optional) */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-2">
              Project Logo <span className="font-normal normal-case">(Optional)</span>
            </label>
            <input
              ref={logoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleLogoFileChange}
              className="hidden"
            />
            <div className="flex items-center gap-3.5">
              {logoUrl ? (
                <ProjectLogoBadge
                  name={formData.name || 'Project'}
                  logoUrl={logoUrl}
                  sizeClass="w-14 h-14"
                  imageContainerClass="h-14 max-w-[160px] px-2 py-1"
                  roundedClass="rounded-xl"
                />
              ) : (
                <button
                  type="button"
                  disabled={logoUploading}
                  onClick={() => logoInputRef.current?.click()}
                  className="w-14 h-14 rounded-xl border border-dashed border-line bg-surface-subtle hover:border-brand text-muted hover:text-ink flex flex-col items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                >
                  {logoUploading ? (
                    <Loader2 className="w-5 h-5 animate-spin text-accent" />
                  ) : (
                    <Upload className="w-5 h-5" />
                  )}
                </button>
              )}
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    disabled={logoUploading}
                    onClick={() => logoInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg border border-line bg-surface-subtle hover:bg-surface-hover text-xs font-semibold text-ink transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {logoUploading ? 'Uploading...' : logoUrl ? 'Change Logo' : 'Upload Logo'}
                  </button>
                  {logoUrl && !logoUploading && (
                    <button
                      type="button"
                      onClick={resetLogoState}
                      className="px-2.5 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-xs font-semibold text-rose-500 [[data-theme='dark']_&]:text-rose-300 flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-muted">
                  PNG, JPEG, or WebP up to 2 MB (resized to 256×256).
                </p>
                {logoError && (
                  <p className="text-xs text-rose-400 font-medium">{logoError}</p>
                )}
              </div>
            </div>
          </div>

          {/* Project Name */}
          <div>
            <label
              htmlFor="project-name"
              className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5"
            >
              Project Name <span className="text-accent">*</span>
            </label>
            <input
              id="project-name"
              type="text"
              value={formData.name}
              onChange={(e) => handleInputChange('name', e.target.value)}
              placeholder="e.g., Website Redesign 2026"
              required
              maxLength={150}
              className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-sm text-ink placeholder:text-muted/60 focus:outline-hidden focus:border-brand"
            />
          </div>

          {/* Goal / Description */}
          <div>
            <label
              htmlFor="project-goal"
              className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5"
            >
              Strategic Goal / Description <span className="text-accent">*</span>
            </label>
            <textarea
              id="project-goal"
              value={formData.goal}
              onChange={(e) => handleInputChange('goal', e.target.value)}
              placeholder="Describe the strategic objective, project scope, and desired outcomes..."
              required
              rows={4}
              className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-sm text-ink placeholder:text-muted/60 focus:outline-hidden focus:border-brand resize-y"
            />
          </div>

          {/* Client */}
          <div>
            <label
              htmlFor="project-sponsor"
              className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5"
            >
              Client <span className="text-accent">*</span>
            </label>
            <input
              id="project-sponsor"
              type="text"
              value={formData.sponsor}
              onChange={(e) => handleInputChange('sponsor', e.target.value)}
              placeholder="e.g., Acme Corp or Eleanor Foley"
              required
              maxLength={150}
              className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-sm text-ink placeholder:text-muted/60 focus:outline-hidden focus:border-brand"
            />
          </div>

          {/* Dates Row (2-column) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="project-start"
                className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5"
              >
                Start Date <span className="text-accent">*</span>
              </label>
              <input
                id="project-start"
                type="date"
                value={formData.startDate}
                onChange={(e) => handleInputChange('startDate', e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-brand"
              />
            </div>
            <div>
              <label
                htmlFor="project-end"
                className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5"
              >
                End Date <span className="text-accent">*</span>
              </label>
              <input
                id="project-end"
                type="date"
                value={formData.endDate}
                onChange={(e) => handleInputChange('endDate', e.target.value)}
                required
                min={formData.startDate || undefined}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-brand"
              />
            </div>
          </div>

          {/* Owner Selection (CEO only in Create mode) */}
          {!isEditMode && isCEO && (
            <div>
              <label
                htmlFor="project-owner"
                className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5"
              >
                Project Owner <span className="font-normal normal-case">(optional)</span>
              </label>
              <SoftSelect
                id="project-owner"
                value={formData.ownerId}
                onChange={(val) => handleInputChange('ownerId', val)}
                className="w-full [&>button]:py-2.5 [&>button]:text-sm"
                options={[
                  { value: '', label: 'I will be the owner (default)' },
                  ...directory.map((user) => ({
                    value: user.id,
                    label: `${user.name} (${user.roleDefinition?.name || user.role})`,
                  })),
                ]}
              />
            </div>
          )}

          {/* Budget Section */}
          {canAccessBudget && (
            <div className="pt-3 border-t border-line space-y-3">
              <h3 className="font-semibold text-xs uppercase tracking-wider text-muted flex items-center gap-1.5">
                <Briefcase className="w-3.5 h-3.5 text-accent" />
                Budget (Optional)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="project-budget"
                    className="block text-xs font-semibold text-ink mb-1.5"
                  >
                    Planned Budget ({CURRENCY_SYMBOL})
                  </label>
                  <input
                    id="project-budget"
                    type="number"
                    value={formData.plannedBudget}
                    onChange={(e) => handleInputChange('plannedBudget', e.target.value)}
                    min={0}
                    max={100000000}
                    step={1000}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-brand tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="project-contingency"
                    className="block text-xs font-semibold text-ink mb-1.5"
                  >
                    Contingency ({CURRENCY_SYMBOL})
                  </label>
                  <input
                    id="project-contingency"
                    type="number"
                    value={formData.contingency}
                    onChange={(e) => handleInputChange('contingency', e.target.value)}
                    min={0}
                    max={100000000}
                    step={1000}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-brand tabular-nums"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Sub-Projects / Modules (Create mode) */}
          {!isEditMode && (
            <div className="space-y-3 pt-3 border-t border-line">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-muted">
                    Sub-Projects / Modules{' '}
                    <span className="font-normal normal-case">(Optional)</span>
                  </label>
                  <p className="text-[11px] text-muted mt-0.5">
                    Add apps, dashboards, or services to categorize project issues.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={subProjects.length >= 20}
                  onClick={() =>
                    setSubProjects((prev) => [...prev, { name: '', type: 'APP' }])
                  }
                  className="px-3 py-1.5 rounded-lg border border-line bg-surface-subtle hover:bg-surface-hover text-xs font-semibold text-ink flex items-center gap-1 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5 text-accent" />
                  Add Module
                </button>
              </div>

              {subProjects.length > 0 && (
                <div className="space-y-2">
                  {subProjects.map((sp, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={100}
                        value={sp.name}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSubProjects((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, name: val } : item))
                          );
                        }}
                        placeholder="e.g., Customer App or Admin Dashboard"
                        className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-surface-subtle border border-line text-xs sm:text-sm text-ink placeholder:text-muted/60 focus:outline-hidden focus:border-brand"
                      />
                      <SoftSelect
                        value={sp.type}
                        onChange={(val) => {
                          const nextType = val as SubProjectType;
                          setSubProjects((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, type: nextType } : item))
                          );
                        }}
                        className="shrink-0 [&>button]:px-2.5 [&>button]:py-2 [&>button]:text-xs [&>button]:sm:text-sm"
                        options={[
                          { value: 'APP', label: 'App' },
                          { value: 'DASHBOARD', label: 'Dashboard' },
                          { value: 'WEB', label: 'Web' },
                          { value: 'API', label: 'API' },
                          { value: 'OTHER', label: 'Other' },
                        ]}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setSubProjects((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="p-2 rounded-lg text-muted hover:text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer shrink-0"
                        title="Remove sub-project"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </form>

        {/* Sticky Bottom Submit Footer */}
        <div className="shrink-0 flex justify-end gap-2.5 px-6 py-4 border-t border-line bg-surface-subtle/90">
          <button
            type="button"
            onClick={handleClose}
            disabled={loading}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-muted hover:text-ink bg-surface hover:bg-surface-hover border border-line transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="project-drawer-form"
            disabled={loading || logoUploading}
            className="crest-btn-primary px-5 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {loading
              ? isEditMode
                ? 'Saving...'
                : 'Creating...'
              : logoUploading
                ? 'Uploading Logo...'
                : isEditMode
                  ? 'Save Changes'
                  : 'Create Project'}
          </button>
        </div>
      </div>
    </div>
  );
};
