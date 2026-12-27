'use client';

import { ImageOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ImageViewer, useViewer } from './ImageViewer';

function Shot({ url, onOpen }: { url: string; onOpen: () => void }) {
  const [state, setState] = useState<'loading' | 'ok' | 'failed'>('loading');
  const img = useRef<HTMLImageElement>(null);
  // A cached image can finish loading before React attaches onLoad.
  useEffect(() => {
    if (img.current?.complete) setState(img.current.naturalWidth > 0 ? 'ok' : 'failed');
  }, []);
  return (
    <button className="shot" onClick={onOpen} aria-label="Open screenshot" style={state !== 'ok' ? { width: 160 } : undefined}>
      {state === 'failed' ? (
        <ImageOff size={24} color="var(--muted)" />
      ) : (
        <>
          {state === 'loading' && <div className="spinner sm" />}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={img}
            src={url}
            alt="App screenshot"
            height={280}
            style={state === 'loading' ? { position: 'absolute', opacity: 0 } : undefined}
            onLoad={() => setState('ok')}
            onError={() => setState('failed')}
          />
        </>
      )}
    </button>
  );
}

/** Horizontal strip of screenshots (max 5); click opens the image viewer. */
export function ScreenshotGallery({ urls, appName }: { urls: string[]; appName: string }) {
  const shown = urls.slice(0, 5);
  const viewer = useViewer();

  if (shown.length === 0) return null;
  const images = shown.map((src, i) => ({ src, alt: `${appName} screenshot ${i + 1}` }));
  return (
    <>
      <div className="shots" style={{ height: 280 }}>
        {shown.map((u, i) => (
          <Shot key={u} url={u} onOpen={() => viewer.open(i)} />
        ))}
      </div>
      {viewer.index !== null && (
        <ImageViewer images={images} index={Math.min(viewer.index, images.length - 1)} onIndex={viewer.setIndex} onClose={viewer.close} />
      )}
    </>
  );
}
