/**
 * Tipos relacionados a Cursos - Migrado do frontend-web
 */

import type { VideoPlaybackUrls } from './api-shared';

export interface Course {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  price: number;
  thumbnailUrl: string | null;
  thumbnail: string | null;
  thumbnailVertical: string | null;
  thumbnailHorizontal: string | null;
  isPublished: boolean;
  instructorId: string;
  /** Nome do(s) professor(es) pra exibição (texto livre do admin); null = usar instructor.name. */
  instructorName?: string | null;
  /** Cargo/especialidade exibido abaixo do nome. */
  instructorTitle?: string | null;
  createdAt: string;
  updatedAt: string;
  instructor?: {
    id: string;
    name: string;
    email: string;
  };
  modules?: Module[];
  _count?: {
    modules: number;
    enrollments: number;
  };
}

export interface Module {
  id: string;
  title: string;
  description: string | null;
  thumbnail: string | null;
  thumbnailVertical: string | null;
  thumbnailHorizontal: string | null;
  order: number;
  courseId: string;
  /** null/ausente = módulo raiz; preenchido = submódulo (1 nível só). */
  parentModuleId?: string | null;
  createdAt: string;
  updatedAt: string;
  course?: Course;
  videos?: Video[];
  _count?: {
    videos: number;
  };
}

export type VideoUploadStatus = 'PENDING' | 'UPLOADING' | 'PROCESSING' | 'READY' | 'ERROR';

export type VideoSource = 'cloudflare' | 'youtube' | 'vimeo' | 'external' | 'r2_hls';

export interface Video {
  id: string;
  title: string;
  description: string | null;
  cloudflareId: string | null;
  cloudflareUrl: string | null;
  thumbnailUrl: string | null;
  duration: number | null;
  order: number;
  isPublished: boolean;
  moduleId: string;
  uploadStatus: VideoUploadStatus;
  uploadProgress: number;
  uploadError: string | null;
  externalUrl: string | null;
  hlsUrl: string | null;
  videoSource: VideoSource;
  createdAt: string;
  updatedAt: string;
  module?: Module;
  /**
   * Contrato unificado de playback (backend resolve URL + decide kind de render).
   * Campos legados acima (cloudflareUrl, hlsUrl, externalUrl, cloudflareId)
   * continuam presentes por aditividade — preferir ler `playback` nos consumidores.
   * Opcional hoje porque algumas rotas antigas podem nao ter atualizado ainda.
   */
  playback?: VideoPlaybackUrls;
  /**
   * Gate de vitrines (leva 2). `hasAccess` vem em todos os endpoints de
   * curso/vídeo; `previewSeconds` e `offerShowcase` só no endpoint de vídeo
   * quando `hasAccess === false`. Ausente = backend anterior ao gate —
   * tratar como liberado.
   */
  hasAccess?: boolean;
  previewSeconds?: number;
  offerShowcase?: {
    id: string;
    title: string;
    slug: string;
    /** URL de checkout TheMembers. null = produto ainda não vendável. */
    checkoutUrl?: string | null;
    /** Product ID do In-App Purchase (iOS). null = não vendável no iPhone. */
    appleProductId?: string | null;
  } | null;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}