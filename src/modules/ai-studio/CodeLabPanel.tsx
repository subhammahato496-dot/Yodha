import React, { useEffect, useMemo, useState } from 'react';
import {
  Code2,
  Download,
  FolderOpen,
  History,
  Play,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  Trash2,
  Upload,
  Wand2,
  Wrench,
} from 'lucide-react';
import { useQIE } from '../../hooks/useQIEStore';
import {
  executeInIsolatedWorker,
  formatStudioCode,
  type SandboxExecutionOutput,
} from '../../qie/sandboxWorker';
import type { StudioFileRecord } from '../../types/qie';

export const CodeLabPanel: React.FC = () => {
  const {
    studioProjects,
    studioFiles,
    aiTools,
    saveStudioFile,
    createStudioFile,
    deleteStudioFile,
    createStudioProject,
    importStudioBundle,
    appendModelLog,
  } = useQIE();

  const [selectedProjectId, setSelectedProjectId] = useState<string>('all');
  const [selectedFileId, setSelectedFileId] = useState<string>('');
  const [showNewProject, setShowNewProject] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [newProjDesc, setNewProjDesc] = useState('');

  const [newFileName, setNewFileName] = useState('');
  const [newFileFolder, setNewFileFolder] = useState('solvers/custom');
  const [newFileLang, setNewFileLang] = useState<StudioFileRecord['language']>('javascript');

  const visibleFiles = useMemo(
    () =>
      selectedProjectId === 'all'
        ? studioFiles
        : studioFiles.filter((f) => f.project_id === selectedProjectId),
    [studioFiles, selectedProjectId]
  );

  const activeFile = useMemo(
    () => visibleFiles.find((f) => f.id === selectedFileId) ?? visibleFiles[0] ?? null,
    [visibleFiles, selectedFileId]
  );

  const [codeDraft, setCodeDraft] = useState('');
  const [toolInputJson, setToolInputJson] = useState('{\n  "m1": 3,\n  "m2": 5,\n  "g": 10\n}');
  const [toolResult, setToolResult] = useState<SandboxExecutionOutput | null>(null);
  const [running, setRunning] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    if (activeFile) {
      setCodeDraft(activeFile.content);
      setStatusMsg(null);
      setToolResult(null);
    }
  }, [activeFile?.id]);

  const groupedByFolder = useMemo(() => {
    const map = new Map<string, StudioFileRecord[]>();
    for (const f of visibleFiles) {
      const folder = f.folder || 'root';
      const arr = map.get(folder) ?? [];
      arr.push(f);
      map.set(folder, arr);
    }
    return Array.from(map.entries());
  }, [visibleFiles]);

  const handleRunCode = async () => {
    if (!activeFile) return;
    let parsedInput: unknown = {};
    try {
      parsedInput = toolInputJson.trim() ? JSON.parse(toolInputJson) : {};
    } catch {
      setToolResult({
        ok: false,
        output: null,
        logs: [],
        durationMs: 0,
        runtime: 'web_worker_isolated',
        error: 'Invalid JSON in Test Input Payload.',
      });
      return;
    }

    setRunning(true);
    const res = await executeInIsolatedWorker(codeDraft, parsedInput, activeFile.language, 1500);
    setRunning(false);
    setToolResult(res);

    void appendModelLog({
      task: `Code Lab (${activeFile.name})`,
      mode: 'non_generative_qie',
      duration_ms: res.durationMs,
      success: res.ok,
      tokens: 0,
      message: res.ok
        ? `Executed cleanly in ${res.runtime}`
        : res.error ?? 'Sandbox execution error',
    });
  };

  const handleSave = async () => {
    if (!activeFile) return;
    await saveStudioFile({ ...activeFile, content: codeDraft }, 'Manual save');
    setStatusMsg(`Saved ${activeFile.name} to IndexedDB (revision snapshot stored).`);
  };

  const handleFormat = () => {
    if (!activeFile) return;
    setCodeDraft(formatStudioCode(codeDraft, activeFile.language));
    setStatusMsg('Formatted code indentation.');
  };

  const handleToggleRegisterTool = async () => {
    if (!activeFile) return;
    const nextReg = !activeFile.is_registered_tool;
    await saveStudioFile({
      ...activeFile,
      content: codeDraft,
      is_registered_tool: nextReg,
      tool_name: activeFile.tool_name || activeFile.name.replace(/\.[^.]+$/, ''),
      tool_description: activeFile.tool_description || 'User-defined QIE solver tool',
    });
    setStatusMsg(nextReg ? 'Registered as reusable QIE tool.' : 'Unregistered tool.');
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjName.trim()) return;
    const proj = await createStudioProject(newProjName, newProjDesc || 'Custom AI Studio project');
    setSelectedProjectId(proj.id);
    setNewProjName('');
    setNewProjDesc('');
    setShowNewProject(false);
    setStatusMsg(`Created project "${proj.name}".`);
  };

  const handleCreateFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFileName.trim()) return;
    const targetProjectId =
      selectedProjectId !== 'all'
        ? selectedProjectId
        : studioProjects[0]?.id ?? 'proj_jee_physics_tools';
    const ext =
      newFileLang === 'typescript'
        ? '.ts'
        : newFileLang === 'python'
          ? '.py'
          : newFileLang === 'json'
            ? '.json'
            : '.js';
    const cleanName = newFileName.includes('.') ? newFileName.trim() : `${newFileName.trim()}${ext}`;
    const starter =
      newFileLang === 'python'
        ? `# Q-FORGE Python Module: ${cleanName}\ndef solve(data: dict) -> dict:\n    return {"received": data, "verified": True}\n`
        : newFileLang === 'json'
          ? `{\n  "module": "${cleanName}",\n  "version": "1.0"\n}\n`
          : `// Q-FORGE Custom Module: ${cleanName}\nfunction run(input${newFileLang === 'typescript' ? ': any' : ''}) {\n  return { received: input, verified: true };\n}\nreturn run(input);\n`;

    const created = await createStudioFile(
      targetProjectId,
      cleanName,
      newFileLang,
      starter,
      newFileFolder
    );
    setNewFileName('');
    setSelectedFileId(created.id);
    setStatusMsg(`Created ${created.folder}/${created.name}.`);
  };

  const handleExportBundle = () => {
    const bundle = {
      app: 'Q-FORGE-AI-STUDIO',
      exported_at: new Date().toISOString(),
      projects: studioProjects,
      files: studioFiles,
      tools: aiTools,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `qforge-ai-studio-bundle-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg(`Exported ${studioFiles.length} code module(s) & ${aiTools.length} tool(s).`);
  };

  const handleImportBundleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const res = await importStudioBundle(parsed);
        setStatusMsg(`Imported ${res.filesImported} code file(s) and ${res.toolsImported} tool(s).`);
      } catch {
        setStatusMsg('Invalid AI Studio bundle JSON file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const lineNumbers = useMemo(
    () => codeDraft.split('\n').map((_, i) => i + 1),
    [codeDraft]
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left Sidebar: Projects, Folders & Files */}
      <div className="lg:col-span-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Code2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            Projects &amp; Modules
          </h3>
          <button
            type="button"
            onClick={() => setShowNewProject((v) => !v)}
            className="text-xs text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
          >
            + Project
          </button>
        </div>

        <select
          aria-label="Filter by studio project"
          value={selectedProjectId}
          onChange={(e) => setSelectedProjectId(e.target.value)}
          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
        >
          <option value="all">All Projects ({studioFiles.length} files)</option>
          {studioProjects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>

        {showNewProject && (
          <form onSubmit={(e) => void handleCreateProject(e)} className="space-y-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <input
              type="text"
              required
              value={newProjName}
              onChange={(e) => setNewProjName(e.target.value)}
              placeholder="Project name"
              className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              value={newProjDesc}
              onChange={(e) => setNewProjDesc(e.target.value)}
              placeholder="Short description"
              className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
            />
            <button
              type="submit"
              className="w-full py-1.5 rounded-md bg-blue-700 text-white text-xs font-medium cursor-pointer"
            >
              Create Project
            </button>
          </form>
        )}

        {/* Folder-Grouped File Tree */}
        <div className="space-y-3 max-h-[340px] overflow-y-auto">
          {groupedByFolder.map(([folder, files]) => (
            <div key={folder} className="space-y-1">
              <p className="text-[11px] font-mono text-slate-400 flex items-center gap-1">
                <FolderOpen className="w-3 h-3" />
                {folder}/
              </p>
              <div className="space-y-1 pl-2 border-l border-slate-100 dark:border-slate-800">
                {files.map((file) => {
                  const isSelected = activeFile?.id === file.id;
                  return (
                    <div key={file.id} className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => setSelectedFileId(file.id)}
                        className={`text-left min-w-0 flex-1 rounded-md px-2 py-1.5 transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <p className="text-xs font-mono truncate">{file.name}</p>
                        <p className="text-[10px] text-slate-400 truncate">
                          {file.language.toUpperCase()}
                          {file.is_registered_tool ? ' · QIE Tool' : ''}
                        </p>
                      </button>
                      {studioFiles.length > 1 && (
                        <button
                          type="button"
                          aria-label={`Delete file ${file.name}`}
                          onClick={() => void deleteStudioFile(file.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Create New File */}
        <form onSubmit={(e) => void handleCreateFile(e)} className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-400">New Module File</p>
          <input
            type="text"
            aria-label="Folder path"
            value={newFileFolder}
            onChange={(e) => setNewFileFolder(e.target.value)}
            placeholder="solvers/optics"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
          />
          <div className="flex gap-1.5">
            <input
              id="new-studio-file"
              type="text"
              aria-label="New file name"
              value={newFileName}
              onChange={(e) => setNewFileName(e.target.value)}
              placeholder="lens_solver.ts"
              className="flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
            />
            <select
              aria-label="File language"
              value={newFileLang}
              onChange={(e) => setNewFileLang(e.target.value as StudioFileRecord['language'])}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1.5 text-xs font-mono"
            >
              <option value="javascript">JS</option>
              <option value="typescript">TS</option>
              <option value="python">PY</option>
              <option value="json">JSON</option>
            </select>
          </div>
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add File
          </button>
        </form>

        {/* Export / Import Bundle */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportBundle}
            className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export
          </button>
          <label className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            Import
            <input type="file" accept=".json" onChange={handleImportBundleFile} className="sr-only" />
          </label>
        </div>
      </div>

      {/* Main Editor + Isolated Web Worker Runner */}
      <div className="lg:col-span-9 space-y-4">
        <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold font-mono text-slate-900 dark:text-white">
                {activeFile ? `${activeFile.folder ?? 'root'}/${activeFile.name}` : 'No file selected'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Isolated Blob Web Worker sandbox (1500 ms hard timeout, DOM/network/storage blocked). Supports JS &amp; TS execution offline; Python modules save &amp; export cleanly.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleFormat}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5" />
                Format
              </button>
              <button
                type="button"
                onClick={() => setShowHistory((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                <History className="w-3.5 h-3.5" />
                History ({activeFile?.revisions?.length ?? 0})
              </button>
              <button
                type="button"
                onClick={() => void handleToggleRegisterTool()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5" />
                {activeFile?.is_registered_tool ? 'Registered Tool' : 'Register Tool'}
              </button>
              <button
                type="button"
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Save
              </button>
              <button
                type="button"
                disabled={running}
                onClick={() => void handleRunCode()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <Play className="w-3.5 h-3.5" />
                {running ? 'Running...' : 'Run in Sandbox'}
              </button>
            </div>
          </div>

          {statusMsg && (
            <p className="text-xs text-emerald-700 dark:text-emerald-400">{statusMsg}</p>
          )}

          {showHistory && activeFile && (
            <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 space-y-2 text-xs">
              <p className="font-semibold text-slate-900 dark:text-white">Code Revision History</p>
              {!activeFile.revisions || activeFile.revisions.length === 0 ? (
                <p className="text-slate-500">Edit and save this file to create automatic version snapshots.</p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-36 overflow-y-auto">
                  {activeFile.revisions.map((rev) => (
                    <div key={rev.id} className="py-1.5 flex items-center justify-between gap-2">
                      <span className="font-mono text-slate-600 dark:text-slate-300">
                        {new Date(rev.saved_at).toLocaleString()} · {rev.note} ({rev.content.length} chars)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setCodeDraft(rev.content);
                          setStatusMsg(`Restored snapshot from ${new Date(rev.saved_at).toLocaleTimeString()} (click Save to commit).`);
                        }}
                        className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Restore
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Line-Numbered Code Editor */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-950 overflow-hidden flex">
            <div
              aria-hidden="true"
              className="select-none py-4 px-3 bg-slate-900 text-slate-500 text-right font-mono text-xs leading-relaxed border-r border-slate-800 shrink-0"
            >
              {lineNumbers.map((n) => (
                <div key={n}>{n}</div>
              ))}
            </div>
            <textarea
              aria-label="Tool JavaScript code editor"
              rows={Math.max(14, Math.min(24, lineNumbers.length + 1))}
              value={codeDraft}
              onChange={(e) => setCodeDraft(e.target.value)}
              spellCheck={false}
              className="flex-1 w-full bg-slate-950 text-slate-100 p-4 text-xs font-mono leading-relaxed focus:outline-none resize-y"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="tool-input-json" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Test Input Payload (JSON)
              </label>
              <textarea
                id="tool-input-json"
                rows={5}
                value={toolInputJson}
                onChange={(e) => setToolInputJson(e.target.value)}
                spellCheck={false}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-xs font-mono text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                <span>Sandbox Output {toolResult ? `(${toolResult.durationMs} ms)` : ''}</span>
                {toolResult && (
                  <span className="font-mono text-[11px] text-slate-400">{toolResult.runtime}</span>
                )}
              </p>
              <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 min-h-[114px] text-xs font-mono overflow-x-auto">
                {!toolResult ? (
                  <span className="text-slate-400">
                    Click &quot;Run in Sandbox&quot; to execute in an isolated Web Worker.
                  </span>
                ) : toolResult.ok ? (
                  <pre className="text-emerald-800 dark:text-emerald-300 whitespace-pre-wrap m-0">
                    {JSON.stringify(toolResult.output, null, 2)}
                  </pre>
                ) : (
                  <div className="text-rose-700 dark:text-rose-400 flex items-start gap-1.5">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{toolResult.error}</span>
                  </div>
                )}
                {toolResult && toolResult.logs.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-slate-500">
                    {toolResult.logs.map((l, i) => (
                      <div key={i}>{l}</div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
