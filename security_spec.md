# Security Specification — My Notes (Literature & Grammar Workspace)

## 1. Data Invariants
1. **Strict Owner Isolation**: Every path under `/users/{userId}` (`UserProfile`, `Folder`, `NoteDocument`) is readable and writable **only** by the authenticated, email-verified user whose `request.auth.uid == userId`.
2. **Identity Integrity**: On `create` and `update`, `ownerId` (or `uid` on profile) must equal `request.auth.uid` and `userId`, and remain immutable after creation.
3. **Referential Integrity & Atomicity**: A subfolder with non-empty `parentId` cannot be created unless the referenced parent folder exists after the write (`existsAfter`). A document with non-empty `folderId` cannot be created or moved into a nonexistent folder (`existsAfter`).
4. **No Shadow Fields**: Every `create` verifies exact required and allowed keys (`hasAll` + `hasOnly`). Every `update` is partitioned into named actions with `affectedKeys().hasOnly(...)` and always runs the full `isValid[Entity]` validator.
5. **Bounded Sizes & Safe IDs**: All document IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars). Every string and array field has strict size bounds (`contentHtml <= 500000`, `tags.size() <= 10`).
6. **Temporal Integrity**: `createdAt == request.time` on `create` and immutable on `update`; `updatedAt == request.time` on both `create` and `update`.
7. **PII Isolation**: No email, phone number, or physical address is stored in `/users/{userId}`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **Cross-user read**: User B calls `get` or `list` on `/users/userA/documents`.
2. **Unverified email write**: User with `email_verified: false` creates a folder under their own path.
3. **Owner spoofing**: User A creates a folder with `ownerId: "userB"`.
4. **Shadow field injection on create**: User A creates a document with an extra key `isAdmin: true`.
5. **Shadow field injection on update**: User A updates a folder's `name` while also sending `role: "admin"`.
6. **Immutable field tampering**: User A updates a document to change `ownerId` or `createdAt`.
7. **ID poisoning**: User A creates a folder with ID `"bad/id!"` or a 200-char ID.
8. **Orphaned subfolder**: User A creates a folder with `parentId: "nonexistent-parent-999"`.
9. **Orphaned document**: User A creates a document with `folderId: "nonexistent-folder-999"`.
10. **Invalid enum / value poisoning**: User A creates or updates a document with `fileType: "exe"` or `baseFontSize: 999`.
11. **Oversized tag array**: User A creates a document with 15 tags (`tags.size() > 10`) or non-string first element (`tags: [123]`).
12. **Client-forged timestamp**: User A creates a folder with `createdAt` set to a past client date instead of `serverTimestamp()`.
