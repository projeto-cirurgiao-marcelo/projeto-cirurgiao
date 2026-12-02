/** Card de área ("Tema") da Home: arte de um curso da área + total de aulas. */
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, BorderRadius, Shadows } from '../../constants/colors';
import type { CourseArea } from '../../lib/course-areas';

export function AreaCard({ area }: { area: CourseArea }) {
  return (
    <TouchableOpacity
      style={styles.container}
      activeOpacity={0.8}
      onPress={() => router.push({ pathname: '/courses/area/[slug]', params: { slug: area.slug } } as never)}
      accessibilityRole="button"
      accessibilityLabel={`${area.title}, ${area.lessonsCount} aulas`}
    >
      {area.thumbnail ? (
        <Image source={{ uri: area.thumbnail }} style={styles.image} resizeMode="cover" />
      ) : (
        <View style={[styles.image, styles.placeholder]}>
          <Ionicons name="image-outline" size={36} color={Colors.textMuted} />
        </View>
      )}
      <View style={styles.info}>
        <View style={styles.textWrap}>
          <Text style={styles.title} numberOfLines={2}>{area.title}</Text>
          <Text style={styles.meta}>
            Área completa · {area.lessonsCount} aula{area.lessonsCount !== 1 ? 's' : ''}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.card,
    borderRadius: BorderRadius.lg,
    marginBottom: Spacing.lg,
    overflow: 'hidden',
    ...Shadows.sm,
  },
  image: { width: '100%', height: 180, backgroundColor: Colors.border },
  placeholder: { justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.borderLight },
  info: { flexDirection: 'row', alignItems: 'center', padding: Spacing.md, gap: Spacing.sm },
  textWrap: { flex: 1 },
  title: { fontSize: FontSize.base, fontWeight: FontWeight.semibold, color: Colors.text, marginBottom: 4 },
  meta: { fontSize: FontSize.xs, color: Colors.textMuted },
});
