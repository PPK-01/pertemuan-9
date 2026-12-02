// src/features/bulk/utils/template.ts
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

// Template strings untuk setiap jenis bulk
const TEMPLATES: Record<string, string> = {
  lab: 'nama,gedung,lat,lng,radiusM,graceMinutes\nContoh Lab,Gedung A,-6.200000,106.816666,50,15\n',
  praktikan: 'email,nama\npraktikan@example.com,Contoh Praktikan\n',
  asprak: 'email,nama\nasprak@example.com,Contoh Asprak\n',
};

/**
 * Mengunduh template CSV langsung di browser (Web) atau menulis file temporer
 * dan membagikannya lewat sheet sistem (Android/iOS).
 */
export async function shareTemplate(kind: string): Promise<string> {
  const content = TEMPLATES[kind];
  if (!content) throw new Error('Template tidak ditemukan');

  const filename = `${kind}-template.csv`;
  if (Platform.OS === 'web') {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return filename;
  }

  const dest = (FileSystem.cacheDirectory ?? '') + filename;
  await FileSystem.writeAsStringAsync(dest, content, {
    encoding: FileSystem.EncodingType.UTF8,
  });
  await Sharing.shareAsync(dest, { mimeType: 'text/csv', dialogTitle: filename });
  return dest;
}
