/**
 * Card "Hoje" da Home: minutos estudados contra a meta diária e a sequência.
 * Mesmo cartão claro do LivesSavedBanner. Toque abre a escolha da meta.
 * Some enquanto o servidor não respondeu nenhuma vez (backend sem a rota).
 */
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { Colors, FontSize, FontWeight, Spacing, BorderRadius, Shadows } from '../../constants/colors';
import { MONO } from '../lives-saved/LivesSavedBanner';
import { useStudyStore } from '../../stores/study-store';

export function TodayGoalCard() {
  const today = useStudyStore((s) => s.today);
  if (!today) return null;

  const minutes = Math.floor(today.secondsToday / 60);
  const ratio = Math.min(1, today.secondsToday / (today.goalMinutes * 60));
  const streak = today.streak.current;
  const headline = today.goalMet ? 'Meta cumprida' : `${minutes} de ${today.goalMinutes} min`;
  const streakText = streak === 0 ? 'sem sequência' : `${streak} ${streak === 1 ? 'dia' : 'dias'} seguidos`;

  return (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.85}
      onPress={() => router.push('/daily-goal' as any)}
      accessibilityRole="button"
      accessibilityLabel={`Meta de hoje. ${headline}. ${streakText}. Toque para alterar a meta`}
    >
      <Text style={styles.cap}>Hoje</Text>
      <View style={styles.row}>
        <Text style={[styles.value, today.goalMet && styles.valueMet]}>{headline}</Text>
        <Text style={styles.streak}>{streakText}</Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, today.goalMet && styles.fillMet, { width: `${ratio * 100}%` }]} />
      </View>
      <View style={styles.foot}>
        <Text style={styles.footText}>meta · {today.goalMinutes} min por dia</Text>
        <Text style={styles.link}>alterar ›</Text>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: Spacing['2xl'],
    marginBottom: Spacing.xl,
    padding: Spacing.lg,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: BorderRadius.lg,
    ...Shadows.sm,
  },
  cap: {
    fontSize: FontSize.xs,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: Colors.textSecondary,
    fontWeight: FontWeight.semibold,
    marginBottom: Spacing.sm,
  },
  row: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: Spacing.md },
  value: { fontSize: FontSize.xl, fontWeight: FontWeight.bold, color: Colors.text },
  valueMet: { color: Colors.success },
  streak: { fontFamily: MONO, fontSize: FontSize.xs, color: Colors.textSecondary },
  track: { height: 8, borderRadius: 4, backgroundColor: Colors.accentSoft, overflow: 'hidden', marginBottom: Spacing.md },
  fill: { height: 8, borderRadius: 4, backgroundColor: Colors.accent },
  fillMet: { backgroundColor: Colors.success },
  foot: { flexDirection: 'row', justifyContent: 'space-between' },
  footText: { fontFamily: MONO, fontSize: FontSize.xs, color: Colors.textSecondary },
  link: { fontSize: FontSize.xs, color: Colors.accent, fontWeight: FontWeight.semibold },
});
