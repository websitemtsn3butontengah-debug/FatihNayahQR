import * as XLSX from 'xlsx';
import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import type {
  AttendanceRecord,
  AttendanceStatus,
  ClassRoom,
  Gender,
  Madrasah,
  Student,
  StudentStatus,
} from '../types';
import {
  buildStudentQrCode,
  clipString,
  FIELD_LIMITS,
  sanitizeSlugId,
} from '../types';
import { getTodayDateString, STATUS_META } from './attendance';

export interface BackupPayload {
  app: 'FatihNayahQR' | 'HadirMadrasah';
  version: 1;
  exportedAt: string;
  madrasah: {
    id: string;
    name: string;
    nsm: string;
    academicYear: string;
    semester: 'Ganjil' | 'Genap';
    address: string;
    startTime: string;
    lateAfterTime: string;
    checkoutTime: string;
    headmasterName: string;
  };
  classes: {
    id: string;
    name: string;
    grade: string;
    homeroomTeacher: string;
    academicYear: string;
  }[];
  students: {
    id: string;
    nisn: string;
    name: string;
    gender: Gender;
    classId: string;
    className: string;
    qrCode: string;
    status: StudentStatus;
    parentPhone?: string;
  }[];
  attendance: {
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
    method: 'qr' | 'manual';
    note: string;
    recordedByName: string;
  }[];
}

const LAST_BACKUP_KEY_PREFIX = 'hm_last_backup_';

export function getLastBackupTime(madrasahId: string): string | null {
  try {
    return localStorage.getItem(`${LAST_BACKUP_KEY_PREFIX}${madrasahId}`);
  } catch {
    return null;
  }
}

export function setLastBackupTime(madrasahId: string, isoTime: string): void {
  try {
    localStorage.setItem(`${LAST_BACKUP_KEY_PREFIX}${madrasahId}`, isoTime);
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchAllMadrasahDataForBackup(
  madrasah: Madrasah
): Promise<BackupPayload> {
  const [classesSnap, studentsSnap, attendanceSnap] = await Promise.all([
    getDocs(query(collection(db, 'madrasahs', madrasah.id, 'classes'), limit(500))),
    getDocs(query(collection(db, 'madrasahs', madrasah.id, 'students'), limit(2000))),
    getDocs(query(collection(db, 'madrasahs', madrasah.id, 'attendance'), limit(5000))),
  ]);

  const classes = classesSnap.docs
    .map((d) => {
      const data = d.data() as Omit<ClassRoom, 'id'>;
      return {
        id: d.id,
        name: data.name,
        grade: data.grade,
        homeroomTeacher: data.homeroomTeacher || '',
        academicYear: data.academicYear || madrasah.academicYear,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const students = studentsSnap.docs
    .map((d) => {
      const data = d.data() as Omit<Student, 'id'>;
      return {
        id: d.id,
        nisn: data.nisn,
        name: data.name,
        gender: data.gender,
        classId: data.classId,
        className: data.className,
        qrCode: data.qrCode,
        status: data.status,
        ...(data.parentPhone ? { parentPhone: data.parentPhone } : {}),
      };
    })
    .sort((a, b) => a.className.localeCompare(b.className) || a.name.localeCompare(b.name));

  const attendance = attendanceSnap.docs
    .map((d) => {
      const data = d.data() as Omit<AttendanceRecord, 'id'>;
      return {
        id: d.id,
        studentId: data.studentId,
        nisn: data.nisn,
        studentName: data.studentName,
        classId: data.classId,
        className: data.className,
        date: data.date,
        status: data.status,
        checkInTime: data.checkInTime || '',
        checkOutTime: data.checkOutTime || '',
        method: data.method || 'manual',
        note: data.note || '',
        recordedByName: data.recordedByName || 'Admin',
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date) || a.studentName.localeCompare(b.studentName));

  return {
    app: 'FatihNayahQR',
    version: 1,
    exportedAt: new Date().toISOString(),
    madrasah: {
      id: madrasah.id,
      name: madrasah.name,
      nsm: madrasah.nsm || '',
      academicYear: madrasah.academicYear,
      semester: madrasah.semester,
      address: madrasah.address || '',
      startTime: madrasah.startTime,
      lateAfterTime: madrasah.lateAfterTime,
      checkoutTime: madrasah.checkoutTime,
      headmasterName: madrasah.headmasterName || '',
    },
    classes,
    students,
    attendance,
  };
}

export function downloadBackupJson(payload: BackupPayload): string {
  const dateTag = getTodayDateString();
  const slug = sanitizeSlugId(payload.madrasah.name, 'madrasah');
  const filename = `backup-${slug}-${dateTag}.json`;
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  setLastBackupTime(payload.madrasah.id, payload.exportedAt);
  return filename;
}

export function downloadBackupExcel(payload: BackupPayload): string {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Profil Madrasah
  const profileSheet = XLSX.utils.aoa_to_sheet([
    ['Keterangan', 'Nilai'],
    ['Nama Madrasah', payload.madrasah.name],
    ['ID Ruang', payload.madrasah.id],
    ['NSM', payload.madrasah.nsm],
    ['Tahun Ajaran', payload.madrasah.academicYear],
    ['Semester', payload.madrasah.semester],
    ['Kepala Madrasah', payload.madrasah.headmasterName],
    ['Alamat', payload.madrasah.address],
    ['Jam Masuk', payload.madrasah.startTime],
    ['Batas Terlambat', payload.madrasah.lateAfterTime],
    ['Jam Pulang', payload.madrasah.checkoutTime],
    ['Waktu Backup', payload.exportedAt],
  ]);
  profileSheet['!cols'] = [{ wch: 22 }, { wch: 42 }];
  XLSX.utils.book_append_sheet(wb, profileSheet, 'Profil Madrasah');

  // Sheet 2: Data Kelas
  const classRows = [
    ['ID Kelas', 'Nama Kelas', 'Tingkat', 'Wali Kelas', 'Tahun Ajaran'],
    ...payload.classes.map((c) => [c.id, c.name, c.grade, c.homeroomTeacher, c.academicYear]),
  ];
  const classSheet = XLSX.utils.aoa_to_sheet(classRows);
  classSheet['!cols'] = [{ wch: 18 }, { wch: 16 }, { wch: 10 }, { wch: 28 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, classSheet, 'Data Kelas');

  // Sheet 3: Data Siswa
  const studentRows = [
    ['NISN', 'Nama Lengkap', 'Jenis Kelamin', 'Kelas', 'Status', 'No. WA Orang Tua', 'Kode QR'],
    ...payload.students.map((s) => [s.nisn, s.name, s.gender, s.className, s.status, s.parentPhone || '', s.qrCode]),
  ];
  const studentSheet = XLSX.utils.aoa_to_sheet(studentRows);
  for (let r = 1; r <= payload.students.length; r += 1) {
    for (const colIdx of [0, 5]) {
      const cellRef = XLSX.utils.encode_cell({ r, c: colIdx });
      if (studentSheet[cellRef]) {
        studentSheet[cellRef].t = 's';
        studentSheet[cellRef].z = '@';
      }
    }
  }
  studentSheet['!cols'] = [{ wch: 16 }, { wch: 30 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 20 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, studentSheet, 'Data Siswa');

  // Sheet 4: Riwayat Absensi
  const attRows = [
    ['Tanggal', 'NISN', 'Nama Siswa', 'Kelas', 'Status', 'Jam Masuk', 'Jam Pulang', 'Metode', 'Dicatat Oleh', 'Catatan'],
    ...payload.attendance.map((a) => [
      a.date,
      a.nisn,
      a.studentName,
      a.className,
      STATUS_META[a.status]?.label || a.status,
      a.checkInTime || '-',
      a.checkOutTime || '-',
      a.method === 'qr' ? 'Scan QR' : 'Manual',
      a.recordedByName,
      a.note,
    ]),
  ];
  const attSheet = XLSX.utils.aoa_to_sheet(attRows);
  for (let r = 1; r <= payload.attendance.length; r += 1) {
    const cellRef = XLSX.utils.encode_cell({ r, c: 1 });
    if (attSheet[cellRef]) {
      attSheet[cellRef].t = 's';
      attSheet[cellRef].z = '@';
    }
  }
  attSheet['!cols'] = [
    { wch: 12 },
    { wch: 16 },
    { wch: 28 },
    { wch: 10 },
    { wch: 12 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 24 },
    { wch: 28 },
  ];
  XLSX.utils.book_append_sheet(wb, attSheet, 'Riwayat Absensi');

  const dateTag = getTodayDateString();
  const slug = sanitizeSlugId(payload.madrasah.name, 'madrasah');
  const filename = `backup-${slug}-${dateTag}.xlsx`;
  XLSX.writeFile(wb, filename);
  setLastBackupTime(payload.madrasah.id, payload.exportedAt);
  return filename;
}

export async function parseBackupJsonFile(file: File): Promise<BackupPayload> {
  const text = await file.text();
  const parsed = JSON.parse(text) as Partial<BackupPayload>;
  if (
    (parsed.app !== 'FatihNayahQR' && parsed.app !== 'HadirMadrasah') ||
    !Array.isArray(parsed.classes) ||
    !Array.isArray(parsed.students) ||
    !Array.isArray(parsed.attendance)
  ) {
    throw new Error('File JSON bukan format backup resmi FatihNayahQR.');
  }
  return parsed as BackupPayload;
}

export interface RestoreOptions {
  restoreClasses: boolean;
  restoreStudents: boolean;
  restoreAttendance: boolean;
}

export interface RestoreSummary {
  classesRestored: number;
  studentsRestored: number;
  attendanceRestored: number;
}

export async function restoreBackupToMadrasah(
  madrasahId: string,
  academicYear: string,
  actorUid: string,
  actorName: string,
  payload: BackupPayload,
  options: RestoreOptions
): Promise<RestoreSummary> {
  const CHUNK_SIZE = 200;
  let classesRestored = 0;
  let studentsRestored = 0;
  let attendanceRestored = 0;

  // Fetch existing doc IDs once per collection so create vs update obeys immutable fields rules
  const existingClassIds = new Set<string>();
  const existingStudentIds = new Set<string>();
  const existingAttendanceIds = new Set<string>();

  if (options.restoreClasses || options.restoreStudents) {
    const clsSnap = await getDocs(query(collection(db, 'madrasahs', madrasahId, 'classes'), limit(500)));
    clsSnap.docs.forEach((d) => existingClassIds.add(d.id));
  }
  if (options.restoreStudents || options.restoreAttendance) {
    const stdSnap = await getDocs(query(collection(db, 'madrasahs', madrasahId, 'students'), limit(2000)));
    stdSnap.docs.forEach((d) => existingStudentIds.add(d.id));
  }
  if (options.restoreAttendance) {
    const attSnap = await getDocs(query(collection(db, 'madrasahs', madrasahId, 'attendance'), limit(5000)));
    attSnap.docs.forEach((d) => existingAttendanceIds.add(d.id));
  }

  // 1. Restore classes first
  if (options.restoreClasses && payload.classes.length > 0) {
    const validClasses = payload.classes.filter((c) => c.id && c.name && FIELD_LIMITS.idPattern.test(c.id));
    for (let i = 0; i < validClasses.length; i += CHUNK_SIZE) {
      const chunk = validClasses.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      const now = serverTimestamp();
      for (const cls of chunk) {
        const ref = doc(db, 'madrasahs', madrasahId, 'classes', cls.id.slice(0, FIELD_LIMITS.maxId));
        if (existingClassIds.has(cls.id)) {
          batch.update(ref, {
            name: clipString(cls.name, FIELD_LIMITS.maxClassName),
            grade: clipString(cls.grade || 'VII', FIELD_LIMITS.maxGrade),
            homeroomTeacher: clipString(cls.homeroomTeacher || '', FIELD_LIMITS.maxDisplayName),
            academicYear: clipString(cls.academicYear || academicYear, FIELD_LIMITS.maxAcademicYear),
            updatedAt: now,
          });
        } else {
          batch.set(ref, {
            name: clipString(cls.name, FIELD_LIMITS.maxClassName),
            grade: clipString(cls.grade || 'VII', FIELD_LIMITS.maxGrade),
            homeroomTeacher: clipString(cls.homeroomTeacher || '', FIELD_LIMITS.maxDisplayName),
            academicYear: clipString(cls.academicYear || academicYear, FIELD_LIMITS.maxAcademicYear),
            createdBy: actorUid,
            createdAt: now,
            updatedAt: now,
          });
          existingClassIds.add(cls.id);
        }
        classesRestored += 1;
      }
      await batch.commit();
    }
  }

  // 2. Restore students whose class exists
  if (options.restoreStudents && payload.students.length > 0) {
    const validStudents = payload.students.filter(
      (s) =>
        s.id &&
        FIELD_LIMITS.idPattern.test(s.id) &&
        s.nisn &&
        FIELD_LIMITS.nisnPattern.test(s.nisn) &&
        existingClassIds.has(s.classId)
    );
    for (let i = 0; i < validStudents.length; i += CHUNK_SIZE) {
      const chunk = validStudents.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      const now = serverTimestamp();
      for (const s of chunk) {
        const ref = doc(db, 'madrasahs', madrasahId, 'students', s.id.slice(0, FIELD_LIMITS.maxId));
        const qrCode =
          s.qrCode && FIELD_LIMITS.qrCodePattern.test(s.qrCode)
            ? s.qrCode.slice(0, FIELD_LIMITS.maxQrCode)
            : buildStudentQrCode(madrasahId, s.nisn);
        const gender: Gender = s.gender === 'P' ? 'P' : 'L';
        const status: StudentStatus =
          s.status === 'lulus' || s.status === 'pindah' ? s.status : 'aktif';

        const cleanPhone =
          typeof s.parentPhone === 'string' &&
          FIELD_LIMITS.parentPhonePattern.test(s.parentPhone.trim())
            ? s.parentPhone.trim().slice(0, FIELD_LIMITS.maxParentPhone)
            : '';

        if (existingStudentIds.has(s.id)) {
          batch.update(ref, {
            nisn: clipString(s.nisn, FIELD_LIMITS.maxNisn),
            name: clipString(s.name, FIELD_LIMITS.maxDisplayName),
            gender,
            classId: s.classId,
            className: clipString(s.className, FIELD_LIMITS.maxClassName),
            qrCode,
            status,
            ...(s.parentPhone !== undefined ? { parentPhone: cleanPhone } : {}),
            updatedAt: now,
          });
        } else {
          batch.set(ref, {
            nisn: clipString(s.nisn, FIELD_LIMITS.maxNisn),
            name: clipString(s.name, FIELD_LIMITS.maxDisplayName),
            gender,
            classId: s.classId,
            className: clipString(s.className, FIELD_LIMITS.maxClassName),
            qrCode,
            status,
            ...(cleanPhone ? { parentPhone: cleanPhone } : {}),
            createdBy: actorUid,
            createdAt: now,
            updatedAt: now,
          });
          existingStudentIds.add(s.id);
        }
        studentsRestored += 1;
      }
      await batch.commit();
    }
  }

  // 3. Restore attendance records whose student exists
  if (options.restoreAttendance && payload.attendance.length > 0) {
    const validAtt = payload.attendance.filter(
      (a) =>
        a.studentId &&
        FIELD_LIMITS.datePattern.test(a.date) &&
        existingStudentIds.has(a.studentId) &&
        FIELD_LIMITS.nisnPattern.test(a.nisn)
    );
    for (let i = 0; i < validAtt.length; i += CHUNK_SIZE) {
      const chunk = validAtt.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      const now = serverTimestamp();
      for (const a of chunk) {
        const docId = `${a.date}_${a.studentId}`;
        if (!FIELD_LIMITS.idPattern.test(docId)) continue;
        const ref = doc(db, 'madrasahs', madrasahId, 'attendance', docId);
        const validStatus: AttendanceStatus =
          a.status === 'hadir' ||
          a.status === 'terlambat' ||
          a.status === 'izin' ||
          a.status === 'sakit' ||
          a.status === 'alfa'
            ? a.status
            : 'hadir';
        const checkInTime = FIELD_LIMITS.timePattern.test(a.checkInTime) ? a.checkInTime : '';
        const checkOutTime = FIELD_LIMITS.timePattern.test(a.checkOutTime) ? a.checkOutTime : '';
        const method = a.method === 'qr' ? 'qr' : 'manual';

        if (existingAttendanceIds.has(docId)) {
          batch.update(ref, {
            nisn: clipString(a.nisn, FIELD_LIMITS.maxNisn),
            studentName: clipString(a.studentName, FIELD_LIMITS.maxDisplayName),
            classId: a.classId,
            className: clipString(a.className, FIELD_LIMITS.maxClassName),
            status: validStatus,
            checkInTime,
            checkOutTime,
            method,
            note: clipString(a.note || '', FIELD_LIMITS.maxNote),
            recordedByName: clipString(a.recordedByName || actorName, FIELD_LIMITS.maxDisplayName),
            updatedAt: now,
          });
        } else {
          batch.set(ref, {
            studentId: a.studentId,
            nisn: clipString(a.nisn, FIELD_LIMITS.maxNisn),
            studentName: clipString(a.studentName, FIELD_LIMITS.maxDisplayName),
            classId: a.classId,
            className: clipString(a.className, FIELD_LIMITS.maxClassName),
            date: a.date,
            status: validStatus,
            checkInTime,
            checkOutTime,
            method,
            note: clipString(a.note || '', FIELD_LIMITS.maxNote),
            recordedBy: actorUid,
            recordedByName: clipString(a.recordedByName || actorName, FIELD_LIMITS.maxDisplayName),
            createdAt: now,
            updatedAt: now,
          });
          existingAttendanceIds.add(docId);
        }
        attendanceRestored += 1;
      }
      await batch.commit();
    }
  }

  return { classesRestored, studentsRestored, attendanceRestored };
}
