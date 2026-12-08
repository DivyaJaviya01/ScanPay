// Stores the merchant UPI ID on the device so it can be changed in-app
// instead of being hardcoded and requiring a rebuild.
import { File, Paths } from 'expo-file-system';

export const DEFAULT_UPI_ID = 'dhruvilsureja777@oksbi';

const SETTINGS_FILE = 'scanpay-settings.json';

let currentUpiId = DEFAULT_UPI_ID;
let hasLoaded = false;

const settingsFile = () => new File(Paths.document, SETTINGS_FILE);

// Accepts name@bank style handles, e.g. shop@okhdfcbank or 9876543210@ybl
export const isValidUpiId = (value) => {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length < 4 || trimmed.length > 100) return false;
  return /^[a-zA-Z0-9.\-_]{2,64}@[a-zA-Z]{2,32}$/.test(trimmed);
};

export const getUpiId = () => currentUpiId;

// Reads the saved value once. Falls back to the default on any error so the
// payment screen still works if storage is unavailable.
export const loadUpiId = async () => {
  if (hasLoaded) return currentUpiId;

  try {
    const file = settingsFile();
    if (file.exists) {
      const raw = await file.text();
      const saved = JSON.parse(raw);
      if (saved && isValidUpiId(saved.upiId)) {
        currentUpiId = saved.upiId.trim();
      }
    }
  } catch (error) {
    console.warn('Could not read saved UPI ID, using default:', error?.message);
  }

  hasLoaded = true;
  return currentUpiId;
};

export const saveUpiId = async (value) => {
  const trimmed = value.trim();
  if (!isValidUpiId(trimmed)) {
    throw new Error('Enter a valid UPI ID like name@bank');
  }

  currentUpiId = trimmed;

  try {
    const file = settingsFile();
    if (!file.exists) {
      file.create();
    }
    file.write(JSON.stringify({ upiId: trimmed }));
  } catch (error) {
    // Keep the value for this session even if it could not be persisted.
    console.warn('Could not save UPI ID to device storage:', error?.message);
  }

  return currentUpiId;
};

export const resetUpiId = async () => saveUpiId(DEFAULT_UPI_ID);
