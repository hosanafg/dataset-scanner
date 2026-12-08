import { useEffect, useRef, useState } from 'react';
import { FileWarning, ImageOff } from 'lucide-react';
import type { FileRef } from '../types/dataset';

interface ImageThumbnailProps {
  imageRef: FileRef | null;
  isValid: boolean;
  alt: string;
}

export function ImageThumbnail({ imageRef, isValid, alt }: ImageThumbnailProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>(() =>
    imageRef && isValid ? 'loading' : 'unavailable'
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!imageRef || !isValid) {
      setStatus('unavailable');
      return;
    }

    let cancelled = false;
    setStatus('loading');

    (async () => {
      let bitmap: ImageBitmap | null = null;
      try {
        const file = imageRef.kind === 'handle' ? await imageRef.handle.getFile() : imageRef.file;
        if (cancelled) return;

        bitmap = await createImageBitmap(file, {
          resizeWidth: 256,
          resizeQuality: 'low',
        });

        if (cancelled || !canvasRef.current) return;

        const targetCanvas = canvasRef.current;
        targetCanvas.width = bitmap.width;
        targetCanvas.height = bitmap.height;
        const ctx = targetCanvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(bitmap, 0, 0);
        }
        setStatus('ready');
      } catch {
        if (!cancelled) setStatus('unavailable');
      } finally {
        if (bitmap) bitmap.close();
      }
    })();

    return () => {
      cancelled = true;
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
    };
  }, [imageRef, isValid]);

  if (!imageRef || !isValid || status === 'unavailable') {
    return (
      <div className="flex h-36 w-full flex-col items-center justify-center gap-1.5 rounded-lg bg-surface-alt text-on-surface-muted">
        {!imageRef ? (
          <>
            <FileWarning className="h-6 w-6 text-accent-amber" strokeWidth={1.5} />
            <span className="text-label-sm uppercase">Sem Imagem</span>
          </>
        ) : (
          <>
            <ImageOff className="h-6 w-6 text-accent-red" strokeWidth={1.5} />
            <span className="text-label-sm uppercase text-accent-red">Ilegível</span>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="relative flex h-36 w-full items-center justify-center overflow-hidden rounded-lg bg-surface-alt">
      {status === 'loading' && (
        <div className="absolute inset-0 animate-pulse bg-on-surface/5" aria-hidden="true" />
      )}
      <canvas
        ref={canvasRef}
        aria-label={alt}
        className={`max-h-full max-w-full object-contain transition-opacity duration-150 ${
          status === 'ready' ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
}
