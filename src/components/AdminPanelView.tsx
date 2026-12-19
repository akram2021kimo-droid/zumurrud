import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  Check,
  Copy,
  KeyRound,
  Lock,
  LogOut,
  MailCheck,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  ACTIVATION_CODES_COLLECTION,
  ADMIN_EMAIL_ALLOWLIST,
  ADMINS_COLLECTION,
  auth,
  computeExpiryIso,
  db,
  formatCodeDurationLabel,
  generateActivationCodeString,
  handleFirestoreError,
  LABEL_MAX_LENGTH,
  OperationType,
} from '../lib/firebase';
import type { AdminCodeRecord } from '../lib/types';

interface AdminPanelViewProps {
  onBack: () => void;
}

const DURATION_OPTIONS: Array<{ label: string; hours: number | null }> = [
  { label: 'يوم واحد (24 ساعة)', hours: 24 },
  { label: '7 أيام (أسبوع)', hours: 24 * 7 },
  { label: '30 يوماً (شهر)', hours: 24 * 30 },
  { label: '90 يوماً (3 أشهر)', hours: 24 * 90 },
  { label: 'سنة كاملة (365 يوماً)', hours: 24 * 365 },
  { label: 'مدى الحياة', hours: null },
];

const STATUS_LABEL: Record<AdminCodeRecord['status'], string> = [
  available: 'متاح للتفعيل',
  active: 'مفعّل حالياً',
  expired: 'منتهي الصلاحية',
  revoked: 'ملغي',
];
