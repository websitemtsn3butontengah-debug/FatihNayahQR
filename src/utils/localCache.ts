import type { ClassRoom, Student, Teacher } from '../types';

const DB_NAME = 'fatihnayahqr_cache_v1';
const DB_VERSION = 1;
const STORE_NAME = 'catalogs';

export interface CatalogCachePayload {
  madrasahId: string;
  versionMillis: number;
  savedAt: number;
  classes: ClassRoom[];
  students: Student[];
  teachers?: Teacher[];
}

function isIndexedDbSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (!isIndexedDbSupported()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE_NAME)) {
          database.createObjectStore(STORE_NAME, { keyPath: 'madrasahId' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function stripClassForCache(cls: ClassRoom): ClassRoom {
  return {
    id: cls.id,
    name: cls.name,
    grade: cls.grade,
    ...(cls.homeroomTeacher ? { homeroomTeacher: cls.homeroomTeacher } : {}),
    academicYear: cls.academicYear,
    createdBy: cls.createdBy,
  };
}

function stripStudentForCache(student: Student): Student {
  return {
    id: student.id,
    nisn: student.nisn,
    name: student.name,
    gender: student.gender,
    classId: student.classId,
    className: student.className,
    qrCode: student.qrCode,
    status: student.status,
    ...(student.parentPhone ? { parentPhone: student.parentPhone } : {}),
    createdBy: student.createdBy,
  };
}

function stripTeacherForCache(teacher: Teacher): Teacher {
  return {
    id: teacher.id,
    ...(teacher.nip ? { nip: teacher.nip } : {}),
    name: teacher.name,
    gender: teacher.gender,
    ...(teacher.subject ? { subject: teacher.subject } : {}),
    ...(teacher.phone ? { phone: teacher.phone } : {}),
    qrCode: teacher.qrCode,
    status: teacher.status,
    createdBy: teacher.createdBy,
  };
}

export async function readCatalogCache(
  madrasahId: string
): Promise<CatalogCachePayload | null> {
  const database = await openCacheDb();
  if (!database) return null;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(madrasahId);
      req.onsuccess = () => {
        const value = req.result as CatalogCachePayload | undefined;
        if (
          value &&
          value.madrasahId === madrasahId &&
          Array.isArray(value.classes) &&
          Array.isArray(value.students) &&
          Array.isArray(value.teachers) &&
          typeof value.versionMillis === 'number'
        ) {
          resolve(value);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => database.close();
    } catch {
      database.close();
      resolve(null);
    }
  });
}

export async function writeCatalogCache(
  madrasahId: string,
  versionMillis: number,
  classes: ClassRoom[],
  students: Student[],
  teachers: Teacher[] = []
): Promise<void> {
  const database = await openCacheDb();
  if (!database) return;
  return new Promise((resolve) => {
    try {
      const payload: CatalogCachePayload = {
        madrasahId,
        versionMillis,
        savedAt: Date.now(),
        classes: classes.map(stripClassForCache),
        students: students.map(stripStudentForCache),
        teachers: teachers.map(stripTeacherForCache),
      };
      const tx = database.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(payload);
      tx.oncomplete = () => {
        database.close();
        resolve();
      };
      tx.onerror = () => {
        database.close();
        resolve();
      };
    } catch {
      database.close();
      resolve();
    }
  });
}

export async function clearCatalogCache(madrasahId?: string): Promise<void> {
  const database = await openCacheDb();
  if (!database) return;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      if (madrasahId) {
        store.delete(madrasahId);
      } else {
        store.clear();
      }
      tx.oncomplete = () => {
        database.close();
        resolve();
      };
      tx.onerror = () => {
        database.close();
        resolve();
      };
    } catch {
      database.close();
      resolve();
    }
  });
}
