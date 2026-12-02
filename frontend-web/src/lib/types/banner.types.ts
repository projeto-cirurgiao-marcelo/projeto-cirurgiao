/** Banner da Home do app (carrossel abaixo da busca). */
export interface HomeBanner {
  id: string;
  title: string;
  imageUrl: string;
  /** https://… (navegador) ou caminho do app começando com "/"; null = sem toque. */
  linkUrl: string | null;
  position: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface HomeBannerInput {
  title: string;
  imageUrl: string;
  linkUrl?: string | null;
  position?: number;
  isActive?: boolean;
}
