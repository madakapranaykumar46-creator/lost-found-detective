import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import {
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  AiMatchRecord,
  ClaimStatus,
  ItemReport,
  ItemStatus,
  NotificationType,
  OwnershipClaim,
  UserNotification,
} from '../types';
import { DEMO_ITEMS } from '../data/demoData';

const clampStr = (val: string, maxLen: number): string =>
  val.trim().slice(0, maxLen);

const clampList = (arr: string[], maxItems: number, maxItemLen: number): string[] =>
  arr
    .map((s) => String(s || '').trim().slice(0, maxItemLen))
    .filter((s) => s.length > 0)
    .slice(0, maxItems);

export function makeSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export async function syncUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);
    const displayName = clampStr(user.displayName || user.email?.split('@')[0] || 'User', 80) || 'User';
    const email = clampStr(user.email || `${user.uid}@member.local`, 120);
    const photoURL = clampStr(user.photoURL || '', 500);

    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        displayName,
        email,
        photoURL,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName,
        email,
        photoURL,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchPublicItems(): Promise<ItemReport[]> {
  const path = 'items';
  try {
    const q = query(
      collection(db, path),
      where('visibility', '==', 'public'),
      limit(50)
    );
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        reportType: data.reportType === 'found' ? ('found' as const) : ('lost' as const),
        title: String(data.title || ''),
        category: String(data.category || ''),
        description: String(data.description || ''),
        eventDate: String(data.eventDate || ''),
        location: String(data.location || ''),
        imageUrl: String(data.imageUrl || ''),
        aiCategory: String(data.aiCategory || ''),
        aiPrimaryColor: String(data.aiPrimaryColor || ''),
        aiCharacteristics: Array.isArray(data.aiCharacteristics) ? data.aiCharacteristics : [],
        aiCondition: String(data.aiCondition || ''),
        aiBrandOrText: String(data.aiBrandOrText || ''),
        aiVerificationPrompts: Array.isArray(data.aiVerificationPrompts)
          ? data.aiVerificationPrompts
          : [],
        aiAnalyzed: Boolean(data.aiAnalyzed),
        status: (data.status as ItemStatus) || 'open',
        visibility: 'public' as const,
        reporterId: String(data.reporterId || ''),
        reporterDisplayName: String(data.reporterDisplayName || ''),
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt),
        isDemo: false,
      };
    });
    return list.sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createItemReport(
  input: Omit<ItemReport, 'id' | 'createdAtMs' | 'updatedAtMs' | 'visibility' | 'status'>
): Promise<ItemReport> {
  const id = makeSafeId(input.reportType);
  const path = `items/${id}`;
  try {
    const payload = {
      id,
      reportType: input.reportType,
      title: clampStr(input.title, 120),
      category: clampStr(input.category, 60),
      description: clampStr(input.description, 1500),
      eventDate: clampStr(input.eventDate, 10),
      location: clampStr(input.location, 200),
      imageUrl: clampStr(input.imageUrl, 500),
      aiCategory: clampStr(input.aiCategory, 60),
      aiPrimaryColor: clampStr(input.aiPrimaryColor, 60),
      aiCharacteristics: clampList(input.aiCharacteristics, 10, 120),
      aiCondition: clampStr(input.aiCondition, 80),
      aiBrandOrText: clampStr(input.aiBrandOrText, 120),
      aiVerificationPrompts: clampList(input.aiVerificationPrompts, 5, 200),
      aiAnalyzed: Boolean(input.aiAnalyzed),
      status: 'open' as const,
      visibility: 'public' as const,
      reporterId: input.reporterId,
      reporterDisplayName: clampStr(input.reporterDisplayName, 80) || 'Member',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'items', id), payload);
    const now = Date.now();
    return {
      ...payload,
      createdAtMs: now,
      updatedAtMs: now,
      isDemo: false,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateItemStatus(itemId: string, status: ItemStatus): Promise<void> {
  const path = `items/${itemId}`;
  try {
    await updateDoc(doc(db, 'items', itemId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchPublicMatches(): Promise<AiMatchRecord[]> {
  const path = 'aiMatches';
  try {
    const q = query(
      collection(db, path),
      where('visibility', '==', 'public'),
      limit(50)
    );
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        lostItemId: String(data.lostItemId || ''),
        foundItemId: String(data.foundItemId || ''),
        lostItemTitle: String(data.lostItemTitle || ''),
        foundItemTitle: String(data.foundItemTitle || ''),
        score: Number(data.score || 0),
        confidence: (data.confidence as 'high' | 'medium' | 'low') || 'medium',
        explanation: String(data.explanation || ''),
        matchingSignals: Array.isArray(data.matchingSignals) ? data.matchingSignals : [],
        discrepancies: Array.isArray(data.discrepancies) ? data.discrepancies : [],
        verificationQuestions: Array.isArray(data.verificationQuestions)
          ? data.verificationQuestions
          : [],
        ownerId: String(data.ownerId || ''),
        visibility: 'public' as const,
        status: (data.status as AiMatchRecord['status']) || 'pending_review',
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt),
        isDemo: false,
        isLiveGemini: true,
      };
    });
    return list.sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveAiMatch(
  input: Omit<AiMatchRecord, 'id' | 'createdAtMs' | 'updatedAtMs' | 'visibility' | 'status'>
): Promise<AiMatchRecord> {
  const id = makeSafeId('match');
  const path = `aiMatches/${id}`;
  try {
    const explanationSafe =
      clampStr(input.explanation, 1500).length >= 5
        ? clampStr(input.explanation, 1500)
        : 'Gemini similarity evaluation completed.';
    const payload = {
      id,
      lostItemId: clampStr(input.lostItemId, 128),
      foundItemId: clampStr(input.foundItemId, 128),
      lostItemTitle: clampStr(input.lostItemTitle, 120) || 'Lost Item',
      foundItemTitle: clampStr(input.foundItemTitle, 120) || 'Found Item',
      score: Math.max(0, Math.min(100, Math.round(input.score))),
      confidence: input.confidence,
      explanation: explanationSafe,
      matchingSignals: clampList(input.matchingSignals, 10, 180),
      discrepancies: clampList(input.discrepancies, 10, 180),
      verificationQuestions: clampList(input.verificationQuestions, 5, 200),
      ownerId: input.ownerId,
      visibility: 'public' as const,
      status: 'pending_review' as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'aiMatches', id), payload);
    const now = Date.now();
    return {
      ...payload,
      createdAtMs: now,
      updatedAtMs: now,
      isDemo: false,
      isLiveGemini: true,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchClaimsForUser(uid: string, isAdmin: boolean): Promise<OwnershipClaim[]> {
  const path = 'claims';
  try {
    const q = isAdmin
      ? query(collection(db, path), limit(50))
      : query(collection(db, path), where('claimantId', '==', uid), limit(50));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        itemId: String(data.itemId || ''),
        itemTitle: String(data.itemTitle || ''),
        itemType: data.itemType === 'lost' ? ('lost' as const) : ('found' as const),
        matchedItemId: String(data.matchedItemId || ''),
        claimantId: String(data.claimantId || ''),
        claimantName: String(data.claimantName || ''),
        claimantEmail: String(data.claimantEmail || ''),
        ownershipQuestions: Array.isArray(data.ownershipQuestions) ? data.ownershipQuestions : [],
        privateAnswers: Array.isArray(data.privateAnswers) ? data.privateAnswers : [],
        proofNotes: String(data.proofNotes || ''),
        aiVerificationScore: Number(data.aiVerificationScore || 0),
        aiVerificationSummary: String(data.aiVerificationSummary || ''),
        status: (data.status as ClaimStatus) || 'submitted',
        adminNotes: String(data.adminNotes || ''),
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt),
        isDemo: false,
      };
    });
    return list.sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function submitOwnershipClaim(
  input: Omit<OwnershipClaim, 'id' | 'status' | 'adminNotes' | 'createdAtMs' | 'updatedAtMs'>
): Promise<OwnershipClaim> {
  const id = makeSafeId('claim');
  const path = `claims/${id}`;
  try {
    const payload = {
      id,
      itemId: clampStr(input.itemId, 128),
      itemTitle: clampStr(input.itemTitle, 120),
      itemType: input.itemType,
      matchedItemId: clampStr(input.matchedItemId || '', 128),
      claimantId: input.claimantId,
      claimantName: clampStr(input.claimantName, 80) || 'Claimant',
      claimantEmail: clampStr(input.claimantEmail, 120),
      ownershipQuestions: clampList(input.ownershipQuestions, 5, 240),
      privateAnswers: clampList(input.privateAnswers, 5, 500),
      proofNotes: clampStr(input.proofNotes, 1000),
      aiVerificationScore: Math.max(0, Math.min(100, Math.round(input.aiVerificationScore))),
      aiVerificationSummary: clampStr(input.aiVerificationSummary, 1000),
      status: 'submitted' as const,
      adminNotes: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'claims', id), payload);
    const now = Date.now();
    return {
      ...payload,
      createdAtMs: now,
      updatedAtMs: now,
      isDemo: false,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function reviewClaimAsAdmin(
  claim: OwnershipClaim,
  newStatus: ClaimStatus,
  adminNotes: string
): Promise<void> {
  const path = `claims/${claim.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'claims', claim.id), {
      status: newStatus,
      adminNotes: clampStr(adminNotes, 500),
      updatedAt: serverTimestamp(),
    });

    if (newStatus === 'recovered' || newStatus === 'verified') {
      const nextItemStatus: ItemStatus = newStatus === 'recovered' ? 'recovered' : 'matched';
      batch.update(doc(db, 'items', claim.itemId), {
        status: nextItemStatus,
        updatedAt: serverTimestamp(),
      });
    }

    const notifId = makeSafeId('notif');
    const notifType: NotificationType =
      newStatus === 'rejected'
        ? 'claim_rejected'
        : newStatus === 'recovered'
        ? 'item_recovered'
        : 'claim_verified';

    const notifTitle =
      newStatus === 'recovered'
        ? 'Item marked Recovered'
        : newStatus === 'verified'
        ? 'Ownership claim verified'
        : newStatus === 'rejected'
        ? 'Claim could not be verified'
        : 'Claim status updated';

    const notifMessage = `Admin updated your claim for "${clampStr(claim.itemTitle, 80)}" to ${newStatus.replace('_', ' ')}.`;

    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      userId: claim.claimantId,
      type: notifType,
      title: clampStr(notifTitle, 120),
      message: clampStr(notifMessage, 500),
      relatedItemId: clampStr(claim.itemId, 128),
      relatedClaimId: clampStr(claim.id, 128),
      read: false,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchNotificationsForUser(uid: string): Promise<UserNotification[]> {
  const path = 'notifications';
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', uid),
      limit(40)
    );
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        userId: String(data.userId || ''),
        type: (data.type as NotificationType) || 'match_found',
        title: String(data.title || ''),
        message: String(data.message || ''),
        relatedItemId: String(data.relatedItemId || ''),
        relatedClaimId: String(data.relatedClaimId || ''),
        read: Boolean(data.read),
        createdAtMs: toMillis(data.createdAt),
        isDemo: false,
      };
    });
    return list.sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createNotification(input: {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  relatedItemId?: string;
  relatedClaimId?: string;
}): Promise<UserNotification> {
  const id = makeSafeId('notif');
  const path = `notifications/${id}`;
  try {
    const payload = {
      id,
      userId: input.userId,
      type: input.type,
      title: clampStr(input.title, 120),
      message: clampStr(input.message, 500),
      relatedItemId: clampStr(input.relatedItemId || '', 128),
      relatedClaimId: clampStr(input.relatedClaimId || '', 128),
      read: false,
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'notifications', id), payload);
    return {
      ...payload,
      createdAtMs: Date.now(),
      isDemo: false,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  const path = `notifications/${notificationId}`;
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function seedSampleRecordsToFirestore(user: User): Promise<number> {
  const path = 'items';
  try {
    const sampleSlice = DEMO_ITEMS.slice(0, 6);
    const batch = writeBatch(db);
    let count = 0;
    const userPrefix = user.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 10) || 'user';
    for (const item of sampleSlice) {
      const id = `sample_${userPrefix}_${item.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`.slice(0, 128);
      const docRef = doc(db, 'items', id);
      const existing = await getDoc(docRef);
      if (existing.exists()) continue;
      count += 1;
      batch.set(docRef, {
        id,
        reportType: item.reportType,
        title: clampStr(item.title, 120),
        category: clampStr(item.category, 60),
        description: clampStr(item.description, 1500),
        eventDate: item.eventDate,
        location: clampStr(item.location, 200),
        imageUrl: clampStr(item.imageUrl, 500),
        aiCategory: clampStr(item.aiCategory, 60),
        aiPrimaryColor: clampStr(item.aiPrimaryColor, 60),
        aiCharacteristics: clampList(item.aiCharacteristics, 10, 120),
        aiCondition: clampStr(item.aiCondition, 80),
        aiBrandOrText: clampStr(item.aiBrandOrText, 120),
        aiVerificationPrompts: clampList(item.aiVerificationPrompts, 5, 200),
        aiAnalyzed: false,
        status: 'open',
        visibility: 'public',
        reporterId: user.uid,
        reporterDisplayName: clampStr(user.displayName || 'Workspace Seed', 80) || 'Member',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    if (count > 0) {
      await batch.commit();
    }
    return count;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
