import { getApp, getApps, initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from "firebase/auth";

let authInstance: ReturnType<typeof getAuth> | null = null;
export function getFirebaseAuth() {
  if (authInstance) return authInstance;
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY?.trim();
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim();
  const appId = import.meta.env.VITE_FIREBASE_APP_ID?.trim();
  if (!apiKey || !projectId || !appId) {
    throw new Error("تنظیمات Firebase Authentication برای این نسخه ثبت نشده است.");
  }
  const app = getApps().length
    ? getApp()
    : initializeApp({
        apiKey,
        projectId,
        appId,
        authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || `${projectId}.firebaseapp.com`,
      });
  authInstance = getAuth(app);
  return authInstance;
}
export function observeFirebaseUser(callback: (user: User | null) => void, onError?: (error: Error) => void) {
  try {
    return onAuthStateChanged(getFirebaseAuth(), callback, (error) => onError?.(error));
  } catch (error) {
    onError?.(error instanceof Error ? error : new Error("Firebase initialization failed"));
    return () => {};
  }
}
export async function signInWithGoogle(): Promise<void> {
  const auth = getFirebaseAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (isMobile) await signInWithRedirect(auth, provider);
  else await signInWithPopup(auth, provider);
}
export async function signOutFirebase(): Promise<void> {
  await signOut(getFirebaseAuth());
}
export async function getFirebaseIdToken(): Promise<string> {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new Error("ابتدا با حساب گوگل وارد شو.");
  return user.getIdToken();
}
