import React, { useState, useEffect, useRef } from 'react';
import {
  FileText,
  Upload,
  Download,
  History,
  FilePlus,
  AlertCircle,
  CheckCircle2,
  X,
  File,
  RefreshCw,
  Search,
  Trash2,
  Loader2,
  Eye,
  ExternalLink,
  Folder,
  FolderOpen,
  FolderPlus,
  FolderInput,
  ChevronDown,
  ChevronRight,
  Pencil,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiFetch, apiUrl } from '../lib/api.ts';
import { PdfCanvasViewer } from './PdfCanvasViewer.tsx';
import { useDebounce } from '../lib/useDebounce.ts';
import { DocumentItem } from '../types.ts';
import { useProjectDocumentsQuery, invalidateProjectQueries } from '../lib/queries.ts';
import { queryClient } from '../lib/queryClient.ts';

interface ProjectDocumentsTabProps {
  projectId: string;
  projectName: string;
}

export const ProjectDocumentsTab: React.FC<ProjectDocumentsTabProps> = ({ projectId, projectName }) => {
  const { currentUser } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebounce(searchQuery, 300);
  const [selectedFolderFilter, setSelectedFolderFilter] = useState<string>('ALL');
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [sessionFolders, setSessionFolders] = useState<string[]>([]);

  // Folder modals & move state
  const [showNewFolderModal, setShowNewFolderModal] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderError, setNewFolderError] = useState<string | null>(null);

  const [renamingFolder, setRenamingFolder] = useState<string | null>(null);
  const [renameTargetName, setRenameTargetName] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renamingLoading, setRenamingLoading] = useState(false);

  const [deletingFolder, setDeletingFolder] = useState<string | null>(null);
  const [deletingFolderLoading, setDeletingFolderLoading] = useState(false);

  const [openMoveDocId, setOpenMoveDocId] = useState<string | null>(null);
  const [movingDocId, setMovingDocId] = useState<string | null>(null);
  const [moveNewFolderDoc, setMoveNewFolderDoc] = useState<DocumentItem | null>(null);
  const [moveNewFolderName, setMoveNewFolderName] = useState('');
  const [moveNewFolderError, setMoveNewFolderError] = useState<string | null>(null);

  const {
    data: documents = [],
    isLoading: loading,
    error: docsErr,
    refetch: fetchDocuments,
  } = useProjectDocumentsQuery(projectId, currentUser?.id);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const error = mutationError || (docsErr ? (docsErr as Error).message : null);

  const validateFolderInput = (raw: string): { value: string | null; error?: string } => {
    const cleaned = raw.trim().replace(/\s+/g, ' ');
    if (!cleaned) return { value: null };
    if (/[/\\]/.test(cleaned)) {
      return { value: null, error: 'Folder name cannot contain "/" or "\\".' };
    }
    if (cleaned.length > 60) {
      return { value: null, error: 'Folder name must be 60 characters or fewer.' };
    }
    return { value: cleaned };
  };

  // Distinct canonical folder names from persisted docs + session-created empty folders
  const allFolderNames = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const doc of documents) {
      const f = doc.folder?.trim();
      if (f && !map.has(f.toLowerCase())) {
        map.set(f.toLowerCase(), f);
      }
    }
    for (const sf of sessionFolders) {
      const f = sf.trim();
      if (f && !map.has(f.toLowerCase())) {
        map.set(f.toLowerCase(), f);
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: 'base' })
    );
  }, [documents, sessionFolders]);

  const filteredDocuments = documents.filter((doc) => {
    if (debouncedSearch) {
      const q = debouncedSearch.toLowerCase();
      const matchesSearch =
        doc.title.toLowerCase().includes(q) ||
        (doc.description && doc.description.toLowerCase().includes(q)) ||
        (doc.fileType && doc.fileType.toLowerCase().includes(q)) ||
        (doc.folder && doc.folder.toLowerCase().includes(q)) ||
        (doc.uploader?.name && doc.uploader.name.toLowerCase().includes(q));
      if (!matchesSearch) return false;
    }
    if (selectedFolderFilter === '__uncategorized__') {
      return !doc.folder;
    }
    if (selectedFolderFilter !== 'ALL') {
      return doc.folder?.toLowerCase() === selectedFolderFilter.toLowerCase();
    }
    return true;
  });

  // Group documents into phase-style sections
  const folderSections = React.useMemo(() => {
    const grouped = new Map<string, DocumentItem[]>();
    const uncategorized: DocumentItem[] = [];

    for (const doc of filteredDocuments) {
      if (doc.folder && doc.folder.trim()) {
        const key = doc.folder.trim();
        const existing = grouped.get(key) || [];
        existing.push(doc);
        grouped.set(key, existing);
      } else {
        uncategorized.push(doc);
      }
    }

    // Include empty session folders when not searching and either ALL or that folder is selected
    if (!debouncedSearch) {
      for (const sf of sessionFolders) {
        if (selectedFolderFilter === 'ALL' || selectedFolderFilter.toLowerCase() === sf.toLowerCase()) {
          const alreadyExists = Array.from(grouped.keys()).some(
            (k) => k.toLowerCase() === sf.toLowerCase()
          );
          if (!alreadyExists) {
            grouped.set(sf, []);
          }
        }
      }
    }

    const sections: Array<{ key: string; label: string; isUncategorized: boolean; docs: DocumentItem[] }> =
      Array.from(grouped.entries())
        .sort(([a], [b]) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
        .map(([name, docs]) => ({
          key: name,
          label: name,
          isUncategorized: false,
          docs,
        }));

    if (
      uncategorized.length > 0 ||
      selectedFolderFilter === '__uncategorized__' ||
      (selectedFolderFilter === 'ALL' && !debouncedSearch && documents.some((d) => !d.folder))
    ) {
      sections.push({
        key: '__uncategorized__',
        label: 'General / Uncategorized',
        isUncategorized: true,
        docs: uncategorized,
      });
    }

    return sections;
  }, [debouncedSearch, documents, filteredDocuments, selectedFolderFilter, sessionFolders]);

  const isSectionExpanded = (key: string) => {
    if (debouncedSearch || selectedFolderFilter !== 'ALL') return true;
    return !collapsedFolders[key];
  };

  const toggleSection = (key: string) => {
    setCollapsedFolders((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const allCollapsed =
    folderSections.length > 0 && folderSections.every((s) => Boolean(collapsedFolders[s.key]));

  const handleExpandCollapseAll = () => {
    if (allCollapsed) {
      setCollapsedFolders({});
    } else {
      const next: Record<string, boolean> = {};
      for (const s of folderSections) next[s.key] = true;
      setCollapsedFolders(next);
    }
  };

  // Upload modal
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [docTitle, setDocTitle] = useState('');
  const [docDescription, setDocDescription] = useState('');
  const [docFolderMode, setDocFolderMode] = useState<string>('__uncategorized__');
  const [docCustomFolder, setDocCustomFolder] = useState('');
  const [uploadComment, setUploadComment] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const openUploadModalForFolder = (folderName: string | null) => {
    setUploadError(null);
    if (!folderName) {
      setDocFolderMode('__uncategorized__');
      setDocCustomFolder('');
    } else if (allFolderNames.some((f) => f.toLowerCase() === folderName.toLowerCase())) {
      const canonical = allFolderNames.find((f) => f.toLowerCase() === folderName.toLowerCase()) || folderName;
      setDocFolderMode(canonical);
      setDocCustomFolder('');
    } else {
      setDocFolderMode('__new__');
      setDocCustomFolder(folderName);
    }
    setShowUploadModal(true);
  };

  // New Version Modal
  const [targetDoc, setTargetDoc] = useState<DocumentItem | null>(null);
  const [versionFile, setVersionFile] = useState<File | null>(null);
  const [versionComment, setVersionComment] = useState('');
  const [uploadingVersion, setUploadingVersion] = useState(false);
  const [versionError, setVersionError] = useState<string | null>(null);

  // Version History Modal
  const [viewingHistoryDoc, setViewingHistoryDoc] = useState<DocumentItem | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const versionInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const f = e.dataTransfer.files[0];
      validateAndSetFile(f);
    }
  };

  const validateAndSetFile = (f: File) => {
    setUploadError(null);
    if (f.size > 10 * 1024 * 1024) {
      setUploadError('File exceeds 10 MB maximum limit.');
      return;
    }
    const ext = f.name.split('.').pop()?.toLowerCase();
    const allowed = ['pdf', 'xlsx', 'docx', 'dwg', 'png', 'jpg', 'jpeg'];
    if (!ext || !allowed.includes(ext)) {
      setUploadError(`Extension .${ext} not allowed. Supported: PDF, XLSX, DOCX, DWG, PNG, JPG.`);
      return;
    }
    setSelectedFile(f);
    if (!docTitle) {
      setDocTitle(f.name.replace(/\.[^/.]+$/, ''));
    }
  };

  const submittingRef = useRef(false);

  // Document Viewer Modal State
  const [previewDoc, setPreviewDoc] = useState<{
    id: string;
    title: string;
    fileName: string;
    mimeType: string;
    version: number;
  } | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const closePreviewModal = () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewDoc(null);
    setPreviewUrl(null);
    setPreviewText(null);
    setPreviewError(null);
    setPreviewLoading(false);
  };

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    if (!previewDoc) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [previewDoc]);

  const handleViewDocument = async (
    doc: DocumentItem,
    versionOverride?: { version: number; fileName: string; mimeType: string }
  ) => {
    const targetVersion =
      versionOverride ||
      doc.versions.find((v) => v.version === doc.currentVersion) ||
      doc.versions[0];

    if (!targetVersion) return;

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }

    setPreviewDoc({
      id: doc.id,
      title: doc.title,
      fileName: targetVersion.fileName,
      mimeType: targetVersion.mimeType || 'application/octet-stream',
      version: targetVersion.version,
    });
    setPreviewUrl(null);
    setPreviewText(null);
    setPreviewError(null);
    setPreviewLoading(true);

    try {
      const res = await apiFetch(
        `/api/documents/${doc.id}/download?inline=true&version=${targetVersion.version}`
      );
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to load document preview');
      }

      const blob = await res.blob();
      const mime = targetVersion.mimeType || blob.type || 'application/octet-stream';
      const typedBlob = blob.type === mime ? blob : new Blob([blob], { type: mime });
      const objectUrl = URL.createObjectURL(typedBlob);
      setPreviewUrl(objectUrl);

      if (mime.startsWith('text/') || mime === 'application/json') {
        const text = await typedBlob.text();
        setPreviewText(text);
      }
    } catch (err: any) {
      setPreviewError(err?.message || 'Failed to load document preview');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    if (submittingRef.current || uploading) return;
    submittingRef.current = true;

    try {
      setUploading(true);
      setUploadError(null);
      setUploadProgress(15);

      const rawSelectedFolder =
        docFolderMode === '__uncategorized__'
          ? ''
          : docFolderMode === '__new__'
            ? docCustomFolder
            : docFolderMode;
      const folderCheck = validateFolderInput(rawSelectedFolder);
      if (folderCheck.error) {
        setUploadError(folderCheck.error);
        submittingRef.current = false;
        setUploading(false);
        return;
      }

      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('title', docTitle.trim() || selectedFile.name);
      formData.append('description', docDescription.trim());
      formData.append('comment', uploadComment.trim() || 'Initial version');
      if (folderCheck.value) {
        formData.append('folder', folderCheck.value);
      }

      // Simulate progress progression
      const interval = setInterval(() => {
        setUploadProgress((p) => (p < 85 ? p + 20 : p));
      }, 150);

      const res = await apiFetch(`/api/projects/${projectId}/documents`, {
        method: 'POST',
        body: formData,
      });

      clearInterval(interval);
      setUploadProgress(100);

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Document upload failed.');
      }

      setShowUploadModal(false);
      setSelectedFile(null);
      setDocTitle('');
      setDocDescription('');
      setDocFolderMode('__uncategorized__');
      setDocCustomFolder('');
      setUploadComment('');
      setUploadProgress(0);
      invalidateProjectQueries(queryClient, currentUser?.id, projectId, { documents: true });
    } catch (err: any) {
      setUploadError(err.message || 'Upload failed. Please retry.');
    } finally {
      submittingRef.current = false;
      setUploading(false);
    }
  };

  const handleVersionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetDoc || !versionFile) return;
    if (submittingRef.current || uploadingVersion) return;
    submittingRef.current = true;

    try {
      setUploadingVersion(true);
      setVersionError(null);

      const formData = new FormData();
      formData.append('file', versionFile);
      formData.append('comment', versionComment.trim() || `Revision v${targetDoc.currentVersion + 1}`);

      const res = await apiFetch(`/api/documents/${targetDoc.id}/versions`, {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to upload revision.');
      }

      setTargetDoc(null);
      setVersionFile(null);
      setVersionComment('');
      invalidateProjectQueries(queryClient, currentUser?.id, projectId, { documents: true });
    } catch (err: any) {
      setVersionError(err.message || 'Version upload failed');
    } finally {
      submittingRef.current = false;
      setUploadingVersion(false);
    }
  };

  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);
  const [deletingVersion, setDeletingVersion] = useState<{ docId: string; version: number } | null>(null);

  const handleDeleteDocument = async (doc: DocumentItem) => {
    if (
      !window.confirm(
        `Are you sure you want to permanently delete "${doc.title}" and its ${doc.versions.length} version(s)?\n\nThis will also permanently delete all associated files from Cloudinary storage.`
      )
    ) {
      return;
    }

    try {
      setDeletingDocId(doc.id);
      const res = await apiFetch(`/api/documents/${doc.id}`, {
        method: 'DELETE',
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to delete document');
      }

      invalidateProjectQueries(queryClient, currentUser?.id, projectId, { documents: true });
    } catch (err: any) {
      alert(err.message || 'Failed to delete document');
    } finally {
      setDeletingDocId(null);
    }
  };

  const handleDeleteVersion = async (docId: string, version: number) => {
    if (
      !window.confirm(
        `Are you sure you want to delete Version ${version}?\n\nThis will permanently delete this file version from Cloudinary storage.`
      )
    ) {
      return;
    }

    try {
      setDeletingVersion({ docId, version });
      const res = await apiFetch(`/api/documents/${docId}/versions/${version}`, {
        method: 'DELETE',
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to delete version');
      }

      const data = await res.json();
      if (data.documentDeleted) {
        setViewingHistoryDoc(null);
      } else {
        setViewingHistoryDoc((prev) => {
          if (!prev) return null;
          const remaining = prev.versions.filter((v) => v.version !== version);
          return {
            ...prev,
            versions: remaining,
            currentVersion: prev.currentVersion === version ? remaining[0]?.version || prev.currentVersion : prev.currentVersion,
          };
        });
      }

      invalidateProjectQueries(queryClient, currentUser?.id, projectId, { documents: true });
    } catch (err: any) {
      alert(err.message || 'Failed to delete version');
    } finally {
      setDeletingVersion(null);
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  useEffect(() => {
    if (!openMoveDocId) return;
    const onDocClick = () => setOpenMoveDocId(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMoveDocId(null);
    };
    window.addEventListener('click', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('click', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMoveDocId]);

  const handleMoveDocument = async (doc: DocumentItem, targetFolder: string | null) => {
    setOpenMoveDocId(null);
    try {
      setMovingDocId(doc.id);
      setMutationError(null);
      const res = await apiFetch(`/api/projects/${projectId}/documents/${doc.id}/folder`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folder: targetFolder }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to move document.');
      }
      if (targetFolder) {
        setSessionFolders((prev) =>
          prev.filter((f) => f.toLowerCase() !== targetFolder.toLowerCase())
        );
      }
      invalidateProjectQueries(queryClient, currentUser?.id, projectId, { documents: true });
    } catch (err: any) {
      setMutationError(err?.message || 'Failed to move document.');
    } finally {
      setMovingDocId(null);
    }
  };

  const handleCreateFolderSubmit = (mode: 'session' | 'upload') => {
    const check = validateFolderInput(newFolderName);
    if (check.error) {
      setNewFolderError(check.error);
      return;
    }
    if (!check.value) {
      setNewFolderError('Please enter a folder name.');
      return;
    }
    const canonical =
      allFolderNames.find((f) => f.toLowerCase() === check.value!.toLowerCase()) || check.value;

    setSessionFolders((prev) =>
      prev.some((f) => f.toLowerCase() === canonical.toLowerCase()) ? prev : [...prev, canonical]
    );
    setShowNewFolderModal(false);
    setNewFolderName('');
    setNewFolderError(null);
    setSelectedFolderFilter('ALL');

    if (mode === 'upload') {
      openUploadModalForFolder(canonical);
    }
  };

  const handleRenameFolderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingFolder || renamingLoading) return;
    const check = validateFolderInput(renameTargetName);
    if (check.error) {
      setRenameError(check.error);
      return;
    }
    if (!check.value) {
      setRenameError('New folder name cannot be empty.');
      return;
    }

    try {
      setRenamingLoading(true);
      setRenameError(null);
      const res = await apiFetch(`/api/projects/${projectId}/document-folders/rename`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fromName: renamingFolder, toName: check.value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to rename folder.');
      }

      setSessionFolders((prev) =>
        prev.map((f) => (f.toLowerCase() === renamingFolder.toLowerCase() ? check.value! : f))
      );
      if (selectedFolderFilter.toLowerCase() === renamingFolder.toLowerCase()) {
        setSelectedFolderFilter(check.value);
      }
      setRenamingFolder(null);
      setRenameTargetName('');
      invalidateProjectQueries(queryClient, currentUser?.id, projectId, { documents: true });
    } catch (err: any) {
      setRenameError(err?.message || 'Failed to rename folder.');
    } finally {
      setRenamingLoading(false);
    }
  };

  const handleDeleteFolderConfirm = async () => {
    if (!deletingFolder || deletingFolderLoading) return;
    try {
      setDeletingFolderLoading(true);
      setMutationError(null);
      const res = await apiFetch(`/api/projects/${projectId}/document-folders`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: deletingFolder }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to delete folder.');
      }
      setSessionFolders((prev) =>
        prev.filter((f) => f.toLowerCase() !== deletingFolder.toLowerCase())
      );
      if (selectedFolderFilter.toLowerCase() === deletingFolder.toLowerCase()) {
        setSelectedFolderFilter('ALL');
      }
      setDeletingFolder(null);
      invalidateProjectQueries(queryClient, currentUser?.id, projectId, { documents: true });
    } catch (err: any) {
      setMutationError(err?.message || 'Failed to delete folder.');
    } finally {
      setDeletingFolderLoading(false);
    }
  };

  const handleMoveToNewFolderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveNewFolderDoc) return;
    const check = validateFolderInput(moveNewFolderName);
    if (check.error) {
      setMoveNewFolderError(check.error);
      return;
    }
    if (!check.value) {
      setMoveNewFolderError('Please enter a folder name.');
      return;
    }
    const targetDocToMove = moveNewFolderDoc;
    setMoveNewFolderDoc(null);
    setMoveNewFolderName('');
    setMoveNewFolderError(null);
    await handleMoveDocument(targetDocToMove, check.value);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-line">
        <div>
          <h3 className="font-display font-bold text-sm sm:text-base text-ink">Document Repository</h3>
          <p className="text-xs text-muted">
            Secure cloud storage for project deliverables, plans, and drawings with revision versioning
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => {
              setNewFolderName('');
              setNewFolderError(null);
              setShowNewFolderModal(true);
            }}
            className="flex-1 sm:flex-none px-3.5 py-2.5 rounded-xl border border-line-strong bg-surface hover:bg-surface-hover active:scale-95 text-ink text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer min-h-[44px]"
          >
            <FolderPlus className="w-4 h-4 text-brand" />
            + New Folder
          </button>

          <button
            id="btn-upload-document"
            onClick={() => openUploadModalForFolder(null)}
            className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-brand hover:bg-brand-hover active:scale-95 text-[var(--theme-on-brand)] text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs transition-transform cursor-pointer min-h-[44px]"
          >
            <Upload className="w-4 h-4" />
            Upload Document
          </button>
        </div>
      </div>

      {/* Folder Filter Pills */}
      {(documents.length > 0 || sessionFolders.length > 0) && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedFolderFilter('ALL')}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              selectedFolderFilter === 'ALL'
                ? 'bg-brand text-[var(--theme-on-brand)]'
                : 'bg-surface border border-line text-ink hover:bg-surface-hover'
            }`}
          >
            All ({documents.length})
          </button>

          {allFolderNames.map((folderName) => {
            const count = documents.filter(
              (d) => d.folder && d.folder.toLowerCase() === folderName.toLowerCase()
            ).length;
            const isActive = selectedFolderFilter.toLowerCase() === folderName.toLowerCase();
            return (
              <button
                key={folderName}
                type="button"
                onClick={() => setSelectedFolderFilter(folderName)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-brand text-[var(--theme-on-brand)]'
                    : 'bg-surface border border-line text-ink hover:bg-surface-hover'
                }`}
              >
                <Folder className="w-3.5 h-3.5" />
                <span>{folderName}</span>
                <span className="opacity-75">({count})</span>
              </button>
            );
          })}

          {documents.some((d) => !d.folder) && (
            <button
              type="button"
              onClick={() => setSelectedFolderFilter('__uncategorized__')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                selectedFolderFilter === '__uncategorized__'
                  ? 'bg-brand text-[var(--theme-on-brand)]'
                  : 'bg-surface border border-line text-ink hover:bg-surface-hover'
              }`}
            >
              Uncategorized ({documents.filter((d) => !d.folder).length})
            </button>
          )}
        </div>
      )}

      {/* Search + Expand/Collapse All */}
      {(documents.length > 0 || sessionFolders.length > 0) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search documents across all folders..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-9 py-2 rounded-xl border border-line-strong bg-surface text-xs text-ink placeholder-muted focus:outline-hidden focus:border-accent"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink cursor-pointer"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3">
            <span className="text-xs font-semibold text-muted">
              Showing {filteredDocuments.length} of {documents.length} documents
            </span>
            {selectedFolderFilter === 'ALL' && folderSections.length > 0 && !debouncedSearch && (
              <button
                type="button"
                onClick={handleExpandCollapseAll}
                className="px-3 py-1.5 rounded-lg border border-line bg-surface hover:bg-surface-hover text-xs font-semibold text-ink transition-colors cursor-pointer"
              >
                {allCollapsed ? 'Expand All' : 'Collapse All'}
              </button>
            )}
          </div>
        </div>
      )}

      {loading ? (
        <div className="py-20 text-center text-xs text-muted">Loading document repository...</div>
      ) : error ? (
        <div className="p-6 rounded-xl bg-[#FDF2F2] border border-[#F8D7D7] text-xs text-[#991B1B] text-center">
          {error}
        </div>
      ) : documents.length === 0 && sessionFolders.length === 0 ? (
        <div className="p-8 sm:p-12 rounded-2xl bg-surface border border-line text-center space-y-3">
          <FileText className="w-12 h-12 text-line-strong mx-auto" />
          <h4 className="font-display font-bold text-base text-ink">No Documents Stored</h4>
          <p className="text-xs text-muted max-w-sm mx-auto leading-relaxed">
            Upload project specifications, contracts, budgets, or CAD drawings (PDF, XLSX, DOCX, DWG, PNG, JPG up to 10 MB).
          </p>
          <button
            onClick={() => openUploadModalForFolder(null)}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-brand text-[var(--theme-on-brand)] text-xs font-semibold hover:bg-brand-hover active:scale-95 shadow-xs cursor-pointer min-h-[44px]"
          >
            Upload First Document
          </button>
        </div>
      ) : folderSections.length === 0 ? (
        <div className="py-12 text-center text-xs text-muted bg-surface-subtle rounded-2xl border border-dashed border-line-strong">
          No documents found matching "{searchQuery}".
        </div>
      ) : (
        <div className="space-y-4">
          {folderSections.map((section) => {
            const expanded = isSectionExpanded(section.key);
            return (
              <div
                key={section.key}
                className="rounded-2xl bg-surface border border-line overflow-visible shadow-2xs"
              >
                {/* Phase-style Section Header */}
                <div
                  onClick={() => toggleSection(section.key)}
                  className="px-4 py-3 bg-surface-subtle/60 hover:bg-surface-hover rounded-t-2xl flex flex-wrap items-center justify-between gap-2.5 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-muted shrink-0">
                      {expanded ? (
                        <ChevronDown className="w-4 h-4" />
                      ) : (
                        <ChevronRight className="w-4 h-4" />
                      )}
                    </span>
                    <span className="w-7 h-7 rounded-lg bg-brand/10 text-brand flex items-center justify-center shrink-0">
                      {expanded ? (
                        <FolderOpen className="w-4 h-4" />
                      ) : (
                        <Folder className="w-4 h-4" />
                      )}
                    </span>
                    <span className="font-display font-bold text-sm text-ink truncate">
                      {section.label}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-surface border border-line text-muted shrink-0">
                      {section.docs.length} {section.docs.length === 1 ? 'doc' : 'docs'}
                    </span>
                  </div>

                  <div
                    className="flex items-center gap-1.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        openUploadModalForFolder(section.isUncategorized ? null : section.label)
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-line bg-surface hover:bg-surface-hover text-xs font-semibold text-ink inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 text-brand" />
                      <span>+ Upload Here</span>
                    </button>

                    {!section.isUncategorized && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingFolder(section.label);
                            setRenameTargetName(section.label);
                            setRenameError(null);
                          }}
                          title="Rename folder"
                          className="p-1.5 rounded-lg border border-line bg-surface hover:bg-surface-hover text-muted hover:text-ink transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingFolder(section.label)}
                          title="Delete folder (moves documents to General / Uncategorized)"
                          className="p-1.5 rounded-lg border border-line bg-surface hover:bg-rose-500/10 text-muted hover:text-rose-600 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Section Body */}
                {expanded && (
                  <div className="p-3.5 sm:p-4 border-t border-line">
                    {section.docs.length === 0 ? (
                      <div className="py-6 text-center text-xs text-muted bg-surface-subtle/50 rounded-xl border border-dashed border-line">
                        No documents in this folder yet. Click{' '}
                        <button
                          type="button"
                          onClick={() => openUploadModalForFolder(section.label)}
                          className="font-semibold text-brand hover:underline cursor-pointer"
                        >
                          + Upload Here
                        </button>{' '}
                        or use Move on any existing document.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
                        {section.docs.map((doc) => {
                          const latestVersion = doc.versions[0];
                          const isMoveOpen = openMoveDocId === doc.id;
                          return (
                            <div
                              key={doc.id}
                              className="p-3.5 sm:p-4 rounded-2xl bg-surface border border-line shadow-2xs space-y-3 flex flex-col justify-between"
                            >
                              <div>
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex items-center gap-1.5 sm:gap-2">
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-surface-hover text-muted">
                                      {doc.fileType}
                                    </span>
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EBF2EB] text-[#2D5A34]">
                                      v{doc.currentVersion}
                                    </span>
                                  </div>

                                  <span className="text-[10px] sm:text-[11px] text-muted">
                                    {new Date(doc.updatedAt).toLocaleDateString()}
                                  </span>
                                </div>

                                <h4 className="font-display font-bold text-xs sm:text-sm text-ink mt-2 truncate">
                                  {doc.title}
                                </h4>
                                {doc.description && (
                                  <p className="text-xs text-muted mt-0.5 line-clamp-2">{doc.description}</p>
                                )}

                                <div className="text-[10px] sm:text-[11px] text-muted mt-2 flex items-center gap-2">
                                  <span>Size: {latestVersion ? formatBytes(latestVersion.fileSize) : 'N/A'}</span>
                                  <span>&bull;</span>
                                  <span className="truncate">By: {doc.uploader?.name || 'Member'}</span>
                                </div>
                              </div>

                              <div className="pt-2 border-t border-line flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex items-center gap-1.5 sm:gap-2">
                                  <button
                                    type="button"
                                    onClick={() => handleViewDocument(doc)}
                                    className="px-3 py-2.5 rounded-xl bg-accent-soft hover:bg-accent-soft active:scale-95 text-accent border border-accent-border text-xs font-semibold flex items-center gap-1.5 transition-transform cursor-pointer min-h-[44px]"
                                    title="View document"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    View
                                  </button>

                                  <a
                                    href={apiUrl(`/api/documents/${doc.id}/download`)}
                                    download
                                    className="px-3 py-2.5 rounded-xl bg-surface-subtle hover:bg-surface-hover active:scale-95 text-ink text-xs font-semibold flex items-center gap-1.5 transition-transform cursor-pointer min-h-[44px]"
                                    title="Download latest version"
                                  >
                                    <Download className="w-3.5 h-3.5 text-accent" />
                                    Download
                                  </a>

                                  <button
                                    onClick={() => setViewingHistoryDoc(doc)}
                                    className="px-2.5 py-2.5 rounded-xl text-muted hover:text-ink active:scale-95 text-xs font-semibold flex items-center gap-1 cursor-pointer min-h-[44px]"
                                    title="View all versions"
                                  >
                                    <History className="w-3.5 h-3.5" />
                                    v{doc.versions.length}
                                  </button>
                                </div>

                                <div className="flex items-center gap-1.5">
                                  {/* Compact Move Dropdown */}
                                  <div
                                    className="relative"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      disabled={movingDocId === doc.id}
                                      onClick={() =>
                                        setOpenMoveDocId(isMoveOpen ? null : doc.id)
                                      }
                                      className="px-2.5 py-2 rounded-xl border border-line bg-surface-subtle hover:bg-surface-hover text-xs font-semibold text-ink inline-flex items-center gap-1 cursor-pointer min-h-[40px] disabled:opacity-50"
                                      title="Move to folder"
                                    >
                                      {movingDocId === doc.id ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : (
                                        <FolderInput className="w-3.5 h-3.5 text-muted" />
                                      )}
                                      <span>Move</span>
                                    </button>

                                    {isMoveOpen && (
                                      <div className="absolute right-0 bottom-full mb-1.5 w-56 rounded-xl bg-surface border border-line shadow-xl py-1.5 z-40">
                                        <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                                          Move to Folder
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => void handleMoveDocument(doc, null)}
                                          className={`w-full text-left px-3 py-1.5 text-xs hover:bg-surface-hover flex items-center justify-between cursor-pointer ${
                                            !doc.folder ? 'font-bold text-brand' : 'text-ink'
                                          }`}
                                        >
                                          <span className="truncate">General / Uncategorized</span>
                                          {!doc.folder && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                                        </button>
                                        {allFolderNames.map((fName) => {
                                          const isCurrent =
                                            doc.folder?.toLowerCase() === fName.toLowerCase();
                                          return (
                                            <button
                                              key={fName}
                                              type="button"
                                              onClick={() => void handleMoveDocument(doc, fName)}
                                              className={`w-full text-left px-3 py-1.5 text-xs hover:bg-surface-hover flex items-center justify-between cursor-pointer ${
                                                isCurrent ? 'font-bold text-brand' : 'text-ink'
                                              }`}
                                            >
                                              <span className="truncate">{fName}</span>
                                              {isCurrent && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                                            </button>
                                          );
                                        })}
                                        <div className="my-1 border-t border-line" />
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenMoveDocId(null);
                                            setMoveNewFolderDoc(doc);
                                            setMoveNewFolderName('');
                                            setMoveNewFolderError(null);
                                          }}
                                          className="w-full text-left px-3 py-1.5 text-xs font-semibold text-brand hover:bg-surface-hover flex items-center gap-1.5 cursor-pointer"
                                        >
                                          <FolderPlus className="w-3.5 h-3.5" />
                                          <span>+ Create New Folder...</span>
                                        </button>
                                      </div>
                                    )}
                                  </div>

                                  <button
                                    onClick={() => {
                                      setTargetDoc(doc);
                                      setVersionFile(null);
                                      setVersionComment('');
                                      setVersionError(null);
                                    }}
                                    className="px-3 py-2.5 rounded-xl text-xs font-semibold text-[#526E55] hover:bg-[#EBF2EB] active:scale-95 flex items-center gap-1 transition-transform cursor-pointer min-h-[44px]"
                                  >
                                    <FilePlus className="w-3.5 h-3.5" />
                                    New Version
                                  </button>

                                  <button
                                    onClick={() => handleDeleteDocument(doc)}
                                    disabled={deletingDocId === doc.id}
                                    className="p-2.5 rounded-xl text-[#991B1B] hover:bg-[#FEE2E2] active:scale-95 transition-all cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0 disabled:opacity-50"
                                    title="Delete document and files from Cloudinary"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Upload Document Modal / Bottom Sheet */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-lg bg-surface rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-line space-y-4 max-h-[92vh] overflow-y-auto animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200">
            <div className="w-12 h-1.5 bg-line-strong rounded-full mx-auto sm:hidden" />

            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base sm:text-lg text-ink">Upload Project Document</h3>
              <button
                onClick={() => setShowUploadModal(false)}
                className="p-1.5 rounded-xl text-muted hover:bg-surface-hover active:scale-95 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {uploadError && (
              <div className="p-3 bg-[#FDF2F2] border border-[#F8D7D7] rounded-xl text-xs text-[#991B1B] flex items-center justify-between">
                <span>{uploadError}</span>
                <button
                  onClick={handleUploadSubmit}
                  className="font-bold underline flex items-center gap-1 ml-2"
                >
                  <RefreshCw className="w-3 h-3" /> Retry
                </button>
              </div>
            )}

            <form onSubmit={handleUploadSubmit} className="space-y-3.5">
              {/* Drag and Drop Zone */}
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleFileDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`p-5 sm:p-6 border-2 border-dashed rounded-2xl text-center cursor-pointer transition-colors ${
                  selectedFile
                    ? 'border-[#526E55] bg-[#F2F7F2]'
                    : 'border-line-strong bg-surface-subtle hover:bg-[#F9F7F2]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  accept=".pdf,.xlsx,.docx,.dwg,.png,.jpg,.jpeg"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      validateAndSetFile(e.target.files[0]);
                    }
                  }}
                />

                <Upload className={`w-8 h-8 mx-auto mb-2 ${selectedFile ? 'text-[#526E55]' : 'text-muted'}`} />
                {selectedFile ? (
                  <div>
                    <p className="text-xs font-bold text-ink truncate">{selectedFile.name}</p>
                    <p className="text-[11px] text-muted mt-0.5">{formatBytes(selectedFile.size)}</p>
                    <p className="text-[10px] text-[#526E55] font-semibold mt-1">Tap to replace file</p>
                  </div>
                ) : (
                  <div>
                    <p className="text-xs font-semibold text-ink">Tap to choose file or drag &amp; drop</p>
                    <p className="text-[11px] text-muted mt-1">
                      PDF, XLSX, DOCX, DWG, PNG, JPG (up to 10 MB)
                    </p>
                  </div>
                )}
              </div>

              {uploading && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-muted">
                    <span>Uploading...</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="w-full bg-surface-hover rounded-full h-2 overflow-hidden">
                    <div
                      className="bg-accent h-full transition-all duration-200"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Document Title *</label>
                <input
                  type="text"
                  required
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="e.g. Architectural Site Plan"
                  className="w-full bg-surface-subtle border border-line-strong rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-ink focus:ring-1 focus:ring-accent min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Folder</label>
                <select
                  value={docFolderMode}
                  onChange={(e) => {
                    setDocFolderMode(e.target.value);
                    if (e.target.value !== '__new__') {
                      setDocCustomFolder('');
                    }
                  }}
                  className="w-full bg-surface-subtle border border-line-strong rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-ink focus:ring-1 focus:ring-accent min-h-[44px]"
                >
                  <option value="__uncategorized__">General / Uncategorized</option>
                  {allFolderNames.map((fName) => (
                    <option key={fName} value={fName}>
                      {fName}
                    </option>
                  ))}
                  <option value="__new__">+ Type new folder name...</option>
                </select>
                {docFolderMode === '__new__' && (
                  <input
                    type="text"
                    value={docCustomFolder}
                    onChange={(e) => setDocCustomFolder(e.target.value)}
                    placeholder="e.g. VAPT Reports, Architecture, Contracts"
                    maxLength={60}
                    className="mt-2 w-full bg-surface-subtle border border-line-strong rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-ink focus:ring-1 focus:ring-accent min-h-[44px]"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Description</label>
                <input
                  type="text"
                  value={docDescription}
                  onChange={(e) => setDocDescription(e.target.value)}
                  placeholder="e.g. Approved foundation blueprints"
                  className="w-full bg-surface-subtle border border-line-strong rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-ink focus:ring-1 focus:ring-accent min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Initial Version Comment</label>
                <input
                  type="text"
                  value={uploadComment}
                  onChange={(e) => setUploadComment(e.target.value)}
                  placeholder="e.g. Initial draft for review"
                  className="w-full bg-surface-subtle border border-line-strong rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-ink focus:ring-1 focus:ring-accent min-h-[44px]"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowUploadModal(false)}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-line-strong text-xs font-semibold text-muted hover:bg-surface-hover active:scale-95 transition-all cursor-pointer min-h-[44px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!selectedFile || uploading}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-brand text-white text-xs font-semibold hover:bg-brand-hover active:scale-95 shadow-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed min-h-[44px] flex items-center justify-center gap-1.5"
                >
                  {uploading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {uploading ? 'Uploading...' : 'Upload Document'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Folder Modal */}
      {showNewFolderModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-surface rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-line space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base sm:text-lg text-ink">Create Document Folder</h3>
              <button
                type="button"
                onClick={() => setShowNewFolderModal(false)}
                className="p-1.5 rounded-xl text-muted hover:bg-surface-hover cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-muted leading-relaxed">
              A new folder appears permanently once at least one document is uploaded or moved into it.
            </p>

            {newFolderError && (
              <div className="p-2.5 rounded-xl bg-[#FDF2F2] border border-[#F8D7D7] text-xs text-[#991B1B]">
                {newFolderError}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Folder Name *</label>
              <input
                type="text"
                autoFocus
                maxLength={60}
                value={newFolderName}
                onChange={(e) => {
                  setNewFolderName(e.target.value);
                  setNewFolderError(null);
                }}
                placeholder="e.g. VAPT, Architecture, Contracts"
                className="w-full bg-surface-subtle border border-line-strong rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-ink focus:ring-1 focus:ring-accent min-h-[44px]"
              />
            </div>

            <div className="flex flex-col sm:flex-row justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleCreateFolderSubmit('session')}
                className="px-4 py-2.5 rounded-xl border border-line-strong bg-surface hover:bg-surface-hover text-xs font-semibold text-ink cursor-pointer min-h-[42px]"
              >
                Add Empty Folder
              </button>
              <button
                type="button"
                onClick={() => handleCreateFolderSubmit('upload')}
                className="px-4 py-2.5 rounded-xl bg-brand hover:bg-brand-hover text-[var(--theme-on-brand)] text-xs font-semibold cursor-pointer min-h-[42px]"
              >
                Upload First Document
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rename Folder Modal */}
      {renamingFolder && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
          <form
            onSubmit={handleRenameFolderSubmit}
            className="w-full max-w-md bg-surface rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-line space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base sm:text-lg text-ink">Rename Folder</h3>
              <button
                type="button"
                onClick={() => setRenamingFolder(null)}
                className="p-1.5 rounded-xl text-muted hover:bg-surface-hover cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {renameError && (
              <div className="p-2.5 rounded-xl bg-[#FDF2F2] border border-[#F8D7D7] text-xs text-[#991B1B]">
                {renameError}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">New Folder Name *</label>
              <input
                type="text"
                autoFocus
                maxLength={60}
                value={renameTargetName}
                onChange={(e) => {
                  setRenameTargetName(e.target.value);
                  setRenameError(null);
                }}
                className="w-full bg-surface-subtle border border-line-strong rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-ink focus:ring-1 focus:ring-accent min-h-[44px]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRenamingFolder(null)}
                className="px-4 py-2.5 rounded-xl border border-line-strong text-xs font-semibold text-muted hover:bg-surface-hover cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={renamingLoading}
                className="px-4 py-2.5 rounded-xl bg-brand hover:bg-brand-hover text-[var(--theme-on-brand)] text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {renamingLoading ? 'Renaming...' : 'Save Name'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Folder Confirmation Modal */}
      {deletingFolder && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-surface rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-line space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base sm:text-lg text-ink">
                Delete Folder &ldquo;{deletingFolder}&rdquo;?
              </h3>
              <button
                type="button"
                onClick={() => setDeletingFolder(null)}
                className="p-1.5 rounded-xl text-muted hover:bg-surface-hover cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-muted leading-relaxed">
              Deleting this folder will safely move all documents inside it to{' '}
              <span className="font-semibold text-ink">General / Uncategorized</span>. Zero files or document versions will be deleted.
            </p>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeletingFolder(null)}
                className="px-4 py-2.5 rounded-xl border border-line-strong text-xs font-semibold text-muted hover:bg-surface-hover cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingFolderLoading}
                onClick={() => void handleDeleteFolderConfirm()}
                className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {deletingFolderLoading ? 'Removing...' : 'Delete Folder'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Move to New Folder Modal */}
      {moveNewFolderDoc && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
          <form
            onSubmit={handleMoveToNewFolderSubmit}
            className="w-full max-w-md bg-surface rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-line space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base sm:text-lg text-ink">Move to New Folder</h3>
              <button
                type="button"
                onClick={() => setMoveNewFolderDoc(null)}
                className="p-1.5 rounded-xl text-muted hover:bg-surface-hover cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-muted truncate">
              Document: <span className="font-semibold text-ink">{moveNewFolderDoc.title}</span>
            </p>

            {moveNewFolderError && (
              <div className="p-2.5 rounded-xl bg-[#FDF2F2] border border-[#F8D7D7] text-xs text-[#991B1B]">
                {moveNewFolderError}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">New Folder Name *</label>
              <input
                type="text"
                autoFocus
                maxLength={60}
                value={moveNewFolderName}
                onChange={(e) => {
                  setMoveNewFolderName(e.target.value);
                  setMoveNewFolderError(null);
                }}
                placeholder="e.g. VAPT Reports"
                className="w-full bg-surface-subtle border border-line-strong rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-ink focus:ring-1 focus:ring-accent min-h-[44px]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setMoveNewFolderDoc(null)}
                className="px-4 py-2.5 rounded-xl border border-line-strong text-xs font-semibold text-muted hover:bg-surface-hover cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2.5 rounded-xl bg-brand hover:bg-brand-hover text-[var(--theme-on-brand)] text-xs font-semibold cursor-pointer"
              >
                Move Document
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Upload New Version Modal / Bottom Sheet */}
      {targetDoc && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-surface rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-line space-y-4 max-h-[92vh] overflow-y-auto animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200">
            <div className="w-12 h-1.5 bg-line-strong rounded-full mx-auto sm:hidden" />

            <div>
              <h3 className="font-display font-bold text-base sm:text-lg text-ink">
                Upload New Revision (v{targetDoc.currentVersion + 1})
              </h3>
              <p className="text-xs text-muted">
                Updating &ldquo;{targetDoc.title}&rdquo;. Previous versions will remain preserved.
              </p>
            </div>

            {versionError && (
              <div className="p-3 bg-[#FDF2F2] border border-[#F8D7D7] rounded-xl text-xs text-[#991B1B]">
                {versionError}
              </div>
            )}

            <form onSubmit={handleVersionSubmit} className="space-y-3.5">
              <div
                onClick={() => versionInputRef.current?.click()}
                className={`p-5 border-2 border-dashed rounded-xl text-center cursor-pointer ${
                  versionFile ? 'border-[#526E55] bg-[#F2F7F2]' : 'border-line-strong bg-surface-subtle'
                }`}
              >
                <input
                  ref={versionInputRef}
                  type="file"
                  className="hidden"
                  accept=".pdf,.xlsx,.docx,.dwg,.png,.jpg,.jpeg"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      setVersionFile(e.target.files[0]);
                    }
                  }}
                />
                <FilePlus className="w-7 h-7 mx-auto mb-1 text-[#526E55]" />
                {versionFile ? (
                  <p className="text-xs font-bold text-ink truncate">{versionFile.name}</p>
                ) : (
                  <p className="text-xs text-muted">Tap to select revised file</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Revision Change Note
                </label>
                <input
                  type="text"
                  value={versionComment}
                  onChange={(e) => setVersionComment(e.target.value)}
                  placeholder="e.g. Incorporated structural engineer feedback"
                  className="w-full bg-surface-subtle border border-line-strong rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-ink focus:ring-1 focus:ring-accent min-h-[44px]"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTargetDoc(null)}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-line-strong text-xs font-semibold text-muted hover:bg-surface-hover active:scale-95 transition-all cursor-pointer min-h-[44px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!versionFile || uploadingVersion}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#526E55] text-white text-xs font-semibold hover:bg-[#3E5540] active:scale-95 transition-all shadow-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed min-h-[44px] flex items-center justify-center gap-1.5"
                >
                  {uploadingVersion && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {uploadingVersion ? 'Uploading...' : 'Commit Revision'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Version History Modal / Bottom Sheet */}
      {viewingHistoryDoc && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-lg bg-surface rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-line space-y-4 max-h-[92vh] overflow-y-auto animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200">
            <div className="w-12 h-1.5 bg-line-strong rounded-full mx-auto sm:hidden" />

            <div className="flex items-center justify-between pb-2 border-b border-line">
              <div className="min-w-0">
                <h3 className="font-display font-bold text-base sm:text-lg text-ink">Version History</h3>
                <p className="text-xs text-muted truncate">{viewingHistoryDoc.title}</p>
              </div>
              <button
                onClick={() => setViewingHistoryDoc(null)}
                className="p-1.5 text-muted hover:bg-surface-hover active:scale-95 rounded-xl cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              {viewingHistoryDoc.versions.map((v) => (
                <div
                  key={v.id}
                  className="p-3 sm:p-3.5 rounded-xl bg-surface-subtle border border-line flex items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-ink">Version {v.version}</span>
                      {v.version === viewingHistoryDoc.currentVersion && (
                        <span className="text-[10px] font-bold px-2 py-0.2 rounded-full bg-[#EBF2EB] text-[#2D5A34]">
                          Current
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-muted truncate">{v.comment || 'No comment'}</div>
                    <div className="text-[10px] text-muted">
                      {new Date(v.uploadedAt).toLocaleString()} &bull; {formatBytes(v.fileSize)}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        handleViewDocument(viewingHistoryDoc, {
                          version: v.version,
                          fileName: v.fileName,
                          mimeType: v.mimeType,
                        })
                      }
                      className="px-3 py-2 rounded-xl bg-accent-soft hover:bg-accent-soft active:scale-95 text-xs font-semibold flex items-center gap-1 text-accent shrink-0 border border-accent-border min-h-[38px] cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      View
                    </button>
                    <a
                      href={apiUrl(`/api/documents/${viewingHistoryDoc.id}/download?version=${v.version}`)}
                      download
                      className="px-3 py-2 rounded-xl bg-surface hover:bg-surface-hover active:scale-95 text-xs font-semibold flex items-center gap-1 text-ink shrink-0 border border-line-strong min-h-[38px]"
                    >
                      <Download className="w-3.5 h-3.5 text-accent" />
                      Download
                    </a>
                    <button
                      onClick={() => handleDeleteVersion(viewingHistoryDoc.id, v.version)}
                      disabled={deletingVersion?.docId === viewingHistoryDoc.id && deletingVersion?.version === v.version}
                      className="p-2 rounded-xl text-[#991B1B] hover:bg-[#FEE2E2] active:scale-95 text-xs font-semibold flex items-center justify-center shrink-0 border border-[#FECACA] min-h-[38px] min-w-[38px] cursor-pointer disabled:opacity-50"
                      title={`Delete version ${v.version} from Cloudinary`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Document Viewer Modal */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-in fade-in duration-150"
          onClick={closePreviewModal}
        >
          <div
            className="flex flex-col w-full max-w-4xl h-[90dvh] bg-surface border border-line rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="shrink-0 px-4 sm:px-6 py-3.5 border-b border-line bg-surface-subtle flex items-center justify-between gap-2 flex-wrap sm:flex-nowrap">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="font-display font-bold text-sm sm:text-base text-ink truncate">
                    {previewDoc.title}
                  </h3>
                  <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                    v{previewDoc.version}
                  </span>
                </div>
                <p className="text-[11px] text-muted truncate">{previewDoc.fileName}</p>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {previewUrl && (
                  <a
                    href={previewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-surface border border-line hover:bg-surface-hover text-xs font-semibold text-ink flex items-center gap-1.5 min-h-[36px] transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Open in New Tab</span>
                    <span className="sm:hidden">Open</span>
                  </a>
                )}
                <a
                  href={apiUrl(`/api/documents/${previewDoc.id}/download?version=${previewDoc.version}`)}
                  download
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold flex items-center gap-1.5 min-h-[36px] transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Download</span>
                </a>
                <button
                  type="button"
                  onClick={closePreviewModal}
                  className="p-2 rounded-xl text-muted hover:text-ink hover:bg-surface-hover transition-colors cursor-pointer"
                  aria-label="Close document viewer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div
              className="flex-1 min-h-0 overflow-y-auto overflow-x-auto overscroll-contain touch-pan-y bg-surface-subtle"
              style={{ WebkitOverflowScrolling: 'touch' }}
            >
              {previewLoading ? (
                <div className="min-h-[40dvh] flex flex-col items-center justify-center gap-2 text-xs text-muted p-4">
                  <Loader2 className="w-6 h-6 animate-spin text-accent" />
                  <span>Loading document preview...</span>
                </div>
              ) : previewError ? (
                <div className="max-w-md mx-auto my-8 p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{previewError}</span>
                </div>
              ) : previewUrl && previewDoc.mimeType === 'application/pdf' ? (
                <PdfCanvasViewer src={previewUrl} />
              ) : previewUrl && previewDoc.mimeType.startsWith('image/') ? (
                <div className="p-3 sm:p-4">
                  <img
                    src={previewUrl}
                    alt={previewDoc.title}
                    className="max-w-full h-auto block mx-auto rounded-xl shadow-sm border border-line"
                  />
                </div>
              ) : previewText !== null ? (
                <div className="p-3 sm:p-4">
                  <pre className="w-full p-4 rounded-xl bg-surface border border-line text-xs text-ink whitespace-pre-wrap break-words font-mono">
                    {previewText}
                  </pre>
                </div>
              ) : (
                <div className="text-center space-y-3 bg-surface p-6 rounded-2xl border border-line max-w-md mx-auto my-6">
                  <FileText className="w-10 h-10 text-accent mx-auto opacity-80" />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-ink">
                      Preview not available for this file format
                    </p>
                    <p className="text-xs text-muted">
                      You can download the file to open it in its native application.
                    </p>
                  </div>
                  <a
                    href={apiUrl(`/api/documents/${previewDoc.id}/download?version=${previewDoc.version}`)}
                    download
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download {previewDoc.fileName}
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
