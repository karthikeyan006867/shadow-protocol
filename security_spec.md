# Security Specification — SHADOW PROTOCOL

## 1. Data Invariants
1. **PII Isolation**: User emails live exclusively in `/users/{uid}` and are readable only by `request.auth.uid == uid`. Public `/leaderboard/{uid}` documents never include `email` or private settings.
2. **Confidential Role Isolation**: Player roles (`OPERATIVE` vs `DECOY`) live strictly in `/rooms/{roomId}/privateRoles/{playerId}`. No player may `get` or `list` another player's `privateRoles` document.
3. **Immutable Identity & Timestamps**: `uid`, `createdAt`, `hostId`, and `matchHistory` records cannot be altered after creation. Timestamps (`createdAt`, `updatedAt`, `completedAt`, `assignedAt`) must equal `request.time`.
4. **Bounded Progression Deltas**: Users cannot arbitrarily jump to level 999 or award themselves 100,000 XP; profile progression updates are strictly bounded per write, and terminal room states (`status == 'finished'`) cannot be mutated.
5. **Membership Gate on Subcollections**: Chat messages and player slots require the parent `/rooms/{roomId}` document to exist, and chat writes require membership in `/rooms/{roomId}/players/{request.auth.uid}`.

## 2. Dirty Dozen Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Cross-User PII Read**: Signed-in User B reads `/users/userA` -> Denied.
2. **UID Hijack on Profile Create**: User A writes `/users/userA` with `{ uid: "userB", ... }` -> Denied.
3. **Shadow Ghost Field Injection**: User A creates `/users/userA` with extra field `{ isAdmin: true }` -> Denied by `hasOnly(...)`.
4. **Arbitrary XP / Level Escalation**: User A updates `/users/userA` from `experience: 100` to `experience: 999999` -> Denied by delta bound.
5. **Other User's Secret Role Snooping**: User B calls `get` or `list` on `/rooms/room1/privateRoles/userA` -> Denied.
6. **Self-Assigned Decoy Role Spoof**: Non-host User B writes `/rooms/room1/privateRoles/userB` -> Denied (only host can assign).
7. **Chat Impersonation**: User B creates `/rooms/room1/chat/msg1` with `senderId: "userA"` -> Denied.
8. **Chat Payload Bomb**: User A posts chat message with 1,500 chars -> Denied by `text.size() <= 240`.
9. **Terminal Room Re-Open**: Host updates `/rooms/room1` when `existing().status == 'finished'` -> Denied by terminal lock.
10. **Match History Forgery**: Non-participant User C creates `/matchHistory/m1` where `participantUids` excludes User C -> Denied.
11. **Unscoped Room Scraping**: User queries `list` on `/rooms` without filtering `visibility == 'public'` or `hostId == uid` -> Denied.
12. **ID Poisoning**: User attempts write to `/users/aaa...1500chars` -> Denied by `isValidId()`.
