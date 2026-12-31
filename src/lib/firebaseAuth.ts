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
  // Firebase Web configuration is public client metadata. Keep a production fallback
  // so Android/OTA bundles remain correctly configured even when build-time env is absent.
  const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim() || "AIzaSyCuSozddfwuJZFigxWEdF6qnovXL0rTFys",
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || "robotic-maker-99v0l.firebaseapp.com",
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim() || "robotic-maker-99v0l",
    appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim() || "1:240490422465:web:d6a26407802dcc12363440",
  };
  if (!firebaseConfig.apiKey || !firebaseConfig.projectId || !firebaseConfig.appId) {
    throw new Error("تنظیمات Firebase Authentication برای این نسخه ثبت نشده است.");
  }
  const existingApps = getApps();
  const app = existingApps.length
    ? getApp()
    : initializeApp(firebaseConfig);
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
