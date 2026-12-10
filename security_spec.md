# Security Specification — Lost & Found Detective

## 1. Data Invariants
1. **PII & Secret Isolation**: Public `/items` and `/aiMatches` documents never contain email addresses, phone numbers, or private ownership verification answers. Private answers and claimant emails reside strictly in `/claims/{claimId}` and `/users/{userId}`, readable only by the owning user (`request.auth.uid`) or a verified admin (`email_verified == true`).
2. **Identity Integrity**: Every created item (`reporterId`), match (`ownerId`), claim (`claimantId`), and notification (`userId`) must match `request.auth.uid` on creation and remain immutable on update.
3. **Referential Existence**: Claims in `/claims/{claimId}` require `exists(/databases/$(database)/documents/items/$(incoming().itemId))`, and matches in `/aiMatches/{matchId}` require both `lostItemId` and `foundItemId` to exist in `/items/`.
4. **Temporal & Terminal Integrity**: `createdAt` and `updatedAt` must equal `request.time`. Non-admins cannot alter claims once submitted (`submitted` -> `verified`/`rejected`/`recovered` transitions are admin-only) and cannot modify recovered items.
5. **Strict Field Allowlists & Size Bounds**: Every document enforces exact `hasAll` and `hasOnly` key checks, bounded string/array lengths, and `^[a-zA-Z0-9_\-]+$` ID patterns.

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. **Shadow Field Injection on Item**: Creating an item with extra ghost field `isVerified: true` -> `PERMISSION_DENIED`.
2. **Email Spoof Admin Bypass**: Reading `/claims` with `token.email == 'madakapranaykumar46@gmail.com'` and `email_verified == false` -> `PERMISSION_DENIED`.
3. **Public Scrape of Private Claims**: Non-owner authenticated user attempting `get` or `list` on `/claims` -> `PERMISSION_DENIED`.
4. **Cross-User Claim Impersonation**: Creating a claim with `claimantId` set to another user's UID -> `PERMISSION_DENIED`.
5. **Self-Approval of Claim**: Claimant attempting to update their own `/claims/{claimId}` status from `submitted` to `verified` -> `PERMISSION_DENIED`.
6. **Orphaned Claim Write**: Creating a claim referencing a non-existent `itemId` -> `PERMISSION_DENIED`.
7. **ID Poisoning Attack**: Writing `/items/{itemId}` with a 500-character ID or invalid `/` characters -> `PERMISSION_DENIED`.
8. **Denial-of-Wallet Payload Bloat**: Submitting a 50KB description or 100-element `aiCharacteristics` array -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: Creating an item with a backdated `createdAt` != `request.time` -> `PERMISSION_DENIED`.
10. **Immutable Owner Tampering**: Updating an existing item to reassign `reporterId` -> `PERMISSION_DENIED`.
11. **Terminal State Mutation**: Non-admin attempting to edit a `recovered` item -> `PERMISSION_DENIED`.
12. **Cross-User Notification Read/Write**: Non-admin reading or creating a notification targeting another `userId` -> `PERMISSION_DENIED`.
