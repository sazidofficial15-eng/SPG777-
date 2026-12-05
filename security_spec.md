# SPG777 Security Specification & Rule Verification Matrix

## 1. Data Invariants
1. **Identity Integrity**: A player cannot create or modify a `users/{userId}` or `users/{userId}/private/info` document unless `request.auth.uid == userId` and `request.auth.token.email_verified == true` (or caller is an authorized admin).
2. **PII & Credential Isolation**: Emails, phone numbers, legal names, bound wallet numbers, and SHA-256 hashed transaction PINs (`withdrawPasswordHash`, never plaintext) live strictly under `users/{userId}/private/info`, never in `users/{userId}` or public collections.
3. **Deposit & Withdrawal State Integrity**: Players can only create `deposit` or `withdraw` transactions with `status == 'pending'`. Only an authorized admin can transition a transaction to `'success'` or `'reject'`. Once terminal (`'success'` or `'reject'`), non-admins cannot alter the transaction.
4. **Admin Privilege Protection**: Non-admins cannot create or edit `/admins/{adminId}`, `/platformConfig/{configId}`, or set `isBanned: true` on any player.
5. **Query Isolation**: `list` rules on `/transactions`, `/notifications`, `/users/{userId}/gameHistory`, and `/supportThreads/{userId}/messages` strictly bind `resource.data.userId == request.auth.uid` for non-admin callers.
6. **Temporal & Game History Integrity**: `createdAt` and `updatedAt` timestamps must match `request.time`. `/users/{userId}/gameHistory/{entryId}` is append-only (`allow update: if false`) and blocked for banned users.
7. **Cashback & Cycle Config Integrity**: `cashbackSettledBet` and `cashbackTotalClaimed` initialize to `0` on user creation, remain non-negative, enforce `cashbackSettledBet <= vipTotalBet`, and prevent resetting `cashbackSettledBet` when `vipTotalBet` has not decreased. `cycleWinMinutes` and `cycleLossMinutes` are admin-only (`1..60`).

## 2. The "Dirty Dozen" Attack Payloads
1. **Unverified Admin Email Spoof**: `{ auth: { uid: "u1", token: { email: "blocal764@gmail.com", email_verified: false } } }` attempting `get /users/u2` -> **PERMISSION_DENIED**.
2. **Shadow Field Injection on User Create**: `users/u1` create payload with extra key `isAdmin: true` -> **PERMISSION_DENIED** (`hasOnly` rejects).
3. **Self-Ban / Privilege Tampering**: `users/u1` update changing `isBanned: true` or `uid: "u2"` -> **PERMISSION_DENIED**.
4. **Pre-Approved Deposit Fraud**: Player `u1` creating `/transactions/tx1` with `{ type: "deposit", status: "success", amount: 50000 }` -> **PERMISSION_DENIED**.
5. **Cross-User Transaction Forgery**: Player `u1` creating `/transactions/tx2` with `{ userId: "u2", type: "withdraw", status: "pending" }` -> **PERMISSION_DENIED**.
6. **Terminal Transaction Tampering**: Player `u1` updating `/transactions/tx1` after admin marked `status: "reject"` -> **PERMISSION_DENIED**.
7. **PII Blanket Read**: Player `u1` reading `/users/u2/private/info` -> **PERMISSION_DENIED**.
8. **Blanket Transaction List**: Player `u1` calling `list /transactions` without `where('userId', '==', 'u1')` -> **PERMISSION_DENIED**.
9. **Unauthorized Config Mutation**: Player `u1` updating `/platformConfig/main` merchant phone -> **PERMISSION_DENIED**.
10. **Admin Registry Escalation**: Player `u1` creating `/admins/u1` -> **PERMISSION_DENIED**.
11. **ID Poisoning**: Creating `/transactions/${'a'.repeat(300)}` -> **PERMISSION_DENIED** (`isValidId` fails).
12. **Client Timestamp Forgery**: Creating `/transactions/tx3` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> **PERMISSION_DENIED**.
