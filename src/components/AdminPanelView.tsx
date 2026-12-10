import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  reviewClaimAsAdmin,
  updateItemStatus,
} from '../services/firestoreService';
import {
  AuthUserSummary,
  ClaimStatus,
  ItemReport,
  ItemStatus,
  OwnershipClaim,
} from '../types';

interface AdminPanelViewProps {
  user: AuthUserSummary | null;
  signingIn: boolean;
  items: ItemReport[];
  claims: OwnershipClaim[];
  onClaimReviewed: (claimId: string, status: ClaimStatus, adminNotes: string) => void;
  onItemStatusUpdated: (itemId: string, status: ItemStatus) => void;
  onSignIn: () => Promise<void>;
}

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  user,
  signingIn,
  items,
  claims,
  onClaimReviewed,
  onItemStatusUpdated,
  onSignIn,
}) => {
  const [activeTab, setActiveTab] = useState<'claims' | 'reports'>('claims');
  const [notesByClaim, setNotesByClaim] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const handleReviewClaim = async (claim: OwnershipClaim, nextStatus: ClaimStatus) => {
    setError('');
    const notes = notesByClaim[claim.id] ?? claim.adminNotes ?? '';

    if (claim.isDemo) {
      onClaimReviewed(claim.id, nextStatus, notes || `Demo admin marked ${nextStatus}.`);
      if (nextStatus === 'recovered' || nextStatus === 'verified') {
        onItemStatusUpdated(claim.itemId, nextStatus === 'recovered' ? 'recovered' : 'matched');
      }
      return;
    }

    if (!user?.isAdmin) {
      setError('Administrator privileges are required to review live Firestore claims.');
      return;
    }

    setBusyId(claim.id);
    try {
      await reviewClaimAsAdmin(claim, nextStatus, notes);
      onClaimReviewed(claim.id, nextStatus, notes);
      if (nextStatus === 'recovered' || nextStatus === 'verified') {
        onItemStatusUpdated(claim.itemId, nextStatus === 'recovered' ? 'recovered' : 'matched');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update claim.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSetItemStatus = async (item: ItemReport, nextStatus: ItemStatus) => {
    setError('');
    if (item.isDemo) {
      onItemStatusUpdated(item.id, nextStatus);
      return;
    }
    if (!user?.isAdmin) {
      setError('Administrator privileges are required to modify live item statuses.');
      return;
    }
    setBusyId(item.id);
    try {
      await updateItemStatus(item.id, nextStatus);
      onItemStatusUpdated(item.id, nextStatus);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update item status.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900">Admin Panel</h1>
          <p className="text-sm text-slate-600">
            Review reports, inspect confidential ownership verification answers, and manage
            recovered items.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab('claims')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'claims'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Claim Verification ({claims.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('reports')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'reports'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Reports & Recoveries ({items.length})
          </button>
        </div>
      </div>

      {!user?.isAdmin && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <Lock className="w-5 h-5 text-slate-600 mt-0.5 shrink-0" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-900">
                {user
                  ? 'Signed in with standard member permissions'
                  : 'Admin authentication required for live database moderation'}
              </p>
              <p className="text-xs text-slate-600">
                Live Firestore claims and status transitions are locked by security rules to verified
                administrators. You can still test review actions on Sample Demo records below.
              </p>
            </div>
          </div>
          {!user && (
            <button
              type="button"
              onClick={onSignIn}
              disabled={signingIn}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {signingIn ? 'Signing in...' : 'Sign in with Google'}
            </button>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {activeTab === 'claims' ? (
        <div className="space-y-4">
          {claims.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-600">
              No ownership claims waiting in the review queue.
            </div>
          ) : (
            claims.map((claim) => (
              <article
                key={claim.id}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-slate-900">{claim.claimantName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{claim.claimantEmail}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize font-semibold text-blue-700">
                      {claim.status.replace('_', ' ')}
                    </span>
                    {claim.isDemo && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-slate-700">Sample Demo</span>
                      </>
                    )}
                  </div>
                  <span className="font-mono text-xs font-bold text-blue-700 tabular-nums">
                    Agent 3 Score: {claim.aiVerificationScore}%
                  </span>
                </div>

                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-slate-900">{claim.itemTitle}</h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {claim.aiVerificationSummary}
                  </p>
                </div>

                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
                  <p className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-blue-600" aria-hidden="true" />
                    Private Verification Responses (Admin Eyes Only)
                  </p>
                  {claim.ownershipQuestions.map((q, idx) => (
                    <div key={idx} className="space-y-0.5">
                      <p className="font-medium text-slate-800">{q}</p>
                      <p className="text-slate-600 pl-3">{claim.privateAnswers[idx]}</p>
                    </div>
                  ))}
                  {claim.proofNotes && (
                    <div className="pt-1 border-t border-slate-200">
                      <p className="font-medium text-slate-800">Proof Notes:</p>
                      <p className="text-slate-600 pl-3">{claim.proofNotes}</p>
                    </div>
                  )}
                </div>

                <div className="flex flex-col md:flex-row md:items-center gap-3 pt-1">
                  <input
                    type="text"
                    value={notesByClaim[claim.id] ?? claim.adminNotes}
                    onChange={(e) =>
                      setNotesByClaim((prev) => ({ ...prev, [claim.id]: e.target.value }))
                    }
                    placeholder="Add administrative decision or pickup desk note..."
                    aria-label={`Admin note for ${claim.itemTitle}`}
                    className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === claim.id}
                      onClick={() => handleReviewClaim(claim, 'verified')}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      Verify
                    </button>
                    <button
                      type="button"
                      disabled={busyId === claim.id}
                      onClick={() => handleReviewClaim(claim, 'recovered')}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Mark Recovered
                    </button>
                    <button
                      type="button"
                      disabled={busyId === claim.id}
                      onClick={() => handleReviewClaim(claim, 'rejected')}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      Reject
                    </button>
                  </div>
                </div>
              </article>
            ))
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-3 px-4 font-semibold">Item</th>
                  <th className="py-3 px-4 font-semibold">Type</th>
                  <th className="py-3 px-4 font-semibold">Date</th>
                  <th className="py-3 px-4 font-semibold">Location</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-medium text-slate-900 max-w-xs truncate">
                      {item.title}
                      {item.isDemo ? ' (Sample Demo)' : ''}
                    </td>
                    <td className="py-3 px-4 capitalize text-slate-700">{item.reportType}</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                      {item.eventDate}
                    </td>
                    <td className="py-3 px-4 text-slate-600 max-w-[12rem] truncate">
                      {item.location}
                    </td>
                    <td className="py-3 px-4 capitalize font-semibold text-slate-800">
                      {item.status}
                    </td>
                    <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                      <select
                        value={item.status}
                        disabled={busyId === item.id}
                        aria-label={`Change status for ${item.title}`}
                        onChange={(e) =>
                          handleSetItemStatus(item, e.target.value as ItemStatus)
                        }
                        className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-md text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        <option value="open">Open</option>
                        <option value="matched">Matched</option>
                        <option value="recovered">Recovered</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
