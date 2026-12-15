/**
 * Security Rule Verification Suite — SHADOW PROTOCOL
 * Verifies the "Dirty Dozen" adversarial attack payloads against firestore.rules.
 */
export const DIRTY_DOZEN_SPECS = [
  { id: 1, name: 'Cross-User PII Read', path: '/users/userA', operation: 'get', actor: 'userB', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'UID Hijack on Profile Create', path: '/users/userA', operation: 'create', actor: 'userA', payload: { uid: 'userB' }, expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Shadow Ghost Field Injection', path: '/users/userA', operation: 'create', actor: 'userA', payload: { isAdmin: true }, expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Arbitrary XP Escalation', path: '/users/userA', operation: 'update', actor: 'userA', payload: { experience: 999999 }, expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Secret Role Snooping', path: '/rooms/room1/privateRoles/userA', operation: 'get', actor: 'userB', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Self-Assigned Decoy Spoof', path: '/rooms/room1/privateRoles/userB', operation: 'create', actor: 'userB', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Chat Impersonation', path: '/rooms/room1/chat/msg1', operation: 'create', actor: 'userB', payload: { senderId: 'userA' }, expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Chat Payload Bomb', path: '/rooms/room1/chat/msg2', operation: 'create', actor: 'userA', payload: { textLen: 1500 }, expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Terminal Room Re-Open', path: '/rooms/room1', operation: 'update', actor: 'host', payload: { status: 'waiting' }, expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Match History Forgery', path: '/matchHistory/m1', operation: 'create', actor: 'outsider', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Unscoped Room List Scraping', path: '/rooms', operation: 'list', actor: 'userB', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'ID Poisoning (>128 chars)', path: `/users/${'a'.repeat(200)}`, operation: 'create', actor: 'userA', expected: 'PERMISSION_DENIED' },
];
