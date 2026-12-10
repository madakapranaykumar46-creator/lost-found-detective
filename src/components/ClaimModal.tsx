import React, { useState } from 'react';
import {
  AlertCircle,
  Loader2,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  composeNotificationWithGemini,
  verifyOwnershipWithGemini,
} from '../services/aiService';
import {
  createNotification,
  makeSafeId,
  submitOwnershipClaim,
} from '../services/firestoreService';
import {
  AiMatchRecord,
  AuthUserSummary,
  ItemReport,
  OwnershipClaim,
} from '../types';

interface ClaimModalProps {
  item: ItemReport;
  match?: AiMatchRecord;
  user: AuthUserSummary | null;
  signingIn: boolean;
  onClose: () => void;
  onClaimSubmitted: (claim: OwnershipClaim) => void;
  onSignIn: () => Promise<void>;
}

export const ClaimModal: React.FC<ClaimModalProps> = ({
  item,
  match,
  user,
  signingIn,
  onClose,
  onClaimSubmitted,
  onSignIn,
}) => {
  const questions =
    match?.verificationQuestions && match.verificationQuestions.length > 0
      ? match.verificationQuestions.slice(0, 4)
      : item.aiVerificationPrompts && item.aiVerificationPrompts.length > 0
      ? item.aiVerificationPrompts.slice(0, 4)
      : [
          'Describe a non-visible or interior detail of this item.',
          'Provide the approximate time window and exact spot where it was lost or left.',
        ];

  const [answers, setAnswers] = useState<string[]>(questions.map(() => ''));
  const [proofNotes, setProofNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedAnswers = answers.map((a) => a.trim());
    if (trimmedAnswers.some((a) => a.length < 2)) {
      setError('Please answer every private ownership verification question.');
      return;
    }

    if (!item.isDemo && !user) {
      setError('Please sign in with Google to submit a verified claim for a live listing.');
      return;
    }

    setSubmitting(true);
    try {
      const verification = await verifyOwnershipWithGemini({
        item,
        questions,
        answers: trimmedAnswers,
        proofNotes: proofNotes.trim(),
      });

      if (!item.isDemo && user) {
        const saved = await submitOwnershipClaim({
          itemId: item.id,
          itemTitle: item.title,
          itemType: item.reportType,
          matchedItemId: match?.id || '',
          claimantId: user.uid,
          claimantName: user.displayName,
          claimantEmail: user.email,
          ownershipQuestions: questions,
          privateAnswers: trimmedAnswers,
          proofNotes: proofNotes.trim(),
          aiVerificationScore: verification.verificationScore,
          aiVerificationSummary: verification.summary,
        });

        try {
          const notifCopy = await composeNotificationWithGemini({
            eventType: 'claim_submitted',
            itemTitle: item.title,
            contextDetails: `Ownership claim submitted for review. Verification score ${Math.round(verification.verificationScore)}%.`,
          });
          await createNotification({
            userId: user.uid,
            type: 'claim_submitted',
            title: notifCopy.title,
            message: notifCopy.message,
            relatedItemId: item.id,
            relatedClaimId: saved.id,
          });
        } catch {
          await createNotification({
            userId: user.uid,
            type: 'claim_submitted',
            title: `Claim submitted: ${item.title.slice(0, 55)}`,
            message: 'Your private ownership answers are queued for administrator verification.',
            relatedItemId: item.id,
            relatedClaimId: saved.id,
          });
        }

        onClaimSubmitted(saved);
      } else {
        const now = Date.now();
        const demoSessionClaim: OwnershipClaim = {
          id: makeSafeId('demo_claim'),
          itemId: item.id,
          itemTitle: item.title,
          itemType: item.reportType,
          matchedItemId: match?.id || '',
          claimantId: user?.uid || 'demo-session',
          claimantName: user?.displayName || 'Guest Reviewer (Demo Mode)',
          claimantEmail: user?.email || 'demo-session@example.invalid',
          ownershipQuestions: questions,
          privateAnswers: trimmedAnswers,
          proofNotes: proofNotes.trim(),
          aiVerificationScore: Math.round(verification.verificationScore),
          aiVerificationSummary: verification.summary,
          status: 'submitted',
          adminNotes: 'Submitted against a Sample Demo item (stored for current session).',
          createdAtMs: now,
          updatedAtMs: now,
          isDemo: true,
        };
        onClaimSubmitted(demoSessionClaim);
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to submit ownership verification claim.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
      role="dialog"
      aria-modal="true"
      aria-labelledby="claim-modal-heading"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full max-h-[90vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 sticky top-0 bg-white">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-600" aria-hidden="true" />
            <h2 id="claim-modal-heading" className="text-base font-bold text-slate-900">
              Private Ownership Verification
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close claim dialog"
            className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-5">
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
            <p className="text-xs text-slate-500">
              Target {item.reportType === 'lost' ? 'Lost' : 'Found'} Item
              {item.isDemo ? ' · Sample Demo Record' : ''}
            </p>
            <p className="text-sm font-semibold text-slate-900">{item.title}</p>
            <p className="text-xs text-slate-600">
              {item.eventDate} · {item.location}
            </p>
          </div>

          <div className="p-3.5 rounded-lg bg-blue-50 border border-blue-200 flex items-start gap-2.5 text-xs text-blue-950">
            <Lock className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" aria-hidden="true" />
            <p className="leading-relaxed">
              <span className="font-semibold">Confidentiality guarantee:</span> Your answers below
              are never shown on public listings. Only you and verified administrators can inspect
              them during ownership review.
            </p>
          </div>

          {questions.map((question, idx) => (
            <div key={idx} className="space-y-1.5">
              <label
                htmlFor={`claim-q-${idx}`}
                className="block text-sm font-medium text-slate-800"
              >
                {idx + 1}. {question}
              </label>
              <input
                id={`claim-q-${idx}`}
                type="text"
                required
                maxLength={500}
                value={answers[idx] || ''}
                onChange={(e) => {
                  const next = [...answers];
                  next[idx] = e.target.value;
                  setAnswers(next);
                }}
                placeholder="Enter your private verification answer..."
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          ))}

          <div className="space-y-1.5">
            <label htmlFor="claim-proof-notes" className="block text-sm font-medium text-slate-800">
              Additional private proof or serial details (optional)
            </label>
            <textarea
              id="claim-proof-notes"
              rows={3}
              maxLength={1000}
              value={proofNotes}
              onChange={(e) => setProofNotes(e.target.value)}
              placeholder="Receipt number, custom wallpaper, hidden scratch, or contents description..."
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" aria-hidden="true" />
              <div className="flex-1 space-y-2">
                <p>{error}</p>
                {!user && !item.isDemo && (
                  <button
                    type="button"
                    onClick={onSignIn}
                    disabled={signingIn}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {signingIn ? 'Signing in...' : 'Sign in with Google'}
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              {submitting ? 'Verifying with Gemini...' : 'Submit Private Claim'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
