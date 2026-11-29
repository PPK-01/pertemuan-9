import type {
  BulkColumn,
  BulkLabValues,
  BulkRow,
} from '../../../types/bulk';
import { DEFAULT_GRACE_MINUTES, MAX_GRACE_MINUTES, MIN_GRACE_MINUTES, normalizeEmail } from '@/constants/denda';

export const BULK_UNREGISTERED_WARNING =
  'Akun belum terdaftar. Praktikan akan masuk lab ini setelah mendaftar dengan email yang sama.';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidBulkEmail(value: string): boolean {
  return EMAIL_PATTERN.test(normalizeEmail(value));
}

export const BULK_LAB_COLUMNS: BulkColumn<BulkLabValues>[] = [
  {
    key: 'nama',
    label: 'Nama lab',
    required: true,
    example: 'Contoh Lab',
    validate: (value) => {
      const nama = value.trim();
      if (nama.length < 2 || nama.length > 50) {
        return 'Nama lab harus terdiri dari 2 hingga 50 karakter.';
      }
      return null;
    },
  },
  {
    key: 'gedung',
    label: 'Gedung',
    required: false,
    example: 'Gedung A',
    validate: (value) => {
      if (value.trim().length > 60) {
        return 'Nama gedung maksimal 60 karakter.';
      }
      return null;
    },
  },
  {
    key: 'lat',
    label: 'Latitude',
    required: true,
    example: '-6.200000',
    validate: (value) => {
      const lat = Number(value);
      if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
        return 'Latitude harus berupa angka antara -90 dan 90.';
      }
      return null;
    },
  },
  {
    key: 'lng',
    label: 'Longitude',
    required: true,
    example: '106.816666',
    validate: (value) => {
      const lng = Number(value);
      if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
        return 'Longitude harus berupa angka antara -180 dan 180.';
      }
      return null;
    },
  },
  {
    key: 'radiusM',
    label: 'Radius (m)',
    required: true,
    example: '50',
    validate: (value) => {
      const radius = Number(value);
      if (!Number.isInteger(radius) || radius < 10 || radius > 200) {
        return 'Radius harus antara 10 dan 200 meter.';
      }
      return null;
    },
  },
  {
    key: 'graceMinutes',
    label: 'Toleransi (mnt)',
    required: false,
    example: String(DEFAULT_GRACE_MINUTES),
    validate: (value) => {
      const graceText = value.trim();
      if (graceText === '') {
        return null;
      }
      const grace = Number(graceText);
      if (!Number.isInteger(grace) || grace < MIN_GRACE_MINUTES || grace > MAX_GRACE_MINUTES) {
        return `Toleransi keterlambatan harus bilangan bulat antara ${MIN_GRACE_MINUTES} dan ${MAX_GRACE_MINUTES} menit.`;
      }
      return null;
    },
  },
];

export const BULK_MEMBER_COLUMNS: BulkColumn<{ email: string }>[] = [
  {
    key: 'email',
    label: 'Email',
    required: true,
    example: 'praktikan@example.com',
    validate: (value) => (isValidBulkEmail(value) ? null : 'Format email tidak valid.'),
  },
];

export type BulkLabErrors = Partial<Record<keyof BulkLabValues & string, string>>;

export function validateBulkLabRow(
  row: BulkRow<BulkLabValues>,
  existingLabNames: string[],
): BulkRow<BulkLabValues> {
  const errors: BulkLabErrors = {};
  for (const column of BULK_LAB_COLUMNS) {
    const reason = column.validate(row.values[column.key], row.values);
    if (reason) {
      errors[column.key] = reason;
    }
  }

  if (!errors.nama) {
    const nama = row.values.nama.trim().toLowerCase();
    const isDuplicate = existingLabNames.some(
      (existing) => existing.trim().toLowerCase() === nama,
    );
    if (isDuplicate) {
      errors.nama = 'Nama lab sudah digunakan.';
    }
  }

  const nextErrors = { ...row.errors };
  for (const key of Object.keys(errors) as (keyof BulkLabValues & string)[]) {
    nextErrors[key] = errors[key];
  }

  return { ...row, errors: nextErrors };
}

export function validateBulkMemberRow(
  row: BulkRow<{ email: string }>,
  knownEmails: Set<string>,
): BulkRow<{ email: string }> {
  const errors: Partial<Record<'email', string>> = {};
  const reason = BULK_MEMBER_COLUMNS[0].validate(row.values.email, row.values);
  if (reason) {
    errors.email = reason;
  }

  const warnings =
    !errors.email && !knownEmails.has(row.values.email.trim().toLowerCase())
      ? [BULK_UNREGISTERED_WARNING]
      : [];

  const nextErrors = { ...row.errors };
  for (const key of Object.keys(errors) as ('email')[]) {
    nextErrors[key] = errors[key];
  }

  return { ...row, errors: nextErrors, warnings };
}
