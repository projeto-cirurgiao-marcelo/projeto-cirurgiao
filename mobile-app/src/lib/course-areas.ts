/**
 * Áreas ("Temas") da Home — espelha HOME_DIVISIONS do web
 * (frontend-web/src/app/(dashboard)/student/my-courses/page.tsx).
 * Matching por título de curso: se renomearem cursos no admin, atualizar
 * aqui e lá (upgrade path: campo `category` no Course).
 */
import type { Course, EnrolledCourse } from '../types';

type AnyCourse = Course | EnrolledCourse;

const AREAS: { slug: string; title: string; match: RegExp; thumbFrom: RegExp[] }[] = [
  {
    slug: 'posicionamento-atracao',
    title: 'Posicionamento e atração',
    match: /posicionamento/i,
    thumbFrom: [/posicionamento/i],
  },
  {
    slug: 'tecidos-moles',
    title: 'Tecidos Moles',
    match: /tecidos moles|treinamentos premium/i,
    thumbFrom: [/^tecidos\s+moles$/i, /aprofundamento\s+tecidos/i],
  },
  {
    slug: 'ortopedia-neurocirurgia',
    title: 'Ortopedia e Neurocirurgia',
    match: /ortopedia|neurocirurgia/i,
    thumbFrom: [/aprofundamento\s+ortopedia/i, /^neurocirurgia/i, /^ortopedia/i],
  },
];

export interface CourseArea {
  slug: string;
  title: string;
  courses: AnyCourse[];
  thumbnail: string | null;
  lessonsCount: number;
}

const thumbOf = (c: AnyCourse) =>
  c.thumbnailHorizontal || c.thumbnailVertical || c.thumbnailUrl || c.thumbnail || null;

function lessonsOf(c: AnyCourse): number {
  if ('progress' in c && c.progress) return c.progress.totalVideos ?? 0;
  return (c.modules ?? []).reduce((sum, m) => sum + (m.videos?.length ?? m._count?.videos ?? 0), 0);
}

/** Agrupa os cursos nas áreas fixas; área sem curso não aparece. */
export function buildCourseAreas(courses: AnyCourse[]): CourseArea[] {
  return AREAS.map((area) => {
    const rows = courses.filter((c) => area.match.test(c.title));
    // Arte do card segue a prioridade thumbFrom; fallback = qualquer curso da área.
    const preferred = area.thumbFrom
      .map((re) => rows.find((c) => re.test(c.title) && thumbOf(c)))
      .find(Boolean);
    return {
      slug: area.slug,
      title: area.title,
      courses: rows,
      thumbnail: (preferred && thumbOf(preferred)) || rows.map(thumbOf).find(Boolean) || null,
      lessonsCount: rows.reduce((sum, c) => sum + lessonsOf(c), 0),
    };
  }).filter((a) => a.courses.length > 0);
}
