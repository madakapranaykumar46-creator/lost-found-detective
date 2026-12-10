import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Lock,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { AuthUserSummary, OwnershipClaim, SidebarView } from '../types';

interface MyClaimsViewProps {
  claims: OwnershipClaim[];
  user: AuthUserSummary | null;
  signingIn: boolean;
  onSignIn: () => Promise<void>;
  onNavigate: (view: SidebarView) => void;
}

const STATUS_META: Record<
  OwnershipClaim['status'],
  { label: string; textColor: string; icon: React.ComponentType<{ className?: string }> }
> = {
  submitted: { label: 'Submitted', textColor: 'text-blue-700', icon: Clock },
  under_review: { label: 'Under Review', textColor: 'text-amber-700', icon: Clock },
  verified: { label: 'Verified', textColor: 'text-emerald-700', icon: CheckCircle2 },
  rejected: { label: 'Not Verified', textColor: 'text-red-700', icon: XCircle },
  recovered: { label: 'Recovered', textColor: 'text-emerald-800', icon: CheckCircle2 },
};

export const MyClaimsView: React.FC<MyClaimsViewProps> = ({
  claims,
  user,
  signingIn,
  onSignIn,
  onNavigate,
}) => {
  const [revealedClaimIds, setRevealedClaimIds] = useState<Record<string, boolean>>({});

  const visibleClaims = claims.filter(
    (c) => c.isDemo || (user && c.claimantId === user.uid)
  );

  const toggleReveal = (id: string) => {
    setRevealedClaimIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900">My Claims</h1>
          <p className="text-sm text-slate-600">
            Track ownership verification progress. Private answers are hidden by default and never
            exposed publicly.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('browse')}
          className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          Browse Items to Claim
        </button>
      </div>

      {!user && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <Lock className="w-5 h-5 text-blue-600 mt-0.5 shrink-0" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-900">
                Sign in to access your private claims across sessions
              </p>
              <p className="text-xs text-slate-600">
                Firestore restricts claim reads strictly to the authenticated claimant or verified
                administrators.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onSignIn}
            disabled={signingIn}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {signingIn ? 'Signing in...' : 'Sign in with Google'}
          </button>
        </div>
      )}

      {visibleClaims.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <ShieldAlert className="w-7 h-7 text-slate-400 mx-auto" aria-hidden="true" />
          <p className="text-base font-semibold text-slate-900">No claims submitted yet</p>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Find a matching item in Browse Items or AI Matches and submit private ownership answers
            to start recovery.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleClaims.map((claim) => {
            const meta = STATUS_META[claim.status] || STATUS_META.submitted;
            const StatusIcon = meta.icon;
            const revealed = Boolean(revealedClaimIds[claim.id]);

            return (
              <article
                key={claim.id}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className={`inline-flex items-center gap-1 font-semibold ${meta.textColor}`}>
                      <StatusIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      {meta.label}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {new Date(claim.createdAtMs).toISOString().slice(0, 10)}
                    </span>
                    {claim.isDemo && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-slate-700">Sample Demo</span>
                      </>
                    )}
                  </div>
                  <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums">
                    AI Verification Plausibility: {claim.aiVerificationScore}%
                  </span>
                </div>

                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-slate-900">{claim.itemTitle}</h2>
                  {claim.aiVerificationSummary && (
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {claim.aiVerificationSummary}
                    </p>
                  )}
                </div>

                {claim.adminNotes && (
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                    <span className="font-semibold text-slate-900">Admin Note: </span>
                    {claim.adminNotes}
                  </div>
                )}

                <div className="pt-2 flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-700 inline-flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                      Private Ownership Answers ({claim.ownershipQuestions.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleReveal(claim.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700"
                    >
                      {revealed ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                          Hide Answers
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          Reveal My Private Answers
                        </>
                      )}
                    </button>
                  </div>

                  {revealed && (
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
                      {claim.ownershipQuestions.map((q, idx) => (
                        <div key={idx} className="space-y-0.5">
                          <p className="font-medium text-slate-800">{q}</p>
                          <p className="text-slate-600 pl-3">
                            {claim.privateAnswers[idx] || 'No answer provided'}
                          </p>
                        </div>
                      ))}
                      {claim.proofNotes && (
                        <div className="space-y-0.5 pt-1 border-t border-slate-200">
                          <p className="font-medium text-slate-800">Additional Proof Notes</p>
                          <p className="text-slate-600 pl-3">{claim.proofNotes}</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
