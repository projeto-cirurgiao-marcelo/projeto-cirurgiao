/**
 * Escolha da meta diária: "Você se compromete com 5 / 10 / 15 / 30 minutos
 * diários?". Aberta uma vez pela Home para quem ainda não escolheu e pelo
 * card "Hoje" para trocar.
 */
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import Toast from 'react-native-toast-message';
import { Colors, FontSize, FontWeight, Spacing, BorderRadius } from '../src/constants/colors';
import { GOAL_OPTIONS } from '../src/services/api/study.service';
import { useStudyStore } from '../src/stores/study-store';
import { registerPush } from '../src/lib/push';

export default function DailyGoalScreen() {
  const today = useStudyStore((s) => s.today);
  const updateSettings = useStudyStore((s) => s.updateSettings);
  const [minutes, setMinutes] = useState<number>(today?.goalMinutes ?? 10);
  const [saving, setSaving] = useState(false);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));

  const commit = async () => {
    setSaving(true);
    try {
      await updateSettings({ dailyGoalMinutes: minutes });
      // O compromisso é o momento de pedir a permissão dos lembretes.
      await registerPush(true);
      close();
    } catch {
      Toast.show({ type: 'error', text1: 'Não foi possível salvar a meta', text2: 'Tente de novo em instantes.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.body}>
        <Text style={styles.cap}>Meta diária</Text>
        <Text style={styles.title}>Você se compromete com quantos minutos diários?</Text>
        <Text style={styles.sub}>
          Conta o tempo de aula assistida e de quiz. Cumprir a meta mantém a sua sequência de dias. Se você permitir, o app lembra à noite quando faltar pouco.
        </Text>

        <View style={styles.options} accessibilityRole="radiogroup">
          {GOAL_OPTIONS.map((m) => {
            const selected = m === minutes;
            return (
              <TouchableOpacity
                key={m}
                style={[styles.option, selected && styles.optionSelected]}
                onPress={() => setMinutes(m)}
                activeOpacity={0.85}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={`${m} minutos por dia`}
              >
                <Text style={[styles.optionValue, selected && styles.optionTextSelected]}>{m}</Text>
                <Text style={[styles.optionUnit, selected && styles.optionTextSelected]}>min</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={styles.actions}>
        <TouchableOpacity
          style={styles.primary}
          onPress={commit}
          disabled={saving}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          {saving ? (
            <ActivityIndicator color={Colors.textOnAccent} />
          ) : (
            <Text style={styles.primaryText}>Eu me comprometo com {minutes} min</Text>
          )}
        </TouchableOpacity>
        <TouchableOpacity style={styles.secondary} onPress={close} disabled={saving} accessibilityRole="button">
          <Text style={styles.secondaryText}>Agora não</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  body: { flex: 1, padding: Spacing['2xl'], justifyContent: 'center' },
  cap: {
    fontSize: FontSize.xs,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: Colors.textSecondary,
    fontWeight: FontWeight.semibold,
    marginBottom: Spacing.md,
  },
  title: { fontSize: FontSize['2xl'], fontWeight: FontWeight.bold, color: Colors.text, marginBottom: Spacing.md },
  sub: { fontSize: FontSize.base, lineHeight: FontSize.base * 1.4, color: Colors.textSecondary, marginBottom: Spacing['2xl'] },
  options: { flexDirection: 'row', gap: Spacing.md },
  option: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.lg,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: BorderRadius.lg,
  },
  optionSelected: { backgroundColor: Colors.accent, borderColor: Colors.accent },
  optionValue: { fontSize: FontSize['2xl'], fontWeight: FontWeight.bold, color: Colors.text },
  optionUnit: { fontSize: FontSize.xs, color: Colors.textSecondary },
  optionTextSelected: { color: Colors.textOnAccent },
  actions: { padding: Spacing['2xl'], gap: Spacing.sm },
  primary: {
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.accent,
    borderRadius: BorderRadius.lg,
  },
  primaryText: { fontSize: FontSize.base, fontWeight: FontWeight.bold, color: Colors.textOnAccent },
  secondary: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontSize: FontSize.base, color: Colors.textSecondary },
});
