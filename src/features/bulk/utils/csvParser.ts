import Papa from 'papaparse';

import type { BulkKind, BulkRow, BulkValuesByKind } from '@/types/bulk';

import { BULK_COLUMNS_BY_KIND } from './columns';

/** Batas baris data per unggahan (SRS §4.2). */
export const BULK_MAX_ROWS = 500;

export const BULK_HEADER_MISMATCH_MESSAGE =
  'Format file tidak sesuai template. Unduh template lalu coba lagi.';
export const BULK_TOO_MANY_ROWS_MESSAGE = `Maksimum ${BULK_MAX_ROWS} baris data diperbolehkan.`;
export const BULK_EMPTY_FILE_MESSAGE = 'File tidak berisi baris data. Isi template lalu coba lagi.';

const BOM = '﻿';

/** Membuang BOM UTF-8 di awal teks (Excel menambahkannya saat menyimpan "CSV UTF-8"). */
export function stripBom(content: string): string {
  return content.startsWith(BOM) ? content.slice(BOM.length) : content;
}

/**
 * Mendeteksi pemisah `,` atau `;` dari baris header (baris tidak kosong pertama).
 * Excel berlocale Indonesia memakai `;`. Seri atau tanpa pemisah jatuh ke `,`.
 */
export function detectDelimiter(content: string): ',' | ';' {
  const headerLine =
    stripBom(content)
      .split(/\r?\n/)
      .find((line) => line.trim() !== '') ?? '';
  const commaCount = (headerLine.match(/,/g) ?? []).length;
  const semicolonCount = (headerLine.match(/;/g) ?? []).length;
  return semicolonCount > commaCount ? ';' : ',';
}

export type BulkParseFailure = {
  ok: false;
  code: 'HEADER_MISMATCH' | 'TOO_MANY_ROWS' | 'EMPTY';
  message: string;
};

export type BulkParseResult<K extends BulkKind> =
  | { ok: true; rows: BulkRow<BulkValuesByKind[K]>[] }
  | BulkParseFailure;

/**
 * Satu-satunya pintu masuk parsing CSV bulk: membuang BOM, mendeteksi pemisah, memeriksa header
 * (kolom wajib pada template), membatasi 500 baris, lalu menyusun BulkRow berstatus `pending`.
 * Nilai tiap kolom template selalu string ter-trim; sel kosong atau baris pendek menjadi ''.
 * Validasi nilai dilakukan terpisah oleh `validateBulkRows`.
 */
export function parseBulkCsv<K extends BulkKind>(content: string, kind: K): BulkParseResult<K> {
  const text = stripBom(content);
  const parsed = Papa.parse<Record<string, unknown>>(text, {
    header: true,
    delimiter: detectDelimiter(text),
    skipEmptyLines: 'greedy',
    transformHeader: (header) => header.trim(),
  });

  const columns = BULK_COLUMNS_BY_KIND[kind];
  const fields = parsed.meta.fields ?? [];
  const headerOk = columns.filter((column) => column.required).every((column) => fields.includes(column.key));
  if (!headerOk) {
    return { ok: false, code: 'HEADER_MISMATCH', message: BULK_HEADER_MISMATCH_MESSAGE };
  }
  if (parsed.data.length === 0) {
    return { ok: false, code: 'EMPTY', message: BULK_EMPTY_FILE_MESSAGE };
  }
  if (parsed.data.length > BULK_MAX_ROWS) {
    return { ok: false, code: 'TOO_MANY_ROWS', message: BULK_TOO_MANY_ROWS_MESSAGE };
  }

  const rows = parsed.data.map((raw, index) => {
    const values: Record<string, string> = {};
    for (const column of columns) {
      values[column.key] = String(raw[column.key] ?? '').trim();
    }
    return {
      rowNumber: index + 1,
      values: values as BulkValuesByKind[K],
      errors: {},
      warnings: [],
      status: 'pending' as const,
    };
  });
  return { ok: true, rows };
}
