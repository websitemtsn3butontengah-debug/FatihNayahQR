# Security Specification — HadirMadrasah

## 1. Data Invariants
1. **Default-Deny & Zero-Trust Auth**: Seluruh akses baca/tulis ditolak secara default; operasi tulis wajib pengguna terverifikasi (`request.auth != null && request.auth.token.email_verified == true`).
2. **PII Isolation**: `users/{userId}` menyimpan `email` dan hanya bisa dibaca oleh pemilik akun (`userId == request.auth.uid`) atau admin terverifikasi (`isBootstrappedAdmin()`). Koleksi `members`, `classes`, `students`, dan `attendance` tidak menyimpan email, telepon, atau alamat rumah.
3. **Master Gate / Tenant Isolation**: Semua subkoleksi (`classes`, `students`, `attendance`) hanya dapat diakses oleh anggota berstatus `active` pada `madrasahs/{madrasahId}/members/{uid}` atau `adminUid` madrasah tersebut.
4. **Anti Self-Promotion**: Pengguna non-admin tidak boleh mengubah `role` menjadi `'admin'` atau `status` menjadi `'active'` pada keanggotaannya sendiri saat bergabung melalui kode gabung (`joinCode`).
5. **Temporal & Identity Integrity**: `createdAt == request.time` saat create, `updatedAt == request.time` saat create/update, `recordedBy == request.auth.uid` saat create absensi, `createdBy == request.auth.uid` saat create kelas/siswa. `createdAt`, `recordedBy`, `createdBy`, `adminUid`, `studentId`, `date` bersifat immutable.
6. **Boundary Limits & Strict Keys**: Semua string divalidasi `.size()`, ID divalidasi regex `^[a-zA-Z0-9_\\-]+$`, dan create/update memakai `hasAll` / `hasOnly` serta `affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read on students**: `GET /madrasahs/m1/students/s1` tanpa auth.
2. **Unverified email spoofing as admin**: `POST /madrasahs/m1/students/s1` dengan `email: mtsn3butontengahmawasangka@gmail.com` namun `email_verified: false`.
3. **Cross-user PII read**: User B melakukan `GET /users/userA`.
4. **Self-promotion on member join**: User B membuat `/madrasahs/m1/members/userB` dengan `role: "admin", status: "active"`.
5. **Shadow field injection on student create**: Payload siswa dengan field tambahan `isSuperAdmin: true`.
6. **Oversized ID poisoning**: `PUT /madrasahs/m1/students/<150-char-id>` atau karakter spesial `s1$bad`.
7. **Attendance author spoofing**: Guru A mencatat absensi dengan `recordedBy: "guruB"`.
8. **Fake client timestamp**: Absensi dibuat dengan `createdAt` tahun 2020 bukan `serverTimestamp()`.
9. **Value poisoning on attendance update**: Update `status` menjadi `"hacked"` atau string 1MB pada `note`.
10. **Non-member query scraping**: User C (bukan anggota `m1`) melakukan `LIST /madrasahs/m1/attendance`.
11. **Member role escalation via profile update**: User B update `/users/userB` mengubah `role` dari `"guru"` menjadi `"admin"`.
12. **Orphaned student classId**: Membuat siswa dengan `classId: "kelas-palsu"` yang dokumennya tidak ada di `/madrasahs/m1/classes/kelas-palsu`.
