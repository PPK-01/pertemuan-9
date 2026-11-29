import { DEFAULT_GRACE_MINUTES, MAX_GRACE_MINUTES, MIN_GRACE_MINUTES, normalizeEmail } from '@/constants/denda';
import type {
  BulkAsprakValues,
  BulkColumn,
  BulkKind,
  BulkLabValues,
  BulkPraktikanValues,
  BulkRow,
  BulkValuesByKind,
} from '@/types/bulk';

/** Batas anggota per daftar lab (praktikanEmails / asprakEmails) menurut firestore.rules. */
export const BULK_MAX_MEMBERS_PER_LAB = 500;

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
      if (value.trim() === '' || !Number.isFinite(lat) || lat < -90 || lat > 90) {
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
      if (value.trim() === '' || !Number.isFinite(lng) || lng < -180 || lng > 180) {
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
      if (value.trim() === '' || !Number.isInteger(radius) || radius < 10 || radius > 200) {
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

export const BULK_MEMBER_COLUMNS: BulkColumn<BulkPraktikanValues>[] = [
  {
    key: 'email',
    label: 'Email',
    required: true,
    example: 'praktikan@example.com',
    validate: (value) => (isValidBulkEmail(value) ? null : 'Format email tidak valid.'),
  },
];

export const BULK_COLUMNS_BY_KIND: { [K in BulkKind]: BulkColumn<BulkValuesByKind[K]>[] } = {
  lab: BULK_LAB_COLUMNS,
  praktikan: BULK_MEMBER_COLUMNS,
  asprak: BULK_MEMBER_COLUMNS as BulkColumn<BulkAsprakValues>[],
};

/** Data pembanding validasi. Semua email sudah dinormalisasi (normalizeEmail). */
export type BulkValidationContext = {
  /** Nama semua lab milik Aslab (cek duplikat nama lab). */
  existingLabNames: readonly string[];
  /** Email semua dokumen `users`; hanya untuk peringatan "akun belum terdaftar". */
  registeredEmails: ReadonlySet<string>;
  /** Lab tujuan bulk anggota. */
  targetLabName: string;
  /** Anggota lab tujuan untuk jenis yang sedang diimpor (praktikan atau Asprak). */
  targetLabEmails: ReadonlySet<string>;
  /** Praktikan lab LAIN pada mata kuliah yang sama: email -> nama lab. Kosong untuk Asprak. */
  otherLabByEmail: ReadonlyMap<string, string>;
};

export const EMPTY_BULK_CONTEXT: BulkValidationContext = {
  existingLabNames: [],
  registeredEmails: new Set<string>(),
  targetLabName: '',
  targetLabEmails: new Set<string>(),
  otherLabByEmail: new Map<string, string>(),
};

const DUPLICATE_LAB_NAME_MESSAGE = 'Nama lab sudah digunakan.';
const DUPLICATE_LAB_NAME_IN_FILE_MESSAGE = 'Nama lab ini muncul lebih dari sekali dalam berkas.';
const DUPLICATE_EMAIL_IN_FILE_MESSAGE = 'Email ini muncul lebih dari sekali dalam berkas.';

function alreadyMemberMessage(labName: string): string {
  return `Email ini sudah terdaftar di lab ${labName}.`;
}

function validateColumns<T extends Record<string, string>>(
  columns: BulkColumn<T>[],
  values: T,
): Partial<Record<keyof T & string, string>> {
  const errors: Partial<Record<keyof T & string, string>> = {};
  for (const column of columns) {
    const reason = column.validate(values[column.key], values);
    if (reason) {
      errors[column.key] = reason;
    }
  }
  return errors;
}

/** Baris yang sudah ditolak tidak ikut dihitung sebagai "kemunculan pertama" duplikat. */
function validateLabRows(
  rows: BulkRow<BulkLabValues>[],
  ctx: BulkValidationContext,
): BulkRow<BulkLabValues>[] {
  const existing = new Set(ctx.existingLabNames.map((name) => name.trim().toLowerCase()));
  const seen = new Set<string>();
  return rows.map((row) => {
    const errors = validateColumns(BULK_LAB_COLUMNS, row.values);
    if (!errors.nama) {
      const nama = row.values.nama.trim().toLowerCase();
      if (existing.has(nama)) {
        errors.nama = DUPLICATE_LAB_NAME_MESSAGE;
      } else if (seen.has(nama)) {
        errors.nama = DUPLICATE_LAB_NAME_IN_FILE_MESSAGE;
      }
      if (row.status !== 'rejected') {
        seen.add(nama);
      }
    }
    return finalizeRow(row, errors, []);
  });
}

function validateMemberRows(
  kind: 'praktikan' | 'asprak',
  rows: BulkRow<BulkPraktikanValues>[],
  ctx: BulkValidationContext,
): BulkRow<BulkPraktikanValues>[] {
  const seen = new Set<string>();
  return rows.map((row) => {
    const errors = validateColumns(BULK_MEMBER_COLUMNS, row.values);
    const warnings: string[] = [];
    if (!errors.email) {
      const email = normalizeEmail(row.values.email);
      const otherLab = kind === 'praktikan' ? ctx.otherLabByEmail.get(email) : undefined;
      if (ctx.targetLabEmails.has(email)) {
        errors.email = alreadyMemberMessage(ctx.targetLabName);
      } else if (otherLab !== undefined) {
        errors.email = alreadyMemberMessage(otherLab);
      } else if (seen.has(email)) {
        errors.email = DUPLICATE_EMAIL_IN_FILE_MESSAGE;
      }
      if (row.status !== 'rejected') {
        seen.add(email);
      }
      if (!errors.email && !ctx.registeredEmails.has(email)) {
        warnings.push(BULK_UNREGISTERED_WARNING);
      }
    }
    return finalizeRow(row, errors, warnings);
  });
}

/** Errors/warnings SEGAR (tidak digabung dengan hasil lama); baris accepted yang kini error kembali pending. */
function finalizeRow<T>(
  row: BulkRow<T>,
  errors: BulkRow<T>['errors'],
  warnings: string[],
): BulkRow<T> {
  const hasError = Object.keys(errors).length > 0;
  const status = row.status === 'accepted' && hasError ? 'pending' : row.status;
  return { ...row, errors, warnings, status };
}

/**
 * Fungsi murni: menghitung ulang errors dan warnings seluruh baris dari nilai terkini.
 * Panggil setelah parse dan setelah setiap perubahan/penolakan baris, karena deteksi duplikat
 * dalam berkas bergantung pada baris lain.
 */
export function validateBulkRows<K extends BulkKind>(
  kind: K,
  rows: BulkRow<BulkValuesByKind[K]>[],
  ctx: BulkValidationContext,
): BulkRow<BulkValuesByKind[K]>[] {
  if (kind === 'lab') {
    return validateLabRows(rows as unknown as BulkRow<BulkLabValues>[], ctx) as unknown as BulkRow<
      BulkValuesByKind[K]
    >[];
  }
  return validateMemberRows(
    kind === 'asprak' ? 'asprak' : 'praktikan',
    rows as unknown as BulkRow<BulkPraktikanValues>[],
    ctx,
  ) as unknown as BulkRow<BulkValuesByKind[K]>[];
}
