import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QForgeProvider, useQForge } from './hooks/useQForgeStore';
import { QIEProvider } from './hooks/useQIEStore';
import { AppShell } from './components/layout/AppShell';
import { YodhaSplashScreen } from './components/yodha/YodhaSplashScreen';
import { YODHA_BRAND } from './theme/yodhaMotion';
import { HomeDashboard } from './modules/dashboard/HomeDashboard';
import { QuestionBankPage } from './modules/question-bank/QuestionBankPage';
import { QuestionDetailPage } from './modules/question-bank/QuestionDetailPage';
import { PracticeWorkspacePage } from './modules/practice/PracticeWorkspacePage';
import { ProgressAndMasteryPage } from './modules/analytics/ProgressAndMasteryPage';
import { MistakeNotebookPage } from './modules/mistakes/MistakeNotebookPage';
import { RevisionCentrePage } from './modules/revision/RevisionCentrePage';
import { MockTestCentrePage } from './modules/mock-tests/MockTestCentrePage';
import { PYQIntelligencePage } from './modules/pyq/PYQIntelligencePage';
import { ImportAndResearchLabPage } from './modules/imports/ImportAndResearchLabPage';
import { MoreHubPage, SettingsAndBackupPage } from './modules/more/MoreAndSettingsPages';
import { JEEProfessorPage } from './modules/professor/JEEProfessorPage';
import { KnowledgeEnginePage } from './modules/knowledge/KnowledgeEnginePage';
import { AIStudioPage } from './modules/ai-studio/AIStudioPage';
import { DatasetWorkbenchPage } from './modules/datasets/DatasetWorkbenchPage';
import { BookIntelligencePage } from './modules/books/BookIntelligencePage';
import { VerificationCentrePage } from './modules/books/VerificationCentre';
import { YodhaNavigationProvider } from './navigation/YodhaNavigationContext';
import { YodhaAIChatPage } from './modules/chat/YodhaAIChatPage';
import { AIProviderCentrePage } from './modules/providers/AIProviderCentrePage';
import { DiagramIntelligencePage } from './modules/diagrams/DiagramIntelligencePage';
import { YodhaTrainingLabPage } from './modules/training/YodhaTrainingLabPage';

// Route-level code splitting for YODHA Personal AI Ecosystem modules (Android cold-start optimization)
const PersonalServerCentrePage = lazy(() =>
  import('./modules/ecosystem/PersonalServerCentrePage').then((m) => ({ default: m.PersonalServerCentrePage }))
);
const ProfessorDebateCentrePage = lazy(() =>
  import('./modules/ecosystem/ProfessorDebateCentrePage').then((m) => ({ default: m.ProfessorDebateCentrePage }))
);
const MemoryGraphResearchPage = lazy(() =>
  import('./modules/ecosystem/MemoryGraphResearchPage').then((m) => ({ default: m.MemoryGraphResearchPage }))
);
const ContentVoiceCommandPluginsPage = lazy(() =>
  import('./modules/ecosystem/ContentVoiceCommandPluginsPage').then((m) => ({
    default: m.ContentVoiceCommandPluginsPage,
  }))
);

const RouteLoadingFallback: React.FC = () => (
  <div className="py-16 text-center text-xs text-slate-500 dark:text-[#D8A84E]">
    Loading module...
  </div>
);

const AppRoutes: React.FC = () => {
  const { ready, effectiveMotion, replaySplashCounter } = useQForge();

  if (!ready) {
    return (
      <div className="min-h-screen bg-[#070607] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <img
            src={YODHA_BRAND.assets.logoLockupSm}
            alt="YODHA (योद्धा)"
            referrerPolicy="no-referrer"
            className="w-24 h-24 object-contain mx-auto opacity-90"
          />
          <p className="text-lg font-display font-bold tracking-[0.22em] text-[#F4EFE6]">
            {YODHA_BRAND.name}
          </p>
          <p className="text-xs text-[#D8A84E] tracking-widest">
            {YODHA_BRAND.tagline}
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      <YodhaSplashScreen
        effectiveMotion={effectiveMotion}
        replayToken={replaySplashCounter}
      />
      <AppShell>
        <Suspense fallback={<RouteLoadingFallback />}>
          <Routes>
            <Route path="/" element={<HomeDashboard />} />
            <Route path="/practice" element={<PracticeWorkspacePage />} />
            <Route path="/practice/:questionId" element={<PracticeWorkspacePage />} />
            <Route path="/bank" element={<QuestionBankPage />} />
            <Route path="/question/:questionId" element={<QuestionDetailPage />} />
            <Route path="/progress" element={<ProgressAndMasteryPage key="progress" initialTab="intelligence" />} />
            <Route path="/targets" element={<ProgressAndMasteryPage key="targets" initialTab="targets" />} />
            <Route path="/ai-chat" element={<YodhaAIChatPage />} />
            <Route path="/ai-providers" element={<AIProviderCentrePage />} />
            <Route path="/training-lab" element={<YodhaTrainingLabPage />} />
            <Route path="/diagrams" element={<DiagramIntelligencePage />} />
            <Route path="/professor" element={<JEEProfessorPage />} />
            <Route path="/debate" element={<ProfessorDebateCentrePage />} />
            <Route path="/personal-server" element={<PersonalServerCentrePage />} />
            <Route path="/memory-graph" element={<MemoryGraphResearchPage key="mem" initialTab="memory" />} />
            <Route path="/research" element={<MemoryGraphResearchPage key="res" initialTab="research" />} />
            <Route path="/content-studio" element={<ContentVoiceCommandPluginsPage key="studio" initialTab="studio" />} />
            <Route path="/command-centre" element={<ContentVoiceCommandPluginsPage key="cmd" initialTab="command" />} />
            <Route path="/plugins" element={<ContentVoiceCommandPluginsPage key="plug" initialTab="plugins" />} />
            <Route path="/book-intelligence" element={<BookIntelligencePage />} />
            <Route path="/verification-centre" element={<VerificationCentrePage />} />
            <Route path="/knowledge" element={<KnowledgeEnginePage />} />
            <Route path="/ai-studio" element={<AIStudioPage />} />
            <Route path="/datasets" element={<DatasetWorkbenchPage />} />
            <Route path="/more" element={<MoreHubPage />} />
            <Route path="/mistakes" element={<MistakeNotebookPage />} />
            <Route path="/revision" element={<RevisionCentrePage />} />
            <Route path="/mock-tests" element={<MockTestCentrePage />} />
            <Route path="/pyq" element={<PYQIntelligencePage />} />
            <Route path="/import" element={<ImportAndResearchLabPage />} />
            <Route path="/settings" element={<SettingsAndBackupPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </AppShell>
    </>
  );
};

export default function App() {
  return (
    <BrowserRouter>
      <QForgeProvider>
        <QIEProvider>
          <YodhaNavigationProvider>
            <AppRoutes />
          </YodhaNavigationProvider>
        </QIEProvider>
      </QForgeProvider>
    </BrowserRouter>
  );
}
