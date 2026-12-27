'use client';

import { ChevronLeft, ChevronRight, ExternalLink, ImageOff, X, ZoomIn, ZoomOut } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ImgHTMLAttributes,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { constrain, FIT, MAX_SCALE, zoomAt, type View } from '@/lib/viewer';

export interface ViewerImage {
  src: string;
  alt: string;
}

/**
 * Open/closed state for the viewer. Opening adds a history entry, so the
 * browser (or Android) back button closes the viewer instead of leaving the page.
 */
export function useViewer() {
  const [index, setIndex] = useState<number | null>(null);
  const isOpen = index !== null;
  const closing = useRef(false);

  const open = useCallback((i: number) => {
    closing.current = false;
    window.history.pushState({ ...window.history.state, viewer: true }, '');
    setIndex(i);
  }, []);

  const close = useCallback(() => {
    // Guard against a second Escape/click going back two pages.
    if (closing.current) return;
    closing.current = true;
    window.history.back();
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onPop = () => setIndex(null);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [isOpen]);

  return { index, open, close, setIndex };
}

const SWIPE = 60;

/** One image on a zoomable, draggable stage. Remounted per image. */
function Stage({
  image,
  view,
  setView,
  onStep,
  onClose,
}: {
  image: ViewerImage;
  view: View;
  setView: (next: (v: View) => View) => void;
  onStep: (d: number) => void;
  onClose: () => void;
}) {
  const [state, setState] = useState<'loading' | 'ok' | 'failed'>('loading');
  const [dragging, setDragging] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  // Where the current one-finger gesture began, and whether it has moved.
  const start = useRef({ x: 0, y: 0, moved: false, pinched: false, onBackdrop: false });
  const lastTap = useRef(0);

  const sizes = useCallback(
    () => ({
      image: { w: img.current?.offsetWidth ?? 0, h: img.current?.offsetHeight ?? 0 },
      stage: { w: stage.current?.clientWidth ?? 0, h: stage.current?.clientHeight ?? 0 },
    }),
    [],
  );

  /** Pointer position relative to the stage centre. */
  const local = (x: number, y: number) => {
    const r = stage.current!.getBoundingClientRect();
    return { x: x - r.left - r.width / 2, y: y - r.top - r.height / 2 };
  };

  const zoom = useCallback(
    (factor: number, px: number, py: number) => {
      const s = sizes();
      setView((v) => zoomAt(v, v.scale * factor, px, py, s.image, s.stage));
    },
    [setView, sizes],
  );

  // React's onWheel is passive, so it cannot stop the page zooming on ctrl+wheel.
  useEffect(() => {
    const el = stage.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = local(e.clientX, e.clientY);
      zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), p.x, p.y);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoom]);

  useEffect(() => {
    const onResize = () => {
      const s = sizes();
      setView((v) => constrain(v, s.image, s.stage));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [setView, sizes]);

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) {
      start.current = { x: e.clientX, y: e.clientY, moved: false, pinched: false, onBackdrop: e.target === e.currentTarget };
      setDragging(true);
    } else {
      start.current.pinched = true;
    }
  };

  const movePointer = (e: PointerEvent<HTMLDivElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const next = { x: e.clientX, y: e.clientY };
    const other = [...pointers.current].find(([id]) => id !== e.pointerId)?.[1];
    pointers.current.set(e.pointerId, next);
    if (Math.hypot(next.x - start.current.x, next.y - start.current.y) > 6) start.current.moved = true;

    const s = sizes();
    if (other) {
      const before = Math.hypot(prev.x - other.x, prev.y - other.y);
      const after = Math.hypot(next.x - other.x, next.y - other.y);
      const mid = local((next.x + other.x) / 2, (next.y + other.y) / 2);
      if (before > 0) zoom(after / before, mid.x, mid.y);
    } else {
      setView((v) => (v.scale === 1 ? v : constrain({ ...v, x: v.x + next.x - prev.x, y: v.y + next.y - prev.y }, s.image, s.stage)));
    }
  };

  const up = (e: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(e.pointerId) || pointers.current.size > 0) return;
    setDragging(false);
    const g = start.current;
    if (e.type === 'pointercancel' || g.pinched) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;

    if (g.moved) {
      // At fit size a swipe changes image (sideways) or closes (down).
      if (view.scale !== 1 || e.pointerType === 'mouse') return;
      if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy)) onStep(dx < 0 ? 1 : -1);
      else if (dy > SWIPE * 2 && dy > Math.abs(dx)) onClose();
      return;
    }
    if (g.onBackdrop) {
      onClose();
      return;
    }
    // Double click / double tap toggles zoom.
    if (e.timeStamp - lastTap.current < 300) {
      lastTap.current = 0;
      const p = local(e.clientX, e.clientY);
      const s = sizes();
      setView((v) => (v.scale > 1 ? FIT : zoomAt(v, 2.5, p.x, p.y, s.image, s.stage)));
    } else {
      lastTap.current = e.timeStamp;
    }
  };

  // An image served from cache can finish before React attaches onLoad.
  useEffect(() => {
    const el = img.current;
    if (el?.complete) setState(el.naturalWidth > 0 ? 'ok' : 'failed');
  }, []);

  return (
    <div
      ref={stage}
      className={`iv-stage ${view.scale > 1 ? 'zoomed' : ''} ${dragging ? 'dragging' : ''}`}
      onPointerDown={down}
      onPointerMove={movePointer}
      onPointerUp={up}
      onPointerCancel={up}
    >
      {state === 'loading' && <div className="spinner iv-load" role="progressbar" aria-label="Loading image" />}
      {state === 'failed' ? (
        <div className="iv-failed">
          <ImageOff size={40} />
          <span>Could not load this image</span>
        </div>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={img}
          src={image.src}
          alt={image.alt}
          draggable={false}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`, opacity: state === 'ok' ? 1 : 0 }}
          onLoad={() => setState('ok')}
          onError={() => setState('failed')}
        />
      )}
    </div>
  );
}

/** Full-screen image viewer: zoom, pan, swipe, keyboard and thumbnails. */
export function ImageViewer({
  images,
  index,
  onIndex,
  onClose,
}: {
  images: ViewerImage[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<View>(FIT);
  const image = images[index];
  const many = images.length > 1;

  const go = useCallback(
    (i: number) => {
      if (i < 0 || i >= images.length || i === index) return;
      setView(FIT);
      onIndex(i);
    },
    [images.length, index, onIndex],
  );
  const step = useCallback((d: number) => go(index + d), [go, index]);

  // Buttons zoom about the centre; panning limits are re-applied by the stage size.
  const zoomBy = useCallback((factor: number) => {
    const el = dialog.current?.querySelector<HTMLElement>('.iv-stage');
    const pic = el?.querySelector('img');
    if (!el || !pic) return;
    setView((v) =>
      zoomAt(v, v.scale * factor, 0, 0, { w: pic.offsetWidth, h: pic.offsetHeight }, { w: el.clientWidth, h: el.clientHeight }),
    );
  }, []);

  // A modal <dialog> traps focus, makes the page inert and restores focus on close.
  // Layout effect: close() must run while the dialog is still in the document.
  useLayoutEffect(() => {
    const el = dialog.current!;
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = 'hidden';
    el.showModal();
    el.focus();
    return () => {
      el.close();
      root.style.overflow = overflow;
    };
  }, []);

  // Fetch the neighbours so stepping through feels instant.
  useEffect(() => {
    for (const i of [index - 1, index + 1]) {
      if (images[i]) new Image().src = images[i].src;
    }
  }, [images, index]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return; // leave browser shortcuts alone
    const actions: Record<string, () => void> = {
      Escape: onClose,
      ArrowLeft: () => step(-1),
      ArrowRight: () => step(1),
      Home: () => go(0),
      End: () => go(images.length - 1),
      '+': () => zoomBy(1.5),
      '=': () => zoomBy(1.5),
      '-': () => zoomBy(1 / 1.5),
      '0': () => setView(FIT),
    };
    const action = actions[e.key];
    if (!action) return;
    e.preventDefault();
    action();
  };

  const stop = (e: MouseEvent) => e.stopPropagation();

  return createPortal(
    <dialog
      ref={dialog}
      className="iv"
      aria-label={image.alt}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => !dialog.current?.open && onClose()}
      onClick={stop}
    >
      <div className="iv-bar">
        <span className="iv-count" aria-live="polite">{many ? `${index + 1} / ${images.length}` : ''}</span>
        <button className="iv-btn" onClick={() => zoomBy(1 / 1.5)} disabled={view.scale <= 1} aria-label="Zoom out"><ZoomOut size={20} /></button>
        <button className="iv-zoom" onClick={() => setView(FIT)} title="Reset zoom">{Math.round(view.scale * 100)}%</button>
        <button className="iv-btn" onClick={() => zoomBy(1.5)} disabled={view.scale >= MAX_SCALE} aria-label="Zoom in"><ZoomIn size={20} /></button>
        <a className="iv-btn" href={image.src} target="_blank" rel="noopener noreferrer" aria-label="Open original"><ExternalLink size={20} /></a>
        <button className="iv-btn" onClick={onClose} aria-label="Close"><X size={22} /></button>
      </div>

      <div className="iv-main">
        <Stage key={image.src} image={image} view={view} setView={setView} onStep={step} onClose={onClose} />
        {many && (
          <>
            <button className="iv-btn iv-nav prev" onClick={() => step(-1)} disabled={index === 0} aria-label="Previous image"><ChevronLeft size={30} /></button>
            <button className="iv-btn iv-nav next" onClick={() => step(1)} disabled={index === images.length - 1} aria-label="Next image"><ChevronRight size={30} /></button>
          </>
        )}
      </div>

      {many && (
        <div className="iv-thumbs">
          {images.map((t, i) => (
            <button key={t.src} className={i === index ? 'on' : ''} onClick={() => go(i)} aria-label={`Image ${i + 1}`} aria-current={i === index}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={t.src} alt="" />
            </button>
          ))}
        </div>
      )}
    </dialog>,
    document.body,
  );
}

/** A single image (icon, avatar) that opens in the viewer when clicked. */
export function ViewableImage({ src, label, ...img }: ImgHTMLAttributes<HTMLImageElement> & { src: string; label: string }) {
  const viewer = useViewer();
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return (
    <>
      <button
        type="button"
        className="iv-trigger"
        onClick={() => viewer.open(0)}
        aria-label={`View ${label}`}
        style={failed ? { visibility: 'hidden' } : undefined}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img alt="" {...img} src={src} onError={() => setFailed(true)} />
      </button>
      {viewer.index !== null && (
        <ImageViewer images={[{ src, alt: label }]} index={0} onIndex={viewer.setIndex} onClose={viewer.close} />
      )}
    </>
  );
}
