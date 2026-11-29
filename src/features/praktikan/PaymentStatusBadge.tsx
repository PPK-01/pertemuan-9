import { StyleSheet, Text, View } from 'react-native';

import {
  PAYMENT_STATUS_LABEL,
  PAYMENT_STATUS_SYMBOL,
  type PaymentDisplayStatus,
} from '@/features/praktikan/billFormat';
import { colors, type ColorPair } from '@/theme/colors';
import { radius, spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';

export type PaymentStatusBadgeProps = {
  status: PaymentDisplayStatus;
  size?: 'sm' | 'md';
};

const TONE_BY_STATUS: Record<PaymentDisplayStatus, ColorPair> = {
  pending: colors.feedback.info,
  success: colors.feedback.success,
  failed: colors.feedback.danger,
  expired: colors.status.closed,
};

export function PaymentStatusBadge({ status, size = 'sm' }: PaymentStatusBadgeProps) {
  const tone = TONE_BY_STATUS[status];
  const label = PAYMENT_STATUS_LABEL[status];
  const symbol = PAYMENT_STATUS_SYMBOL[status];

  return (
    <View
      accessible
      accessibilityLabel={`Status pembayaran: ${label}`}
      style={[
        styles.badge,
        size === 'md' && styles.badgeMd,
        { backgroundColor: tone.bg },
      ]}
    >
      <Text style={[styles.symbol, { color: tone.text }]}>{symbol}</Text>
      <Text style={[styles.label, size === 'md' && styles.labelMd, { color: tone.text }]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    alignSelf: 'flex-start',
  },
  badgeMd: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  symbol: {
    ...typography.caption,
    fontWeight: '700',
  },
  label: {
    ...typography.caption,
    fontWeight: '600',
  },
  labelMd: {
    ...typography.label,
  },
});
