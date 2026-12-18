# Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Ownership**: Every document in `/users/{userId}` and its subcollections (`productGroups`, `websites`, `calendarDays`, `orderOverrides`, `manualOrders`) belongs strictly to `userId === request.auth.uid`.
2. **Verified Identity for Writes**: All write operations (`create`, `update`, `delete`) require `request.auth != null` and `request.auth.token.email_verified == true`.
3. **Master Gate**: All subcollection reads/writes verify that the parent `/users/{userId}` workspace document exists (`exists(...)`) and its `ownerId` matches `request.auth.uid`.
4. **Immutable Ownership & Temporal Integrity**: `ownerId` and `createdAt` cannot change after creation; `createdAt == request.time` on create and `updatedAt == request.time` on create/update.
5. **Path ID & Size Bounds**: Every document ID matches `^[a-zA-Z0-9_\-]+$` (max 128 chars; `dateKey` matches `^\d{4}-\d{2}-\d{2}$`). All strings and arrays have strict max sizes.
6. **No Blanket List or Cross-User Reads**: Listing `/users` is denied (`allow list: if false`); subcollection `list` requires `resource.data.ownerId == request.auth.uid` plus parent ownership.

## 2. The "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. **Unauthenticated read of `/users/uid1`**: `request.auth == null` -> DENIED.
2. **Cross-user read `/users/uid2` by `uid1`**: `request.auth.uid != userId` -> DENIED.
3. **Blanket list `/users`**: collection list on `/users` -> DENIED.
4. **Unverified email write**: `request.auth.token.email_verified == false` -> DENIED.
5. **Identity Spoofing on create**: `ownerId: "victim_uid"` while `auth.uid == "attacker_uid"` -> DENIED.
6. **Shadow/Ghost Field injection**: extra key `isAdmin: true` on `/users/uid1` -> DENIED by `hasOnly(...)`.
7. **ID Poisoning**: `groupId` of 200 chars or containing spaces/slashes -> DENIED by `isValidId()`.
8. **Type Poisoning**: `subNames: "not-an-array"` or `totalOrders: "5"` -> DENIED by type checks.
9. **Oversized Array/String (Denial of Wallet)**: `name` > 150 chars or `subNames.size() > 150` -> DENIED.
10. **Forged Timestamp**: `createdAt` or `updatedAt` set to past timestamp (`!= request.time`) -> DENIED.
11. **Immortal Field Mutation**: `update` changing `ownerId` or `createdAt` -> DENIED.
12. **Orphaned Subcollection Write**: creating `/users/uid1/productGroups/g1` when `/users/uid1` does not exist -> DENIED by Master Gate `exists()`.
