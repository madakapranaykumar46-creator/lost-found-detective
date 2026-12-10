import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Save,
  Sparkles,
} from 'lucide-react';
import { matchItemsWithGemini } from '../services/aiService';
import { createNotification, saveAiMatch } from '../services/firestoreService';
import {
  AiMatchCandidateResult,
  AiMatchRecord,
  AuthUserSummary,
  ItemReport,
} from '../types';
import { ItemImage } from './ItemImage';

interface AiMatchesViewProps {
  items: ItemReport[];
  savedMatches: AiMatchRecord[];
  initialSourceItemId: string | null;
  user: AuthUserSummary | null;
  onMatchSaved: (match: AiMatchRecord) => void;
  onOpenClaim: (item: ItemReport, match?: AiMatchRecord) => void;
}

export const AiMatchesView: React.FC<AiMatchesViewProps> = ({
  items,
  savedMatches,
  initialSourceItemId,
  user,
  onMatchSaved,
  onOpenClaim,
}) => {
  const [selectedSourceId, setSelectedSourceId] = useState<string>(
    initialSourceItemId || items[0]?.id || ''
  );
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [liveResults, setLiveResults] = useState<AiMatchRecord[]>([]);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    if (initialSourceItemId) {
      setSelectedSourceId(initialSourceItemId);
    } else if (!selectedSourceId && items.length > 0) {
      setSelectedSourceId(items[0].id);
    }
  }, [initialSourceItemId, items, selectedSourceId]);

  const sourceItem = items.find((i) => i.id === selectedSourceId) || items[0];
  const oppositeCandidates = sourceItem
    ? items.filter(
        (i) => i.id !== sourceItem.id && i.reportType !== sourceItem.reportType && i.status !== 'recovered'
      )
    : [];

  const handleRunLiveGeminiMatch = async () => {
    if (!sourceItem) return;
    setError('');
    setSavedNotice('');

    if (oppositeCandidates.length === 0) {
      setError(
        `No open ${sourceItem.reportType === 'lost' ? 'found' : 'lost'} items are available to compare against.`
      );
      return;
    }

    setRunning(true);
    try {
      const results: AiMatchCandidateResult[] = await matchItemsWithGemini(
        sourceItem,
        oppositeCandidates
      );

      const now = Date.now();
      const mapped: AiMatchRecord[] = results.map((r) => {
        const candidate = oppositeCandidates.find((c) => c.id === r.candidateId);
        const lostItem = sourceItem.reportType === 'lost' ? sourceItem : candidate;
        const foundItem = sourceItem.reportType === 'found' ? sourceItem : candidate;

        const normalizedConf =
          r.confidence === 'high' || r.confidence === 'medium' || r.confidence === 'low'
            ? r.confidence
            : r.score >= 75
            ? 'high'
            : r.score >= 45
            ? 'medium'
            : 'low';

        return {
          id: `live_${sourceItem.id}_${r.candidateId}_${now}`,
          lostItemId: lostItem?.id || sourceItem.id,
          foundItemId: foundItem?.id || r.candidateId,
          lostItemTitle: lostItem?.title || 'Lost Item',
          foundItemTitle: foundItem?.title || 'Found Item',
          score: Math.max(0, Math.min(100, Math.round(r.score || 0))),
          confidence: normalizedConf,
          explanation: r.explanation,
          matchingSignals: Array.isArray(r.matchingSignals) ? r.matchingSignals : [],
          discrepancies: Array.isArray(r.discrepancies) ? r.discrepancies : [],
          verificationQuestions: Array.isArray(r.verificationQuestions)
            ? r.verificationQuestions
            : [],
          ownerId: user?.uid || 'session',
          visibility: 'public',
          status: 'pending_review',
          createdAtMs: now,
          updatedAtMs: now,
          isDemo: false,
          isLiveGemini: true,
        };
      });

      setLiveResults(mapped);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run Gemini Smart Matching Agent.');
    } finally {
      setRunning(false);
    }
  };

  const handleSaveMatchToFirestore = async (match: AiMatchRecord) => {
    if (!user) {
      setError('Sign in with Google to save live Gemini matches to Firestore.');
      return;
    }
    const lostIsReal = items.some((i) => i.id === match.lostItemId && !i.isDemo);
    const foundIsReal = items.some((i) => i.id === match.foundItemId && !i.isDemo);
    if (!lostIsReal || !foundIsReal) {
      setError(
        'To persist a match in Firestore, both compared items must be saved in your live database (use "Save Sample Set to My Database" on Dashboard or submit live reports).'
      );
      return;
    }

    setSavingId(match.id);
    setError('');
    try {
      const persisted = await saveAiMatch({
        lostItemId: match.lostItemId,
        foundItemId: match.foundItemId,
        lostItemTitle: match.lostItemTitle,
        foundItemTitle: match.foundItemTitle,
        score: match.score,
        confidence: match.confidence,
        explanation: match.explanation,
        matchingSignals: match.matchingSignals,
        discrepancies: match.discrepancies,
        verificationQuestions: match.verificationQuestions,
        ownerId: user.uid,
      });

      await createNotification({
        userId: user.uid,
        type: 'match_found',
        title: `Gemini Match (${persisted.score}%): ${persisted.foundItemTitle.slice(0, 50)}`,
        message: persisted.explanation.slice(0, 280),
        relatedItemId: persisted.foundItemId,
      });

      onMatchSaved(persisted);
      setSavedNotice('Match saved to Firestore and Notification Agent alerted your inbox.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save AI match.');
    } finally {
      setSavingId(null);
    }
  };

  const renderMatchCard = (match: AiMatchRecord, allowSave: boolean) => {
    const lostItem = items.find((i) => i.id === match.lostItemId);
    const foundItem = items.find((i) => i.id === match.foundItemId);
    const claimTarget = foundItem || lostItem;
    const lostIsReal = Boolean(lostItem && !lostItem.isDemo);
    const foundIsReal = Boolean(foundItem && !foundItem.isDemo);

    return (
      <article
        key={match.id}
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`font-semibold ${
                match.isLiveGemini ? 'text-blue-700' : 'text-slate-600'
              }`}
            >
              {match.isLiveGemini
                ? 'Live Gemini API Evaluation'
                : 'Sample Demo Preview (Not live Gemini output)'}
            </span>
            <span aria-hidden="true" className="text-slate-400">
              ·
            </span>
            <span className="capitalize text-slate-600">{match.confidence} confidence</span>
          </div>
          <div className="font-mono text-lg font-bold text-blue-700 tabular-nums">
            {match.score}% Match Score
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="flex items-center gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div className="w-16 h-14 rounded-md overflow-hidden shrink-0 border border-slate-200">
              <ItemImage
                src={lostItem?.imageUrl}
                alt={match.lostItemTitle}
                category="Lost"
                className="w-full h-full"
              />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-amber-700">Lost Report</p>
              <p className="text-sm font-semibold text-slate-900 truncate">{match.lostItemTitle}</p>
              <p className="text-xs text-slate-500 truncate">
                {lostItem ? `${lostItem.eventDate} · ${lostItem.location}` : 'Reference record'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div className="w-16 h-14 rounded-md overflow-hidden shrink-0 border border-slate-200">
              <ItemImage
                src={foundItem?.imageUrl}
                alt={match.foundItemTitle}
                category="Found"
                className="w-full h-full"
              />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-blue-700">Found Report</p>
              <p className="text-sm font-semibold text-slate-900 truncate">{match.foundItemTitle}</p>
              <p className="text-xs text-slate-500 truncate">
                {foundItem ? `${foundItem.eventDate} · ${foundItem.location}` : 'Reference record'}
              </p>
            </div>
          </div>
        </div>

        <p className="text-sm text-slate-700 leading-relaxed">{match.explanation}</p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {match.matchingSignals.length > 0 && (
            <div className="space-y-1">
              <p className="font-semibold text-slate-800">Matching Clues</p>
              <ul className="list-disc pl-4 space-y-1 text-slate-600">
                {match.matchingSignals.map((sig, i) => (
                  <li key={i}>{sig}</li>
                ))}
              </ul>
            </div>
          )}
          {match.discrepancies.length > 0 && (
            <div className="space-y-1">
              <p className="font-semibold text-slate-800">Points to Verify</p>
              <ul className="list-disc pl-4 space-y-1 text-slate-600">
                {match.discrepancies.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
          {allowSave && user && lostIsReal && foundIsReal && (
            <button
              type="button"
              onClick={() => handleSaveMatchToFirestore(match)}
              disabled={savingId === match.id}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              {savingId === match.id ? 'Saving...' : 'Save Match & Alert'}
            </button>
          )}
          {claimTarget && (
            <button
              type="button"
              onClick={() => onOpenClaim(claimTarget, match)}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Claim Matching Item
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-slate-900">AI Matches</h1>
        <p className="text-sm text-slate-600">
          Run the Google Gemini Smart Matching Agent to compare photographs, descriptions, dates,
          and locations between lost and found reports.
        </p>
      </div>

      {/* Live Gemini Control Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end gap-4">
          <div className="flex-1 space-y-1.5">
            <label htmlFor="source-item-select" className="block text-xs font-semibold text-slate-800">
              Select target report to match against opposite-type items
            </label>
            <select
              id="source-item-select"
              value={selectedSourceId}
              onChange={(e) => setSelectedSourceId(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
            >
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  [{item.reportType.toUpperCase()}] {item.title} ({item.eventDate})
                  {item.isDemo ? ' — Sample Demo' : ''}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleRunLiveGeminiMatch}
            disabled={running || !sourceItem}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {running ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="w-4 h-4" aria-hidden="true" />
            )}
            {running
              ? 'Comparing with Gemini...'
              : `Run Live Gemini Match (${oppositeCandidates.length} candidates)`}
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {savedNotice && (
          <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{savedNotice}</span>
          </div>
        )}
      </section>

      {/* Live Results */}
      {liveResults.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            Live Gemini Comparison Results ({liveResults.length})
          </h2>
          <div className="space-y-4">
            {liveResults.map((m) => renderMatchCard(m, true))}
          </div>
        </section>
      )}

      {/* Saved / Sample Match History */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-900">
            Saved Matches & Sample Demo Previews
          </h2>
          <p className="text-xs text-slate-500">
            Live Gemini matches saved to Firestore appear alongside clearly labeled sample demo
            previews.
          </p>
        </div>

        <div className="space-y-4">
          {savedMatches.map((m) => renderMatchCard(m, false))}
        </div>
      </section>
    </div>
  );
};
