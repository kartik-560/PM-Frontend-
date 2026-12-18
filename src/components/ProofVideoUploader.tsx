import React, { useRef } from 'react';
import { Video, Upload, X, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';

export const MAX_PROOF_VIDEOS = 2;
export const MAX_PROOF_VIDEO_SIZE_BYTES = 20 * 1024 * 1024;

const ALLOWED_VIDEO_MIMES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
const EXT_TO_MIME: Record<string, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
};

export interface UploadedProofVideo {
  publicId: string;
  secureUrl: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
}

export interface ProofVideoItem {
  id: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  progress: number;
  status: 'uploading' | 'uploaded' | 'error';
  error?: string;
  uploaded?: UploadedProofVideo;
  xhr?: XMLHttpRequest;
}

interface ProofVideoUploaderProps {
  projectId: string;
  videos: ProofVideoItem[];
  setVideos: React.Dispatch<React.SetStateAction<ProofVideoItem[]>>;
  setFormError: (msg: string | null) => void;
  existingCount?: number;
  disabled?: boolean;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function resolveVideoMimeType(file: File): string | null {
  const mime = (file.type || '').toLowerCase();
  if (ALLOWED_VIDEO_MIMES.has(mime)) return mime;
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  return EXT_TO_MIME[ext] || null;
}

export const ProofVideoUploader: React.FC<ProofVideoUploaderProps> = ({
  projectId,
  videos,
  setVideos,
  setFormError,
  existingCount = 0,
  disabled = false,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const totalCount = existingCount + videos.length;
  const remainingSlots = Math.max(0, MAX_PROOF_VIDEOS - totalCount);

  const uploadSingleVideo = async (itemId: string, file: File, mimeType: string) => {
    try {
      const sigRes = await apiFetch('/api/issues/video-upload-signature', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          fileSize: file.size,
          mimeType,
        }),
      });
      const sigData = await sigRes.json().catch(() => ({}));
      if (!sigRes.ok) {
        throw new Error(sigData.error || 'Failed to authorize video upload.');
      }

      const { signature, timestamp, folder, cloudName, apiKey } = sigData as {
        signature: string;
        timestamp: number;
        folder: string;
        cloudName: string;
        apiKey: string;
      };

      const formData = new FormData();
      formData.append('file', file);
      formData.append('api_key', apiKey);
      formData.append('timestamp', String(timestamp));
      formData.append('signature', signature);
      formData.append('folder', folder);

      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        setVideos((prev) =>
          prev.map((v) => (v.id === itemId ? { ...v, xhr } : v))
        );

        xhr.open('POST', `https://api.cloudinary.com/v1_1/${cloudName}/video/upload`);

        xhr.upload.onprogress = (evt) => {
          if (evt.lengthComputable) {
            const pct = Math.min(99, Math.round((evt.loaded / evt.total) * 100));
            setVideos((prev) =>
              prev.map((v) => (v.id === itemId ? { ...v, progress: pct } : v))
            );
          }
        };

        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              const resJson = JSON.parse(xhr.responseText);
              const uploaded: UploadedProofVideo = {
                publicId: resJson.public_id,
                secureUrl: resJson.secure_url,
                fileName: file.name,
                fileSize: file.size,
                mimeType,
              };
              setVideos((prev) =>
                prev.map((v) =>
                  v.id === itemId
                    ? { ...v, status: 'uploaded', progress: 100, uploaded, xhr: undefined }
                    : v
                )
              );
              resolve();
            } catch {
              reject(new Error('Invalid response from Cloudinary.'));
            }
          } else {
            let errMsg = `Upload failed (${xhr.status})`;
            try {
              const errJson = JSON.parse(xhr.responseText);
              if (errJson?.error?.message) errMsg = errJson.error.message;
            } catch {
              // ignore parse error
            }
            reject(new Error(errMsg));
          }
        };

        xhr.onerror = () => reject(new Error('Network error while uploading video.'));
        xhr.onabort = () => reject(new Error('Upload cancelled.'));
        xhr.send(formData);
      });
    } catch (err: any) {
      const msg = err?.message || 'Video upload failed.';
      setVideos((prev) =>
        prev.map((v) =>
          v.id === itemId
            ? { ...v, status: 'error', error: msg, xhr: undefined }
            : v
        )
      );
    }
  };

  const handleSelectFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setFormError(null);

    if (!projectId) {
      setFormError('Please select a project before uploading proof videos.');
      return;
    }

    const incoming = Array.from(fileList);
    if (incoming.length > remainingSlots) {
      setFormError(
        `Maximum ${MAX_PROOF_VIDEOS} proof videos allowed per issue (${remainingSlots} slot${remainingSlots === 1 ? '' : 's'} remaining).`
      );
      return;
    }

    for (const file of incoming) {
      const mimeType = resolveVideoMimeType(file);
      if (!mimeType) {
        setFormError('Only MP4, WEBM, and MOV videos are supported.');
        return;
      }
      if (file.size <= 0 || file.size > MAX_PROOF_VIDEO_SIZE_BYTES) {
        setFormError(
          `Video "${file.name}" exceeds the 20 MB limit (${formatFileSize(file.size)}).`
        );
        return;
      }

      const itemId = `vid_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const newItem: ProofVideoItem = {
        id: itemId,
        fileName: file.name,
        fileSize: file.size,
        mimeType,
        progress: 0,
        status: 'uploading',
      };

      setVideos((prev) => [...prev, newItem]);
      void uploadSingleVideo(itemId, file, mimeType);
    }
  };

  const handleRemoveVideo = async (item: ProofVideoItem) => {
    if (item.xhr && item.status === 'uploading') {
      item.xhr.abort();
    }
    setVideos((prev) => prev.filter((v) => v.id !== item.id));

    if (item.uploaded?.publicId) {
      await apiFetch('/api/issues/video-upload-temp', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ publicId: item.uploaded.publicId }),
      }).catch(() => {});
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-ink flex items-center gap-1.5">
          <Video className="w-3.5 h-3.5 text-accent" />
          <span>
            Proof Videos <span className="text-muted font-normal">(Optional)</span>
          </span>
        </label>
        <span className="text-[11px] text-muted font-medium tabular-nums">
          {totalCount} of {MAX_PROOF_VIDEOS} videos
        </span>
      </div>

      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".mp4,.webm,.mov,video/mp4,video/webm,video/quicktime"
        onChange={(e) => {
          handleSelectFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {remainingSlots > 0 && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          className="w-full p-3.5 rounded-xl border border-dashed border-line-strong bg-surface-subtle hover:bg-surface-hover transition-colors flex flex-col items-center justify-center gap-1 text-center cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
            <Upload className="w-3.5 h-3.5 text-accent" />
            <span>Click to upload proof video</span>
          </div>
          <p className="text-[11px] text-muted">
            MP4, WEBM, MOV &bull; Max 20 MB each &bull; Up to {MAX_PROOF_VIDEOS} videos
          </p>
        </button>
      )}

      {videos.length > 0 && (
        <div className="space-y-2">
          {videos.map((v) => (
            <div
              key={v.id}
              className="p-2.5 rounded-xl bg-surface-subtle border border-line space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {v.status === 'uploading' ? (
                    <Loader2 className="w-3.5 h-3.5 text-accent animate-spin shrink-0" />
                  ) : v.status === 'uploaded' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 text-danger shrink-0" />
                  )}
                  <span className="text-xs font-medium text-ink truncate" title={v.fileName}>
                    {v.fileName}
                  </span>
                  <span className="text-[10px] text-muted shrink-0 tabular-nums">
                    ({formatFileSize(v.fileSize)})
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {v.status === 'uploading' && (
                    <span className="text-[11px] font-semibold text-accent tabular-nums">
                      {v.progress}%
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleRemoveVideo(v)}
                    className="p-1 rounded-lg text-muted hover:text-danger hover:bg-danger-soft cursor-pointer transition-colors"
                    title={v.status === 'uploading' ? 'Cancel upload' : 'Remove video'}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {v.status === 'uploading' && (
                <div className="w-full h-1.5 rounded-full bg-canvas overflow-hidden">
                  <div
                    className="h-full bg-brand transition-all duration-150"
                    style={{ width: `${v.progress}%` }}
                  />
                </div>
              )}

              {v.status === 'error' && v.error && (
                <p className="text-[11px] text-danger">{v.error}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
