import { useEffect, useState } from 'react';
import { FileText, ExternalLink, Loader2 } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function SecureFilePreview({
  fileId,
  fileName,
  mimeType,
  scope = 'private',
  compact = false,
}: {
  fileId: string;
  fileName?: string;
  mimeType?: string;
  scope?: 'private' | 'review';
  compact?: boolean;
}) {
  const { getIdToken } = useApp();
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    let urlToRevoke: string | null = null;

    const load = async () => {
      try {
        setLoading(true);
        setError(false);
        const token = await getIdToken();
        if (!token) {
          setError(true);
          return;
        }
        const resp = await fetch(
          `/api/uploads/${encodeURIComponent(fileId)}?scope=${scope}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );
        if (!resp.ok) {
          setError(true);
          return;
        }
        const blob = await resp.blob();
        urlToRevoke = URL.createObjectURL(blob);
        if (active) {
          setObjectUrl(urlToRevoke);
        }
      } catch {
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    };

    load();
    return () => {
      active = false;
      if (urlToRevoke) URL.revokeObjectURL(urlToRevoke);
    };
  }, [fileId, scope, getIdToken]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 py-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Загрузка файла...</span>
      </div>
    );
  }

  if (error || !objectUrl) {
    return (
      <div className="text-xs text-rose-500 py-1">
        Файл недоступен или требует авторизации
      </div>
    );
  }

  const isPdf = mimeType === 'application/pdf' || fileName?.toLowerCase().endsWith('.pdf');

  if (isPdf) {
    return (
      <a
        href={objectUrl}
        download={fileName || 'receipt.pdf'}
        className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors"
      >
        <FileText className="w-4 h-4 text-violet-500" />
        <span className="truncate max-w-[180px]">{fileName || 'receipt.pdf'}</span>
        <ExternalLink className="w-3.5 h-3.5 opacity-60" />
      </a>
    );
  }

  return (
    <a href={objectUrl} target="_blank" rel="noreferrer" className="block group">
      <img
        src={objectUrl}
        alt={fileName || 'Uploaded attachment'}
        referrerPolicy="no-referrer"
        className={`rounded-xl border border-slate-200 dark:border-white/10 object-cover transition-transform group-hover:scale-[1.02] ${
          compact ? 'w-24 h-24' : 'max-h-56 w-auto'
        }`}
      />
    </a>
  );
}
