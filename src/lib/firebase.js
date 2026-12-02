import { initializeApp, getApps, deleteApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';

const STORAGE_KEY = 'campus_hunt_firebase_config_v1';

// Public Firebase Web App config for Campus Hunt Round 1 (security enforced by Firestore Rules)
const DEFAULT_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDFUMLSUA01fIO4essqHYqNseubntM4G3M',
  authDomain: 'campus-hunt-5d267.firebaseapp.com',
  projectId: 'campus-hunt-5d267',
  storageBucket: 'campus-hunt-5d267.firebasestorage.app',
  messagingSenderId: '1010213080798',
  appId: '1:1010213080798:web:eba3c59966ebc94f727c4f',
};

export function getEnvFirebaseConfig() {
  const cfg = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
    appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
  };
  return cfg.apiKey && cfg.projectId ? cfg : null;
}

export function getSavedFirebaseConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.apiKey && parsed.projectId) {
      return parsed;
    }
  } catch {
    // Ignore malformed localStorage
  }
  return null;
}

export function saveRuntimeFirebaseConfig(config) {
  if (!config || !config.apiKey || !config.projectId) {
    localStorage.removeItem(STORAGE_KEY);
    return;
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}

export function getActiveFirebaseConfig() {
  return getEnvFirebaseConfig() || getSavedFirebaseConfig() || DEFAULT_FIREBASE_CONFIG;
}

let cachedDb = null;
let cachedKey = null;

export function getFirestoreInstance() {
  const config = getActiveFirebaseConfig();
  if (!config) {
    return null;
  }

  const key = `${config.projectId}:${config.apiKey}`;
  if (cachedDb && cachedKey === key) {
    return cachedDb;
  }

  const existing = getApps();
  if (existing.length > 0 && cachedKey !== key) {
    // Re-initialize only if config changed dynamically
    existing.forEach((app) => {
      deleteApp(app).catch(() => {});
    });
  }

  const app = getApps().length > 0 && cachedKey === key ? getApps()[0] : initializeApp(config);
  cachedDb = getFirestore(app);
  cachedKey = key;
  return cachedDb;
}
