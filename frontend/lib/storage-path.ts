import { join, resolve } from 'path';

const LEGACY_PREFIX = 'storage/';
const NEW_PREFIX = 'backend/storage/';
const SCANS_PREFIX = 'scans/';

function toForwardSlashes(value: string): string {
  return value.replaceAll('\\', '/');
}

export function getRepoRoot(): string {
  return resolve(process.cwd(), '..');
}

export function getStorageRootDir(): string {
  return join(getRepoRoot(), 'backend', 'storage');
}

function normalizeStoragePath(storagePath: string): string {
  const normalized = toForwardSlashes(storagePath).replace(/^\.?\//, '');

  if (normalized.startsWith(NEW_PREFIX)) {
    return normalized.slice(NEW_PREFIX.length);
  }

  if (normalized.startsWith(LEGACY_PREFIX)) {
    return normalized.slice(LEGACY_PREFIX.length);
  }

  if (normalized.startsWith(SCANS_PREFIX)) {
    return normalized;
  }

  return normalized;
}

export function getScanStoragePathForDb(scanId: string): string {
  return `${NEW_PREFIX}scans/${scanId}`;
}

export function resolveScanStorageDir(storagePath: string): string {
  const relativePath = normalizeStoragePath(storagePath);
  return join(getStorageRootDir(), relativePath);
}
