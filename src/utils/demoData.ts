import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { buildStudentQrCode } from '../types';

/**
 * Explicit one-click sample seeding (strictly <= 10 docs total: 2 classes + 8 students)
 * Only invoked by an authenticated admin when the workspace has no classes yet.
 */
export async function seedSampleMadrasahData(
  madrasahId: string,
  academicYear: string,
  creatorUid: string
): Promise<{ classesCreated: number; studentsCreated: number }> {
  const path = `madrasahs/${madrasahId}/students`;
  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();

    const classes = [
      { id: 'kelas-vii-a', name: 'VII-A', grade: 'VII', homeroomTeacher: 'Siti Aminah, S.Pd.' },
      { id: 'kelas-viii-a', name: 'VIII-A', grade: 'VIII', homeroomTeacher: 'Ahmad Fauzi, S.Ag.' },
    ];

    for (const cls of classes) {
      batch.set(doc(db, 'madrasahs', madrasahId, 'classes', cls.id), {
        name: cls.name,
        grade: cls.grade,
        homeroomTeacher: cls.homeroomTeacher,
        academicYear,
        createdBy: creatorUid,
        createdAt: now,
        updatedAt: now,
      });
    }

    const students = [
      { id: 's-001', nisn: '0091234001', name: 'Aisyah Rahmadani', gender: 'P', classId: 'kelas-vii-a', className: 'VII-A' },
      { id: 's-002', nisn: '0091234002', name: 'Muhammad Fadil Pratama', gender: 'L', classId: 'kelas-vii-a', className: 'VII-A' },
      { id: 's-003', nisn: '0091234003', name: 'Nabila Putri Zahra', gender: 'P', classId: 'kelas-vii-a', className: 'VII-A' },
      { id: 's-004', nisn: '0091234004', name: 'Rizky Saputra', gender: 'L', classId: 'kelas-vii-a', className: 'VII-A' },
      { id: 's-005', nisn: '0081234005', name: 'Fathimah Az-Zahra', gender: 'P', classId: 'kelas-viii-a', className: 'VIII-A' },
      { id: 's-006', nisn: '0081234006', name: 'Hafiz Maulana', gender: 'L', classId: 'kelas-viii-a', className: 'VIII-A' },
      { id: 's-007', nisn: '0081234007', name: 'Salma Khairunnisa', gender: 'P', classId: 'kelas-viii-a', className: 'VIII-A' },
      { id: 's-008', nisn: '0081234008', name: 'Yusuf Al-Farizi', gender: 'L', classId: 'kelas-viii-a', className: 'VIII-A' },
    ] as const;

    for (const s of students) {
      batch.set(doc(db, 'madrasahs', madrasahId, 'students', s.id), {
        nisn: s.nisn,
        name: s.name,
        gender: s.gender,
        classId: s.classId,
        className: s.className,
        qrCode: buildStudentQrCode(madrasahId, s.nisn),
        status: 'aktif',
        createdBy: creatorUid,
        createdAt: now,
        updatedAt: now,
      });
    }

    await batch.commit();
    return { classesCreated: classes.length, studentsCreated: students.length };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
