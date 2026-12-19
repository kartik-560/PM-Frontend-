import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  X,
  Download,
  ExternalLink,
  FileText,
  FileSpreadsheet,
  FileImage,
  File,
  Trash2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { IssueAttachment } from '../types.ts';
import { apiUrl } from '../lib/api.ts';
import { PdfCanvasViewer } from './PdfCanvasViewer.tsx';

interface IssueEvidenceViewerProps {
  issueId: string;
  attachment: IssueAttachment | null;
  attachments?: IssueAttachment[];
  onClose: () => void;
  onDeleteAttachment?: (issueId: string, attachmentId: string) => Promise<void>;
}

const isImageAttachment = (att: IssueAttachment): boolean =>
  att.fileType === 'IMAGE' || att.mimeType.startsWith('image/');

const isVideoAttachment = (att: IssueAttachment): boolean =>
  att.fileType === 'VIDEO' || att.mimeType.startsWith('video/');

const isMediaAttachment = (att: IssueAttachment): boolean =>
  isImageAttachment(att) || isVideoAttachment(att);

export const IssueEvidenceViewer: React.FC<IssueEvidenceViewerProps> = ({
  issueId,
  attachment,
  attachments,
  onClose,
  onDeleteAttachment,
}) => {
  const mediaAttachments = useMemo(() => {
    if (!attachment) return [];
    const list = (attachments && attachments.length > 0 ? attachments : [attachment]).filter(
      isMediaAttachment
    );
    return list;
  }, [attachment, attachments]);

  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!attachment) return;
    const idx = mediaAttachments.findIndex((a) => a.id === attachment.id);
    setActiveIndex(idx >= 0 ? idx : 0);
  }, [attachment, mediaAttachments]);

  const isViewingMedia = Boolean(attachment && isMediaAttachment(attachment));
  const activeAttachment =
    isViewingMedia && mediaAttachments.length > 0
      ? mediaAttachments[Math.min(activeIndex, mediaAttachments.length - 1)] || attachment
      : attachment;

  const hasMultipleMedia = isViewingMedia && mediaAttachments.length > 1;

  const handlePrev = useCallback(() => {
    if (mediaAttachments.length <= 1) return;
    setActiveIndex((prev) => (prev - 1 + mediaAttachments.length) % mediaAttachments.length);
  }, [mediaAttachments.length]);

  const handleNext = useCallback(() => {
    if (mediaAttachments.length <= 1) return;
    setActiveIndex((prev) => (prev + 1) % mediaAttachments.length);
  }, [mediaAttachments.length]);

  useEffect(() => {
    if (!attachment) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && hasMultipleMedia) {
        e.preventDefault();
        handlePrev();
      } else if (e.key === 'ArrowRight' && hasMultipleMedia) {
        e.preventDefault();
        handleNext();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [attachment, hasMultipleMedia, handlePrev, handleNext, onClose]);

  if (!activeAttachment) return null;

  const isVideo = isVideoAttachment(activeAttachment);
  const isImage = !isVideo && isImageAttachment(activeAttachment);
  const isPdf =
    activeAttachment.mimeType === 'application/pdf' ||
    activeAttachment.fileName.toLowerCase().endsWith('.pdf');
  const fileUrl = apiUrl(`/api/issues/${issueId}/attachments/${activeAttachment.id}`);
  const downloadUrl = apiUrl(
    `/api/issues/${issueId}/attachments/${activeAttachment.id}?download=true`
  );

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div
      className="fixed inset-0 z-60 bg-black/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-hidden animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative flex flex-col w-full max-w-4xl h-[90dvh] bg-surface border border-line rounded-2xl overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header bar */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 bg-surface-subtle border-b border-line flex-wrap sm:flex-nowrap">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            {isImage ? (
              <FileImage className="w-5 h-5 text-accent shrink-0" />
            ) : isPdf ? (
              <FileText className="w-5 h-5 text-red-600 shrink-0" />
            ) : activeAttachment.fileName.endsWith('.xls') ||
              activeAttachment.fileName.endsWith('.xlsx') ? (
              <FileSpreadsheet className="w-5 h-5 text-emerald-600 shrink-0" />
            ) : (
              <File className="w-5 h-5 text-muted shrink-0" />
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h4 className="font-semibold text-sm text-ink truncate">
                  {activeAttachment.fileName}
                </h4>
                {hasMultipleMedia && (
                  <span className="shrink-0 px-2 py-0.5 rounded-full bg-surface border border-line text-[11px] font-semibold text-ink tabular-nums">
                    {activeIndex + 1} / {mediaAttachments.length}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-muted truncate">
                {formatFileSize(activeAttachment.fileSize)} &bull; {activeAttachment.mimeType}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <a
              href={fileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface hover:bg-surface-hover text-ink border border-line flex items-center gap-1.5 min-h-[36px] transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Open in New Tab</span>
              <span className="sm:hidden">Open</span>
            </a>
            <a
              href={downloadUrl}
              download={activeAttachment.fileName}
              className="crest-btn-primary px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 min-h-[36px] transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Download</span>
            </a>
            {onDeleteAttachment && (
              <button
                type="button"
                onClick={async () => {
                  if (
                    window.confirm(
                      `Are you sure you want to permanently delete "${activeAttachment.fileName}"?\n\nThis will also permanently remove the file from Cloudinary storage.`
                    )
                  ) {
                    const remainingCount = mediaAttachments.length - 1;
                    await onDeleteAttachment(issueId, activeAttachment.id);
                    if ((isImage || isVideo) && remainingCount > 0) {
                      setActiveIndex((prev) => Math.min(prev, remainingCount - 1));
                    } else {
                      onClose();
                    }
                  }
                }}
                className="px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/30 hover:bg-rose-500/25 flex items-center gap-1.5 min-h-[36px] transition-colors cursor-pointer"
                title="Delete this attachment from Cloudinary"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Delete</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-muted hover:text-ink rounded-xl hover:bg-surface-hover min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer transition-colors"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Viewer */}
        {isImage || isVideo ? (
          <div className="relative flex-1 min-h-0 flex items-center justify-center p-4 bg-[#0E0B11] overflow-hidden">
            {isVideo ? (
              <video
                key={activeAttachment.id}
                src={fileUrl}
                controls
                autoPlay
                className="max-h-[75vh] max-w-full rounded-xl shadow-md border border-line bg-black"
              />
            ) : (
              <img
                src={fileUrl}
                alt={activeAttachment.fileName}
                className="max-h-[75vh] max-w-full object-contain rounded-xl shadow-md border border-line select-none"
              />
            )}

            {hasMultipleMedia && (
              <>
                <button
                  type="button"
                  onClick={handlePrev}
                  aria-label="Previous media"
                  className="absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/65 hover:bg-black/85 text-white border border-white/20 flex items-center justify-center shadow-lg cursor-pointer transition-all"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  aria-label="Next media"
                  className="absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/65 hover:bg-black/85 text-white border border-white/20 flex items-center justify-center shadow-lg cursor-pointer transition-all"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}
          </div>
        ) : (
          <div
            className="flex-1 min-h-0 overflow-y-auto overflow-x-auto overscroll-contain touch-pan-y bg-[#0E0B11]"
            style={{ WebkitOverflowScrolling: 'touch' }}
          >
            {isPdf ? (
              <PdfCanvasViewer src={fileUrl} />
            ) : (
              <div className="p-8 sm:p-10 mx-auto my-4 rounded-2xl bg-surface border border-line text-center max-w-md shadow-xs space-y-4">
                <div className="w-16 h-16 rounded-full bg-surface-subtle text-accent mx-auto flex items-center justify-center">
                  {activeAttachment.fileName.endsWith('.xls') ||
                  activeAttachment.fileName.endsWith('.xlsx') ? (
                    <FileSpreadsheet className="w-8 h-8 text-emerald-600" />
                  ) : (
                    <File className="w-8 h-8 text-muted" />
                  )}
                </div>
                <div>
                  <h5 className="font-display font-bold text-base text-ink break-words">
                    {activeAttachment.fileName}
                  </h5>
                  <p className="text-xs text-muted mt-1">
                    Document attachments can be previewed or opened in your browser or downloaded locally.
                  </p>
                </div>

                <div className="flex items-center justify-center gap-3 pt-2 flex-wrap">
                  <a
                    href={fileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2 rounded-lg text-xs font-semibold bg-surface-subtle hover:bg-surface-hover border border-line text-ink flex items-center gap-1.5 min-h-[40px] transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open in New Tab</span>
                  </a>
                  <a
                    href={downloadUrl}
                    download={activeAttachment.fileName}
                    className="crest-btn-primary px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 min-h-[40px] transition-colors shadow-2xs"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download File</span>
                  </a>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
