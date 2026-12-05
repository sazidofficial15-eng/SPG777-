/**
 * Firestore Security Rules Verification Suite (Dirty Dozen Adversarial Payloads)
 * Maps each attack vector from security_spec.md to its expected rule gate.
 */
export interface DirtyDozenCase {
  id: string;
  description: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  gate: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 'DD-01',
    description: 'Unverified email spoofing admin email',
    path: '/users/u2',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    gate: 'isVerifiedUser() requires request.auth.token.email_verified == true',
  },
  {
    id: 'DD-02',
    description: 'Shadow field injection (isAdmin: true) on user create',
    path: '/users/u1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    gate: 'isValidPlayerProfile() enforces data.keys().hasOnly(...)',
  },
  {
    id: 'DD-03',
    description: 'Player tampering with isBanned or uid field',
    path: '/users/u1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    gate: 'affectedKeys().hasOnly(...) blocks isBanned and uid mutations',
  },
  {
    id: 'DD-04',
    description: 'Player creating pre-approved deposit transaction',
    path: '/transactions/tx1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    gate: "Non-admin deposit/withdraw create requires status == 'pending'",
  },
  {
    id: 'DD-05',
    description: 'Cross-user transaction forgery',
    path: '/transactions/tx2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    gate: 'incoming().userId == request.auth.uid',
  },
  {
    id: 'DD-06',
    description: 'Player updating terminal transaction status',
    path: '/transactions/tx1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    gate: 'Only isAdmin() can update /transactions/{txId}',
  },
  {
    id: 'DD-07',
    description: 'PII blanket read on another user private info',
    path: '/users/u2/private/info',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    gate: 'isOwner(userId) || isAdmin()',
  },
  {
    id: 'DD-08',
    description: 'Blanket list query on transactions without userId filter',
    path: '/transactions',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    gate: 'resource.data.userId == request.auth.uid',
  },
  {
    id: 'DD-09',
    description: 'Non-admin mutating platformConfig merchant phone',
    path: '/platformConfig/main',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    gate: 'isAdmin() required for platformConfig writes',
  },
  {
    id: 'DD-10',
    description: 'Privilege escalation creating /admins/{uid}',
    path: '/admins/u1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    gate: 'isAdmin() required to write /admins/{adminId}',
  },
  {
    id: 'DD-11',
    description: 'ID poisoning with oversized document ID',
    path: '/transactions/' + 'a'.repeat(300),
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    gate: 'isValidId(txId) enforces <= 128 chars and regex',
  },
  {
    id: 'DD-12',
    description: 'Client timestamp forgery on transaction create',
    path: '/transactions/tx3',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    gate: 'incoming().createdAt == request.time',
  },
  {
    id: 'DD-13',
    description: 'Player resetting cashbackSettledBet below existing value to replay cashback',
    path: '/users/u1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    gate: 'cashbackSettledBet monotonic guard requires >= existing when vipTotalBet is non-decreasing',
  },
];
