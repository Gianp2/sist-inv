// Dual-layer authentication service (Firebase Auth + Firestore fallback) in TypeScript
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  onAuthStateChanged,
  updateProfile,
  User as FirebaseUser,
  getAuth,
  deleteUser,
} from 'firebase/auth';
import { auth, app, db } from './config';
import { initializeApp, deleteApp } from 'firebase/app';
import { doc, getDocFromServer, setDoc } from 'firebase/firestore';
import { COLLECTIONS } from '../../constants/collections';
import { ROLES } from '../../constants/roles';
import { getDocument, setDocument, updateDocument, getCollection, clearAllFirestoreSubscriptions } from './firestore';

const SESSION_STORAGE_KEY = 'sistemainv_auth_session';

export type Role = (typeof ROLES)[keyof typeof ROLES] | string;

export interface UserSession {
  uid: string;
  id?: string;
  email: string;
  displayName: string;
  role: Role | string;
  active: boolean;
  photoURL?: string;
  createdAt?: string;
  [key: string]: any;
}

// Pre-seeded Admin Session reference (for credentials verification)
export const DEFAULT_ADMIN_SESSION: UserSession = {
  uid: 'zvKPMDfIe0ZfwdikFBmhYCyq7w42',
  id: 'zvKPMDfIe0ZfwdikFBmhYCyq7w42',
  email: 'admin@sistema.com',
  displayName: 'Dueña / Administradora',
  role: ROLES.ADMIN,
  active: true,
  createdAt: '2025-01-01T00:00:00.000Z',
};

// Internal active auth state subscribers
const authSubscribers = new Set<(user: UserSession | null) => void>();

const notifySubscribers = (user: UserSession | null): void => {
  authSubscribers.forEach((cb) => {
    try {
      cb(user);
    } catch (e) {
      console.warn('Auth subscriber error:', e);
    }
  });
};

export const getStoredSession = (): UserSession | null => {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY) || localStorage.getItem(SESSION_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && (parsed.uid || parsed.id) && parsed.email) {
        // Ensure both storages stay in sync
        try {
          if (!sessionStorage.getItem(SESSION_STORAGE_KEY)) {
            sessionStorage.setItem(SESSION_STORAGE_KEY, raw);
          }
        } catch (_) {}
        return parsed;
      }
    }
    return null;
  } catch (e) {
    return null;
  }
};

export const setStoredSession = (user: UserSession | null): void => {
  try {
    if (user) {
      const json = JSON.stringify(user);
      sessionStorage.setItem(SESSION_STORAGE_KEY, json);
      try {
        localStorage.setItem(SESSION_STORAGE_KEY, json);
      } catch (_) {}
    } else {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
      try {
        localStorage.removeItem(SESSION_STORAGE_KEY);
      } catch (_) {}
    }
    notifySubscribers(user);
  } catch (e) {
    console.warn('Error saving auth session to storage:', e);
  }
};

/**
 * Check if an administrator already exists in the system
 */
export const getExistingAdmin = async (): Promise<UserSession | null> => {
  try {
    const allUsers = await getCollection<UserSession>(COLLECTIONS.USERS);
    return allUsers.find((u) => u.role === ROLES.ADMIN && u.active !== false) || null;
  } catch (error) {
    console.warn('Error checking existing admin:', error);
    return null;
  }
};

/**
 * Sign in with email and password (with automatic Firestore fallback)
 */
async function resolveProfile(user: FirebaseUser): Promise<UserSession> {
  const ref = doc(db, COLLECTIONS.USERS, user.uid);
  const snapshot = await getDocFromServer(ref);
  let profile = snapshot.data();
  if (!profile) {
    // Only the existing administrator identity can bootstrap an admin profile.
    const isAdmin = user.uid === DEFAULT_ADMIN_SESSION.uid;
    profile = {
      uid: user.uid, email: user.email || '', displayName: user.displayName || user.email?.split('@')[0] || 'Usuario',
      role: isAdmin ? ROLES.ADMIN : ROLES.EMPLEADO, active: true, createdAt: new Date().toISOString(),
    };
    await setDoc(ref, profile);
  }
  if (profile.active !== true) throw new Error('Esta cuenta no está activa. Contactá a la administración.');
  return { ...profile, uid: user.uid, id: user.uid, email: user.email || '', displayName: profile.displayName || user.displayName || 'Usuario', role: profile.role || ROLES.EMPLEADO, active: true };
}

export const loginWithEmail = async (email: string, password: string): Promise<UserSession> => {
  try {
    const credential = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
    const profile = await resolveProfile(credential.user);
    setStoredSession(profile);
    return profile;
  } catch (error: any) {
    if (auth.currentUser) await signOut(auth);
    setStoredSession(null);
    if (error?.code === 'auth/invalid-credential' || error?.code === 'auth/wrong-password' || error?.code === 'auth/user-not-found') {
      throw new Error('El correo o la contraseña no son correctos.');
    }
    throw error;
  }
};

export const registerUser = async (email: string, password: string, displayName?: string, requestedRole: Role | string = ROLES.EMPLEADO): Promise<UserSession> => {
  if (!auth.currentUser) throw new Error('Iniciá sesión como administrador.');
  const admin = await resolveProfile(auth.currentUser);
  if (admin.role !== ROLES.ADMIN) throw new Error('No tenés permiso para crear usuarios.');
  if (requestedRole === ROLES.ADMIN) throw new Error('Ya existe un administrador activo.');
  const secondaryApp = initializeApp(app.options, 'create-user-' + Date.now());
  const secondaryAuth = getAuth(secondaryApp);
  let created: FirebaseUser | null = null;
  try {
    const normalizedEmail = email.trim().toLowerCase();
    created = (await createUserWithEmailAndPassword(secondaryAuth, normalizedEmail, password)).user;
    if (displayName) await updateProfile(created, { displayName });
    const profile: UserSession = { uid: created.uid, id: created.uid, email: normalizedEmail, displayName: displayName || normalizedEmail.split('@')[0], role: requestedRole, active: true, createdAt: new Date().toISOString() };
    await setDoc(doc(db, COLLECTIONS.USERS, created.uid), profile);
    return profile;
  } catch (error) {
    if (created) await deleteUser(created).catch(() => {});
    throw error;
  } finally {
    await signOut(secondaryAuth).catch(() => {});
    await deleteApp(secondaryApp);
  }
};

/**
 * Transfer Admin role to another user (strictly guaranteeing 1 Admin)
 */
export const transferAdminPrivilege = async (
  newAdminUserId: string,
  currentAdminUserId: string
): Promise<boolean> => {
  try {
    if (newAdminUserId === currentAdminUserId) return true;

    // 1. Demote previous admin to SUPERVISOR
    await updateDocument(COLLECTIONS.USERS, currentAdminUserId, {
      role: ROLES.SUPERVISOR,
      updatedAt: new Date().toISOString(),
    });

    // 2. Promote target user to ADMIN
    await updateDocument(COLLECTIONS.USERS, newAdminUserId, {
      role: ROLES.ADMIN,
      updatedAt: new Date().toISOString(),
    });

    // Update stored session if the logged in user was affected
    const stored = getStoredSession();
    if (stored) {
      if (stored.uid === newAdminUserId || stored.id === newAdminUserId) {
        setStoredSession({ ...stored, role: ROLES.ADMIN });
      } else if (stored.uid === currentAdminUserId || stored.id === currentAdminUserId) {
        setStoredSession({ ...stored, role: ROLES.SUPERVISOR });
      }
    }

    return true;
  } catch (error) {
    console.error('Error transferring admin privilege:', error);
    throw error;
  }
};

/**
 * Logout current user
 */
export const logoutUser = async (): Promise<void> => {
  try {
    await signOut(auth);
  } catch (error) {
    console.warn('Sign out warning:', error);
  } finally {
    setStoredSession(null);
  }
};

/**
 * Send password reset email
 */
export const resetPassword = async (email: string): Promise<boolean> => {
  try {
    await sendPasswordResetEmail(auth, email);
    return true;
  } catch (error) {
    console.error('Error sending password reset email:', error);
    throw error;
  }
};

/**
 * Subscribe to Auth State Changes (both Firebase Auth & Firestore Session)
 */
export const subscribeToAuth = (callback: (user: UserSession | null) => void): (() => void) => {
  authSubscribers.add(callback);
  let active = true;
  const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
    if (!active) return;
    if (!firebaseUser) { setStoredSession(null); return; }
    try {
      const profile = await resolveProfile(firebaseUser);
      if (active && auth.currentUser?.uid === firebaseUser.uid) setStoredSession(profile);
    } catch (error) {
      console.warn('No se pudo verificar el perfil de usuario:', error);
      if (active && auth.currentUser?.uid === firebaseUser.uid) {
        await signOut(auth).catch(() => {});
        setStoredSession(null);
      }
    }
  });
  return () => { active = false; authSubscribers.delete(callback); unsubscribe(); };
};

export const quickSwitchRole = async (_targetRole: Role | string): Promise<UserSession> => {
  throw new Error('Cerrá sesión e ingresá con las credenciales de la otra cuenta.');
};
