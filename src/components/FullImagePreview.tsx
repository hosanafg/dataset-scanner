import { useEffect, useState } from 'react';
import { FileWarning, ImageOff } from 'lucide-react';
import type { FileRef } from '../types/dataset';

interface FullImagePreviewProps {
  imageRef: FileRef | null;
  isValid: boolean;
  alt: string;
  maxHeightClass?: string;
}

export function FullImagePreview({
  imageRef,
  isValid,
  alt,
  maxHeightClass = 'max-h-[58vh]',
}: FullImagePreviewProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>(() =>
    imageRef && isValid ? 'loading' : 'unavailable'
  );

  useEffect(() => {
    if (!imageRef || !isValid) {
      setObjectUrl(null);
      setStatus('unavailable');
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;
    setStatus('loading');

    (async () => {
      try {
        const file = imageRef.kind === 'handle' ? await imageRef.handle.getFile() : imageRef.file;
        if (cancelled) return;
        createdUrl = URL.createObjectURL(file);
        setObjectUrl(createdUrl);
        setStatus('ready');
      } catch {
        if (!cancelled) {
          setObjectUrl(null);
          setStatus('unavailable');
        }
      }
    })();

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [imageRef, isValid]);

  if (!imageRef || !isValid || status === 'unavailable') {
    return (
      <div className="flex min-h-[260px] w-full flex-col items-center justify-center gap-2 rounded-xl bg-surface-alt p-6 text-on-surface-muted">
        {!imageRef ? (
          <>
            <FileWarning className="h-8 w-8 text-accent-amber" strokeWidth={1.5} />
            <span className="font-display text-sm font-bold uppercase">Sem Imagem</span>
          </>
        ) : (
          <>
            <ImageOff className="h-8 w-8 text-accent-red" strokeWidth={1.5} />
            <span className="font-display text-sm font-bold uppercase text-accent-red">
              Imagem Ilegível
            </span>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="relative flex min-h-[260px] w-full items-center justify-center overflow-hidden rounded-xl bg-surface-alt p-2">
      {status === 'loading' && (
        <div className="absolute inset-0 animate-pulse bg-on-surface/5" aria-hidden="true" />
      )}
      {objectUrl && (
        <img
          src={objectUrl}
          alt={alt}
          className={`${maxHeightClass} w-full rounded-lg object-contain transition-opacity duration-150 ${
            status === 'ready' ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </div>
  );
}
