/** Cliente do admin de banners da Home do app. Endpoints sob /admin/banners (ADMIN). */
import { apiClient } from './client';
import type { HomeBanner, HomeBannerInput } from '@/lib/types/banner.types';

export const bannersService = {
  async list(): Promise<HomeBanner[]> {
    const res = await apiClient.get<HomeBanner[]>('/admin/banners');
    return res.data;
  },

  async create(input: HomeBannerInput): Promise<HomeBanner> {
    const res = await apiClient.post<HomeBanner>('/admin/banners', input);
    return res.data;
  },

  async update(id: string, input: Partial<HomeBannerInput>): Promise<HomeBanner> {
    const res = await apiClient.patch<HomeBanner>(`/admin/banners/${id}`, input);
    return res.data;
  },

  async remove(id: string): Promise<void> {
    await apiClient.delete(`/admin/banners/${id}`);
  },
};
