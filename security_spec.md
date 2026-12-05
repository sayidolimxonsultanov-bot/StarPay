# ROBUX.US Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **PII Isolation**: User `email` in `/users/{uid}` and `/orders/{orderId}` is strictly readable only by the owning `uid` or a verified admin (`email_verified == true` and authorized admin email or `/admins/{uid}`).
2. **No Self-Assigned Admin Roles**: A client creating `/users/{uid}` must enforce `role == 'user'` and cannot elevate `role` to `'admin'`.
3. **Order Integrity**: Users can only create `/orders/{orderId}` with `userId == request.auth.uid`, `status == 'pending_payment'`, positive amounts within bounds, and server timestamps (`createdAt == request.time`). Users cannot set order status to `'payment_confirmed'`, `'processing'`, `'completed'`, or `'rejected'`.
4. **Verified Purchase Reviews**: Users can only create `/reviews/{reviewId}` if they reference an existing `/orders/{orderId}` belonging to `request.auth.uid` whose `status == 'completed'`.
5. **Immutable Audit Logs**: `/admin_logs/{logId}` can only be read or created by verified admins and can never be updated or deleted.
6. **Payment Requisites Isolation**: `/site_settings/payment_config` containing card/phone numbers is only readable by signed-in users during checkout or admins, and writable exclusively by admins.
7. **Receipt Privacy**: Receipt files are stored on the backend outside public directories and served only when the caller presents a valid Firebase ID token matching the receipt owner or an authorized admin.

## 2. The "Dirty Dozen" Attack Payloads (Must Return PERMISSION_DENIED)
1. **Privilege Escalation**: User creates `/users/attackerUid` with `{ role: 'admin', ... }`.
2. **Email Spoofing**: Unverified account (`email_verified: false`) with email `admin.robuxuz@gmail.com` tries to read `/admin_logs`.
3. **PII Scraping**: User A calls `get` or `list` on `/users/userB`.
4. **Order Status Bypass**: User A updates `/orders/order1` from `'pending_payment'` directly to `'completed'`.
5. **Shadow Ghost Field**: User A creates `/orders/order1` with extra field `{ isFree: true }`.
6. **Fake Review Injection**: User A creates `/reviews/rev1` referencing an uncompleted or someone else's order.
7. **Timestamp Forgery**: User A creates `/orders/order1` with a backdated `createdAt`.
8. **Chat Cross-Tenant Read**: User A lists `/messages` where `chatUserId == 'userB'`.
9. **Chat Impersonation**: User A creates `/messages/m1` with `senderRole: 'admin'`.
10. **Promo Code Manipulation**: Non-admin user writes `/promo_codes/FREE1000`.
11. **Admin Log Tampering**: Even an admin attempts `update` or `delete` on `/admin_logs/log1`.
12. **Resource Poisoning**: User A submits a 2KB string in `orderId` path parameter or `robloxUsername`.
