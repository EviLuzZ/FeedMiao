# Security Specification — FeedMiao Cloud Sync

## 1. Data Invariants
1. **Strict Ownership**: Every document under `/users/{userId}` and its subcollections (`sync`, `feeds`, `saved`, `telegram`, `amazon`) belongs strictly to `userId` (`ownerId == userId == request.auth.uid`). No cross-user read, list, create, update, or delete is permitted.
2. **Verified Identity for Writes**: All `create` and `update` operations require `request.auth != null && request.auth.token.email_verified == true`.
3. **Parent Master Gate**: Subcollection `create` and `update` operations verify the parent `/users/{userId}` profile document exists via `exists(...)`.
4. **Immutable Ownership & Creation Time**: `ownerId` and `createdAt` (on `UserProfile`) cannot be altered after creation.
5. **Server Timestamps Only**: `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
6. **Zero Shadow Fields & Bounded Sizes**: Every `create` verifies `keys().hasAll(...)` and `keys().hasOnly(...)`; every `update` validates the full incoming entity via `isValid[Entity]()` and restricts mutated keys with `affectedKeys().hasOnly(...)`. Every string and list enforces explicit `.size()` bounds matching `firebase-blueprint.json`.
7. **Safe Document IDs**: All document IDs match `^[a-zA-Z0-9_\-]+$` with `.size() <= 128`.
8. **Secure List Queries**: Every `allow list` verifies `isOwner(userId) && resource.data.ownerId == request.auth.uid` (no client delegation).

## 2. The "Dirty Dozen" Attack Payloads
1. **Cross-User Read (IDOR)**: User `alice` reads `/users/bob/feeds/feed_ilpost` -> `PERMISSION_DENIED`.
2. **Cross-User List Scraping**: User `alice` queries `/users/bob/saved` -> `PERMISSION_DENIED`.
3. **Unverified Email Write**: Authenticated user with `email_verified: false` writes `/users/{uid}/sync/preferences` -> `PERMISSION_DENIED`.
4. **Owner Spoofing on Create**: User `alice` creates `/users/alice/feeds/f1` with `ownerId: "bob"` -> `PERMISSION_DENIED`.
5. **Owner Mutation on Update**: User `alice` updates `/users/alice/feeds/f1` changing `ownerId` from `"alice"` to `"bob"` -> `PERMISSION_DENIED`.
6. **Shadow Field Injection**: User `alice` writes `/users/alice` adding `"isAdmin": true` -> `PERMISSION_DENIED`.
7. **Client Timestamp Forgery**: User `alice` writes `/users/alice/sync/preferences` with `updatedAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> `PERMISSION_DENIED`.
8. **ID Poisoning**: User `alice` creates `/users/alice/feeds/../../evil` or 200-char ID -> `PERMISSION_DENIED`.
9. **Oversized String / Denial of Wallet**: User `alice` creates `/users/alice/saved/sav_1` with `title` length 5000 -> `PERMISSION_DENIED`.
10. **Unbounded Array Injection**: User `alice` updates `/users/alice/sync/preferences` with 500 entries in `notifTags` -> `PERMISSION_DENIED`.
11. **Value Type Poisoning on Update**: User `alice` updates `/users/alice/amazon/amz_1` setting `currentPrice: "free"` -> `PERMISSION_DENIED`.
12. **Orphaned Subcollection Write**: User `alice` writes `/users/alice/feeds/f1` before `/users/alice` exists -> `PERMISSION_DENIED`.
13. **Non-string List Item**: User `alice` updates a preferences string list with `["technology", 42]` -> `PERMISSION_DENIED`.
14. **Non-map Price History Item**: User `alice` updates an Amazon price history list with a string after a valid map -> `PERMISSION_DENIED`.
