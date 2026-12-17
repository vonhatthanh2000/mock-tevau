/**
 * Field lists and enums copied by hand from wallet-be `feat/tevau-visa-card` @ 4adf1d20,
 * `src/tevau-card/<area>/tevau-<name>.schema.ts`. Re-copy them when wallet-be changes its Tevau schemas.
 */
export const SCHEMA_FIELDS: Record<string, string[]> = {
  tevau_cards: [
    'userId', 'cardId', 'kind', 'cardNumberLastFour', 'lastKnownTevauStatus', 'lifecycle', 'closedAt',
    'riskHoldSince', 'frozenBy', 'notifiedFreezeStatus',
  ],
  tevau_refunds: [
    'sourceKind', 'sourceCardIdOrOrderCode', 'userId', 'usd', 'payoutAddress', 'status', 'chainId',
    'tokenAddress', 'amountRaw', 'nonce', 'signedTx', 'paidAt', 'paidByAdminId',
  ],
  tevau_orders: [
    'orderCode', 'userId', 'kind', 'chain', 'chainId', 'payerAddress', 'tokenAddress', 'receiveAddress',
    'tokenDecimals', 'amountRaw', 'payUsd', 'feeUsd', 'cardUsd', 'cardId', 'openCardRequest', 'expiresAt',
    'status', 'paidAmountRaw', 'tevauOrderNo', 'fulfillAttempts', 'fulfillStartedAt', 'nextAttemptAt',
    'lastError',
  ],
  tevau_accounts: [
    'userId', 'userCode', 'kycStatus', 'kycRejectReason', 'kycDocumentKeys', 'livenessAccountId',
    'livenessTransactionId', 'livenessLink', 'livenessIssuedAt', 'livenessStatus', 'livenessCheckedAt',
    'livenessSessionsDay', 'livenessSessionsCount', 'kycCheckedAt', 'kycSubmittedAt',
  ],
  tevau_card_events: ['eventType', 'cardId', 'reference'],
  tevau_three_ds_challenges: [
    'authId', 'cardId', 'userId', 'cardLastFour', 'merchantName', 'amount', 'currency', 'tevauTimes',
    'expiresAt', 'status', 'attemptedApprove', 'decidedBy', 'decidedAt',
  ],
  tevau_transactions: [
    'orderId', 'cardId', 'userId', 'transCurrency', 'merchantName', 'merchantCountry', 'merchantCity',
    'mccCode', 'channel', 'events', 'occurredAt',
  ],
};

/** Optional `txHash` (no Mongoose default): unset until a transfer exists. */
export const OPTIONAL_FIELDS: Record<string, string[]> = {
  tevau_refunds: ['txHash'],
  tevau_orders: ['txHash'],
};

/** `tevau_card_events` has `timestamps: { createdAt: true, updatedAt: false }`. */
export const NO_UPDATED_AT = ['tevau_card_events'];

export const THREE_DS_TIME_FIELDS = ['expiredTime', 'createdTime', 'expireTimeStamp', 'createTimeStamp'];

export const EVENT_FIELDS = [
  'subOrderId', 'eventType', 'status', 'subStatus', 'subType', 'transAmount', 'principal', 'fxFee',
  'authorizationFee', 'atmFee', 'cardFixedAmount', 'refund', 'reversal', 'failureReason', 'at',
];

export const ENUMS = {
  cardKind: ['virtual'],
  cardLifecycle: ['open', 'closing', 'closed'],
  frozenBy: ['owner', null],
  cardStatusLabel: [
    'applying', 'in_production', 'shipped', 'active', 'closing', 'closed', 'frozen', 'locked', 'expired',
    'to_be_bound', 'to_be_activated', null,
  ],
  orderKind: ['open_card', 'topup'],
  orderChain: ['BSC'],
  orderStatus: [
    'awaiting_payment', 'submitted', 'paid', 'fulfilling', 'completed', 'expired', 'needs_ops', 'refunded',
  ],
  eventType: ['Authorization', 'Additional Authorization', 'Advice', 'Clearing', 'Reversal', 'Refund'],
  kycStatus: ['unverified', 'verifying', 'approved', 'rejected', 'invalidated'],
  livenessStatus: ['none', 'in_progress', 'in_review', 'failed', 'passed'],
  threeDsStatus: ['pending', 'deciding', 'approved', 'rejected', 'expired'],
  cardEventType: ['CardCreate', 'CardTopup', 'CardClose', 'CardFreeze', 'CardUnFreeze', 'RiskCardFreeze', 'RiskCardUnFreeze'],
  refundSourceKind: ['card_close', 'order'],
  refundStatus: ['pending', 'approved', 'sending', 'paid'],
};

export const USD = /^\d+(\.\d{1,2})?$/;
export const EVM_ADDRESS = /^0x[0-9a-f]{40}$/;
export const TX_HASH = /^0x[0-9a-f]{64}$/;
