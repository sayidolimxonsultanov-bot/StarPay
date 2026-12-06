import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export const ADMIN_EMAILS = ['sayidolimxon.sultanov@gmail.com'];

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
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isEmailAuthDisabledError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const message =
    error instanceof Error ? error.message : String(error || '');
  return (
    code === 'auth/operation-not-allowed' ||
    message.includes('auth/operation-not-allowed') ||
    message.includes('PASSWORD_LOGIN_DISABLED')
  );
}

export function formatFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const rawMessage =
    error instanceof Error ? error.message : String(error || '');
  const normalized = `${code} ${rawMessage}`.toLowerCase();

  if (
    code === 'auth/operation-not-allowed' ||
    normalized.includes('operation-not-allowed') ||
    normalized.includes('password_login_disabled')
  ) {
    return 'Вход и регистрация по Email временно отключены в настройках проекта. Войдите в 1 клик через Google ниже — это быстро и безопасно.';
  }
  if (code === 'auth/email-already-in-use' || normalized.includes('email-already-in-use')) {
    return 'Аккаунт с таким Email уже зарегистрирован. Нажмите «Войти» или войдите через Google.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found' ||
    normalized.includes('invalid-credential') ||
    normalized.includes('wrong-password') ||
    normalized.includes('user-not-found')
  ) {
    return 'Неверный Email или пароль. Проверьте данные или воспользуйтесь входом через Google.';
  }
  if (code === 'auth/weak-password' || normalized.includes('weak-password')) {
    return 'Слишком простой пароль. Используйте минимум 6 символов.';
  }
  if (code === 'auth/invalid-email' || normalized.includes('invalid-email')) {
    return 'Некорректный адрес электронной почты. Проверьте формат (например, name@gmail.com).';
  }
  if (code === 'auth/too-many-requests' || normalized.includes('too-many-requests')) {
    return 'Слишком много попыток входа. Подождите пару минут и попробуйте снова.';
  }
  if (code === 'auth/user-disabled' || normalized.includes('user-disabled')) {
    return 'Этот аккаунт временно отключён. Обратитесь в поддержку StarPay.';
  }
  if (code === 'auth/popup-blocked' || normalized.includes('popup-blocked')) {
    return 'Браузер заблокировал всплывающее окно Google. Разрешите всплывающие окна или откройте сайт во внешнем браузере.';
  }
  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    normalized.includes('popup-closed-by-user') ||
    normalized.includes('cancelled-popup-request')
  ) {
    return 'Окно входа через Google было закрыто до завершения авторизации.';
  }
  if (code === 'auth/unauthorized-domain' || normalized.includes('unauthorized-domain')) {
    return 'Этот домен ещё не добавлен в список разрешённых доменов Firebase Auth.';
  }
  if (code === 'auth/network-request-failed' || normalized.includes('network-request-failed')) {
    return 'Сбой сети при обращении к серверу авторизации. Проверьте интернет и повторите попытку.';
  }
  if (code === 'auth/requires-recent-login' || normalized.includes('requires-recent-login')) {
    return 'Для этого действия требуется заново войти в аккаунт.';
  }
  if (
    normalized.includes('permission_denied') ||
    normalized.includes('permission-denied') ||
    normalized.includes('insufficient permissions')
  ) {
    return 'Не удалось сохранить профиль в базе данных. Обновите страницу и повторите вход.';
  }

  return 'Не удалось выполнить вход. Попробуйте войти через Google или проверьте введённые данные.';
}

export async function configureAuthPersistence(rememberMe: boolean) {
  await setPersistence(
    auth,
    rememberMe ? browserLocalPersistence : browserSessionPersistence
  );
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firestore connection failed: the client is offline.');
    }
    return false;
  }
}

testFirestoreConnection();
