import {
  AiAnalysisResult,
  AiMatchCandidateResult,
  ItemReport,
} from '../types';

export interface OwnershipVerificationResult {
  verificationScore: number;
  recommendation: 'likely_owner' | 'needs_admin_review' | 'mismatch';
  summary: string;
  matchedClues: string[];
  concerns: string[];
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof data?.error === 'string' && data.error.length > 0
        ? data.error
        : `Request failed with status ${res.status}`
    );
  }
  return data as T;
}

export async function uploadItemImage(dataUrl: string): Promise<string> {
  const res = await postJson<{ imageUrl: string }>('/api/media/upload', { dataUrl });
  return res.imageUrl;
}

export async function analyzeItemWithGemini(payload: {
  title?: string;
  description?: string;
  category?: string;
  imageBase64?: string;
  imageMimeType?: string;
  imageUrl?: string;
}): Promise<AiAnalysisResult> {
  const res = await postJson<{ analysis: AiAnalysisResult }>('/api/ai/analyze-item', payload);
  return res.analysis;
}

export async function matchItemsWithGemini(
  sourceItem: ItemReport,
  candidates: ItemReport[]
): Promise<AiMatchCandidateResult[]> {
  const res = await postJson<{ matches: AiMatchCandidateResult[] }>('/api/ai/match-items', {
    sourceItem,
    candidates,
  });
  return res.matches;
}

export async function verifyOwnershipWithGemini(payload: {
  item: ItemReport;
  questions: string[];
  answers: string[];
  proofNotes: string;
}): Promise<OwnershipVerificationResult> {
  const res = await postJson<{ verification: OwnershipVerificationResult }>(
    '/api/ai/verify-ownership',
    payload
  );
  return res.verification;
}

export async function composeNotificationWithGemini(payload: {
  eventType: string;
  itemTitle: string;
  contextDetails: string;
}): Promise<{ title: string; message: string }> {
  const res = await postJson<{ notification: { title: string; message: string } }>(
    '/api/ai/compose-notification',
    payload
  );
  return res.notification;
}
