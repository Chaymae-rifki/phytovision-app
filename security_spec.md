# PhytoVision Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **User Profile Ownership**: A `/users/{userId}` document can only be read, created, updated, or deleted by the verified Google-authenticated user whose `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. **Scan History Integrity**: A `/users/{userId}/scans/{scanId}` record cannot exist without a parent `/users/{userId}` document, must carry `uid == request.auth.uid`, must stay within bounded string/array limits (preventing 1MB document stuffing), and must use server timestamps (`request.time`).
3. **Chat History Integrity**: A `/users/{userId}/chats/{messageId}` record cannot exist without a parent `/users/{userId}` document, must carry `uid == request.auth.uid`, `role` strictly in `['user', 'model']`, bounded `text` and optional `thumbnailDataUrl`, and server timestamps (`request.time`).
4. **No Cross-User Reads or Unauthenticated Access**: All `get`, `list`, `create`, `update`, and `delete` operations require `request.auth != null && request.auth.token.email_verified == true && request.auth.uid == userId`.

## 2. Adversarial "Dirty Dozen" Payloads (All Must Fail with PERMISSION_DENIED)
1. Unauthenticated read on `/users/u1/scans/s1` (`request.auth == null`).
2. Unverified email token (`email_verified: false`) attempting to write `/users/u1`.
3. Cross-user read (`uid: u2` reading `/users/u1/scans/s1`).
4. Cross-user list (`uid: u2` listing `/users/u1/chats`).
5. Identity spoofing (`uid: u1` creating `/users/u1/scans/s1` with payload `uid: "u2"`).
6. Shadow field injection (`uid: u1` adding `isAdmin: true` to `/users/u1`).
7. Oversized path ID (`scanId` > 128 chars or containing invalid characters).
8. Oversized payload (`thumbnailDataUrl` > 150000 chars or `text` > 15000 chars).
9. Unbounded `careAdvice` array (> 6 elements or non-string first item).
10. Client-forged timestamp (`createdAt` != `request.time` on create).
11. Immutable field tampering (`uid` or `createdAt` modified on `/users/u1` update).
12. Orphaned subcollection write (creating `/users/u1/scans/s1` when `/users/u1` does not exist).
