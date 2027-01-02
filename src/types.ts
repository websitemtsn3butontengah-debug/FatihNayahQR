import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'admin' | 'guru';
export type AccessStatus = 'pending' | 'approved' | 'rejected';
export type MemberStatus = 'active' | 'pending' | 'revoked';
export type SemesterType = 'Ganjil' | 'Genap';
export type Gender = 'L' | 'P';
export type StudentStatus = 'aktif' | 'lulus' | 'pindah';
export type TeacherStatus = 'aktif' | 'cuti' | 'nonaktif';
export type AttendanceStatus = 'hadir' | 'terlambat' | 'izin' | 'sakit' | 'alfa';
export type AttendanceMethod = 'qr' | 'manual';

export type AppView = 'dashboard' | 'scanner' | 'journal' | 'students' | 'teachers' | 'reports' | 'backup' | 'settings';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  accessStatus?: AccessStatus;
  madrasahId?: string;
  nip?: string;
  approvedAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Madrasah {
  id: string;
  name: string;
  nsm?: string;
  academicYear: string;
  semester: SemesterType;
  address?: string;
  startTime: string;
  lateAfterTime: string;
  checkoutTime: string;
  headmasterName?: string;
  joinCode: string;
  adminUid: string;
  logoUrl?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface MadrasahMember {
  uid: string;
  displayName: string;
  role: UserRole;
  status: MemberStatus;
  assignedClass?: string;
  joinCodeUsed?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ClassRoom {
  id: string;
  name: string;
  grade: string;
  homeroomTeacher?: string;
  academicYear: string;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Student {
  id: string;
  nisn: string;
  name: string;
  gender: Gender;
  classId: string;
  className: string;
  qrCode: string;
  status: StudentStatus;
  photoUrl?: string;
  parentPhone?: string;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  nisn: string;
  studentName: string;
  classId: string;
  className: string;
  date: string;
  status: AttendanceStatus;
  checkInTime: string;
  checkOutTime: string;
  method: AttendanceMethod;
  note: string;
  recordedBy: string;
  recordedByName: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Teacher {
  id: string;
  nip?: string;
  name: string;
  gender: Gender;
  subject?: string;
  phone?: string;
  qrCode: string;
  status: TeacherStatus;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface TeacherAttendanceRecord {
  id: string;
  teacherId: string;
  nip: string;
  teacherName: string;
  subject: string;
  date: string;
  status: AttendanceStatus;
  checkInTime: string;
  checkOutTime: string;
  method: AttendanceMethod;
  note: string;
  recordedBy: string;
  recordedByName: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface TeachingJournal {
  id: string;
  date: string;
  classId: string;
  className: string;
  subject: string;
  lessonHours: string;
  teacherId: string;
  teacherName: string;
  topic: string;
  activity: string;
  notes: string;
  totalStudents: number;
  hadirCount: number;
  terlambatCount: number;
  izinCount: number;
  sakitCount: number;
  alfaCount: number;
  syncedToClass: boolean;
  attendanceMap: Record<string, AttendanceStatus>;
  recordedBy: string;
  recordedByName: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ClassAttendanceSheet {
  id: string;
  date: string;
  classId: string;
  className: string;
  sourceLabel: string;
  totalStudents: number;
  hadirCount: number;
  terlambatCount: number;
  izinCount: number;
  sakitCount: number;
  alfaCount: number;
  attendanceMap: Record<string, AttendanceStatus>;
  recordedBy: string;
  recordedByName: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

// Validation constants synchronized verbatim with firebase-blueprint.json & firestore.rules
export const FIELD_LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  nisnPattern: /^[a-zA-Z0-9_-]+$/,
  qrCodePattern: /^[a-zA-Z0-9_\-:]+$/,
  joinCodePattern: /^[A-Z0-9-]+$/,
  timePattern: /^([01][0-9]|2[0-3]):[0-5][0-9]$/,
  datePattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  maxId: 80,
  maxDisplayName: 100,
  maxMadrasahName: 120,
  maxNsm: 32,
  maxAddress: 200,
  maxAcademicYear: 20,
  maxClassName: 40,
  maxGrade: 12,
  maxNisn: 24,
  maxQrCode: 80,
  maxNote: 240,
  maxJoinCode: 20,
  maxNip: 40,
  maxTeacherNip: 32,
  teacherNipPattern: /^(|[a-zA-Z0-9_\-\s]{1,32})$/,
  maxSubject: 60,
  maxJournalSubject: 80,
  maxLessonHours: 30,
  maxTopic: 200,
  maxActivity: 400,
  maxJournalNotes: 300,
  maxSourceLabel: 160,
  maxLogoUrl: 150000,
  maxStudentPhotoUrl: 35000,
  maxParentPhone: 20,
  parentPhonePattern: /^(|[0-9+\-\s()]{7,20})$/,
  logoUrlPattern: /^(|data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+)$/,
} as const;

export function sanitizeSlugId(input: string, fallbackPrefix = 'id'): string {
  const cleaned = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return cleaned.length >= 2 ? cleaned : `${fallbackPrefix}-${Date.now().toString(36)}`;
}

export function sanitizeAlphaNumId(input: string): string {
  return input.trim().replace(/[^a-zA-Z0-9_-]/g, '');
}

export function buildStudentQrCode(madrasahId: string, nisn: string): string {
  const cleanMadrasah = madrasahId.slice(0, 24).toUpperCase().replace(/[^A-Z0-9-]/g, '');
  const cleanNisn = nisn.slice(0, 24).replace(/[^a-zA-Z0-9_-]/g, '');
  return `HM:${cleanMadrasah}:${cleanNisn}`.slice(0, FIELD_LIMITS.maxQrCode);
}

export function buildTeacherQrCode(madrasahId: string, code: string): string {
  const cleanMadrasah = madrasahId.slice(0, 24).toUpperCase().replace(/[^A-Z0-9-]/g, '');
  const cleanCode = code.slice(0, 32).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  return `HMG:${cleanMadrasah}:${cleanCode || Date.now().toString(36).toUpperCase()}`.slice(0, FIELD_LIMITS.maxQrCode);
}

export function generateJoinCode(madrasahId: string): string {
  const prefix = madrasahId
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 5) || 'MDR';
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase().replace(/[^A-Z0-9]/g, 'X');
  return `${prefix}-${suffix}`.slice(0, FIELD_LIMITS.maxJoinCode);
}

export function clipString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}
