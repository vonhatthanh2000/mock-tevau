import { ObjectId } from 'mongodb';
import type { Marker } from '../db.js';

export type KycStatus = 'unverified' | 'verifying' | 'approved' | 'rejected' | 'invalidated';
export type LivenessStatus = 'none' | 'in_progress' | 'in_review' | 'failed' | 'passed';

/**
 * Every field of wallet-be's TevauAccount schema (pinned 4adf1d20), plus timestamps.
 * `kycDocumentKeys` stays empty so wallet-be's KYC poll never picks the row up.
 */
export function buildAccount(p: {
  userId: ObjectId;
  userCode: string;
  kycStatus: KycStatus;
  livenessStatus: LivenessStatus;
  kycRejectReason?: string | null;
  /** When KYC was submitted and last checked; null for an account that never submitted. */
  checkedAt: Date | null;
  createdAt: Date;
  marker: Marker;
}) {
  const hasSubmitted = p.checkedAt !== null;
  return {
    userId: p.userId,
    userCode: p.userCode,
    kycStatus: p.kycStatus,
    kycRejectReason: p.kycRejectReason ?? null,
    kycDocumentKeys: [],
    livenessAccountId: null,
    livenessTransactionId: null,
    livenessLink: null,
    livenessIssuedAt: null,
    livenessStatus: p.livenessStatus,
    livenessCheckedAt: p.livenessStatus === 'none' ? null : p.checkedAt,
    livenessSessionsDay: null,
    livenessSessionsCount: 0,
    kycCheckedAt: p.checkedAt,
    // wallet-be clears it when a rejection asks for a new form.
    kycSubmittedAt: hasSubmitted && p.kycStatus !== 'rejected' ? p.checkedAt : null,
    createdAt: p.createdAt,
    updatedAt: p.checkedAt ?? p.createdAt,
    _mock: p.marker,
  };
}
