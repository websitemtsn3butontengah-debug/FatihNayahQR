import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

function createFirestoreInstance() {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
        experimentalLongPollingOptions: { timeoutSeconds: 25 },
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch (err) {
    console.warn('Persistent Firestore cache unavailable, using default cache:', err);
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
        experimentalLongPollingOptions: { timeoutSeconds: 25 },
      },
      firebaseConfig.firestoreDatabaseId
    );
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const BOOTSTRAPPED_ADMIN_EMAIL = 'mtsn3butontengahmawasangka@gmail.com';
export const ADMIN_DISPLAY_NAME = 'Muhamad Zubair';
export const ADMIN_WHATSAPP_DISPLAY = '0851-8790-5259';
export const ADMIN_WHATSAPP_URL = 'https://wa.me/6285187905259';
export const DEFAULT_MADRASAH_ID = 'mtsn3-buton-tengah';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatReadableFirestoreError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('Quota exceeded')) {
    return 'Kuota harian basis data tercapai. Silakan coba lagi besok atau tingkatkan paket Firestore.';
  }
  if (raw.includes('permission-denied') || raw.includes('Missing or insufficient permissions')) {
    return 'Akses ditolak. Pastikan akun Anda sudah terverifikasi dan disetujui sebagai anggota sekolah.';
  }
  if (raw.includes('unavailable') || raw.includes('offline')) {
    return 'Koneksi ke server sedang terputus. Periksa jaringan internet Anda.';
  }
  if (raw.includes('auth/popup-closed-by-user')) {
    return 'Login dibatalkan sebelum selesai.';
  }
  if (raw.includes('auth/popup-blocked')) {
    return 'Jendela login diblokir oleh browser. Izinkan pop-up lalu coba kembali.';
  }
  if (raw.includes('auth/unauthorized-domain')) {
    const host =
      typeof window !== 'undefined' && window.location?.hostname
        ? window.location.hostname
        : 'domain ini';
    return `Domain "${host}" belum diizinkan di Firebase Authentication. Tambahkan domain tersebut di menu Authentication → Settings → Authorized domains.`;
  }
  try {
    const parsed = JSON.parse(raw) as FirestoreErrorInfo;
    if (parsed?.error) {
      return formatReadableFirestoreError(parsed.error);
    }
  } catch {
    // Plain error string
  }
  return raw;
}

export async function testConnection(retriesLeft = 2): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      if (retriesLeft > 0) {
        await new Promise((resolve) => window.setTimeout(resolve, 2500));
        return testConnection(retriesLeft - 1);
      }
      console.error('Please check your Firebase configuration.');
      return false;
    }
    // Permission denied confirms the server is reachable and online.
    return true;
  }
}
