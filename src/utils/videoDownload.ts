import { sanitizeDownloadFilename } from './bashartube';
import { guessVideoMimeType } from './socialMeta';

export interface DownloadVideoDeps {
  fetchImpl?: typeof fetch;
  createObjectUrl?: (blob: Blob) => string;
  revokeObjectUrl?: (url: string) => void;
  triggerAnchorDownload?: (objectUrl: string, filename: string) => void;
}

function defaultTriggerAnchorDownload(objectUrl: string, filename: string): void {
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export async function downloadVideoAsBlob(
  params: {
    videoUrl: string;
    title: string;
    shortCode?: string;
  },
  deps: DownloadVideoDeps = {}
): Promise<string> {
  const sourceUrl = (params.videoUrl || '').trim();
  if (!sourceUrl) {
    throw new Error('Video source URL is unavailable');
  }

  const fetchFn = deps.fetchImpl || fetch;
  const createUrl = deps.createObjectUrl || ((b: Blob) => URL.createObjectURL(b));
  const revokeUrl = deps.revokeObjectUrl || ((u: string) => URL.revokeObjectURL(u));
  const triggerAnchor = deps.triggerAnchorDownload || defaultTriggerAnchorDownload;

  const response = await fetchFn(sourceUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch video (${response.status})`);
  }

  const fetchedBlob = await response.blob();
  const mimeType = fetchedBlob.type || guessVideoMimeType(sourceUrl);
  const blob =
    fetchedBlob.type === mimeType
      ? fetchedBlob
      : new Blob([fetchedBlob], { type: mimeType });

  const safeFilename = sanitizeDownloadFilename(
    params.title,
    sourceUrl,
    params.shortCode
  );
  const objectUrl = createUrl(blob);

  try {
    triggerAnchor(objectUrl, safeFilename);
  } finally {
    if (typeof window !== 'undefined') {
      window.setTimeout(() => revokeUrl(objectUrl), 4000);
    } else {
      revokeUrl(objectUrl);
    }
  }

  return safeFilename;
}
