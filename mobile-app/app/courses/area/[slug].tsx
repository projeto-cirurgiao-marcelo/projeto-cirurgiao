/** Cursos de uma área ("Tema") da Home. Áreas e matching em src/lib/course-areas.ts. */
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { coursesService } from '../../../src/services/api/courses.service';
import { progressService } from '../../../src/services/api/progress.service';
import { CourseCardHome } from '../../../src/components/course/CourseCardHome';
import { buildCourseAreas, type CourseArea } from '../../../src/lib/course-areas';
import { logger } from '../../../src/lib/logger';
import { Colors, FontSize, FontWeight, Spacing } from '../../../src/constants/colors';

export default function CourseAreaScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const [area, setArea] = useState<CourseArea | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [catalog, enrolled] = await Promise.all([
        coursesService.findAll({ limit: 100 }),
        progressService.getEnrolledCourses(),
      ]);
      const courses = Array.isArray(catalog) ? catalog : catalog.data || [];
      // Matriculado substitui a versão de catálogo (traz progresso), mantendo a ordem do catálogo.
      const enrolledById = new Map((enrolled || []).map((c) => [c.id, c]));
      const merged = courses.map((c) => enrolledById.get(c.id) ?? c);
      setArea(buildCourseAreas(merged).find((a) => a.slug === slug) ?? null);
    } catch (error) {
      logger.error('[CourseArea] Erro ao carregar área:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [slug]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backButton}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel="Voltar"
        >
          <Ionicons name="chevron-back" size={22} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>{area?.title ?? 'Tema'}</Text>
        <View style={styles.backButton} />
      </View>

      {loading ? (
        <ActivityIndicator style={styles.loading} color={Colors.accent} />
      ) : (
        <FlatList
          data={area?.courses ?? []}
          keyExtractor={(c) => c.id}
          renderItem={({ item }) => <CourseCardHome course={item} />}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={Colors.accent} />
          }
          ListEmptyComponent={<Text style={styles.empty}>Nenhum curso disponível neste tema.</Text>}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, gap: Spacing.sm,
  },
  backButton: { width: 40, height: 40, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.text },
  loading: { marginTop: Spacing['2xl'] },
  list: { paddingHorizontal: Spacing['2xl'], paddingTop: Spacing.sm, paddingBottom: 40 },
  empty: { textAlign: 'center', color: Colors.textMuted, marginTop: Spacing['2xl'] },
});
