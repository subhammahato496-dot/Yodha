import React, { useEffect, useState } from 'react';
import { CheckCircle2, Scale, ShieldAlert, ShieldCheck, Users, XCircle } from 'lucide-react';
import type {
  DebateTranscriptRecord,
  FormalVerificationStatus,
  IndependentVerificationRecord,
} from '../../types/ecosystem';
import { db } from '../../database/local-db';
import { runMultiProfessorDebate, SPECIALIST_PROFESSORS } from '../../ecosystem/debateEngine';
import { logRealLiveEvent } from '../../services/ecosystemClient';

const DEBATE_PRESETS = [
  {
    label: 'Biology · Chargaff DNA',
    question: 'In a double-stranded DNA molecule, Adenine is 22%. Calculate percentages of Thymine, Guanine, and Cytosine.',
    claimed: '',
  },
  {
    label: 'Math · Falsify Wrong Claim',
    question: 'Evaluate 15 * 14',
    claimed: '15 * 14 = 250',
  },
  {
    label: 'Physics · Carnot Sanity Trap',
    question: 'Find the Carnot efficiency of the heat engine',
    claimed: 'Efficiency = 135%',
  },
  {
    label: 'Abstention · Underdetermined',
    question: 'Find x if x + y = 10 without knowing y',
    claimed: '',
  },
];

function statusTone(status: FormalVerificationStatus): string {
  switch (status) {
    case 'Verified':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'Partially Verified':
      return 'text-teal-700 dark:text-teal-300';
    case 'Disputed':
    case 'Needs Review':
      return 'text-amber-700 dark:text-[#F2C96B]';
    case 'Rejected':
      return 'text-red-700 dark:text-red-400';
    case 'Insufficient Evidence':
      return 'text-slate-600 dark:text-slate-300';
  }
}

export const ProfessorDebateCentrePage: React.FC = () => {
  const [question, setQuestion] = useState(DEBATE_PRESETS[0].question);
  const [claimedAnswer, setClaimedAnswer] = useState('');
  const [activeDebate, setActiveDebate] = useState<DebateTranscriptRecord | null>(null);
  const [history, setHistory] = useState<DebateTranscriptRecord[]>([]);
  const [verificationHistory, setVerificationHistory] = useState<IndependentVerificationRecord[]>([]);
  const [activeTab, setActiveTab] = useState<'debate' | 'specialists' | 'history'>('debate');

  useEffect(() => {
    void (async () => {
      const [debates, vers] = await Promise.all([
        db.debateTranscripts.orderBy('createdAt').reverse().limit(20).toArray(),
        db.verificationRecords.orderBy('createdAt').reverse().limit(30).toArray(),
      ]);
      setHistory(debates);
      setVerificationHistory(vers);
      if (debates.length > 0) setActiveDebate(debates[0]);
    })();
  }, []);

  const handleRunDebate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;

    const transcript = runMultiProfessorDebate({
      question,
      claimedExternalAnswer: claimedAnswer.trim() || undefined,
    });

    await db.transaction('rw', [db.debateTranscripts, db.verificationRecords], async () => {
      await db.debateTranscripts.put(transcript);
      await db.verificationRecords.put(transcript.independentVerification);
    });

    setActiveDebate(transcript);
    setHistory((prev) => [transcript, ...prev].slice(0, 20));
    setVerificationHistory((prev) => [transcript.independentVerification, ...prev].slice(0, 30));

    void logRealLiveEvent(
      'debate',
      transcript.independentVerification.status === 'Rejected' ? 'warn' : 'success',
      `Multi-Professor Debate adjudicated [${transcript.independentVerification.status}] for "${transcript.question.slice(0, 70)}".`,
      { subject: transcript.subject, confidence: transcript.independentVerification.confidenceScore }
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-[#D8A84E]/15 pb-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-[#F4EFE6]">
            Multi-Professor Debate &amp; Independent Verifier
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#B6ACA0]">
            Blind independent reasoning, cross-examination with preserved minority dissent, and decoupled 6-state verification — never majority voting.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#191315] border border-slate-200 dark:border-[#D8A84E]/15 shrink-0">
          {([
            ['debate', 'Debate Arena'],
            ['specialists', `Specialists (${SPECIALIST_PROFESSORS.length})`],
            ['history', `Verification Log (${verificationHistory.length})`],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === id
                  ? 'bg-[#9E1B1B] text-[#F4EFE6]'
                  : 'text-slate-600 dark:text-[#B6ACA0] hover:text-slate-900 dark:hover:text-[#F4EFE6]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'debate' && (
        <div className="space-y-6">
          {/* Debate Input Form */}
          <form
            onSubmit={handleRunDebate}
            className="rounded-xl border border-slate-200 dark:border-[#D8A84E]/20 bg-white dark:bg-[#141012] p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500 dark:text-[#9E9183]">Quick stress tests:</span>
              {DEBATE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setQuestion(preset.question);
                    setClaimedAnswer(preset.claimed);
                  }}
                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-[#D8A84E]/25 text-xs text-slate-700 dark:text-[#F2C96B] hover:bg-slate-100 dark:hover:bg-[#1E1719] whitespace-nowrap cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              <label htmlFor="debate-question" className="block text-xs font-semibold text-slate-700 dark:text-[#D8A84E]">
                Academic Question / Problem Statement (Physics, Math, Chemistry, Biology)
              </label>
              <textarea
                id="debate-question"
                rows={3}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Enter a JEE, Olympiad, or Biology problem..."
                className="w-full rounded-lg border border-slate-300 dark:border-[#D8A84E]/25 bg-slate-50 dark:bg-[#0D0A0B] px-3 py-2 text-sm text-slate-900 dark:text-[#F4EFE6]"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
              <div className="flex-1 space-y-1">
                <label htmlFor="debate-claim" className="block text-xs text-slate-600 dark:text-[#B6ACA0]">
                  Optional Candidate / External Answer to Audit &amp; Stress-Test
                </label>
                <input
                  id="debate-claim"
                  type="text"
                  value={claimedAnswer}
                  onChange={(e) => setClaimedAnswer(e.target.value)}
                  placeholder="Optional: paste a claimed answer (e.g. Efficiency = 135% or 15 * 14 = 250) to test independent falsification"
                  className="w-full rounded-lg border border-slate-300 dark:border-[#D8A84E]/25 bg-slate-50 dark:bg-[#0D0A0B] px-3 py-2 text-xs text-slate-900 dark:text-[#F4EFE6]"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] rounded-lg bg-[#9E1B1B] hover:bg-[#B92323] text-[#F4EFE6] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Scale className="w-4 h-4" />
                Run Multi-Professor Debate &amp; Verify
              </button>
            </div>
          </form>

          {/* Active Debate Transcript */}
          {activeDebate && (
            <div className="space-y-5">
              {/* Central Adjudication + Independent 6-State Verdict */}
              <section className="rounded-xl border border-slate-200 dark:border-[#D8A84E]/25 bg-white dark:bg-[#141012] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-[#D8A84E]/12 pb-3">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-[#9E9183]">
                      Central YODHA Professor Adjudication · {activeDebate.subject} · Zero Majority Voting
                    </p>
                    <h3 className="text-base font-display font-bold text-slate-900 dark:text-[#F4EFE6] mt-0.5">
                      {activeDebate.centralAdjudication.finalConclusion}
                    </h3>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <p className={`text-sm font-bold ${statusTone(activeDebate.independentVerification.status)}`}>
                      {activeDebate.independentVerification.status}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-[#9E9183]">
                      Verifier Confidence {activeDebate.independentVerification.confidenceScore}%
                    </p>
                  </div>
                </div>

                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  <strong>Basis:</strong> {activeDebate.centralAdjudication.verdictBasis}
                </p>

                {activeDebate.minorityDissentPreserved.length > 0 && (
                  <div className="rounded-lg border border-amber-300 dark:border-[#D8A84E]/35 bg-amber-50/50 dark:bg-[#1D1510] p-3 text-xs space-y-1">
                    <p className="font-semibold text-amber-900 dark:text-[#F2C96B] flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      Preserved Minority Dissent ({activeDebate.minorityDissentPreserved.length})
                    </p>
                    {activeDebate.minorityDissentPreserved.map((d, i) => (
                      <p key={i} className="text-slate-700 dark:text-slate-300">
                        • {d}
                      </p>
                    ))}
                  </div>
                )}

                {/* Independent 6-State Verification Checklist */}
                <div className="space-y-2 pt-1">
                  <p className="text-xs font-semibold text-slate-700 dark:text-[#D8A84E] flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    Independent Verification Checks ({activeDebate.independentVerification.checks.length})
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {activeDebate.independentVerification.checks.map((chk) => (
                      <div
                        key={chk.id}
                        className="rounded-lg border border-slate-200 dark:border-[#D8A84E]/12 bg-slate-50/70 dark:bg-[#0E0B0C] p-2.5 text-xs flex items-start gap-2"
                      >
                        {chk.passed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <p className="font-mono font-semibold text-slate-800 dark:text-[#F4EFE6]">
                            {chk.checker} · {chk.passed ? 'Pass' : 'Flagged'}
                          </p>
                          <p className="text-slate-600 dark:text-[#B6ACA0] mt-0.5">{chk.detail}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </section>

              {/* Stage 1: Blind Independent Round 1 */}
              <section className="space-y-3">
                <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-[#F4EFE6]">
                  Stage 1 · Blind Independent Specialist Responses
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {activeDebate.round1Independent.map((entry) => (
                    <article
                      key={entry.professorId}
                      className="rounded-xl border border-slate-200 dark:border-[#D8A84E]/15 bg-white dark:bg-[#141012] p-4 space-y-2.5"
                    >
                      <div className="border-b border-slate-200 dark:border-[#D8A84E]/10 pb-2">
                        <p className="text-sm font-semibold text-slate-900 dark:text-[#F4EFE6]">{entry.professorName}</p>
                        <p className="text-xs text-slate-500 dark:text-[#9E9183]">
                          {entry.domain} · Confidence <span className="font-mono tabular-nums">{entry.confidence}%</span>
                        </p>
                      </div>
                      <p className="text-xs font-medium text-slate-900 dark:text-[#F2C96B]">{entry.independentAnswer}</p>
                      <ul className="space-y-1 text-xs text-slate-600 dark:text-[#B6ACA0]">
                        {entry.keySteps.map((st, idx) => (
                          <li key={idx}>• {st}</li>
                        ))}
                      </ul>
                    </article>
                  ))}
                </div>
              </section>

              {/* Stage 2: Cross-Examination */}
              <section className="rounded-xl border border-slate-200 dark:border-[#D8A84E]/15 bg-white dark:bg-[#141012] p-4 space-y-3">
                <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-[#F4EFE6]">
                  Stage 2 · Structured Cross-Examination
                </h3>
                <div className="divide-y divide-slate-200 dark:divide-[#D8A84E]/10 text-xs">
                  {activeDebate.round2CrossExam.map((cx, i) => (
                    <div key={i} className="py-2.5">
                      <p className="font-semibold text-slate-900 dark:text-[#F4EFE6]">
                        {cx.reviewerName} → {cx.targetProfessorName}{' '}
                        <span className="font-mono text-[#9E1B1B] dark:text-[#D8A84E]">[{cx.stance}]</span>
                      </p>
                      <p className="mt-1 text-slate-600 dark:text-[#B6ACA0]">{cx.critique}</p>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>
      )}

      {activeTab === 'specialists' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {SPECIALIST_PROFESSORS.map((prof) => (
            <div
              key={prof.id}
              className="rounded-xl border border-slate-200 dark:border-[#D8A84E]/15 bg-white dark:bg-[#141012] p-4 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-[#F4EFE6]">{prof.name}</h3>
                <Users className="w-4 h-4 text-[#D8A84E] shrink-0" />
              </div>
              <p className="text-xs text-[#9E1B1B] dark:text-[#D8A84E]">{prof.domain}</p>
              <p className="text-xs text-slate-600 dark:text-[#B6ACA0] leading-relaxed">{prof.roleSummary}</p>
              <p className="text-xs text-slate-500 dark:text-[#9E9183] pt-1">
                {prof.strengths.join(' · ')}
              </p>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'history' && (
        <div className="rounded-xl border border-slate-200 dark:border-[#D8A84E]/15 bg-white dark:bg-[#141012] overflow-hidden">
          {verificationHistory.length === 0 ? (
            <p className="p-6 text-sm text-slate-500 dark:text-[#9E9183]">
              No independent verification records yet. Run a Multi-Professor Debate to populate persistent verification history.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-[#D8A84E]/15 text-slate-500 dark:text-[#9E9183]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium">Prompt / Claim</th>
                    <th className="py-3 px-4 font-medium text-right">Confidence</th>
                    <th className="py-3 px-4 font-medium">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-[#D8A84E]/10">
                  {verificationHistory.map((v) => (
                    <tr key={v.id} className="hover:bg-slate-50 dark:hover:bg-[#1A1416]">
                      <td className={`py-2.5 px-4 font-semibold whitespace-nowrap ${statusTone(v.status)}`}>
                        {v.status}
                      </td>
                      <td className="py-2.5 px-4 text-slate-800 dark:text-[#F4EFE6] max-w-md truncate">
                        {v.promptOrClaim}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {v.confidenceScore}%
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 dark:text-[#9E9183] whitespace-nowrap">
                        {v.createdAt.slice(0, 19).replace('T', ' ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {history.length > 1 && activeTab === 'debate' && (
        <section className="space-y-2">
          <h3 className="text-xs font-semibold text-slate-500 dark:text-[#9E9183]">Recent Saved Debates</h3>
          <div className="flex flex-wrap gap-2">
            {history.slice(0, 6).map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setActiveDebate(d)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#D8A84E]/20 bg-white dark:bg-[#141012] text-xs text-slate-700 dark:text-[#F4EFE6] hover:border-[#D8A84E]/50 truncate max-w-xs cursor-pointer"
              >
                {d.independentVerification.status} · {d.question}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
