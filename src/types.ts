export type SidebarView =
  | 'dashboard'
  | 'report-lost'
  | 'report-found'
  | 'browse'
  | 'ai-matches'
  | 'my-claims'
  | 'notifications'
  | 'admin';

export type ReportType = 'lost' | 'found';
export type ItemStatus = 'open' | 'matched' | 'recovered';
export type MatchConfidence = 'high' | 'medium' | 'low';
export type MatchStatus = 'pending_review' | 'claimed' | 'dismissed' | 'recovered';
export type ClaimStatus = 'submitted' | 'under_review' | 'verified' | 'rejected' | 'recovered';
export type NotificationType =
  | 'match_found'
  | 'claim_submitted'
  | 'claim_verified'
  | 'claim_rejected'
  | 'item_recovered';

export interface AiAnalysisResult {
  category: string;
  primaryColor: string;
  secondaryColors: string[];
  brandOrText: string;
  condition: string;
  distinctiveFeatures: string[];
  suggestedTitle: string;
  suggestedVerificationQuestions: string[];
  summary: string;
}

export interface ItemReport {
  id: string;
  reportType: ReportType;
  title: string;
  category: string;
  description: string;
  eventDate: string;
  location: string;
  imageUrl: string;
  aiCategory: string;
  aiPrimaryColor: string;
  aiCharacteristics: string[];
  aiCondition: string;
  aiBrandOrText: string;
  aiVerificationPrompts: string[];
  aiAnalyzed: boolean;
  status: ItemStatus;
  visibility: 'public';
  reporterId: string;
  reporterDisplayName: string;
  createdAtMs: number;
  updatedAtMs: number;
  isDemo?: boolean;
}

export interface AiMatchCandidateResult {
  candidateId: string;
  score: number;
  confidence: MatchConfidence;
  explanation: string;
  matchingSignals: string[];
  discrepancies: string[];
  verificationQuestions: string[];
}

export interface AiMatchRecord {
  id: string;
  lostItemId: string;
  foundItemId: string;
  lostItemTitle: string;
  foundItemTitle: string;
  score: number;
  confidence: MatchConfidence;
  explanation: string;
  matchingSignals: string[];
  discrepancies: string[];
  verificationQuestions: string[];
  ownerId: string;
  visibility: 'public';
  status: MatchStatus;
  createdAtMs: number;
  updatedAtMs: number;
  isDemo?: boolean;
  isLiveGemini?: boolean;
}

export interface OwnershipClaim {
  id: string;
  itemId: string;
  itemTitle: string;
  itemType: ReportType;
  matchedItemId: string;
  claimantId: string;
  claimantName: string;
  claimantEmail: string;
  ownershipQuestions: string[];
  privateAnswers: string[];
  proofNotes: string;
  aiVerificationScore: number;
  aiVerificationSummary: string;
  status: ClaimStatus;
  adminNotes: string;
  createdAtMs: number;
  updatedAtMs: number;
  isDemo?: boolean;
}

export interface UserNotification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  relatedItemId: string;
  relatedClaimId: string;
  read: boolean;
  createdAtMs: number;
  isDemo?: boolean;
}

export interface AuthUserSummary {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  emailVerified: boolean;
  isAdmin: boolean;
}
