export type WordMatchGrade = 'green' | 'blue' | 'pink' | 'red';

export type AlDefinitenessIssue = 'missing_al' | 'extra_al' | null;

export interface WordEvaluation {
  index: number;
  targetWord: string;
  normalizedTarget: string;
  userWord: string;
  normalizedUser: string;
  grade: WordMatchGrade;
  editDistance: number;
  positionalDiffIndices: number[];
  errorRuns: number;
  alIssue: AlDefinitenessIssue;
  reason: string;
}

export interface AnswerEvaluation {
  isExactMatch: boolean;
  words: WordEvaluation[];
  extraUserWords: string[];
  wrongWordCount: number;
  totalTargetWords: number;
  immediateAlHint: string | null;
  eligibleForDelayedHint: boolean;
  delayedHintSeconds: number;
  delayedHintText: string | null;
}

export interface QuestionItem {
  id: string;
  prompt: string;
  answer: string;
  createdAt: string;
  totalAttempts: number;
  totalErrors: number;
  lastDurationSec: number | null;
  totalDurationSec: number;
  lastAttemptErrors: number;
  solvedCount: number;
}

export interface AttemptRecord {
  id: string;
  questionId: string;
  questionPrompt: string;
  correctAnswer: string;
  durationSec: number;
  errorCount: number;
  usedHint: boolean;
  solvedAt: string;
}

export interface ManagedAppItem {
  packageName: string;
  name: string;
  category: 'game' | 'video' | 'social' | 'other';
  selected: boolean;
}

export interface AppSettings {
  serviceEnabled: boolean;
  intervalMinutes: number;
  intervalUnit: 'minutes' | 'seconds';
  intervalValue: number;
  selectedPackages: string[];
  customApps: ManagedAppItem[];
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  pinHash: string | null;
  pinSalt: string | null;
}

export interface LocalLicense {
  code: string;
  label: string;
  deviceId: string;
  activatedAt: string;
  expiresAt: string | null; // null = lifetime
  durationLabel: string;
  signature: string;
  verifiedOffline: boolean;
}

export interface AdminCodeRecord {
  code: string;
  label: string;
  durationHours: number | null; // null = lifetime
  durationLabel: string;
  createdAt: string;
  expiresAt: string | null;
  activatedAt: string | null;
  boundDeviceId: string | null;
  status: 'available' | 'active' | 'expired' | 'revoked';
}

export type AppView =
  | 'home'
  | 'play-sim'
  | 'lab'
  | 'export'
  | 'settings'
  | 'admin';

export type SettingsTab =
  | 'general'
  | 'apps'
  | 'add-question'
  | 'preview-answers'
  | 'security';
