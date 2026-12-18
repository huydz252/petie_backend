import { initializeApp, applicationDefault, getApps } from "firebase-admin/app";
export function initializeFirebase() {
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS && !getApps().length)
    initializeApp({ credential: applicationDefault() });
}
