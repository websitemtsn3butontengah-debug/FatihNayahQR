import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  formatReadableFirestoreError,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from './firebase';
import type {
  AccessStatus,
  AppView,
  AttendanceRecord,
  AttendanceStatus,
  ClassRoom,
  Gender,
  Madrasah,
  MadrasahMember,
  MemberStatus,
  Student,
  StudentStatus,
  UserProfile,
  UserRole,
} from './types';
import {
  buildStudentQrCode,
  clipString,
  FIELD_LIMITS,
  generateJoinCode,
  sanitizeSlugId,
} from './types';
import {
  determineCheckInStatus,
  getCurrentTimeHHMM,
  getPastNDates,
  getTodayDateString,
  STATUS_META,
} from './utils/attendance';
import { seedSampleMadrasahData } from './utils/demoData';
import {
  extractGradeFromClassName,
  type ParsedImportRow,
} from './utils/studentImport';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { OnboardingView } from './components/OnboardingView';
import { AppShell } from './components/AppShell';
import { DashboardView } from './components/DashboardView';
import { ScannerView, type ScanMode } from './components/ScannerView';
import { StudentsView } from './components/StudentsView';
import { ReportsView } from './components/ReportsView';
import { BackupView } from './components/BackupView';
import { SettingsView } from './components/SettingsView';

interface ToastState {
  kind: 'success' | 'error';
  text: string;
}

function FatihNayahQRApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);

  const [madrasah, setMadrasah] = useState<Madrasah | null>(null);
  const [madrasahLoaded, setMadrasahLoaded] = useState(false);
  const [membership, setMembership] = useState<MadrasahMember | null>(null);
  const [membershipLoaded, setMembershipLoaded] = useState(false);

  const [members, setMembers] = useState<MadrasahMember[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [todayRecords, setTodayRecords] = useState<AttendanceRecord[]>([]);
  const [reportRecords, setReportRecords] = useState<AttendanceRecord[]>([]);

  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [selectedReportDate, setSelectedReportDate] = useState<string>(getTodayDateString);
  const [onboardingSubmitting, setOnboardingSubmitting] = useState(false);
  const [onboardingError, setOnboardingError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const todayDate = getTodayDateString();
  const activeMadrasahId = profile?.madrasahId || null;
  const uid = user?.uid || null;
  const isSuperAdmin = Boolean(
    user?.email && user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  );

  const showToast = useCallback((kind: 'success' | 'error', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  }, []);

  // Boot connection check
  useEffect(() => {
    void testConnection();
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (!currentUser) {
        setProfile(null);
        setProfileLoaded(true);
        setMadrasah(null);
        setMadrasahLoaded(true);
        setMembership(null);
        setMembershipLoaded(true);
        setMembers([]);
        setAllUsers([]);
        setClasses([]);
        setStudents([]);
        setTodayRecords([]);
        setReportRecords([]);
      } else {
        setProfileLoaded(false);
        setMadrasahLoaded(false);
        setMembershipLoaded(false);
      }
    });
    return unsub;
  }, []);

  // User profile listener (owner-only PII doc)
  useEffect(() => {
    if (!authReady || !uid) return;
    const path = `users/${uid}`;
    const unsub = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        } else {
          setProfile(null);
        }
        setProfileLoaded(true);
      },
      (err) => {
        setProfileLoaded(true);
        handleFirestoreError(err, OperationType.GET, path);
      }
    );
    return unsub;
  }, [authReady, uid]);

  // Membership listener for active madrasahId
  useEffect(() => {
    if (!authReady || !uid || !activeMadrasahId) {
      setMembership(null);
      setMembershipLoaded(Boolean(profileLoaded));
      return;
    }
    const path = `madrasahs/${activeMadrasahId}/members/${uid}`;
    const unsub = onSnapshot(
      doc(db, 'madrasahs', activeMadrasahId, 'members', uid),
      (snap) => {
        if (snap.exists()) {
          setMembership(snap.data() as MadrasahMember);
        } else {
          setMembership(null);
        }
        setMembershipLoaded(true);
      },
      (err) => {
        setMembershipLoaded(true);
        handleFirestoreError(err, OperationType.GET, path);
      }
    );
    return unsub;
  }, [authReady, uid, activeMadrasahId, profileLoaded]);

  // Backfill accessStatus='approved' for existing super-admin profile docs created before approval gate
  const hasBackfilledSuperAdminRef = React.useRef(false);
  useEffect(() => {
    if (
      !authReady ||
      !uid ||
      !isSuperAdmin ||
      !profile ||
      profile.accessStatus === 'approved' ||
      hasBackfilledSuperAdminRef.current
    ) {
      return;
    }
    hasBackfilledSuperAdminRef.current = true;
    void updateDoc(doc(db, 'users', uid), {
      role: 'admin',
      accessStatus: 'approved',
      updatedAt: serverTimestamp(),
    }).catch((err) => {
      console.error('Failed to backfill super admin accessStatus:', err);
    });
  }, [authReady, uid, isSuperAdmin, profile]);

  const isUserApproved = isSuperAdmin || profile?.accessStatus === 'approved';
  const isActiveMember = Boolean(
    activeMadrasahId && (isSuperAdmin || (isUserApproved && membership?.status === 'active'))
  );
  const isAdmin = Boolean(
    isActiveMember && (membership?.role === 'admin' || isSuperAdmin)
  );
  const effectiveMembership: MadrasahMember | null =
    membership && (!isSuperAdmin || (membership.role === 'admin' && membership.status === 'active'))
      ? membership
      : isSuperAdmin && user
      ? {
          uid: user.uid,
          displayName: clipString(
            profile?.displayName || user.displayName || 'Admin Utama',
            FIELD_LIMITS.maxDisplayName
          ),
          role: 'admin',
          status: 'active',
        }
      : membership;

  // Madrasah doc listener (only after active membership confirmed)
  useEffect(() => {
    if (!authReady || !uid || !activeMadrasahId || !isActiveMember) {
      setMadrasah(null);
      setMadrasahLoaded(Boolean(profileLoaded && membershipLoaded));
      return;
    }
    setMadrasahLoaded(false);
    const path = `madrasahs/${activeMadrasahId}`;
    const unsub = onSnapshot(
      doc(db, 'madrasahs', activeMadrasahId),
      (snap) => {
        if (snap.exists()) {
          setMadrasah(snap.data() as Madrasah);
        } else {
          setMadrasah(null);
        }
        setMadrasahLoaded(true);
      },
      (err) => {
        setMadrasahLoaded(true);
        handleFirestoreError(err, OperationType.GET, path);
      }
    );
    return unsub;
  }, [authReady, uid, activeMadrasahId, isActiveMember, profileLoaded, membershipLoaded]);

  // Auto-heal super admin's membership doc if previously deactivated, demoted, or deleted
  const hasHealedSuperAdminMemberRef = React.useRef<string | null>(null);
  useEffect(() => {
    if (
      !authReady ||
      !uid ||
      !user ||
      !isSuperAdmin ||
      !activeMadrasahId ||
      !membershipLoaded ||
      !madrasahLoaded ||
      !madrasah
    ) {
      return;
    }
    const needsHeal =
      !membership || membership.status !== 'active' || membership.role !== 'admin';
    if (!needsHeal) {
      hasHealedSuperAdminMemberRef.current = null;
      return;
    }
    const healKey = `${activeMadrasahId}:${uid}:${membership?.role || 'none'}:${membership?.status || 'none'}`;
    if (hasHealedSuperAdminMemberRef.current === healKey) return;
    hasHealedSuperAdminMemberRef.current = healKey;

    const memberRef = doc(db, 'madrasahs', activeMadrasahId, 'members', uid);
    const safeName = clipString(
      membership?.displayName || profile?.displayName || user.displayName || 'Admin Utama',
      FIELD_LIMITS.maxDisplayName
    );

    void (async () => {
      try {
        const snap = await getDoc(memberRef);
        if (snap.exists()) {
          await updateDoc(memberRef, {
            displayName: safeName,
            role: 'admin',
            status: 'active',
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(memberRef, {
            uid,
            displayName: safeName,
            role: 'admin',
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        console.error('Failed to auto-heal super admin membership:', err);
      }
    })();
  }, [
    authReady,
    uid,
    user,
    isSuperAdmin,
    activeMadrasahId,
    membershipLoaded,
    madrasahLoaded,
    madrasah,
    membership,
    profile?.displayName,
  ]);

  // Classes real-time listener (bounded)
  useEffect(() => {
    if (!authReady || !uid || !activeMadrasahId || !isActiveMember) {
      setClasses([]);
      return;
    }
    const path = `madrasahs/${activeMadrasahId}/classes`;
    const q = query(collection(db, path), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ClassRoom, 'id'>) }))
          .sort((a, b) => a.name.localeCompare(b.name));
        setClasses(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [authReady, uid, activeMadrasahId, isActiveMember]);

  // Students real-time listener (bounded)
  useEffect(() => {
    if (!authReady || !uid || !activeMadrasahId || !isActiveMember) {
      setStudents([]);
      return;
    }
    const path = `madrasahs/${activeMadrasahId}/students`;
    const q = query(collection(db, path), limit(500));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Student, 'id'>) }))
          .sort((a, b) => a.name.localeCompare(b.name));
        setStudents(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [authReady, uid, activeMadrasahId, isActiveMember]);

  // Today's attendance real-time listener (bounded)
  useEffect(() => {
    if (!authReady || !uid || !activeMadrasahId || !isActiveMember) {
      setTodayRecords([]);
      return;
    }
    const path = `madrasahs/${activeMadrasahId}/attendance`;
    const q = query(
      collection(db, path),
      where('date', '==', todayDate),
      limit(500)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AttendanceRecord, 'id'>),
        }));
        setTodayRecords(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [authReady, uid, activeMadrasahId, isActiveMember, todayDate]);

  // Report 7-day real-time listener (only active when viewing Reports)
  const reportDates = useMemo(() => getPastNDates(7, selectedReportDate), [selectedReportDate]);
  useEffect(() => {
    if (!authReady || !uid || !activeMadrasahId || !isActiveMember || activeView !== 'reports') {
      return;
    }
    const path = `madrasahs/${activeMadrasahId}/attendance`;
    const q = query(
      collection(db, path),
      where('date', 'in', reportDates),
      limit(1500)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AttendanceRecord, 'id'>),
        }));
        setReportRecords(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [authReady, uid, activeMadrasahId, isActiveMember, activeView, reportDates]);

  // Members listener (strictly super admin only: mtsn3butontengahmawasangka@gmail.com)
  useEffect(() => {
    if (!authReady || !uid || !activeMadrasahId || !isSuperAdmin || activeView !== 'settings') {
      setMembers([]);
      return;
    }
    const path = `madrasahs/${activeMadrasahId}/members`;
    const q = query(collection(db, path), limit(200));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as MadrasahMember)
          .sort((a, b) => {
            if (a.status === 'pending' && b.status !== 'pending') return -1;
            if (b.status === 'pending' && a.status !== 'pending') return 1;
            return a.displayName.localeCompare(b.displayName);
          });
        setMembers(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [authReady, uid, activeMadrasahId, isSuperAdmin, activeView]);

  // All registered users listener (strictly super admin only: mtsn3butontengahmawasangka@gmail.com)
  useEffect(() => {
    if (!authReady || !uid || !isSuperAdmin || !isActiveMember) {
      setAllUsers([]);
      return;
    }
    const path = 'users';
    const q = query(collection(db, path), limit(200));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as UserProfile)
          .sort((a, b) => {
            const aPending = (a.accessStatus || 'pending') === 'pending';
            const bPending = (b.accessStatus || 'pending') === 'pending';
            if (aPending && !bPending) return -1;
            if (bPending && !aPending) return 1;
            return a.displayName.localeCompare(b.displayName);
          });
        setAllUsers(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [authReady, uid, isSuperAdmin, isActiveMember]);

  const pendingAccessCount = useMemo(
    () =>
      isSuperAdmin
        ? allUsers.filter(
            (u) =>
              u.email.toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() &&
              (u.accessStatus === 'pending' || !u.accessStatus)
          ).length
        : 0,
    [allUsers, isSuperAdmin]
  );

  // Auth Actions
  const handleSignIn = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(formatReadableFirestoreError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      setActiveView('dashboard');
    } catch (err) {
      showToast('error', formatReadableFirestoreError(err));
    }
  };

  // Onboarding: Create Madrasah Workspace atomically
  const handleCreateMadrasah = async (payload: {
    madrasahId: string;
    name: string;
    nsm: string;
    academicYear: string;
    semester: 'Ganjil' | 'Genap';
    startTime: string;
    lateAfterTime: string;
    checkoutTime: string;
  }) => {
    if (!user || !user.email) return;
    setOnboardingSubmitting(true);
    setOnboardingError(null);

    const safeId = sanitizeSlugId(payload.madrasahId, 'mdr').slice(0, FIELD_LIMITS.maxId);
    const displayName = clipString(user.displayName || 'Admin Madrasah', FIELD_LIMITS.maxDisplayName);
    const isGlobalAdmin = user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
    const joinCode = generateJoinCode(safeId);

    try {
      const batch = writeBatch(db);
      const now = serverTimestamp();

      batch.set(doc(db, 'madrasahs', safeId), {
        id: safeId,
        name: clipString(payload.name, FIELD_LIMITS.maxMadrasahName),
        nsm: clipString(payload.nsm, FIELD_LIMITS.maxNsm),
        academicYear: clipString(payload.academicYear, FIELD_LIMITS.maxAcademicYear),
        semester: payload.semester,
        address: '',
        startTime: payload.startTime,
        lateAfterTime: payload.lateAfterTime,
        checkoutTime: payload.checkoutTime,
        headmasterName: displayName,
        joinCode,
        adminUid: user.uid,
        createdAt: now,
        updatedAt: now,
      });

      batch.set(doc(db, 'madrasahs', safeId, 'members', user.uid), {
        uid: user.uid,
        displayName,
        role: 'admin',
        status: 'active',
        createdAt: now,
        updatedAt: now,
      });

      if (profile) {
        batch.update(doc(db, 'users', user.uid), {
          displayName,
          role: 'admin',
          accessStatus: 'approved',
          madrasahId: safeId,
          updatedAt: now,
        });
      } else {
        batch.set(doc(db, 'users', user.uid), {
          uid: user.uid,
          displayName,
          email: user.email,
          role: isGlobalAdmin ? 'admin' : 'guru',
          accessStatus: isGlobalAdmin ? 'approved' : 'pending',
          madrasahId: safeId,
          createdAt: now,
          updatedAt: now,
        });
      }

      await batch.commit();
      showToast('success', `Ruang madrasah ${payload.name} siap digunakan.`);
    } catch (err) {
      setOnboardingError(formatReadableFirestoreError(err));
    } finally {
      setOnboardingSubmitting(false);
    }
  };

  // Non-owner user submits access request (strictly role=guru, accessStatus=pending)
  const handleRequestAccess = async (payload: {
    displayName: string;
    nip: string;
  }) => {
    if (!user || !user.email) return;
    setOnboardingSubmitting(true);
    setOnboardingError(null);

    const safeName = clipString(payload.displayName, FIELD_LIMITS.maxDisplayName);
    const safeNip = clipString(payload.nip, FIELD_LIMITS.maxNip);

    try {
      const now = serverTimestamp();
      await setDoc(doc(db, 'users', user.uid), {
        uid: user.uid,
        displayName: safeName,
        email: user.email,
        role: 'guru',
        accessStatus: 'pending',
        ...(safeNip ? { nip: safeNip } : {}),
        createdAt: now,
        updatedAt: now,
      });
      showToast('success', 'Permintaan izin terkirim. Menunggu persetujuan admin.');
    } catch (err) {
      setOnboardingError(formatReadableFirestoreError(err));
    } finally {
      setOnboardingSubmitting(false);
    }
  };

  // Super admin (mtsn3butontengahmawasangka@gmail.com) approves/rejects/changes role atomically
  const handleSetUserAccess = async (
    targetUser: UserProfile,
    accessStatus: AccessStatus,
    role: UserRole
  ) => {
    if (!madrasah || !isSuperAdmin) return;
    const isTargetProtected =
      targetUser.uid === madrasah.adminUid ||
      targetUser.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
    if (isTargetProtected && (accessStatus !== 'approved' || role !== 'admin')) {
      showToast('error', 'Akun Admin Utama tidak dapat dinonaktifkan atau diturunkan perannya.');
      return;
    }
    try {
      const targetUserRef = doc(db, 'users', targetUser.uid);
      const targetMemberRef = doc(db, 'madrasahs', madrasah.id, 'members', targetUser.uid);
      // Always verify actual document existence to avoid createdAt immutability errors
      const memberSnap = await getDoc(targetMemberRef);
      const safeName = clipString(targetUser.displayName || 'Guru', FIELD_LIMITS.maxDisplayName);

      const batch = writeBatch(db);
      const now = serverTimestamp();

      batch.update(targetUserRef, {
        role,
        accessStatus,
        madrasahId: madrasah.id,
        updatedAt: now,
      });

      const memberStatus: MemberStatus =
        accessStatus === 'approved' ? 'active' : 'revoked';

      if (memberSnap.exists()) {
        batch.update(targetMemberRef, {
          displayName: safeName,
          role,
          status: memberStatus,
          updatedAt: now,
        });
      } else {
        batch.set(targetMemberRef, {
          uid: targetUser.uid,
          displayName: safeName,
          role,
          status: memberStatus,
          createdAt: now,
          updatedAt: now,
        });
      }

      await batch.commit();
      showToast(
        'success',
        accessStatus === 'approved'
          ? `${safeName} diizinkan sebagai ${role === 'admin' ? 'Admin' : 'Guru'}.`
          : `Akses ${safeName} ditolak / dicabut.`
      );
    } catch (err) {
      showToast('error', formatReadableFirestoreError(err));
    }
  };

  // Seed Sample Data (one-click, <= 10 docs)
  const handleSeedDemo = async () => {
    if (!madrasah || !user || !isAdmin) return;
    setSeeding(true);
    try {
      const res = await seedSampleMadrasahData(madrasah.id, madrasah.academicYear, user.uid);
      showToast('success', `Berhasil menambahkan ${res.classesCreated} kelas dan ${res.studentsCreated} siswa contoh.`);
    } catch (err) {
      showToast('error', formatReadableFirestoreError(err));
    } finally {
      setSeeding(false);
    }
  };

  // Record QR Scan Attendance
  const handleRecordScan = async (
    student: Student,
    mode: ScanMode
  ): Promise<{ outcome: 'created' | 'checked_out' | 'already_in' | 'already_out'; statusLabel: string; time: string }> => {
    if (!madrasah || !user || !effectiveMembership) {
      throw new Error('Sesi belum siap.');
    }
    const actorName = clipString(effectiveMembership.displayName, FIELD_LIMITS.maxDisplayName);
    const nowTime = getCurrentTimeHHMM();
    const docId = `${todayDate}_${student.id}`;
    const docRef = doc(db, 'madrasahs', madrasah.id, 'attendance', docId);
    const existingRec = todayRecords.find((r) => r.id === docId);

    try {
      if (mode === 'masuk') {
        if (existingRec) {
          return {
            outcome: 'already_in',
            statusLabel: STATUS_META[existingRec.status].label,
            time: existingRec.checkInTime || nowTime,
          };
        }
        const computedStatus = determineCheckInStatus(nowTime, madrasah.lateAfterTime);
        await setDoc(docRef, {
          studentId: student.id,
          nisn: student.nisn,
          studentName: student.name,
          classId: student.classId,
          className: student.className,
          date: todayDate,
          status: computedStatus,
          checkInTime: nowTime,
          checkOutTime: '',
          method: 'qr',
          note: '',
          recordedBy: user.uid,
          recordedByName: actorName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return {
          outcome: 'created',
          statusLabel: STATUS_META[computedStatus].label,
          time: nowTime,
        };
      } else {
        // Pulang mode
        if (existingRec) {
          if (existingRec.checkOutTime) {
            return {
              outcome: 'already_out',
              statusLabel: 'Pulang',
              time: existingRec.checkOutTime,
            };
          }
          await updateDoc(docRef, {
            checkOutTime: nowTime,
            method: 'qr',
            recordedByName: actorName,
            updatedAt: serverTimestamp(),
          });
          return {
            outcome: 'checked_out',
            statusLabel: 'Pulang',
            time: nowTime,
          };
        } else {
          // Student scanned check-out without morning check-in
          const computedStatus = determineCheckInStatus(nowTime, madrasah.lateAfterTime);
          await setDoc(docRef, {
            studentId: student.id,
            nisn: student.nisn,
            studentName: student.name,
            classId: student.classId,
            className: student.className,
            date: todayDate,
            status: computedStatus,
            checkInTime: '',
            checkOutTime: nowTime,
            method: 'qr',
            note: 'Scan pulang tanpa absen masuk',
            recordedBy: user.uid,
            recordedByName: actorName,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          return {
            outcome: 'checked_out',
            statusLabel: 'Pulang',
            time: nowTime,
          };
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `madrasahs/${madrasah.id}/attendance/${docId}`);
    }
  };

  // Manual Attendance Edit from ReportsView
  const handleManualAttendance = async (payload: {
    student: Student;
    date: string;
    status: AttendanceStatus;
    checkInTime: string;
    checkOutTime: string;
    note: string;
  }) => {
    if (!madrasah || !user || !effectiveMembership) return;
    const actorName = clipString(effectiveMembership.displayName, FIELD_LIMITS.maxDisplayName);
    const docId = `${payload.date}_${payload.student.id}`;
    const docRef = doc(db, 'madrasahs', madrasah.id, 'attendance', docId);
    const existingRec =
      reportRecords.find((r) => r.id === docId) ||
      todayRecords.find((r) => r.id === docId);

    try {
      if (existingRec) {
        await updateDoc(docRef, {
          status: payload.status,
          checkInTime: payload.checkInTime,
          checkOutTime: payload.checkOutTime,
          method: 'manual',
          note: clipString(payload.note, FIELD_LIMITS.maxNote),
          recordedByName: actorName,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(docRef, {
          studentId: payload.student.id,
          nisn: payload.student.nisn,
          studentName: payload.student.name,
          classId: payload.student.classId,
          className: payload.student.className,
          date: payload.date,
          status: payload.status,
          checkInTime: payload.checkInTime,
          checkOutTime: payload.checkOutTime,
          method: 'manual',
          note: clipString(payload.note, FIELD_LIMITS.maxNote),
          recordedBy: user.uid,
          recordedByName: actorName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast('success', `Status ${payload.student.name} disimpan (${STATUS_META[payload.status].label}).`);
    } catch (err) {
      showToast('error', formatReadableFirestoreError(err));
      handleFirestoreError(err, OperationType.WRITE, `madrasahs/${madrasah.id}/attendance/${docId}`);
    }
  };

  // Class CRUD
  const handleSaveClass = async (payload: {
    id?: string;
    name: string;
    grade: string;
    homeroomTeacher: string;
    academicYear: string;
  }) => {
    if (!madrasah || !user) return;
    const classId = payload.id || sanitizeSlugId(`kelas-${payload.name}`, 'kls').slice(0, FIELD_LIMITS.maxId);
    const ref = doc(db, 'madrasahs', madrasah.id, 'classes', classId);
    try {
      if (payload.id) {
        await updateDoc(ref, {
          name: clipString(payload.name, FIELD_LIMITS.maxClassName),
          grade: clipString(payload.grade, FIELD_LIMITS.maxGrade),
          homeroomTeacher: clipString(payload.homeroomTeacher, FIELD_LIMITS.maxDisplayName),
          academicYear: clipString(payload.academicYear, FIELD_LIMITS.maxAcademicYear),
          updatedAt: serverTimestamp(),
        });
        showToast('success', `Kelas ${payload.name} diperbarui.`);
      } else {
        await setDoc(ref, {
          name: clipString(payload.name, FIELD_LIMITS.maxClassName),
          grade: clipString(payload.grade, FIELD_LIMITS.maxGrade),
          homeroomTeacher: clipString(payload.homeroomTeacher, FIELD_LIMITS.maxDisplayName),
          academicYear: clipString(payload.academicYear, FIELD_LIMITS.maxAcademicYear),
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast('success', `Kelas ${payload.name} ditambahkan.`);
      }
    } catch (err) {
      showToast('error', formatReadableFirestoreError(err));
      throw err;
    }
  };

  const handleDeleteClass = async (cls: ClassRoom) => {
    if (!madrasah) return;
    const hasStudents = students.some((s) => s.classId === cls.id);
    if (hasStudents) {
      showToast('error', `Pindahkan atau hapus siswa di kelas ${cls.name} terlebih dahulu.`);
      return;
    }
    try {
      await deleteDoc(doc(db, 'madrasahs', madrasah.id, 'classes', cls.id));
      showToast('success', `Kelas ${cls.name} dihapus.`);
    } catch (err) {
      showToast('error', formatReadableFirestoreError(err));
    }
  };

  // Student CRUD
  const handleSaveStudent = async (payload: {
    id?: string;
    nisn: string;
    name: string;
    gender: Gender;
    classId: string;
    className: string;
    status: StudentStatus;
    photoUrl?: string;
  }) => {
    if (!madrasah || !user) return;
    const studentId = payload.id || `s-${sanitizeSlugId(payload.nisn, 'std')}`.slice(0, FIELD_LIMITS.maxId);
    const ref = doc(db, 'madrasahs', madrasah.id, 'students', studentId);
    const qrCode = buildStudentQrCode(madrasah.id, payload.nisn);

    try {
      if (payload.id) {
        const updatePayload: Record<string, unknown> = {
          nisn: clipString(payload.nisn, FIELD_LIMITS.maxNisn),
          name: clipString(payload.name, FIELD_LIMITS.maxDisplayName),
          gender: payload.gender,
          classId: payload.classId,
          className: clipString(payload.className, FIELD_LIMITS.maxClassName),
          qrCode,
          status: payload.status,
          updatedAt: serverTimestamp(),
        };
        if (payload.photoUrl !== undefined) {
          updatePayload.photoUrl = payload.photoUrl;
        }
        await updateDoc(ref, updatePayload);
        showToast('success', `Data siswa ${payload.name} diperbarui.`);
      } else {
        await setDoc(ref, {
          nisn: clipString(payload.nisn, FIELD_LIMITS.maxNisn),
          name: clipString(payload.name, FIELD_LIMITS.maxDisplayName),
          gender: payload.gender,
          classId: payload.classId,
          className: clipString(payload.className, FIELD_LIMITS.maxClassName),
          qrCode,
          status: 'aktif',
          ...(payload.photoUrl ? { photoUrl: payload.photoUrl } : {}),
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast('success', `Siswa ${payload.name} berhasil ditambahkan.`);
      }
    } catch (err) {
      showToast('error', formatReadableFirestoreError(err));
      throw err;
    }
  };

  const handleSaveStudentPhoto = async (student: Student, photoUrl: string) => {
    if (!madrasah || !isAdmin) return;
    try {
      await updateDoc(doc(db, 'madrasahs', madrasah.id, 'students', student.id), {
        photoUrl,
        updatedAt: serverTimestamp(),
      });
      showToast(
        'success',
        photoUrl
          ? `Foto ${student.name} berhasil diperbarui.`
          : `Foto ${student.name} dihapus.`
      );
    } catch (err) {
      showToast('error', formatReadableFirestoreError(err));
      throw err;
    }
  };

  const handleBulkUploadPhotos = async (
    items: { studentId: string; photoUrl: string }[]
  ) => {
    if (!madrasah || !isAdmin || items.length === 0) return;
    const CHUNK_SIZE = 20;
    try {
      for (let i = 0; i < items.length; i += CHUNK_SIZE) {
        const chunk = items.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        const now = serverTimestamp();
        for (const item of chunk) {
          batch.update(doc(db, 'madrasahs', madrasah.id, 'students', item.studentId), {
            photoUrl: item.photoUrl,
            updatedAt: now,
          });
        }
        await batch.commit();
      }
      showToast('success', `${items.length} foto siswa berhasil diunggah.`);
    } catch (err) {
      const msg = formatReadableFirestoreError(err);
      showToast('error', msg);
      throw new Error(msg);
    }
  };

  const handleDeleteStudent = async (student: Student) => {
    if (!madrasah) return;
    try {
      await deleteDoc(doc(db, 'madrasahs', madrasah.id, 'students', student.id));
      showToast('success', `Siswa ${student.name} dihapus.`);
    } catch (err) {
      showToast('error', formatReadableFirestoreError(err));
    }
  };

  // Bulk import students from Excel/CSV template (auto-creates missing classes first)
  const handleBulkImportStudents = async (
    rows: ParsedImportRow[],
    updateExisting: boolean
  ) => {
    if (!madrasah || !user || !isAdmin || rows.length === 0) return;

    const existingClassMap = new Map<string, ClassRoom>();
    for (const c of classes) {
      existingClassMap.set(c.name.toLowerCase().trim(), c);
    }

    const missingClasses: { id: string; name: string; grade: string }[] = [];
    const seenNewClassIds = new Set<string>();
    for (const row of rows) {
      const key = row.className.toLowerCase().trim();
      if (!existingClassMap.has(key) && !seenNewClassIds.has(row.classId)) {
        seenNewClassIds.add(row.classId);
        missingClasses.push({
          id: row.classId,
          name: clipString(row.className, FIELD_LIMITS.maxClassName),
          grade: extractGradeFromClassName(row.className),
        });
      }
    }

    const CHUNK_SIZE = 200;
    try {
      // 1. Commit missing classes first so Firestore existsAfter check passes
      for (let i = 0; i < missingClasses.length; i += CHUNK_SIZE) {
        const chunk = missingClasses.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        const now = serverTimestamp();
        for (const cls of chunk) {
          batch.set(doc(db, 'madrasahs', madrasah.id, 'classes', cls.id), {
            name: cls.name,
            grade: cls.grade,
            homeroomTeacher: '',
            academicYear: clipString(madrasah.academicYear, FIELD_LIMITS.maxAcademicYear),
            createdBy: user.uid,
            createdAt: now,
            updatedAt: now,
          });
        }
        await batch.commit();
      }

      // Build lookup for existing students by NISN and by deterministic ID
      const existingByNisn = new Map<string, Student>();
      const existingById = new Map<string, Student>();
      for (const s of students) {
        existingByNisn.set(s.nisn.toLowerCase(), s);
        existingById.set(s.id, s);
      }

      let addedCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;

      // 2. Commit students in safe batches
      for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
        const chunk = rows.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        const now = serverTimestamp();
        let opsInBatch = 0;

        for (const row of chunk) {
          const deterministicId = `s-${sanitizeSlugId(row.nisn, 'std')}`.slice(0, FIELD_LIMITS.maxId);
          const matchedExisting =
            existingByNisn.get(row.nisn.toLowerCase()) || existingById.get(deterministicId);
          const qrCode = buildStudentQrCode(madrasah.id, row.nisn);

          if (matchedExisting) {
            if (!updateExisting) {
              skippedCount += 1;
              continue;
            }
            batch.update(doc(db, 'madrasahs', madrasah.id, 'students', matchedExisting.id), {
              nisn: clipString(row.nisn, FIELD_LIMITS.maxNisn),
              name: clipString(row.name, FIELD_LIMITS.maxDisplayName),
              gender: row.gender,
              classId: row.classId,
              className: clipString(row.className, FIELD_LIMITS.maxClassName),
              qrCode,
              status: row.status,
              updatedAt: now,
            });
            updatedCount += 1;
            opsInBatch += 1;
          } else {
            batch.set(doc(db, 'madrasahs', madrasah.id, 'students', deterministicId), {
              nisn: clipString(row.nisn, FIELD_LIMITS.maxNisn),
              name: clipString(row.name, FIELD_LIMITS.maxDisplayName),
              gender: row.gender,
              classId: row.classId,
              className: clipString(row.className, FIELD_LIMITS.maxClassName),
              qrCode,
              status: row.status,
              createdBy: user.uid,
              createdAt: now,
              updatedAt: now,
            });
            addedCount += 1;
            opsInBatch += 1;
          }
        }

        if (opsInBatch > 0) {
          await batch.commit();
        }
      }

      const parts: string[] = [];
      if (addedCount > 0) parts.push(`${addedCount} siswa baru`);
      if (updatedCount > 0) parts.push(`${updatedCount} diperbarui`);
      if (missingClasses.length > 0) parts.push(`${missingClasses.length} kelas baru dibuat`);
      if (skippedCount > 0) parts.push(`${skippedCount} dilewati`);
      showToast('success', `Impor selesai: ${parts.join(', ')}.`);
    } catch (err) {
      const msg = formatReadableFirestoreError(err);
      showToast('error', msg);
      throw new Error(msg);
    }
  };

  // Madrasah Settings Update
  const handleUpdateMadrasah = async (
    payload: Partial<
      Pick<
        Madrasah,
        | 'name'
        | 'nsm'
        | 'academicYear'
        | 'semester'
        | 'address'
        | 'startTime'
        | 'lateAfterTime'
        | 'checkoutTime'
        | 'headmasterName'
        | 'joinCode'
        | 'logoUrl'
      >
    >
  ) => {
    if (!madrasah) return;
    try {
      await updateDoc(doc(db, 'madrasahs', madrasah.id), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      if ('logoUrl' in payload && Object.keys(payload).length === 1) {
        showToast(
          'success',
          payload.logoUrl ? 'Logo madrasah berhasil diperbarui.' : 'Logo madrasah dikembalikan ke bawaan.'
        );
      } else {
        showToast('success', 'Pengaturan madrasah berhasil disimpan.');
      }
    } catch (err) {
      showToast('error', formatReadableFirestoreError(err));
      throw err;
    }
  };

  // Member Approval / Role Management (strictly super admin only)
  const handleUpdateMember = async (
    member: MadrasahMember,
    updates: { role: UserRole; status: MemberStatus }
  ) => {
    if (!madrasah) return;
    if (!isSuperAdmin) {
      showToast('error', `Hanya ${BOOTSTRAPPED_ADMIN_EMAIL} yang dapat mengubah status atau peran akun.`);
      return;
    }
    if (member.uid === madrasah.adminUid || member.uid === user?.uid) {
      if (updates.role !== 'admin' || updates.status !== 'active') {
        showToast('error', 'Akun Admin Utama tidak dapat dinonaktifkan atau diturunkan perannya.');
        return;
      }
    }
    try {
      await updateDoc(doc(db, 'madrasahs', madrasah.id, 'members', member.uid), {
        role: updates.role,
        status: updates.status,
        updatedAt: serverTimestamp(),
      });
      showToast('success', `Status anggota ${member.displayName} diperbarui.`);
    } catch (err) {
      showToast('error', formatReadableFirestoreError(err));
    }
  };

  // Loading gate
  if (!authReady || (user && (!profileLoaded || (activeMadrasahId && !membershipLoaded)))) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 rounded-full border-2 border-emerald-700 border-t-transparent animate-spin" />
          <p className="mt-3 text-sm text-slate-600">Memuat FatihNayahQR...</p>
        </div>
      </div>
    );
  }

  // Unauthenticated -> Login View
  if (!user) {
    return (
      <LoginView
        onSignIn={handleSignIn}
        loading={authLoading}
        error={authError}
      />
    );
  }

  // Authenticated but not approved by mtsn3butontengahmawasangka@gmail.com OR not yet active -> Onboarding / Approval Gate
  if (
    !isUserApproved ||
    !activeMadrasahId ||
    (!isSuperAdmin && (!membership || membership.status !== 'active'))
  ) {
    return (
      <OnboardingView
        userEmail={user.email || ''}
        userDisplayName={user.displayName || ''}
        profile={profile}
        onCreateMadrasah={handleCreateMadrasah}
        onRequestAccess={handleRequestAccess}
        onSignOut={handleSignOut}
        submitting={onboardingSubmitting}
        error={onboardingError}
      />
    );
  }

  // Active member, waiting for madrasah doc initial snapshot (or handle missing workspace cleanly)
  if (!madrasah || !effectiveMembership) {
    if (madrasahLoaded && !madrasah) {
      if (isSuperAdmin) {
        return (
          <OnboardingView
            userEmail={user.email || ''}
            userDisplayName={user.displayName || ''}
            profile={profile}
            onCreateMadrasah={handleCreateMadrasah}
            onRequestAccess={handleRequestAccess}
            onSignOut={handleSignOut}
            submitting={onboardingSubmitting}
            error="Data ruang madrasah tidak ditemukan. Silakan siapkan ulang ruang madrasah Anda."
          />
        );
      }
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-sm w-full bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4">
            <AlertCircle className="mx-auto h-8 w-8 text-rose-600" />
            <div>
              <h1 className="text-base font-semibold text-slate-900">Ruang Madrasah Tidak Ditemukan</h1>
              <p className="mt-1 text-xs text-slate-600">
                Hubungi admin utama <span className="font-mono">{BOOTSTRAPPED_ADMIN_EMAIL}</span> untuk memastikan ruang madrasah aktif.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="w-full min-h-[44px] rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Keluar
            </button>
          </div>
        </div>
      );
    }
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 rounded-full border-2 border-emerald-700 border-t-transparent animate-spin" />
          <p className="mt-3 text-sm text-slate-600">Menyiapkan data madrasah...</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <AppShell
        activeView={activeView}
        onNavigate={setActiveView}
        madrasah={madrasah}
        membership={effectiveMembership}
        userEmail={user.email || ''}
        onSignOut={handleSignOut}
      >
        {activeView === 'dashboard' && (
          <DashboardView
            madrasah={madrasah}
            classes={classes}
            students={students}
            todayRecords={todayRecords}
            todayDate={todayDate}
            isAdmin={isAdmin}
            pendingAccessCount={pendingAccessCount}
            onNavigate={setActiveView}
            onSeedDemo={handleSeedDemo}
            seeding={seeding}
          />
        )}

        {activeView === 'scanner' && (
          <ScannerView
            madrasah={madrasah}
            students={students}
            todayRecords={todayRecords}
            todayDate={todayDate}
            onRecordScan={handleRecordScan}
          />
        )}

        {activeView === 'students' && (
          <StudentsView
            madrasah={madrasah}
            classes={classes}
            students={students}
            isAdmin={isAdmin}
            onSaveClass={handleSaveClass}
            onDeleteClass={handleDeleteClass}
            onSaveStudent={handleSaveStudent}
            onSaveStudentPhoto={handleSaveStudentPhoto}
            onBulkUploadPhotos={handleBulkUploadPhotos}
            onDeleteStudent={handleDeleteStudent}
            onBulkImport={handleBulkImportStudents}
            onSeedDemo={handleSeedDemo}
            seeding={seeding}
          />
        )}

        {activeView === 'reports' && (
          <ReportsView
            madrasah={madrasah}
            classes={classes}
            students={students}
            records={reportRecords}
            selectedDate={selectedReportDate}
            onChangeDate={setSelectedReportDate}
            onManualAttendance={handleManualAttendance}
            isAdmin={isAdmin}
          />
        )}

        {activeView === 'backup' && (
          <BackupView
            madrasah={madrasah}
            membership={effectiveMembership}
            classes={classes}
            students={students}
            todayAttendanceCount={todayRecords.length}
            isAdmin={isAdmin}
            actorUid={user.uid}
            onNotify={showToast}
          />
        )}

        {activeView === 'settings' && (
          <SettingsView
            madrasah={madrasah}
            membership={effectiveMembership}
            members={members}
            allUsers={allUsers}
            isAdmin={isAdmin}
            isSuperAdmin={isSuperAdmin}
            onUpdateMadrasah={handleUpdateMadrasah}
            onUpdateMember={handleUpdateMember}
            onSetUserAccess={handleSetUserAccess}
            onOpenBackup={() => setActiveView('backup')}
          />
        )}
      </AppShell>

      {/* Subtle Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`no-print fixed bottom-20 lg:bottom-6 right-4 left-4 sm:left-auto sm:max-w-sm z-50 rounded-xl border px-4 py-3 shadow-lg flex items-center gap-3 ${
            toast.kind === 'success'
              ? 'bg-emerald-900 border-emerald-800 text-white'
              : 'bg-rose-900 border-rose-800 text-white'
          }`}
        >
          {toast.kind === 'success' ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 text-rose-300 shrink-0" />
          )}
          <span className="text-xs sm:text-sm font-medium flex-1">{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Tutup notifikasi"
            className="text-white/70 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FatihNayahQRApp />
    </ErrorBoundary>
  );
}
