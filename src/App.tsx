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
  getCountFromServer,
  getDoc,
  getDocs,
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
  ClassAttendanceSheet,
  ClassRoom,
  Gender,
  Madrasah,
  MadrasahMember,
  MemberStatus,
  Student,
  StudentStatus,
  Teacher,
  TeacherAttendanceRecord,
  TeacherStatus,
  TeachingJournal,
  UserProfile,
  UserRole,
} from './types';
import {
  buildStudentQrCode,
  buildTeacherQrCode,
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
import { seedSampleMadrasahData, seedSampleTeachersData } from './utils/demoData';
import {
  extractGradeFromClassName,
  type ParsedImportRow,
} from './utils/studentImport';
import type { ParsedTeacherImportRow } from './utils/teacherImport';
import { readCatalogCache, writeCatalogCache } from './utils/localCache';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { OnboardingView } from './components/OnboardingView';
import { AppShell } from './components/AppShell';
import { DashboardView } from './components/DashboardView';
import { ScannerView, type ScanMode } from './components/ScannerView';
import { StudentsView } from './components/StudentsView';
import { TeachersView } from './components/TeachersView';
import { JournalView, type SaveJournalPayload } from './components/JournalView';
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
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [todayRecords, setTodayRecords] = useState<AttendanceRecord[]>([]);
  const [todayTeacherRecords, setTodayTeacherRecords] = useState<TeacherAttendanceRecord[]>([]);
  const [reportRecords, setReportRecords] = useState<AttendanceRecord[]>([]);
  const [teacherReportRecords, setTeacherReportRecords] = useState<TeacherAttendanceRecord[]>([]);

  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [selectedReportDate, setSelectedReportDate] = useState<string>(getTodayDateString);
  const [selectedTeacherReportDate, setSelectedTeacherReportDate] = useState<string>(getTodayDateString);
  const [onboardingSubmitting, setOnboardingSubmitting] = useState(false);
  const [onboardingError, setOnboardingError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [catalogRefreshing, setCatalogRefreshing] = useState(false);
  const [reportsRefreshing, setReportsRefreshing] = useState(false);
  const [teacherRecordsRefreshing, setTeacherRecordsRefreshing] = useState(false);
  const [journals, setJournals] = useState<TeachingJournal[]>([]);
  const [journalsRefreshing, setJournalsRefreshing] = useState(false);
  const [selectedJournalDate, setSelectedJournalDate] = useState<string>(getTodayDateString);
  const [classSheets, setClassSheets] = useState<ClassAttendanceSheet[]>([]);
  const [classSheetsRefreshing, setClassSheetsRefreshing] = useState(false);
  const [weeklyPastRecords, setWeeklyPastRecords] = useState<AttendanceRecord[]>([]);
  const [weeklyRefreshing, setWeeklyRefreshing] = useState(false);
  const [pendingCountOverride, setPendingCountOverride] = useState(0);
  const [toast, setToast] = useState<ToastState | null>(null);

  const reportCacheRef = React.useRef<Map<string, AttendanceRecord[]>>(new Map());
  const teacherReportCacheRef = React.useRef<Map<string, TeacherAttendanceRecord[]>>(new Map());
  const classSheetsCacheRef = React.useRef<Map<string, ClassAttendanceSheet[]>>(new Map());
  const journalsLoadedForRef = React.useRef<string | null>(null);
  const catalogVersionLoadedRef = React.useRef<string | null>(null);
  const pendingLocalMutationAtRef = React.useRef<number>(0);
  const classesRef = React.useRef<ClassRoom[]>([]);
  const studentsRef = React.useRef<Student[]>([]);
  const teachersRef = React.useRef<Teacher[]>([]);

  useEffect(() => {
    classesRef.current = classes;
  }, [classes]);

  useEffect(() => {
    studentsRef.current = students;
  }, [students]);

  useEffect(() => {
    teachersRef.current = teachers;
  }, [teachers]);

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

  // Boot connection check & auto-reconnect when network returns
  useEffect(() => {
    void testConnection();
    const handleOnline = () => {
      void testConnection();
    };
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
    };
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
        setTeachers([]);
        setTodayRecords([]);
        setTodayTeacherRecords([]);
        setReportRecords([]);
        setTeacherReportRecords([]);
        setJournals([]);
        setClassSheets([]);
        setWeeklyPastRecords([]);
        setPendingCountOverride(0);
        reportCacheRef.current.clear();
        teacherReportCacheRef.current.clear();
        classSheetsCacheRef.current.clear();
        journalsLoadedForRef.current = null;
        catalogVersionLoadedRef.current = null;
        pendingLocalMutationAtRef.current = 0;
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

  const madrasahVersionMillis = madrasah?.updatedAt?.toMillis?.() ?? null;

  const commitLocalCatalog = useCallback(
    (nextClasses: ClassRoom[], nextStudents: Student[], nextTeachers?: Teacher[]) => {
      const sortedClasses = [...nextClasses].sort((a, b) => a.name.localeCompare(b.name));
      const sortedStudents = [...nextStudents].sort((a, b) => a.name.localeCompare(b.name));
      const sortedTeachers = [...(nextTeachers ?? teachersRef.current)].sort((a, b) =>
        a.name.localeCompare(b.name)
      );
      classesRef.current = sortedClasses;
      studentsRef.current = sortedStudents;
      teachersRef.current = sortedTeachers;
      setClasses(sortedClasses);
      setStudents(sortedStudents);
      setTeachers(sortedTeachers);
      if (activeMadrasahId) {
        void writeCatalogCache(
          activeMadrasahId,
          madrasahVersionMillis ?? 0,
          sortedClasses,
          sortedStudents,
          sortedTeachers
        );
      }
    },
    [activeMadrasahId, madrasahVersionMillis]
  );

  const touchMadrasahCatalog = useCallback(
    async (markLocalOptimistic = false) => {
      if (!activeMadrasahId || !isAdmin) return;
      if (markLocalOptimistic) {
        pendingLocalMutationAtRef.current = Date.now();
      }
      try {
        await updateDoc(doc(db, 'madrasahs', activeMadrasahId), {
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        pendingLocalMutationAtRef.current = 0;
        console.warn('Gagal memperbarui penanda versi katalog:', err);
      }
    },
    [activeMadrasahId, isAdmin]
  );

  const refreshCatalog = useCallback(
    async (force = false) => {
      if (!authReady || !uid || !activeMadrasahId || !isActiveMember) return;
      const versionMillis = madrasahVersionMillis ?? 0;
      const versionKey = `${activeMadrasahId}:${versionMillis}`;

      if (force) {
        pendingLocalMutationAtRef.current = 0;
      } else if (versionMillis > 0) {
        const cached = await readCatalogCache(activeMadrasahId);
        if (cached && cached.versionMillis === versionMillis) {
          const cachedTeachers = cached.teachers || [];
          classesRef.current = cached.classes;
          studentsRef.current = cached.students;
          teachersRef.current = cachedTeachers;
          setClasses(cached.classes);
          setStudents(cached.students);
          setTeachers(cachedTeachers);
          catalogVersionLoadedRef.current = versionKey;
          return;
        }
      }

      setCatalogRefreshing(true);
      try {
        const classesPath = `madrasahs/${activeMadrasahId}/classes`;
        const studentsPath = `madrasahs/${activeMadrasahId}/students`;
        const teachersPath = `madrasahs/${activeMadrasahId}/teachers`;
        const [classesSnap, studentsSnap, teachersSnap] = await Promise.all([
          getDocs(query(collection(db, classesPath), limit(100))),
          getDocs(query(collection(db, studentsPath), limit(500))),
          getDocs(query(collection(db, teachersPath), limit(300))),
        ]);
        const nextClasses = classesSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ClassRoom, 'id'>) }))
          .sort((a, b) => a.name.localeCompare(b.name));
        const nextStudents = studentsSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Student, 'id'>) }))
          .sort((a, b) => a.name.localeCompare(b.name));
        const nextTeachers = teachersSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Teacher, 'id'>) }))
          .sort((a, b) => a.name.localeCompare(b.name));
        classesRef.current = nextClasses;
        studentsRef.current = nextStudents;
        teachersRef.current = nextTeachers;
        setClasses(nextClasses);
        setStudents(nextStudents);
        setTeachers(nextTeachers);
        catalogVersionLoadedRef.current = versionKey;
        await writeCatalogCache(
          activeMadrasahId,
          versionMillis,
          nextClasses,
          nextStudents,
          nextTeachers
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, `madrasahs/${activeMadrasahId}/students`);
      } finally {
        setCatalogRefreshing(false);
      }
    },
    [authReady, uid, activeMadrasahId, isActiveMember, madrasahVersionMillis]
  );

  // Sync classes, students & teachers via IndexedDB cache keyed by madrasah.updatedAt
  useEffect(() => {
    if (!authReady || !uid || !activeMadrasahId || !isActiveMember) {
      setClasses([]);
      setStudents([]);
      setTeachers([]);
      catalogVersionLoadedRef.current = null;
      return;
    }
    if (!madrasahLoaded || !madrasah) return;

    const versionMillis = madrasahVersionMillis ?? 0;
    const versionKey = `${activeMadrasahId}:${versionMillis}`;
    if (catalogVersionLoadedRef.current === versionKey) return;

    // Advance cache token locally after this device's own admin edit (saves re-reading all docs)
    if (
      pendingLocalMutationAtRef.current > 0 &&
      Date.now() - pendingLocalMutationAtRef.current < 15000 &&
      versionMillis > 0 &&
      catalogVersionLoadedRef.current !== null &&
      catalogVersionLoadedRef.current.startsWith(`${activeMadrasahId}:`)
    ) {
      pendingLocalMutationAtRef.current = 0;
      catalogVersionLoadedRef.current = versionKey;
      void writeCatalogCache(
        activeMadrasahId,
        versionMillis,
        classesRef.current,
        studentsRef.current,
        teachersRef.current
      );
      return;
    }

    void refreshCatalog(false);
  }, [
    authReady,
    uid,
    activeMadrasahId,
    isActiveMember,
    madrasahLoaded,
    madrasah,
    madrasahVersionMillis,
    refreshCatalog,
  ]);

  // Today's student attendance real-time listener (bounded)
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

  // Today's teacher attendance real-time listener (bounded)
  useEffect(() => {
    if (!authReady || !uid || !activeMadrasahId || !isActiveMember) {
      setTodayTeacherRecords([]);
      return;
    }
    const path = `madrasahs/${activeMadrasahId}/teacherAttendance`;
    const q = query(
      collection(db, path),
      where('date', '==', todayDate),
      limit(300)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<TeacherAttendanceRecord, 'id'>),
        }));
        setTodayTeacherRecords(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [authReady, uid, activeMadrasahId, isActiveMember, todayDate]);

  // Shared 7-day cached one-time fetch (reused by both Dashboard chart and Reports view)
  const reportDates = useMemo(() => getPastNDates(7, selectedReportDate), [selectedReportDate]);
  const weeklyDates = useMemo(() => getPastNDates(7, todayDate), [todayDate]);

  const fetchPastSevenDayRecords = useCallback(
    async (endDate: string, force = false): Promise<AttendanceRecord[] | null> => {
      if (!authReady || !uid || !activeMadrasahId || !isActiveMember) return null;
      const cacheKey = `${activeMadrasahId}:${endDate}`;
      if (!force) {
        const cached = reportCacheRef.current.get(cacheKey);
        if (cached) return cached;
      }
      const pastOnlyDates = getPastNDates(7, endDate).filter((d) => d !== todayDate);
      if (pastOnlyDates.length === 0) {
        reportCacheRef.current.set(cacheKey, []);
        return [];
      }
      const path = `madrasahs/${activeMadrasahId}/attendance`;
      const snap = await getDocs(
        query(collection(db, path), where('date', 'in', pastOnlyDates), limit(1500))
      );
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AttendanceRecord, 'id'>),
      }));
      if (reportCacheRef.current.size >= 12) {
        const oldestKey = reportCacheRef.current.keys().next().value;
        if (oldestKey) reportCacheRef.current.delete(oldestKey);
      }
      reportCacheRef.current.set(cacheKey, list);
      return list;
    },
    [authReady, uid, activeMadrasahId, isActiveMember, todayDate]
  );

  const refreshReports = useCallback(
    async (force = false) => {
      if (!authReady || !uid || !activeMadrasahId || !isActiveMember) return;
      const path = `madrasahs/${activeMadrasahId}/attendance`;
      setReportsRefreshing(true);
      try {
        const list = await fetchPastSevenDayRecords(selectedReportDate, force);
        if (list !== null) {
          setReportRecords(list);
          if (selectedReportDate === todayDate) {
            setWeeklyPastRecords(list);
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, path);
      } finally {
        setReportsRefreshing(false);
      }
    },
    [authReady, uid, activeMadrasahId, isActiveMember, selectedReportDate, todayDate, fetchPastSevenDayRecords]
  );

  const refreshWeekly = useCallback(
    async (force = false) => {
      if (!authReady || !uid || !activeMadrasahId || !isActiveMember) return;
      const path = `madrasahs/${activeMadrasahId}/attendance`;
      setWeeklyRefreshing(true);
      try {
        const list = await fetchPastSevenDayRecords(todayDate, force);
        if (list !== null) {
          setWeeklyPastRecords(list);
          if (selectedReportDate === todayDate) {
            setReportRecords(list);
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, path);
      } finally {
        setWeeklyRefreshing(false);
      }
    },
    [authReady, uid, activeMadrasahId, isActiveMember, todayDate, selectedReportDate, fetchPastSevenDayRecords]
  );

  useEffect(() => {
    if (!authReady || !uid || !activeMadrasahId || !isActiveMember || activeView !== 'reports') {
      return;
    }
    void refreshReports(false);
  }, [authReady, uid, activeMadrasahId, isActiveMember, activeView, refreshReports]);

  useEffect(() => {
    if (!authReady || !uid || !activeMadrasahId || !isActiveMember || activeView !== 'dashboard') {
      return;
    }
    void refreshWeekly(false);
  }, [authReady, uid, activeMadrasahId, isActiveMember, activeView, refreshWeekly]);

  const displayedReportRecords = useMemo(() => {
    const includesToday = reportDates.includes(todayDate);
    const pastOnly = reportRecords.filter((r) => r.date !== todayDate);
    return includesToday ? [...pastOnly, ...todayRecords] : pastOnly;
  }, [reportDates, reportRecords, todayDate, todayRecords]);

  const displayedWeeklyRecords = useMemo(() => {
    const pastOnly = weeklyPastRecords.filter((r) => r.date !== todayDate);
    return [...pastOnly, ...todayRecords];
  }, [weeklyPastRecords, todayDate, todayRecords]);

  // Cached single-day teacher attendance fetch for historical dates
  const refreshTeacherRecords = useCallback(
    async (force = false) => {
      if (!authReady || !uid || !activeMadrasahId || !isActiveMember) return;
      if (selectedTeacherReportDate === todayDate) {
        setTeacherReportRecords([]);
        return;
      }
      const cacheKey = `${activeMadrasahId}:${selectedTeacherReportDate}`;
      if (!force) {
        const cached = teacherReportCacheRef.current.get(cacheKey);
        if (cached) {
          setTeacherReportRecords(cached);
          return;
        }
      }
      const path = `madrasahs/${activeMadrasahId}/teacherAttendance`;
      setTeacherRecordsRefreshing(true);
      try {
        const snap = await getDocs(
          query(
            collection(db, path),
            where('date', '==', selectedTeacherReportDate),
            limit(300)
          )
        );
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<TeacherAttendanceRecord, 'id'>),
        }));
        if (teacherReportCacheRef.current.size >= 16) {
          const oldestKey = teacherReportCacheRef.current.keys().next().value;
          if (oldestKey) teacherReportCacheRef.current.delete(oldestKey);
        }
        teacherReportCacheRef.current.set(cacheKey, list);
        setTeacherReportRecords(list);
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, path);
      } finally {
        setTeacherRecordsRefreshing(false);
      }
    },
    [authReady, uid, activeMadrasahId, isActiveMember, selectedTeacherReportDate, todayDate]
  );

  useEffect(() => {
    if (!authReady || !uid || !activeMadrasahId || !isActiveMember || activeView !== 'teachers') {
      return;
    }
    void refreshTeacherRecords(false);
  }, [authReady, uid, activeMadrasahId, isActiveMember, activeView, refreshTeacherRecords]);

  const displayedTeacherRecords = useMemo(
    () => (selectedTeacherReportDate === todayDate ? todayTeacherRecords : teacherReportRecords),
    [selectedTeacherReportDate, todayDate, todayTeacherRecords, teacherReportRecords]
  );

  // Teaching Journals one-time cached fetch (bounded)
  const refreshJournals = useCallback(
    async (force = false) => {
      if (!authReady || !uid || !activeMadrasahId || !isActiveMember) return;
      if (!force && journalsLoadedForRef.current === activeMadrasahId) return;
      const path = `madrasahs/${activeMadrasahId}/teachingJournals`;
      setJournalsRefreshing(true);
      try {
        const snap = await getDocs(query(collection(db, path), limit(150)));
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<TeachingJournal, 'id'>),
          }))
          .sort((a, b) => {
            if (a.date !== b.date) return b.date.localeCompare(a.date);
            return b.lessonHours.localeCompare(a.lessonHours);
          });
        setJournals(list);
        journalsLoadedForRef.current = activeMadrasahId;
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, path);
      } finally {
        setJournalsRefreshing(false);
      }
    },
    [authReady, uid, activeMadrasahId, isActiveMember]
  );

  const refreshClassSheets = useCallback(
    async (force = false) => {
      if (!authReady || !uid || !activeMadrasahId || !isActiveMember) return;
      const cacheKey = `${activeMadrasahId}:${selectedJournalDate}`;
      if (!force) {
        const cached = classSheetsCacheRef.current.get(cacheKey);
        if (cached) {
          setClassSheets(cached);
          return;
        }
      }
      const path = `madrasahs/${activeMadrasahId}/classAttendance`;
      setClassSheetsRefreshing(true);
      try {
        const snap = await getDocs(
          query(collection(db, path), where('date', '==', selectedJournalDate), limit(100))
        );
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ClassAttendanceSheet, 'id'>),
        }));
        if (classSheetsCacheRef.current.size >= 24) {
          const oldestKey = classSheetsCacheRef.current.keys().next().value;
          if (oldestKey) classSheetsCacheRef.current.delete(oldestKey);
        }
        classSheetsCacheRef.current.set(cacheKey, list);
        setClassSheets(list);
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, path);
      } finally {
        setClassSheetsRefreshing(false);
      }
    },
    [authReady, uid, activeMadrasahId, isActiveMember, selectedJournalDate]
  );

  useEffect(() => {
    if (!authReady || !uid || !activeMadrasahId || !isActiveMember || activeView !== 'journal') {
      return;
    }
    void refreshJournals(false);
    void refreshClassSheets(false);
  }, [authReady, uid, activeMadrasahId, isActiveMember, activeView, refreshJournals, refreshClassSheets]);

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

  // All registered users listener (strictly super admin only & only active in Settings)
  useEffect(() => {
    if (!authReady || !uid || !isSuperAdmin || !isActiveMember || activeView !== 'settings') {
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
  }, [authReady, uid, isSuperAdmin, isActiveMember, activeView]);

  // Lightweight 1-read count outside Settings to keep pending badge accurate without full listener
  useEffect(() => {
    if (!authReady || !uid || !isSuperAdmin || !isActiveMember || activeView === 'settings') {
      return;
    }
    let active = true;
    void getCountFromServer(
      query(collection(db, 'users'), where('accessStatus', '==', 'pending'))
    )
      .then((snap) => {
        if (active) setPendingCountOverride(snap.data().count);
      })
      .catch((err) => {
        console.warn('Gagal memuat jumlah antrean izin:', err);
        if (active) setPendingCountOverride(0);
      });
    return () => {
      active = false;
    };
  }, [authReady, uid, isSuperAdmin, isActiveMember, activeView]);

  const pendingAccessCount = useMemo(() => {
    if (!isSuperAdmin) return 0;
    if (activeView === 'settings') {
      return allUsers.filter(
        (u) =>
          u.email.toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() &&
          (u.accessStatus === 'pending' || !u.accessStatus)
      ).length;
    }
    return pendingCountOverride;
  }, [allUsers, isSuperAdmin, activeView, pendingCountOverride]);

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
    const displayName = clipString(user.displayName || 'Admin Sekolah', FIELD_LIMITS.maxDisplayName);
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
      showToast('success', `Ruang sekolah ${payload.name} siap digunakan.`);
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

      const isNewlyApproved =
        accessStatus === 'approved' && targetUser.accessStatus !== 'approved';
      batch.update(targetUserRef, {
        role,
        accessStatus,
        madrasahId: madrasah.id,
        ...(isNewlyApproved ? { approvedAt: now } : {}),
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
      await touchMadrasahCatalog();
      await refreshCatalog(true);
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
      displayedReportRecords.find((r) => r.id === docId) ||
      todayRecords.find((r) => r.id === docId);

    const safeNote = clipString(payload.note, FIELD_LIMITS.maxNote);
    try {
      if (existingRec) {
        await updateDoc(docRef, {
          status: payload.status,
          checkInTime: payload.checkInTime,
          checkOutTime: payload.checkOutTime,
          method: 'manual',
          note: safeNote,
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
          note: safeNote,
          recordedBy: user.uid,
          recordedByName: actorName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      if (payload.date !== todayDate) {
        const updatedRecord: AttendanceRecord = {
          id: docId,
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
          note: safeNote,
          recordedBy: existingRec?.recordedBy || user.uid,
          recordedByName: actorName,
        };
        setReportRecords((prev) => [
          ...prev.filter((r) => r.id !== docId),
          updatedRecord,
        ]);
        if (weeklyDates.includes(payload.date)) {
          setWeeklyPastRecords((prev) => [
            ...prev.filter((r) => r.id !== docId),
            updatedRecord,
          ]);
        }
        for (const [key, list] of reportCacheRef.current.entries()) {
          const [keyMadrasahId, keyEndDate] = key.split(':');
          if (keyMadrasahId !== madrasah.id || !keyEndDate) continue;
          if (getPastNDates(7, keyEndDate).includes(payload.date)) {
            reportCacheRef.current.set(key, [
              ...list.filter((r) => r.id !== docId),
              updatedRecord,
            ]);
          }
        }
      }
      showToast('success', `Status ${payload.student.name} disimpan (${STATUS_META[payload.status].label}).`);
    } catch (err) {
      showToast('error', formatReadableFirestoreError(err));
      handleFirestoreError(err, OperationType.WRITE, `madrasahs/${madrasah.id}/attendance/${docId}`);
    }
  };

  // Seed Sample Teachers (one-click, 3 docs)
  const handleSeedTeachers = async () => {
    if (!madrasah || !user || !isAdmin) return;
    setSeeding(true);
    try {
      const res = await seedSampleTeachersData(madrasah.id, user.uid);
      await touchMadrasahCatalog();
      await refreshCatalog(true);
      showToast('success', `Berhasil menambahkan ${res.teachersCreated} data guru contoh.`);
    } catch (err) {
      showToast('error', formatReadableFirestoreError(err));
    } finally {
      setSeeding(false);
    }
  };

  // Teacher CRUD
  const handleSaveTeacher = async (payload: {
    id?: string;
    nip: string;
    name: string;
    gender: Gender;
    subject: string;
    phone: string;
    status: TeacherStatus;
  }) => {
    if (!madrasah || !user) return;
    const safeNip = clipString(payload.nip.trim(), FIELD_LIMITS.maxTeacherNip);
    const safeName = clipString(payload.name.trim(), FIELD_LIMITS.maxDisplayName);
    const safeSubject = clipString(payload.subject.trim(), FIELD_LIMITS.maxSubject);
    const safePhone = payload.phone.trim().slice(0, FIELD_LIMITS.maxParentPhone);
    const teacherId =
      payload.id || `g-${sanitizeSlugId(safeNip || safeName, 'gru')}`.slice(0, FIELD_LIMITS.maxId);
    const ref = doc(db, 'madrasahs', madrasah.id, 'teachers', teacherId);
    const qrCode = buildTeacherQrCode(madrasah.id, safeNip || teacherId);

    try {
      if (payload.id) {
        const existing = teachersRef.current.find((t) => t.id === teacherId);
        await updateDoc(ref, {
          nip: safeNip,
          name: safeName,
          gender: payload.gender,
          subject: safeSubject,
          phone: safePhone,
          qrCode,
          status: payload.status,
          updatedAt: serverTimestamp(),
        });
        const nextTeacher: Teacher = {
          id: teacherId,
          nip: safeNip,
          name: safeName,
          gender: payload.gender,
          subject: safeSubject,
          phone: safePhone,
          qrCode,
          status: payload.status,
          createdBy: existing?.createdBy || user.uid,
        };
        commitLocalCatalog(classesRef.current, studentsRef.current, [
          ...teachersRef.current.filter((t) => t.id !== teacherId),
          nextTeacher,
        ]);
        await touchMadrasahCatalog(true);
        showToast('success', `Data guru ${safeName} diperbarui.`);
      } else {
        await setDoc(ref, {
          nip: safeNip,
          name: safeName,
          gender: payload.gender,
          subject: safeSubject,
          phone: safePhone,
          qrCode,
          status: payload.status,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const nextTeacher: Teacher = {
          id: teacherId,
          nip: safeNip,
          name: safeName,
          gender: payload.gender,
          subject: safeSubject,
          phone: safePhone,
          qrCode,
          status: payload.status,
          createdBy: user.uid,
        };
        commitLocalCatalog(classesRef.current, studentsRef.current, [
          ...teachersRef.current.filter((t) => t.id !== teacherId),
          nextTeacher,
        ]);
        await touchMadrasahCatalog(true);
        showToast('success', `Guru ${safeName} berhasil ditambahkan.`);
      }
    } catch (err) {
      showToast('error', formatReadableFirestoreError(err));
      throw err;
    }
  };

  const handleDeleteTeacher = async (teacher: Teacher) => {
    if (!madrasah) return;
    try {
      await deleteDoc(doc(db, 'madrasahs', madrasah.id, 'teachers', teacher.id));
      commitLocalCatalog(
        classesRef.current,
        studentsRef.current,
        teachersRef.current.filter((t) => t.id !== teacher.id)
      );
      await touchMadrasahCatalog(true);
      showToast('success', `Data guru ${teacher.name} dihapus.`);
    } catch (err) {
      showToast('error', formatReadableFirestoreError(err));
    }
  };

  // Record Teacher QR Scan Attendance
  const handleRecordTeacherScan = async (
    teacher: Teacher,
    mode: ScanMode
  ): Promise<{ outcome: 'created' | 'checked_out' | 'already_in' | 'already_out'; statusLabel: string; time: string }> => {
    if (!madrasah || !user || !effectiveMembership) {
      throw new Error('Sesi belum siap.');
    }
    const actorName = clipString(effectiveMembership.displayName, FIELD_LIMITS.maxDisplayName);
    const nowTime = getCurrentTimeHHMM();
    const docId = `${todayDate}_${teacher.id}`;
    const docRef = doc(db, 'madrasahs', madrasah.id, 'teacherAttendance', docId);
    const existingRec = todayTeacherRecords.find((r) => r.id === docId);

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
          teacherId: teacher.id,
          nip: teacher.nip || '',
          teacherName: teacher.name,
          subject: teacher.subject || '',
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
          const computedStatus = determineCheckInStatus(nowTime, madrasah.lateAfterTime);
          await setDoc(docRef, {
            teacherId: teacher.id,
            nip: teacher.nip || '',
            teacherName: teacher.name,
            subject: teacher.subject || '',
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
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `madrasahs/${madrasah.id}/teacherAttendance/${docId}`
      );
    }
  };

  // Manual Teacher Attendance Edit from TeachersView
  const handleManualTeacherAttendance = async (payload: {
    teacher: Teacher;
    date: string;
    status: AttendanceStatus;
    checkInTime: string;
    checkOutTime: string;
    note: string;
  }) => {
    if (!madrasah || !user || !effectiveMembership) return;
    const actorName = clipString(effectiveMembership.displayName, FIELD_LIMITS.maxDisplayName);
    const docId = `${payload.date}_${payload.teacher.id}`;
    const docRef = doc(db, 'madrasahs', madrasah.id, 'teacherAttendance', docId);
    const existingRec =
      displayedTeacherRecords.find((r) => r.id === docId) ||
      todayTeacherRecords.find((r) => r.id === docId);

    const safeNote = clipString(payload.note, FIELD_LIMITS.maxNote);
    try {
      if (existingRec) {
        await updateDoc(docRef, {
          status: payload.status,
          checkInTime: payload.checkInTime,
          checkOutTime: payload.checkOutTime,
          method: 'manual',
          note: safeNote,
          recordedByName: actorName,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(docRef, {
          teacherId: payload.teacher.id,
          nip: payload.teacher.nip || '',
          teacherName: payload.teacher.name,
          subject: payload.teacher.subject || '',
          date: payload.date,
          status: payload.status,
          checkInTime: payload.checkInTime,
          checkOutTime: payload.checkOutTime,
          method: 'manual',
          note: safeNote,
          recordedBy: user.uid,
          recordedByName: actorName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      if (payload.date !== todayDate) {
        const updatedRecord: TeacherAttendanceRecord = {
          id: docId,
          teacherId: payload.teacher.id,
          nip: payload.teacher.nip || '',
          teacherName: payload.teacher.name,
          subject: payload.teacher.subject || '',
          date: payload.date,
          status: payload.status,
          checkInTime: payload.checkInTime,
          checkOutTime: payload.checkOutTime,
          method: 'manual',
          note: safeNote,
          recordedBy: existingRec?.recordedBy || user.uid,
          recordedByName: actorName,
        };
        setTeacherReportRecords((prev) => [
          ...prev.filter((r) => r.id !== docId),
          updatedRecord,
        ]);
        const cacheKey = `${madrasah.id}:${payload.date}`;
        const cachedList = teacherReportCacheRef.current.get(cacheKey);
        if (cachedList) {
          teacherReportCacheRef.current.set(cacheKey, [
            ...cachedList.filter((r) => r.id !== docId),
            updatedRecord,
          ]);
        }
      }
      showToast(
        'success',
        `Absensi ${payload.teacher.name} disimpan (${STATUS_META[payload.status].label}).`
      );
    } catch (err) {
      showToast('error', formatReadableFirestoreError(err));
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `madrasahs/${madrasah.id}/teacherAttendance/${docId}`
      );
    }
  };

  // Standalone class attendance upsert (completely separated from QR attendance collection!)
  const upsertClassAttendanceSheet = async (
    date: string,
    cls: ClassRoom,
    attendanceMap: Record<string, AttendanceStatus>,
    sourceLabel: string
  ): Promise<number> => {
    if (!madrasah || !user || !effectiveMembership) return 0;
    const actorName = clipString(effectiveMembership.displayName, FIELD_LIMITS.maxDisplayName);
    const safeSource = clipString(sourceLabel, FIELD_LIMITS.maxSourceLabel);
    const sheetId = `${date}_${cls.id}`;
    const sheetRef = doc(db, 'madrasahs', madrasah.id, 'classAttendance', sheetId);

    const statusValues = Object.values(attendanceMap);
    const hadirCount = statusValues.filter((s) => s === 'hadir').length;
    const terlambatCount = statusValues.filter((s) => s === 'terlambat').length;
    const izinCount = statusValues.filter((s) => s === 'izin').length;
    const sakitCount = statusValues.filter((s) => s === 'sakit').length;
    const alfaCount = statusValues.filter((s) => s === 'alfa').length;
    const totalStudents = statusValues.length;

    const existingSnap = await getDoc(sheetRef);
    const now = serverTimestamp();
    const mutableFields = {
      className: clipString(cls.name, FIELD_LIMITS.maxClassName),
      sourceLabel: safeSource,
      totalStudents,
      hadirCount,
      terlambatCount,
      izinCount,
      sakitCount,
      alfaCount,
      attendanceMap,
      recordedByName: actorName,
      updatedAt: now,
    };

    if (existingSnap.exists()) {
      await updateDoc(sheetRef, mutableFields);
    } else {
      await setDoc(sheetRef, {
        date,
        classId: cls.id,
        ...mutableFields,
        recordedBy: user.uid,
        createdAt: now,
      });
    }

    const nextSheet: ClassAttendanceSheet = {
      id: sheetId,
      date,
      classId: cls.id,
      className: mutableFields.className,
      sourceLabel: safeSource,
      totalStudents,
      hadirCount,
      terlambatCount,
      izinCount,
      sakitCount,
      alfaCount,
      attendanceMap,
      recordedBy: existingSnap.exists()
        ? (existingSnap.data() as ClassAttendanceSheet).recordedBy
        : user.uid,
      recordedByName: actorName,
    };

    const cacheKey = `${madrasah.id}:${date}`;
    const prevCached = classSheetsCacheRef.current.get(cacheKey) || [];
    const nextCached = [...prevCached.filter((sh) => sh.id !== sheetId), nextSheet];
    classSheetsCacheRef.current.set(cacheKey, nextCached);
    if (selectedJournalDate === date) {
      setClassSheets((prev) => [...prev.filter((sh) => sh.id !== sheetId), nextSheet]);
    }

    return totalStudents;
  };

  // Save Teaching Journal + Optional Auto-Sync strictly to Standalone Class Attendance
  const handleSaveJournal = async (payload: SaveJournalPayload) => {
    if (!madrasah || !user || !effectiveMembership) return;
    const actorName = clipString(effectiveMembership.displayName, FIELD_LIMITS.maxDisplayName);
    const subjectSlug = sanitizeSlugId(payload.subject, 'mapel').slice(0, 28);
    const hoursSlug = sanitizeSlugId(payload.lessonHours, 'jam').slice(0, 14);
    const journalId =
      payload.id ||
      `${payload.date}_${payload.classId.slice(0, 24)}_${subjectSlug}_${hoursSlug}`.slice(0, 120);
    const journalRef = doc(db, 'madrasahs', madrasah.id, 'teachingJournals', journalId);

    const statusValues = Object.values(payload.attendanceMap);
    const hadirCount = statusValues.filter((s) => s === 'hadir').length;
    const terlambatCount = statusValues.filter((s) => s === 'terlambat').length;
    const izinCount = statusValues.filter((s) => s === 'izin').length;
    const sakitCount = statusValues.filter((s) => s === 'sakit').length;
    const alfaCount = statusValues.filter((s) => s === 'alfa').length;
    const totalStudents = statusValues.length;

    try {
      const existingSnap = await getDoc(journalRef);
      const now = serverTimestamp();

      const mutableFields = {
        className: clipString(payload.className, FIELD_LIMITS.maxClassName),
        subject: clipString(payload.subject, FIELD_LIMITS.maxJournalSubject),
        lessonHours: clipString(payload.lessonHours, FIELD_LIMITS.maxLessonHours),
        teacherId: payload.teacherId ? payload.teacherId.slice(0, FIELD_LIMITS.maxId) : '',
        teacherName: clipString(payload.teacherName, FIELD_LIMITS.maxDisplayName),
        topic: clipString(payload.topic, FIELD_LIMITS.maxTopic),
        activity: clipString(payload.activity, FIELD_LIMITS.maxActivity),
        notes: clipString(payload.notes, FIELD_LIMITS.maxJournalNotes),
        totalStudents,
        hadirCount,
        terlambatCount,
        izinCount,
        sakitCount,
        alfaCount,
        syncedToClass: payload.syncToClass,
        attendanceMap: payload.attendanceMap,
        recordedByName: actorName,
        updatedAt: now,
      };

      if (existingSnap.exists()) {
        await updateDoc(journalRef, mutableFields);
      } else {
        await setDoc(journalRef, {
          date: payload.date,
          classId: payload.classId,
          ...mutableFields,
          recordedBy: user.uid,
          createdAt: now,
        });
      }

      let syncedCount = 0;
      if (payload.syncToClass) {
        const cls = classesRef.current.find((c) => c.id === payload.classId);
        if (cls) {
          syncedCount = await upsertClassAttendanceSheet(
            payload.date,
            cls,
            payload.attendanceMap,
            `Sinkron Mapel: ${mutableFields.subject} (Jam ${mutableFields.lessonHours})`
          );
        }
      }

      const nextJournal: TeachingJournal = {
        id: journalId,
        date: payload.date,
        classId: payload.classId,
        className: mutableFields.className,
        subject: mutableFields.subject,
        lessonHours: mutableFields.lessonHours,
        teacherId: mutableFields.teacherId,
        teacherName: mutableFields.teacherName,
        topic: mutableFields.topic,
        activity: mutableFields.activity,
        notes: mutableFields.notes,
        totalStudents,
        hadirCount,
        terlambatCount,
        izinCount,
        sakitCount,
        alfaCount,
        syncedToClass: payload.syncToClass,
        attendanceMap: payload.attendanceMap,
        recordedBy: existingSnap.exists()
          ? (existingSnap.data() as TeachingJournal).recordedBy
          : user.uid,
        recordedByName: actorName,
      };

      setJournals((prev) =>
        [...prev.filter((j) => j.id !== journalId), nextJournal].sort((a, b) => {
          if (a.date !== b.date) return b.date.localeCompare(a.date);
          return b.lessonHours.localeCompare(a.lessonHours);
        })
      );

      showToast(
        'success',
        payload.syncToClass
          ? `Jurnal ${mutableFields.subject} disimpan & tersinkron ke Daftar Hadir Kelas (${syncedCount} siswa).`
          : `Jurnal mengajar ${mutableFields.subject} berhasil disimpan.`
      );
    } catch (err) {
      showToast('error', formatReadableFirestoreError(err));
      throw err;
    }
  };

  const handleDeleteJournal = async (journal: TeachingJournal) => {
    if (!madrasah) return;
    try {
      await deleteDoc(doc(db, 'madrasahs', madrasah.id, 'teachingJournals', journal.id));
      setJournals((prev) => prev.filter((j) => j.id !== journal.id));
      showToast('success', `Jurnal ${journal.subject} (${journal.className}) dihapus.`);
    } catch (err) {
      showToast('error', formatReadableFirestoreError(err));
    }
  };

  const handleSaveClassAttendance = async (
    date: string,
    cls: ClassRoom,
    attendanceMap: Record<string, AttendanceStatus>,
    sourceLabel: string
  ) => {
    try {
      const count = await upsertClassAttendanceSheet(date, cls, attendanceMap, sourceLabel);
      showToast('success', `Daftar hadir kelas ${cls.name} disimpan (${count} siswa).`);
    } catch (err) {
      showToast('error', formatReadableFirestoreError(err));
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
        const nextClass: ClassRoom = {
          id: classId,
          name: clipString(payload.name, FIELD_LIMITS.maxClassName),
          grade: clipString(payload.grade, FIELD_LIMITS.maxGrade),
          homeroomTeacher: clipString(payload.homeroomTeacher, FIELD_LIMITS.maxDisplayName),
          academicYear: clipString(payload.academicYear, FIELD_LIMITS.maxAcademicYear),
          createdBy: classesRef.current.find((c) => c.id === classId)?.createdBy || user.uid,
        };
        await updateDoc(ref, {
          name: nextClass.name,
          grade: nextClass.grade,
          homeroomTeacher: nextClass.homeroomTeacher,
          academicYear: nextClass.academicYear,
          updatedAt: serverTimestamp(),
        });
        commitLocalCatalog(
          [...classesRef.current.filter((c) => c.id !== classId), nextClass],
          studentsRef.current
        );
        await touchMadrasahCatalog(true);
        showToast('success', `Kelas ${payload.name} diperbarui.`);
      } else {
        const nextClass: ClassRoom = {
          id: classId,
          name: clipString(payload.name, FIELD_LIMITS.maxClassName),
          grade: clipString(payload.grade, FIELD_LIMITS.maxGrade),
          homeroomTeacher: clipString(payload.homeroomTeacher, FIELD_LIMITS.maxDisplayName),
          academicYear: clipString(payload.academicYear, FIELD_LIMITS.maxAcademicYear),
          createdBy: user.uid,
        };
        await setDoc(ref, {
          name: nextClass.name,
          grade: nextClass.grade,
          homeroomTeacher: nextClass.homeroomTeacher,
          academicYear: nextClass.academicYear,
          createdBy: nextClass.createdBy,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        commitLocalCatalog(
          [...classesRef.current.filter((c) => c.id !== classId), nextClass],
          studentsRef.current
        );
        await touchMadrasahCatalog(true);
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
      commitLocalCatalog(
        classesRef.current.filter((c) => c.id !== cls.id),
        studentsRef.current
      );
      await touchMadrasahCatalog(true);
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
    parentPhone?: string;
  }) => {
    if (!madrasah || !user) return;
    const studentId = payload.id || `s-${sanitizeSlugId(payload.nisn, 'std')}`.slice(0, FIELD_LIMITS.maxId);
    const ref = doc(db, 'madrasahs', madrasah.id, 'students', studentId);
    const qrCode = buildStudentQrCode(madrasah.id, payload.nisn);
    const cleanPhone =
      payload.parentPhone !== undefined
        ? payload.parentPhone.trim().slice(0, FIELD_LIMITS.maxParentPhone)
        : undefined;

    try {
      if (payload.id) {
        const existing = studentsRef.current.find((s) => s.id === studentId);
        const safeNisn = clipString(payload.nisn, FIELD_LIMITS.maxNisn);
        const safeName = clipString(payload.name, FIELD_LIMITS.maxDisplayName);
        const safeClassName = clipString(payload.className, FIELD_LIMITS.maxClassName);
        const updatePayload: Record<string, unknown> = {
          nisn: safeNisn,
          name: safeName,
          gender: payload.gender,
          classId: payload.classId,
          className: safeClassName,
          qrCode,
          status: payload.status,
          updatedAt: serverTimestamp(),
        };
        if (cleanPhone !== undefined) {
          updatePayload.parentPhone = cleanPhone;
        }
        await updateDoc(ref, updatePayload);
        const nextStudent: Student = {
          id: studentId,
          nisn: safeNisn,
          name: safeName,
          gender: payload.gender,
          classId: payload.classId,
          className: safeClassName,
          qrCode,
          status: payload.status,
          ...(cleanPhone !== undefined
            ? cleanPhone
              ? { parentPhone: cleanPhone }
              : {}
            : existing?.parentPhone
            ? { parentPhone: existing.parentPhone }
            : {}),
          createdBy: existing?.createdBy || user.uid,
        };
        commitLocalCatalog(classesRef.current, [
          ...studentsRef.current.filter((s) => s.id !== studentId),
          nextStudent,
        ]);
        await touchMadrasahCatalog(true);
        showToast('success', `Data siswa ${payload.name} diperbarui.`);
      } else {
        const safeNisn = clipString(payload.nisn, FIELD_LIMITS.maxNisn);
        const safeName = clipString(payload.name, FIELD_LIMITS.maxDisplayName);
        const safeClassName = clipString(payload.className, FIELD_LIMITS.maxClassName);
        await setDoc(ref, {
          nisn: safeNisn,
          name: safeName,
          gender: payload.gender,
          classId: payload.classId,
          className: safeClassName,
          qrCode,
          status: 'aktif',
          ...(cleanPhone ? { parentPhone: cleanPhone } : {}),
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const nextStudent: Student = {
          id: studentId,
          nisn: safeNisn,
          name: safeName,
          gender: payload.gender,
          classId: payload.classId,
          className: safeClassName,
          qrCode,
          status: 'aktif',
          ...(cleanPhone ? { parentPhone: cleanPhone } : {}),
          createdBy: user.uid,
        };
        commitLocalCatalog(classesRef.current, [
          ...studentsRef.current.filter((s) => s.id !== studentId),
          nextStudent,
        ]);
        await touchMadrasahCatalog(true);
        showToast('success', `Siswa ${payload.name} berhasil ditambahkan.`);
      }
    } catch (err) {
      showToast('error', formatReadableFirestoreError(err));
      throw err;
    }
  };

  const handleDeleteStudent = async (student: Student) => {
    if (!madrasah) return;
    try {
      await deleteDoc(doc(db, 'madrasahs', madrasah.id, 'students', student.id));
      commitLocalCatalog(
        classesRef.current,
        studentsRef.current.filter((s) => s.id !== student.id)
      );
      await touchMadrasahCatalog(true);
      showToast('success', `Siswa ${student.name} dihapus.`);
    } catch (err) {
      showToast('error', formatReadableFirestoreError(err));
    }
  };

  // Bulk import teachers from Excel/CSV template
  const handleBulkImportTeachers = async (
    rows: ParsedTeacherImportRow[],
    updateExisting: boolean
  ) => {
    if (!madrasah || !user || !isAdmin || rows.length === 0) return;

    const existingByNip = new Map<string, Teacher>();
    const existingById = new Map<string, Teacher>();
    const existingByName = new Map<string, Teacher>();
    for (const t of teachersRef.current) {
      if (t.nip && t.nip.trim()) {
        existingByNip.set(t.nip.replace(/\s+/g, '').toLowerCase(), t);
      }
      existingById.set(t.id, t);
      existingByName.set(t.name.trim().toLowerCase(), t);
    }

    const CHUNK_SIZE = 200;
    let addedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;

    try {
      for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
        const chunk = rows.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        const now = serverTimestamp();
        let opsInBatch = 0;

        for (const row of chunk) {
          const safeNip = clipString(row.nip.trim(), FIELD_LIMITS.maxTeacherNip);
          const safeName = clipString(row.name.trim(), FIELD_LIMITS.maxDisplayName);
          const safeSubject = clipString(row.subject.trim(), FIELD_LIMITS.maxSubject);
          const safePhone = row.phone.trim().slice(0, FIELD_LIMITS.maxParentPhone);
          const nipKey = safeNip.replace(/\s+/g, '').toLowerCase();
          const deterministicId = `g-${sanitizeSlugId(safeNip || safeName, 'gru')}`.slice(
            0,
            FIELD_LIMITS.maxId
          );

          const matchedExisting = safeNip
            ? existingByNip.get(nipKey) || existingById.get(deterministicId)
            : existingById.get(deterministicId) || existingByName.get(safeName.toLowerCase());

          if (matchedExisting) {
            if (!updateExisting) {
              skippedCount += 1;
              continue;
            }
            const qrCode = buildTeacherQrCode(madrasah.id, safeNip || matchedExisting.id);
            batch.update(doc(db, 'madrasahs', madrasah.id, 'teachers', matchedExisting.id), {
              nip: safeNip,
              name: safeName,
              gender: row.gender,
              subject: safeSubject,
              phone: safePhone,
              qrCode,
              status: row.status,
              updatedAt: now,
            });
            updatedCount += 1;
            opsInBatch += 1;
          } else {
            const qrCode = buildTeacherQrCode(madrasah.id, safeNip || deterministicId);
            batch.set(doc(db, 'madrasahs', madrasah.id, 'teachers', deterministicId), {
              nip: safeNip,
              name: safeName,
              gender: row.gender,
              subject: safeSubject,
              phone: safePhone,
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

      await touchMadrasahCatalog();
      await refreshCatalog(true);
      const parts: string[] = [];
      if (addedCount > 0) parts.push(`${addedCount} guru baru`);
      if (updatedCount > 0) parts.push(`${updatedCount} diperbarui`);
      if (skippedCount > 0) parts.push(`${skippedCount} dilewati`);
      showToast(
        'success',
        parts.length > 0 ? `Impor selesai: ${parts.join(', ')}.` : 'Tidak ada data guru yang berubah.'
      );
    } catch (err) {
      const msg = formatReadableFirestoreError(err);
      showToast('error', msg);
      throw new Error(msg);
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
              ...(row.parentPhone !== undefined ? { parentPhone: row.parentPhone } : {}),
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
              ...(row.parentPhone ? { parentPhone: row.parentPhone } : {}),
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

      await touchMadrasahCatalog();
      await refreshCatalog(true);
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
      pendingLocalMutationAtRef.current = Date.now();
      await updateDoc(doc(db, 'madrasahs', madrasah.id), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      if ('logoUrl' in payload && Object.keys(payload).length === 1) {
        showToast(
          'success',
          payload.logoUrl ? 'Logo sekolah berhasil diperbarui.' : 'Logo sekolah dikembalikan ke bawaan.'
        );
      } else {
        showToast('success', 'Pengaturan sekolah berhasil disimpan.');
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
            error="Data ruang sekolah tidak ditemukan. Silakan siapkan ulang ruang sekolah Anda."
          />
        );
      }
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-sm w-full bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4">
            <AlertCircle className="mx-auto h-8 w-8 text-rose-600" />
            <div>
              <h1 className="text-base font-semibold text-slate-900">Ruang Sekolah Tidak Ditemukan</h1>
              <p className="mt-1 text-xs text-slate-600">
                Hubungi admin utama <span className="font-mono">{BOOTSTRAPPED_ADMIN_EMAIL}</span> untuk memastikan ruang sekolah aktif.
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
          <p className="mt-3 text-sm text-slate-600">Menyiapkan data sekolah...</p>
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
            weeklyRecords={displayedWeeklyRecords}
            weeklyDates={weeklyDates}
            weeklyRefreshing={weeklyRefreshing}
            onRefreshWeekly={() => refreshWeekly(true)}
            todayDate={todayDate}
            teacherCount={teachers.filter((t) => t.status === 'aktif').length}
            teacherPresentCount={
              todayTeacherRecords.filter((r) => r.status === 'hadir' || r.status === 'terlambat')
                .length
            }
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
            teachers={teachers}
            todayRecords={todayRecords}
            todayTeacherRecords={todayTeacherRecords}
            todayDate={todayDate}
            onRecordScan={handleRecordScan}
            onRecordTeacherScan={handleRecordTeacherScan}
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
            onDeleteStudent={handleDeleteStudent}
            onBulkImport={handleBulkImportStudents}
            onSeedDemo={handleSeedDemo}
            seeding={seeding}
            onRefreshCatalog={() => refreshCatalog(true)}
            refreshing={catalogRefreshing}
          />
        )}

        {activeView === 'journal' && (
          <JournalView
            madrasah={madrasah}
            classes={classes}
            students={students}
            teachers={teachers}
            journals={journals}
            selectedDate={selectedJournalDate}
            onChangeDate={setSelectedJournalDate}
            classSheets={classSheets}
            defaultTeacherName={effectiveMembership.displayName}
            currentUid={user.uid}
            isAdmin={isAdmin}
            onSaveJournal={handleSaveJournal}
            onDeleteJournal={handleDeleteJournal}
            onSaveClassAttendance={handleSaveClassAttendance}
            onRefreshJournals={() => refreshJournals(true)}
            journalsRefreshing={journalsRefreshing}
            onRefreshClassSheets={() => refreshClassSheets(true)}
            classSheetsRefreshing={classSheetsRefreshing}
          />
        )}

        {activeView === 'teachers' && (
          <TeachersView
            madrasah={madrasah}
            teachers={teachers}
            records={displayedTeacherRecords}
            selectedDate={selectedTeacherReportDate}
            onChangeDate={setSelectedTeacherReportDate}
            isAdmin={isAdmin}
            onSaveTeacher={handleSaveTeacher}
            onDeleteTeacher={handleDeleteTeacher}
            onBulkImport={handleBulkImportTeachers}
            onManualAttendance={handleManualTeacherAttendance}
            onSeedTeachers={handleSeedTeachers}
            seeding={seeding}
            onRefreshCatalog={() => refreshCatalog(true)}
            catalogRefreshing={catalogRefreshing}
            onRefreshRecords={() => refreshTeacherRecords(true)}
            recordsRefreshing={teacherRecordsRefreshing}
          />
        )}

        {activeView === 'reports' && (
          <ReportsView
            madrasah={madrasah}
            classes={classes}
            students={students}
            records={displayedReportRecords}
            selectedDate={selectedReportDate}
            onChangeDate={setSelectedReportDate}
            onManualAttendance={handleManualAttendance}
            isAdmin={isAdmin}
            onRefresh={() => refreshReports(true)}
            refreshing={reportsRefreshing}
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
            onRestoreComplete={async () => {
              reportCacheRef.current.clear();
              teacherReportCacheRef.current.clear();
              classSheetsCacheRef.current.clear();
              journalsLoadedForRef.current = null;
              setWeeklyPastRecords([]);
              setReportRecords([]);
              setTeacherReportRecords([]);
              setJournals([]);
              setClassSheets([]);
              await touchMadrasahCatalog();
              await refreshCatalog(true);
            }}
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
