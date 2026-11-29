import { StyleSheet, Text, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import {
  PAYMENT_STATUS_LABEL,
  type PaymentDisplayStatus,
  formatRupiah,
} from '@/features/praktikan/billFormat';
import { PaymentStatusBadge } from '@/features/praktikan/PaymentStatusBadge';
import { colors } from '@/theme/colors';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import type { Payment } from '@/types';
import { formatDateTime } from '@/utils/time';

export type PaymentRowProps = {
  payment: Payment;
  displayStatus: PaymentDisplayStatus;
  praktikumName: string;
  sessionTopic: string;
  billDateText: string;
  onPress: () => void;
};

export function PaymentRow({
  payment,
  displayStatus,
  praktikumName,
  sessionTopic,
  billDateText,
  onPress,
}: PaymentRowProps) {
  const nominalText = formatRupiah(payment.amount);
  const statusLabel = PAYMENT_STATUS_LABEL[displayStatus];
  const txTimeText = formatDateTime(
    payment.settledAt || payment.updatedAt || payment.createdAt,
  );

  return (
    <Card
      onPress={onPress}
      accessibilityLabel={`Pembayaran ${praktikumName}, ${sessionTopic}, ${nominalText}, ${statusLabel}`}
    >
      <View style={styles.content}>
        <View style={styles.header}>
          <Text style={styles.praktikum} numberOfLines={1}>
            {praktikumName}
          </Text>
          <PaymentStatusBadge status={displayStatus} />
        </View>

        <Text style={styles.topic} numberOfLines={2}>
          {sessionTopic}
        </Text>

        <View style={styles.metaList}>
          <Text style={styles.metaText} numberOfLines={1}>
            Tanggal tagihan: {billDateText}
          </Text>
          <Text style={styles.metaText} numberOfLines={1}>
            Waktu transaksi: {txTimeText}
          </Text>
          <Text style={styles.metaText} numberOfLines={1}>
            Order {payment.id}
            {payment.paymentType ? ` · ${payment.paymentType}` : ''}
          </Text>
        </View>

        <View style={styles.footer}>
          <Text style={styles.amount}>{nominalText}</Text>
          <Text style={styles.detailCue}>Lihat tagihan</Text>
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  praktikum: {
    ...typography.heading,
    color: colors.primary,
    flex: 1,
  },
  topic: {
    ...typography.body,
    color: colors.text,
    fontWeight: '600',
  },
  metaList: {
    gap: spacing.xs / 2,
  },
  metaText: {
    ...typography.caption,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  footer: {
    marginTop: spacing.xs,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  amount: {
    ...typography.heading,
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  detailCue: {
    ...typography.label,
    color: colors.primary,
  },
});
