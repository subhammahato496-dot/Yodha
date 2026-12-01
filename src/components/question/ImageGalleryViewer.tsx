import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { QuestionAsset } from '../../types/qforge';

export interface GalleryImageItem {
  id: string;
  src: string;
  caption?: string;
  assetType?: QuestionAsset['asset_type'];
}

interface ImageGalleryViewerProps {
  images: GalleryImageItem[];
  compact?: boolean;
  emptyLabel?: string;
}

export const ImageGalleryViewer: React.FC<ImageGalleryViewerProps> = ({
  images,
  compact = false,
  emptyLabel,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  if (images.length === 0) {
    return emptyLabel ? (
      <p className="text-xs text-slate-500 dark:text-slate-400">{emptyLabel}</p>
    ) : null;
  }

  const safeIndex = Math.min(activeIndex, images.length - 1);
  const current = images[safeIndex];

  const handlePrev = () => {
    setActiveIndex((prev) => (prev > 0 ? prev - 1 : images.length - 1));
    setZoom(1);
    setRotation(0);
  };

  const handleNext = () => {
    setActiveIndex((prev) => (prev < images.length - 1 ? prev + 1 : 0));
    setZoom(1);
    setRotation(0);
  };

  const handleZoomIn = () => setZoom((z) => Math.min(3, Number((z + 0.5).toFixed(1))));
  const handleZoomOut = () => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))));
  const handleRotate = () => setRotation((r) => (r + 90) % 360);
  const handleReset = () => {
    setZoom(1);
    setRotation(0);
  };

  const renderControls = (isModal: boolean) => (
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-100/90 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700 text-xs">
      <div className="flex items-center gap-1.5 min-w-0">
        {images.length > 1 && (
          <>
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Previous image"
              className="p-1.5 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
              {safeIndex + 1}/{images.length}
            </span>
            <button
              type="button"
              onClick={handleNext}
              aria-label="Next image"
              className="p-1.5 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}
        <span className="truncate text-slate-600 dark:text-slate-300 font-medium">
          {current.caption ||
            (current.assetType === 'ocr_original'
              ? 'Original Source Capture'
              : current.assetType === 'svg_diagram'
                ? 'Question Diagram'
                : `Question Image ${safeIndex + 1}`)}
        </span>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={handleZoomOut}
          disabled={zoom <= 1}
          aria-label="Zoom out"
          className="p-1.5 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={handleReset}
          className="px-1.5 py-1 rounded text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
          title="Reset zoom and rotation"
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={handleZoomIn}
          disabled={zoom >= 3}
          aria-label="Zoom in"
          className="p-1.5 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={handleRotate}
          aria-label="Rotate 90 degrees"
          className="p-1.5 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          <RotateCw className="w-3.5 h-3.5" />
        </button>
        {!isModal ? (
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            aria-label="Open full-screen viewer"
            className="p-1.5 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setLightboxOpen(false);
              handleReset();
            }}
            aria-label="Close full-screen viewer"
            className="p-1.5 rounded-md bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 overflow-hidden">
        {renderControls(false)}
        <div
          className={`overflow-auto flex items-center justify-center p-3 ${
            compact ? 'max-h-60' : 'max-h-[420px]'
          }`}
        >
          <img
            src={current.src}
            alt={current.caption || 'Attached question image'}
            className="max-w-full object-contain rounded transition-transform duration-150 origin-center"
            style={{
              maxHeight: compact ? '210px' : '370px',
              transform: `scale(${zoom}) rotate(${rotation}deg)`,
            }}
          />
        </div>
        {images.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto px-3 py-2 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            {images.map((img, idx) => (
              <button
                key={img.id}
                type="button"
                onClick={() => {
                  setActiveIndex(idx);
                  handleReset();
                }}
                className={`shrink-0 rounded-md overflow-hidden border-2 transition-colors cursor-pointer ${
                  idx === safeIndex
                    ? 'border-blue-700 dark:border-blue-400'
                    : 'border-transparent opacity-70 hover:opacity-100'
                }`}
              >
                <img
                  src={img.src}
                  alt={img.caption || `Thumbnail ${idx + 1}`}
                  className="w-12 h-12 object-cover"
                />
              </button>
            ))}
          </div>
        )}
      </div>

      {lightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Full-screen question image viewer"
          className="fixed inset-0 z-50 bg-slate-950/90 flex flex-col"
        >
          {renderControls(true)}
          <div className="flex-1 overflow-auto flex items-center justify-center p-4">
            <img
              src={current.src}
              alt={current.caption || 'Full-screen question image'}
              className="max-w-full max-h-[85vh] object-contain transition-transform duration-150 origin-center"
              style={{
                transform: `scale(${zoom}) rotate(${rotation}deg)`,
              }}
            />
          </div>
        </div>
      )}
    </>
  );
};
