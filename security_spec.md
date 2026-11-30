# BasharTube Security Specification (Phase 0)

## 1. Data Invariants
1. A User document `/users/{userId}` can only be read or updated by its owner (`request.auth.uid == userId`) or an Admin, preventing PII (email) leakage.
2. Saved videos `/users/{userId}/savedVideos/{videoId}` and watch history `/users/{userId}/watchHistory/{videoId}` are strictly private to the owner (`userId`).
3. A Handle alias `/handleAliases/{alias}` is globally unique and permanent; once claimed, old aliases can only be marked `isCurrent: false` by their original owner and never reassigned to another user.
4. Videos `/videos/{videoId}` can only be created by a verified user whose channel ownership is verified via `get(/databases/.../channels/$(channelId)).data.ownerUid == request.auth.uid`.
5. Likes (`/videos/{videoId}/likes/{userId}`) and Subscriptions (`/subscribers/{channelId}_{subscriberUid}`) use deterministic composite IDs to prevent duplicate actions by the same user.
6. Private conversations `/conversations/{conversationId}` and messages `/conversations/{conversationId}/messages/{messageId}` can only be read or written by the two verified participants.
7. Analytics events `/analyticsEvents/{eventId}` can only be queried by the channel owner (`channelOwnerUid == request.auth.uid`) or Admin.
8. Admins and AuditLogs can only be written by verified Administrators.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated write to `/channels/ch1` -> Rejected (`request.auth == null`).
2. User A attempting to read User B's `/users/userB` PII document -> Rejected.
3. User A attempting to list `/users` -> Rejected (admin-only).
4. User A attempting to read or write User B's `/users/userB/savedVideos/v1` or `/users/userB/watchHistory/v1` -> Rejected.
5. User A creating `/videos/v1` with `ownerUid: "userB"` -> Rejected (Identity Spoofing).
6. User A creating `/videos/v1` with shadow field `isFeatured: true` -> Rejected (`hasOnly` check).
7. User A updating `/channels/ch1` with `status: "suspended"` or `ownerUid: "userA"` -> Rejected.
8. User A creating `/handleAliases/nasir` when `nasir` already exists (even `isCurrent: false`) -> Rejected.
9. User A forging `createdAt: "2020-01-01"` instead of `request.time` -> Rejected.
10. User A injecting a 2KB junk string as document ID -> Rejected (`isValidId` <= 128 chars).
11. User C reading `/conversations/userA__userB/messages/m1` -> Rejected (non-participant).
12. Non-admin User A writing to `/admins/userA` or `/auditLogs/log1` -> Rejected.
