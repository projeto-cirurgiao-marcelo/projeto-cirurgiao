/**
 * Bloco de ajustes no topo de Perfil → Notificações: meta diária e os dois
 * lembretes por push. Sem permissão do sistema, o primeiro toque pede; se o
 * aluno já negou, abre os ajustes do aparelho.
 */
import { useEffect, useState } from 'react';
import { Linking, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { Colors, FontSize, FontWeight, Spacing, BorderRadius } from '../../constants/colors';
import { pushPermissionGranted, registerPush } from '../../lib/push';
import { useStudyStore } from '../../stores/study-store';

export function StudyRemindersCard() {
  const today = useStudyStore((s) => s.today);
  const refresh = useStudyStore((s) => s.refresh);
  const updateSettings = useStudyStore((s) => s.updateSettings);
  const [granted, setGranted] = useState(true);

  useEffect(() => {
    void refresh();
    void pushPermissionGranted().then(setGranted);
  }, [refresh]);

  if (!today) return null;

  const enable = async () => {
    if (await registerPush(true)) setGranted(true);
    else void Linking.openSettings();
  };

  const toggle = (key: 'pushRoutine' | 'pushStreak') => (value: boolean) => {
    void updateSettings({ [key]: value }).catch(() => {});
  };

  return (
    <View style={styles.card}>
      <TouchableOpacity
        style={styles.row}
        onPress={() => router.push('/daily-goal' as any)}
        accessibilityRole="button"
        accessibilityLabel={`Meta diária: ${today.goalMinutes} minutos. Toque para alterar`}
      >
        <Text style={styles.label}>Meta diária</Text>
        <Text style={styles.value}>{today.goalMinutes} min ›</Text>
      </TouchableOpacity>

      {granted ? (
        <>
          <View style={styles.row}>
            <View style={styles.text}>
              <Text style={styles.label}>Lembrete diário</Text>
              <Text style={styles.hint}>Às 19h30, se a meta do dia ainda não foi cumprida.</Text>
            </View>
            <Switch
              value={today.pushRoutine}
              onValueChange={toggle('pushRoutine')}
              trackColor={{ true: Colors.accent }}
              accessibilityLabel="Lembrete diário"
            />
          </View>
          <View style={[styles.row, styles.last]}>
            <View style={styles.text}>
              <Text style={styles.label}>Salvar a sequência</Text>
              <Text style={styles.hint}>Às 20h30, quando a sua sequência termina hoje.</Text>
            </View>
            <Switch
              value={today.pushStreak}
              onValueChange={toggle('pushStreak')}
              trackColor={{ true: Colors.accent }}
              accessibilityLabel="Aviso para salvar a sequência"
            />
          </View>
        </>
      ) : (
        <TouchableOpacity style={[styles.row, styles.last]} onPress={enable} accessibilityRole="button">
          <View style={styles.text}>
            <Text style={styles.label}>Lembretes desativados</Text>
            <Text style={styles.hint}>Ative para receber o lembrete da meta e o aviso da sequência.</Text>
          </View>
          <Text style={styles.value}>Ativar ›</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: Spacing.lg,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: BorderRadius.lg,
  },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  last: { borderBottomWidth: 0 },
  text: { flex: 1 },
  label: { fontSize: FontSize.base, fontWeight: FontWeight.semibold, color: Colors.text },
  hint: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: 2 },
  value: { fontSize: FontSize.md, color: Colors.accent, fontWeight: FontWeight.semibold },
});
