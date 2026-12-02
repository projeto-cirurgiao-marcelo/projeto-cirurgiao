/** Banners da Home (carrossel abaixo da busca), cadastrados em /admin/banners no web. */
import { apiClient } from './client';

export interface HomeBanner {
  id: string;
  /** Texto alternativo; não é desenhado sobre a imagem. */
  title: string;
  imageUrl: string;
  /** https://… (navegador) ou caminho do app começando com "/"; null = sem toque. */
  linkUrl: string | null;
}

export const bannersService = {
  async list(): Promise<HomeBanner[]> {
    const res = await apiClient.get<HomeBanner[]>('/banners');
    return Array.isArray(res.data) ? res.data : [];
  },
};
