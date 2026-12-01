import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Crop,
  Download,
  Eraser,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Link2,
  MoveUpRight,
  Pencil,
  Redo2,
  RefreshCw,
  RotateCw,
  Save,
  Sparkles,
  Square,
  Circle as CircleIcon,
  Minus,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import { useQForge } from '../../hooks/useQForgeStore';
import { useQIE } from '../../hooks/useQIEStore';
import { db, generateUuid } from '../../database/local-db';
import {
  generateQuestionDiagram,
  NOT_TO_SCALE_NOTE,
  type DiagramKind,
} from '../../qie/diagrams/diagramEngine';
import { useBackOverlay } from '../../navigation/YodhaNavigationContext';
import type { DiagramSubject, SavedDiagramRecord } from '../../types/qie';

type StudioTab = 'auto' | 'manual' | 'library';
type DrawTool = 'pen' | 'line' | 'arrow' | 'rect' | 'circle' | 'text' | 'eraser' | 'crop';

const MATH_SYMBOLS = ['θ', 'μ', 'α', 'β', 'ω', 'π', '∫', '∑', '√', '→', 'Δ', '∞', '°', 'Ω', 'λ'];

const COLOR_SWATCHES = ['#F4EFE6', '#D8A84E', '#E05252', '#5CC8FF', '#4ADE80', '#111827'];

const DIAGRAM_KINDS: { value: DiagramKind; label: string; subject: DiagramSubject }[] = [
  { value: 'inclined_plane', label: 'Inclined Plane & Forces', subject: 'Physics' },
  { value: 'pulley_system', label: 'Pulley & Tension System', subject: 'Physics' },
  { value: 'free_body_diagram', label: 'Free Body Diagram (FBD)', subject: 'Physics' },
  { value: 'circular_motion', label: 'Circular Motion', subject: 'Physics' },
  { value: 'optics_ray', label: 'Ray Optics Schematic', subject: 'Physics' },
  { value: 'electric_circuit', label: 'Electric Circuit', subject: 'Physics' },
  { value: 'magnetic_field', label: 'Magnetic Field & Lorentz Force', subject: 'Physics' },
  { value: 'wave_motion', label: 'Wave & SHM', subject: 'Physics' },
  { value: 'function_plot', label: 'Function / Curve Plot', subject: 'Mathematics' },
  { value: 'circle_geometry', label: 'Circle & Tangents', subject: 'Mathematics' },
  { value: 'conic_section', label: 'Conic Section', subject: 'Mathematics' },
  { value: 'coordinate_geometry', label: 'Coordinate Plane', subject: 'Mathematics' },
  { value: 'vector_diagram', label: 'Vector Addition', subject: 'Mathematics' },
  { value: 'complex_plane', label: 'Complex (Argand) Plane', subject: 'Mathematics' },
  { value: 'geometric_construction', label: 'Triangle Construction', subject: 'Mathematics' },
  { value: 'energy_profile', label: 'Reaction Energy Profile', subject: 'Chemistry' },
  { value: 'molecular_geometry', label: 'VSEPR Geometry', subject: 'Chemistry' },
  { value: 'orbital_diagram', label: 'Orbital Energy Diagram', subject: 'Chemistry' },
  { value: 'reaction_scheme', label: 'Reaction Scheme', subject: 'Chemistry' },
  { value: 'molecular_structure', label: 'Molecular Structure', subject: 'Chemistry' },
  { value: 'chemical_apparatus', label: 'Chemical Apparatus', subject: 'Chemistry' },
];

function drawArrowOnCtx(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number
) {
  const headLen = 12;
  const angle = Math.atan2(y2 - y1, x2 - x1);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
}

export const DiagramIntelligencePage: React.FC = () => {
  const { questions, subjects, chapters, refresh } = useQForge();
  const { savedDiagrams, saveDiagramRecord, deleteDiagramRecord } = useQIE();

  const [tab, setTab] = useState<StudioTab>('auto');
  const [notice, setNotice] = useState<string | null>(null);

  // Auto-Generator state
  const [selectedQuestionId, setSelectedQuestionId] = useState<string>('');
  const [problemInput, setProblemInput] = useState<string>(
    'A solid block of mass 4 kg rests on a rough inclined plane of angle 30° with coefficient of friction μ = 0.25. Draw its free-body schematic.'
  );
  const [subjectOverride, setSubjectOverride] = useState<DiagramSubject | ''>('');
  const [kindOverride, setKindOverride] = useState<DiagramKind | ''>('');
  const [labelTitle, setLabelTitle] = useState('');
  const [labelPrimary, setLabelPrimary] = useState('');
  const [labelSecondary, setLabelSecondary] = useState('');
  const [labelAngle, setLabelAngle] = useState('');

  // Attach to Question modal
  const [attachModalTarget, setAttachModalTarget] = useState<{
    title: string;
    dataUrl: string;
    assetType: 'svg_diagram' | 'uploaded_image';
  } | null>(null);
  const [attachQuestionId, setAttachQuestionId] = useState<string>('');

  useBackOverlay(Boolean(attachModalTarget), () => setAttachModalTarget(null), 'diagram-attach-modal');

  // Manual Canvas Workspace state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileUploadRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTool, setActiveTool] = useState<DrawTool>('pen');
  const [strokeColor, setStrokeColor] = useState('#D8A84E');
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [textLabelInput, setTextLabelInput] = useState('mg sin θ');
  const [canvasTitle, setCanvasTitle] = useState('Custom JEE Diagram');
  const [canvasSubject, setCanvasSubject] = useState<DiagramSubject>('Physics');
  const [editingDiagramId, setEditingDiagramId] = useState<string | null>(null);

  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const drawingRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    snapshot: ImageData | null;
  }>({ active: false, startX: 0, startY: 0, snapshot: null });
  const [cropRect, setCropRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s.name])), [subjects]);
  const chapterById = useMemo(() => new Map(chapters.map((c) => [c.id, c.name])), [chapters]);

  const generated = useMemo(
    () =>
      generateQuestionDiagram(
        problemInput,
        subjectOverride || undefined,
        {
          title: labelTitle || undefined,
          primaryLabel: labelPrimary || undefined,
          secondaryLabel: labelSecondary || undefined,
          angleOrParam: labelAngle || undefined,
        },
        kindOverride || undefined
      ),
    [problemInput, subjectOverride, kindOverride, labelTitle, labelPrimary, labelSecondary, labelAngle]
  );

  // Initialize dark engineering board on canvas first mount / switch to manual tab
  const paintBoardBackground = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#0F0C0E';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(216, 168, 78, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 32; x < w; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 32; y < h; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  };

  useEffect(() => {
    if (tab !== 'manual') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (undoStack.length === 0) {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      paintBoardBackground(ctx, canvas.width, canvas.height);
      setUndoStack([canvas.toDataURL('image/png')]);
    }
  }, [tab, undoStack.length]);

  const pushCanvasHistory = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const snap = canvas.toDataURL('image/png');
    setUndoStack((prev) => [...prev.slice(-24), snap]);
    setRedoStack([]);
  };

  const restoreCanvasFromDataUrl = (dataUrl: string) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    };
    img.src = dataUrl;
  };

  const handleUndo = () => {
    if (undoStack.length <= 1) return;
    const current = undoStack[undoStack.length - 1];
    const previous = undoStack[undoStack.length - 2];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, current]);
    restoreCanvasFromDataUrl(previous);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, next]);
    restoreCanvasFromDataUrl(next);
  };

  const handleClearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    paintBoardBackground(ctx, canvas.width, canvas.height);
    setCropRect(null);
    pushCanvasHistory();
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);

    if (activeTool === 'text') {
      ctx.fillStyle = strokeColor;
      ctx.font = `600 ${Math.max(14, strokeWidth * 5)}px ui-sans-serif, system-ui, sans-serif`;
      ctx.fillText(textLabelInput || 'Label', pt.x, pt.y);
      pushCanvasHistory();
      return;
    }

    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = {
      active: true,
      startX: pt.x,
      startY: pt.y,
      snapshot: ctx.getImageData(0, 0, canvas.width, canvas.height),
    };

    if (activeTool === 'pen' || activeTool === 'eraser') {
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !drawingRef.current.active) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    const { startX, startY, snapshot } = drawingRef.current;

    if (activeTool === 'pen' || activeTool === 'eraser') {
      ctx.strokeStyle = activeTool === 'eraser' ? '#0F0C0E' : strokeColor;
      ctx.lineWidth = activeTool === 'eraser' ? strokeWidth * 4 : strokeWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
      return;
    }

    if (snapshot) ctx.putImageData(snapshot, 0, 0);
    ctx.strokeStyle = strokeColor;
    ctx.fillStyle = strokeColor;
    ctx.lineWidth = strokeWidth;
    ctx.lineCap = 'round';

    if (activeTool === 'line') {
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    } else if (activeTool === 'arrow') {
      drawArrowOnCtx(ctx, startX, startY, pt.x, pt.y);
    } else if (activeTool === 'rect') {
      ctx.strokeRect(startX, startY, pt.x - startX, pt.y - startY);
    } else if (activeTool === 'circle') {
      const r = Math.hypot(pt.x - startX, pt.y - startY);
      ctx.beginPath();
      ctx.arc(startX, startY, r, 0, Math.PI * 2);
      ctx.stroke();
    } else if (activeTool === 'crop') {
      const x = Math.min(startX, pt.x);
      const y = Math.min(startY, pt.y);
      const w = Math.abs(pt.x - startX);
      const h = Math.abs(pt.y - startY);
      setCropRect({ x, y, w, h });
      ctx.save();
      ctx.strokeStyle = '#D8A84E';
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, w, h);
      ctx.restore();
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current.active) return;
    drawingRef.current.active = false;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer already released
    }
    if (activeTool !== 'crop') {
      pushCanvasHistory();
    }
  };

  const handleApplyCrop = () => {
    const canvas = canvasRef.current;
    if (!canvas || !cropRect || cropRect.w < 20 || cropRect.h < 20) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Restore clean pre-dashed image from latest undo snapshot
    const latest = undoStack[undoStack.length - 1];
    if (!latest) return;
    const img = new Image();
    img.onload = () => {
      const temp = document.createElement('canvas');
      temp.width = cropRect.w;
      temp.height = cropRect.h;
      const tCtx = temp.getContext('2d');
      if (!tCtx) return;
      tCtx.drawImage(
        img,
        cropRect.x,
        cropRect.y,
        cropRect.w,
        cropRect.h,
        0,
        0,
        cropRect.w,
        cropRect.h
      );
      paintBoardBackground(ctx, canvas.width, canvas.height);
      const scale = Math.min((canvas.width - 40) / cropRect.w, (canvas.height - 40) / cropRect.h);
      const dw = cropRect.w * scale;
      const dh = cropRect.h * scale;
      ctx.drawImage(temp, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
      setCropRect(null);
      setActiveTool('pen');
      pushCanvasHistory();
      setNotice('Applied crop to diagram canvas.');
    };
    img.src = latest;
  };

  const handleRotate90 = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const snap = canvas.toDataURL('image/png');
    const img = new Image();
    img.onload = () => {
      paintBoardBackground(ctx, canvas.width, canvas.height);
      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(Math.PI / 2);
      const scale = Math.min(canvas.width / canvas.height, canvas.height / canvas.width);
      ctx.drawImage(
        img,
        (-canvas.width * scale) / 2,
        (-canvas.height * scale) / 2,
        canvas.width * scale,
        canvas.height * scale
      );
      ctx.restore();
      pushCanvasHistory();
    };
    img.src = snap;
  };

  const loadDataUrlOntoCanvas = (dataUrl: string) => {
    setTab('manual');
    setTimeout(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const img = new Image();
      img.onload = () => {
        paintBoardBackground(ctx, canvas.width, canvas.height);
        const scale = Math.min((canvas.width - 24) / img.width, (canvas.height - 24) / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.drawImage(img, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
        pushCanvasHistory();
      };
      img.src = dataUrl;
    }, 60);
  };

  const handleImageFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        loadDataUrlOntoCanvas(reader.result);
        setNotice(`Loaded "${file.name}" onto manual annotation board.`);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSaveAutoDiagram = async () => {
    const now = new Date().toISOString();
    const record: SavedDiagramRecord = {
      id: generateUuid(),
      title: generated.title,
      subject: generated.subject,
      diagramKind: generated.diagramKind,
      sourceType: 'auto_generated',
      svgMarkup: generated.svgMarkup,
      pngDataUrl: generated.svgDataUrl,
      sourceQuestionId: selectedQuestionId || null,
      sourceQuestionText: problemInput,
      notToScaleNote: NOT_TO_SCALE_NOTE,
      labelsJson: JSON.stringify(generated.labels),
      createdAt: now,
      updatedAt: now,
    };
    await saveDiagramRecord(record);
    setNotice(`Saved "${record.title}" to Diagram Library.`);
  };

  const handleSaveManualCanvas = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pngDataUrl = canvas.toDataURL('image/png');
    const now = new Date().toISOString();
    const record: SavedDiagramRecord = {
      id: editingDiagramId ?? generateUuid(),
      title: canvasTitle.trim() || 'Manual JEE Diagram',
      subject: canvasSubject,
      diagramKind: 'manual_canvas',
      sourceType: 'manual_canvas',
      pngDataUrl,
      sourceQuestionId: selectedQuestionId || null,
      notToScaleNote: NOT_TO_SCALE_NOTE,
      createdAt: now,
      updatedAt: now,
    };
    await saveDiagramRecord(record);
    setEditingDiagramId(record.id);
    setNotice(`Saved "${record.title}" to Diagram Library. You can reopen and edit it anytime.`);
  };

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = `${(canvasTitle || 'yodha-diagram').replace(/\s+/g, '_').toLowerCase()}.png`;
    link.click();
  };

  const handleAttachToQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attachModalTarget || !attachQuestionId) return;
    await db.questionAssets.add({
      id: generateUuid(),
      question_id: attachQuestionId,
      asset_type: attachModalTarget.assetType,
      local_data_url: attachModalTarget.dataUrl,
      caption: `${attachModalTarget.title} (${NOT_TO_SCALE_NOTE})`,
      sort_order: Date.now(),
    });
    await refresh();
    const q = questions.find((x) => x.id === attachQuestionId);
    setNotice(`Attached "${attachModalTarget.title}" to question ${q?.code ?? ''}.`);
    setAttachModalTarget(null);
  };

  const handleLoadQuestionIntoGenerator = (qId: string) => {
    setSelectedQuestionId(qId);
    const q = questions.find((item) => item.id === qId);
    if (!q) return;
    setProblemInput(q.question_text);
    const subjName = subjectById.get(q.subject_id) as DiagramSubject | undefined;
    if (subjName) setSubjectOverride(subjName);
    setKindOverride('');
    setLabelTitle('');
    setLabelPrimary('');
    setLabelSecondary('');
    setLabelAngle('');
  };

  return (
    <div className="space-y-5 pb-8">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.22em] text-[#D8A84E]">
            YODHA Visual Reasoning Engine
          </p>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-[#F4EFE6] mt-1">
            Diagram Intelligence &amp; Manual Studio
          </h1>
          <p className="text-sm text-slate-600 dark:text-[#B9AD9F] mt-1 max-w-2xl">
            Generate labeled schematic diagrams for Physics, Mathematics, and Chemistry, or draw, crop, rotate, and annotate custom diagrams and attach them to questions.
          </p>
        </div>

        <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1">
          {[
            { id: 'auto' as StudioTab, label: 'Auto-Diagram Engine', icon: Sparkles },
            { id: 'manual' as StudioTab, label: 'Manual Drawing Board', icon: Pencil },
            { id: 'library' as StudioTab, label: `Saved Library (${savedDiagrams.length})`, icon: FolderOpen },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  tab === item.id
                    ? 'bg-[#9E1B1B] text-[#F4EFE6]'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="rounded-xl border border-[#D8A84E]/45 bg-amber-50 dark:bg-amber-950/25 px-4 py-2.5 text-xs text-amber-950 dark:text-[#F2CE82] flex items-center justify-between gap-2"
        >
          <span className="flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notice">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* TAB 1: AUTO-DIAGRAM GENERATOR */}
      {tab === 'auto' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Controls Column */}
          <div className="xl:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div>
              <label
                htmlFor="diag-load-question"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Load Question from Bank (Optional)
              </label>
              <select
                id="diag-load-question"
                value={selectedQuestionId}
                onChange={(e) => handleLoadQuestionIntoGenerator(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="">-- Paste custom JEE question below --</option>
                {questions.slice(0, 60).map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.code} · {subjectById.get(q.subject_id)} · {chapterById.get(q.chapter_id)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="diag-problem-text"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Problem Statement
              </label>
              <textarea
                id="diag-problem-text"
                rows={4}
                value={problemInput}
                onChange={(e) => setProblemInput(e.target.value)}
                placeholder="Paste a Physics, Chemistry, or Mathematics question..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="diag-subject" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Subject (Auto: {generated.subject})
                </label>
                <select
                  id="diag-subject"
                  value={subjectOverride}
                  onChange={(e) => setSubjectOverride(e.target.value as DiagramSubject | '')}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                >
                  <option value="">Auto-Detect ({generated.subject})</option>
                  <option value="Physics">Physics</option>
                  <option value="Mathematics">Mathematics</option>
                  <option value="Chemistry">Chemistry</option>
                </select>
              </div>

              <div>
                <label htmlFor="diag-kind" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Schematic Template
                </label>
                <select
                  id="diag-kind"
                  value={kindOverride}
                  onChange={(e) => setKindOverride(e.target.value as DiagramKind | '')}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                >
                  <option value="">Auto-Detect ({generated.diagramKindLabel})</option>
                  {DIAGRAM_KINDS.map((k) => (
                    <option key={k.value} value={k.value}>
                      {k.subject}: {k.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Editable Label Overrides */}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-[#B9AD9F]">
                Edit Schematic Labels (Only Explicit Values)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  aria-label="Diagram title override"
                  value={labelTitle}
                  onChange={(e) => setLabelTitle(e.target.value)}
                  placeholder={`Title: ${generated.labels.title}`}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  aria-label="Primary label override"
                  value={labelPrimary}
                  onChange={(e) => setLabelPrimary(e.target.value)}
                  placeholder={`Primary: ${generated.labels.primaryLabel}`}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  aria-label="Secondary label override"
                  value={labelSecondary}
                  onChange={(e) => setLabelSecondary(e.target.value)}
                  placeholder={`Condition: ${generated.labels.secondaryLabel}`}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  aria-label="Angle or parameter override"
                  value={labelAngle}
                  onChange={(e) => setLabelAngle(e.target.value)}
                  placeholder={`Angle/Param: ${generated.labels.angleOrParam}`}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => void handleSaveAutoDiagram()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#9E1B1B] text-[#F4EFE6] hover:bg-[#b52222]"
              >
                <Save className="w-3.5 h-3.5" />
                Save to Library
              </button>
              <button
                type="button"
                onClick={() => {
                  setCanvasTitle(generated.title);
                  setCanvasSubject(generated.subject);
                  setEditingDiagramId(null);
                  loadDataUrlOntoCanvas(generated.svgDataUrl);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#D8A84E]/50 text-slate-900 dark:text-[#F4EFE6] hover:border-[#D8A84E]"
              >
                <Pencil className="w-3.5 h-3.5 text-[#D8A84E]" />
                Annotate on Board
              </button>
              <button
                type="button"
                onClick={() => {
                  setAttachQuestionId(selectedQuestionId || questions[0]?.id || '');
                  setAttachModalTarget({
                    title: generated.title,
                    dataUrl: generated.svgDataUrl,
                    assetType: 'svg_diagram',
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#D8A84E]"
              >
                <Link2 className="w-3.5 h-3.5" />
                Attach to Question
              </button>
              <button
                type="button"
                onClick={() => {
                  setSubjectOverride('');
                  setKindOverride('');
                  setLabelTitle('');
                  setLabelPrimary('');
                  setLabelSecondary('');
                  setLabelAngle('');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>
          </div>

          {/* Schematic Preview Column */}
          <div className="xl:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h2 className="text-base font-display font-bold text-slate-900 dark:text-[#F4EFE6]">
                    {generated.title}
                  </h2>
                  <p className="text-[11px] font-mono text-[#D8A84E]">
                    {generated.subject} · {generated.diagramKindLabel} · {generated.notToScaleNote}
                  </p>
                </div>
                <span className="text-[11px] font-mono px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                  {generated.extractedQuantities.length} Explicit Quantities Parsed
                </span>
              </div>

              <div className="rounded-xl overflow-hidden border border-slate-800 bg-[#0F0C0E] p-2">
                <img
                  src={generated.svgDataUrl}
                  alt={generated.title}
                  className="w-full h-auto block rounded-lg"
                />
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                <p className="font-semibold text-slate-800 dark:text-[#F4EFE6]">
                  Accuracy &amp; Scale Safeguard
                </p>
                <p>
                  {generated.notToScaleNote}. Unstated measurements are intentionally omitted so diagram assumptions never mislead your problem solving.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MANUAL DRAWING & ANNOTATION WORKSPACE */}
      {tab === 'manual' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
          {/* Top Metadata & File Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
              <input
                type="text"
                aria-label="Manual diagram title"
                value={canvasTitle}
                onChange={(e) => setCanvasTitle(e.target.value)}
                placeholder="Diagram title"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-semibold min-w-[180px]"
              />
              <select
                aria-label="Manual diagram subject"
                value={canvasSubject}
                onChange={(e) => setCanvasSubject(e.target.value as DiagramSubject)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
              >
                <option value="Physics">Physics</option>
                <option value="Mathematics">Mathematics</option>
                <option value="Chemistry">Chemistry</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <input
                ref={fileUploadRef}
                type="file"
                accept="image/*"
                onChange={handleImageFileSelected}
                className="hidden"
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleImageFileSelected}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileUploadRef.current?.click()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 hover:border-[#D8A84E]"
              >
                <ImageIcon className="w-3.5 h-3.5 text-[#D8A84E]" />
                Upload Image
              </button>
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 hover:border-[#D8A84E]"
              >
                <Camera className="w-3.5 h-3.5 text-[#D8A84E]" />
                Camera
              </button>
              <button
                type="button"
                onClick={handleRotate90}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 hover:border-[#D8A84E]"
              >
                <RotateCw className="w-3.5 h-3.5" />
                Rotate 90°
              </button>
              <button
                type="button"
                onClick={handleDownloadPng}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 hover:border-[#D8A84E]"
              >
                <Download className="w-3.5 h-3.5" />
                PNG
              </button>
              <button
                type="button"
                onClick={() => void handleSaveManualCanvas()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#9E1B1B] text-[#F4EFE6] hover:bg-[#b52222]"
              >
                <Save className="w-3.5 h-3.5" />
                Save
              </button>
              <button
                type="button"
                onClick={() => {
                  const canvas = canvasRef.current;
                  if (!canvas) return;
                  setAttachQuestionId(selectedQuestionId || questions[0]?.id || '');
                  setAttachModalTarget({
                    title: canvasTitle || 'Manual JEE Diagram',
                    dataUrl: canvas.toDataURL('image/png'),
                    assetType: 'uploaded_image',
                  });
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-[#D8A84E]/50 hover:border-[#D8A84E]"
              >
                <Link2 className="w-3.5 h-3.5 text-[#D8A84E]" />
                Attach
              </button>
            </div>
          </div>

          {/* Drawing Tools Strip */}
          <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#110E10]">
            {[
              { id: 'pen' as DrawTool, label: 'Pen', icon: Pencil },
              { id: 'line' as DrawTool, label: 'Line', icon: Minus },
              { id: 'arrow' as DrawTool, label: 'Vector Arrow', icon: MoveUpRight },
              { id: 'rect' as DrawTool, label: 'Box', icon: Square },
              { id: 'circle' as DrawTool, label: 'Circle', icon: CircleIcon },
              { id: 'text' as DrawTool, label: 'Text/Math', icon: Type },
              { id: 'crop' as DrawTool, label: 'Crop', icon: Crop },
              { id: 'eraser' as DrawTool, label: 'Eraser', icon: Eraser },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setActiveTool(t.id);
                    if (t.id !== 'crop') setCropRect(null);
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    activeTool === t.id
                      ? 'bg-[#9E1B1B] text-[#F4EFE6]'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}

            <div className="h-5 w-px bg-slate-300 dark:bg-slate-700 mx-1" />

            {/* Color Swatches */}
            <div className="flex items-center gap-1">
              {COLOR_SWATCHES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setStrokeColor(c)}
                  aria-label={`Select color ${c}`}
                  className={`w-5 h-5 rounded-full border-2 ${
                    strokeColor === c ? 'border-[#D8A84E] scale-110' : 'border-slate-500/40'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>

            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 ml-1">
              Size
              <input
                type="range"
                min={1}
                max={10}
                value={strokeWidth}
                onChange={(e) => setStrokeWidth(Number(e.target.value))}
                className="w-16 accent-[#D8A84E]"
              />
            </label>

            <div className="ml-auto flex items-center gap-1">
              <button
                type="button"
                disabled={undoStack.length <= 1}
                onClick={handleUndo}
                aria-label="Undo drawing step"
                className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={redoStack.length === 0}
                onClick={handleRedo}
                aria-label="Redo drawing step"
                className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleClearCanvas}
                className="px-2.5 py-1.5 rounded-lg text-xs border border-red-500/30 text-red-600 dark:text-red-400"
              >
                Clear
              </button>
            </div>
          </div>

          {/* Contextual Bar for Text/Math Symbols or Crop */}
          {activeTool === 'text' && (
            <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl border border-[#D8A84E]/40 bg-amber-50/60 dark:bg-amber-950/20">
              <input
                type="text"
                aria-label="Text label to place on canvas"
                value={textLabelInput}
                onChange={(e) => setTextLabelInput(e.target.value)}
                placeholder="Type label then tap canvas..."
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs min-w-[160px]"
              />
              <div className="flex flex-wrap gap-1">
                {MATH_SYMBOLS.map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => setTextLabelInput((prev) => `${prev}${sym}`)}
                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono hover:border-[#D8A84E]"
                  >
                    {sym}
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-slate-600 dark:text-slate-300">
                Tap anywhere on the board to place label.
              </span>
            </div>
          )}

          {activeTool === 'crop' && (
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-[#D8A84E]/40 bg-amber-50/60 dark:bg-amber-950/20 text-xs">
              <span>Drag a rectangle on the canvas to select crop region.</span>
              <button
                type="button"
                disabled={!cropRect}
                onClick={handleApplyCrop}
                className="px-3 py-1 rounded-lg font-semibold bg-[#9E1B1B] text-[#F4EFE6] disabled:opacity-40"
              >
                Apply Crop
              </button>
            </div>
          )}

          {/* Interactive Drawing Canvas */}
          <div className="rounded-xl overflow-hidden border border-slate-800 bg-[#0F0C0E]">
            <canvas
              ref={canvasRef}
              width={920}
              height={520}
              data-testid="yodha-diagram-canvas"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="w-full h-auto block touch-none cursor-crosshair"
            />
          </div>
        </div>
      )}

      {/* TAB 3: SAVED DIAGRAMS LIBRARY */}
      {tab === 'library' && (
        <div className="space-y-4">
          {savedDiagrams.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-2">
              <Layers className="w-8 h-8 text-[#D8A84E] mx-auto" />
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-[#F4EFE6]">
                No Saved Diagrams Yet
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Generate a schematic or draw on the manual board, then save it here for reuse across questions, notes, and AI Chat.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {savedDiagrams.map((diag) => (
                <article
                  key={diag.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col"
                >
                  <div className="bg-[#0F0C0E] p-2 border-b border-slate-800">
                    {diag.pngDataUrl ? (
                      <img
                        src={diag.pngDataUrl}
                        alt={diag.title}
                        className="w-full h-44 object-contain rounded"
                      />
                    ) : (
                      <div className="h-44 flex items-center justify-center text-xs text-slate-500">
                        No preview
                      </div>
                    )}
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-[#F4EFE6]">
                        {diag.title}
                      </h3>
                      <p className="text-[11px] font-mono text-[#D8A84E] mt-0.5">
                        {diag.subject} · {diag.sourceType === 'auto_generated' ? 'Auto Schematic' : 'Manual Board'}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        {diag.notToScaleNote}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                      {diag.pngDataUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setCanvasTitle(diag.title);
                            setCanvasSubject(diag.subject);
                            setEditingDiagramId(diag.id);
                            loadDataUrlOntoCanvas(diag.pngDataUrl!);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-[#D8A84E]/50 hover:border-[#D8A84E]"
                        >
                          <Pencil className="w-3 h-3 text-[#D8A84E]" />
                          Reopen &amp; Edit
                        </button>
                      )}
                      {diag.pngDataUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setAttachQuestionId(diag.sourceQuestionId || questions[0]?.id || '');
                            setAttachModalTarget({
                              title: diag.title,
                              dataUrl: diag.pngDataUrl!,
                              assetType: diag.sourceType === 'auto_generated' ? 'svg_diagram' : 'uploaded_image',
                            });
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-300 dark:border-slate-700"
                        >
                          <Link2 className="w-3 h-3" />
                          Attach
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void deleteDiagramRecord(diag.id)}
                        aria-label={`Delete diagram ${diag.title}`}
                        className="ml-auto p-1.5 rounded-lg text-slate-400 hover:text-red-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Attach Diagram to Question Modal */}
      {attachModalTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Attach Diagram to Question"
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
        >
          <form
            onSubmit={(e) => void handleAttachToQuestion(e)}
            className="w-full max-w-lg rounded-2xl border border-[#D8A84E]/45 bg-white dark:bg-[#131012] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-[#F4EFE6]">
                Attach Diagram to Question / PYQ
              </h2>
              <button
                type="button"
                onClick={() => setAttachModalTarget(null)}
                aria-label="Close attach modal"
                className="p-1 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label htmlFor="attach-q-select" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Target Question
              </label>
              <select
                id="attach-q-select"
                required
                value={attachQuestionId}
                onChange={(e) => setAttachQuestionId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              >
                {questions.slice(0, 80).map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.code} · {subjectById.get(q.subject_id)} · {q.question_text.slice(0, 56)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setAttachModalTarget(null)}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#9E1B1B] text-[#F4EFE6] hover:bg-[#b52222]"
              >
                Attach Diagram
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
