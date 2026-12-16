import { apiFetch } from '../lib/api.ts';

export interface IssueExportFilters {
  projectId?: string;
  subProjectId?: string;
  severity?: string;
  state?: string;
  search?: string;
  assigneeId?: string;
  fromDate?: string;
  toDate?: string;
  assignedToMe?: boolean;
  ids?: string[];
}

function extractFilename(contentDisposition: string | null): string {
  if (contentDisposition) {
    const match = contentDisposition.match(/filename="?([^"]+)"?/i);
    if (match?.[1]) return match[1];
  }
  const dateStamp = new Date().toISOString().slice(0, 10);
  return `issues-export-${dateStamp}.xlsx`;
}

export async function exportIssuesToExcel(
  filters: IssueExportFilters,
  customFilename?: string
): Promise<void> {
  const params = new URLSearchParams();

  if (filters.ids && filters.ids.length > 0) {
    params.set('ids', filters.ids.join(','));
  } else {
    if (filters.projectId && filters.projectId !== 'ALL') {
      params.set('projectId', filters.projectId);
    }
    if (filters.subProjectId && filters.subProjectId !== 'ALL') {
      params.set('subProjectId', filters.subProjectId);
    }
    if (filters.severity && filters.severity !== 'ALL') {
      params.set('severity', filters.severity);
    }
    if (filters.state && filters.state !== 'ALL') {
      params.set('state', filters.state);
    }
    if (filters.assigneeId && filters.assigneeId !== 'ALL') {
      params.set('assigneeId', filters.assigneeId);
    }
    if (filters.search && filters.search.trim()) {
      params.set('search', filters.search.trim());
    }
    if (filters.fromDate) {
      params.set('fromDate', filters.fromDate);
    }
    if (filters.toDate) {
      params.set('toDate', filters.toDate);
    }
    if (filters.assignedToMe) {
      params.set('assignedToMe', 'true');
    }
  }

  const query = params.toString();
  const res = await apiFetch(`/api/issues/export${query ? `?${query}` : ''}`);

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || 'Failed to export issues to Excel.');
  }

  const blob = await res.blob();
  if (!blob || blob.size === 0) {
    throw new Error('Received an empty export file from the server.');
  }

  const filename = customFilename || extractFilename(res.headers.get('Content-Disposition'));
  const objectUrl = URL.createObjectURL(blob);

  try {
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
