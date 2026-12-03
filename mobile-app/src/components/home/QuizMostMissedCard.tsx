/**
 * Card do Quiz na Home: a questão que os colegas mais erram, com a proporção
 * em 10 barrinhas. Mesmo cartão claro do LivesSavedBanner.
 * Dado: GET /quizzes/most-missed; sem amostra o backend devolve null e o card
 * entra em modo provocação (pergunta + placar vazio, sem estatística).
 * Ainda sem toque: o destino (responder a questão) entra depois — os ids para
 * isso (courseId/videoId/quizId) já vêm no dado.
 */
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { Colors, FontSize, FontWeight, Spacing, BorderRadius, Shadows } from '../../constants/colors';
import { MONO } from '../lives-saved/LivesSavedBanner';
import type { MostMissedQuestion } from '../../services/api/quizzes.service';

/** Barra vazada que, se for "erro", preenche de vermelho na sua vez. */
function Bar({ index, wrong, animate }: { index: number; wrong: boolean; animate: boolean }) {
  const fill = useSharedValue(animate ? 0 : 1);
  useEffect(() => {
    if (animate) fill.value = withDelay(400 + index * 110, withTiming(1, { duration: 260 }));
  }, [animate, index, fill]);
  const style = useAnimatedStyle(() =>
    wrong
      ? {
          backgroundColor: interpolateColor(fill.value, [0, 1], [Colors.card, Colors.danger]),
          borderColor: interpolateColor(fill.value, [0, 1], [Colors.accent, Colors.danger]),
        }
      : { opacity: 0.35 + 0.65 * fill.value },
  );
  return <Animated.View style={[styles.bar, style]} />;
}

export function QuizMostMissedCard({ data }: { data: MostMissedQuestion | null }) {
  const reduceMotion = useReducedMotion();

  // Sem amostra real (backend devolve null): modo provocação — a pergunta e o
  // placar vazio, sem número. Estatística só aparece quando existe de verdade.
  const label = !data
    ? 'Quiz · desafio'
    : data.period === 'week'
      ? 'Quiz · a mais errada da semana'
      : 'Quiz · a mais errada';
  const title = data ? `${data.wrongPer10} em cada 10 colegas erraram esta.` : 'Você acertaria esta de primeira?';
  const question = data?.question ?? TEASER_QUESTION;
  const foot = data ? `com base em ${data.answers} respostas` : 'placar dos colegas: em breve';

  return (
    <View style={styles.card} accessible accessibilityLabel={`${label}. ${title} ${question}`}>
      <Text style={styles.cap}>{label}</Text>

      <View style={styles.headline}>
        <View style={styles.bars}>
          {Array.from({ length: 10 }, (_, i) => (
            <Bar key={i} index={i} wrong={!!data && i < data.wrongPer10} animate={!reduceMotion} />
          ))}
        </View>
        <Text style={styles.title}>{title}</Text>
      </View>

      <Text style={styles.question} numberOfLines={3}>
        {question}
      </Text>

      <View style={styles.rule} />
      <Text style={styles.sample}>{foot}</Text>
    </View>
  );
}

// ponytail: uma pergunta fixa; vira rotação/endpoint quando o quiz avulso existir.
const TEASER_QUESTION = 'Na gastropexia incisional, qual camada deve ser incluída na sutura?';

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
    marginBottom: Spacing.md,
  },
  headline: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.md },
  bars: { flexDirection: 'row', gap: 3 },
  bar: { width: 7, height: 30, borderRadius: 2, borderWidth: 1, borderColor: Colors.accent },
  title: {
    flex: 1,
    fontSize: FontSize.lg,
    lineHeight: FontSize.lg * 1.2,
    fontWeight: FontWeight.bold,
    color: Colors.text,
  },
  question: {
    fontSize: FontSize.base,
    lineHeight: FontSize.base * 1.4,
    color: Colors.textSecondary,
    marginBottom: Spacing.md,
  },
  rule: { height: 1, backgroundColor: Colors.border, marginBottom: Spacing.sm },
  sample: { fontFamily: MONO, fontSize: FontSize.xs, color: Colors.textSecondary },
});
