import { IsBoolean, IsInt, IsOptional, IsString, Matches, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';

/**
 * Link do banner: só https://… (abre no navegador do aluno) ou caminho
 * interno do app começando com uma única "/". Fecha javascript:, http: e
 * //host — o valor é aberto no aparelho de todos os alunos.
 */
export const BANNER_LINK_PATTERN = /^(https:\/\/\S+|\/(?!\/)\S*)$/;

export class CreateBannerDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  title: string;

  @IsString()
  @MaxLength(500)
  @Matches(/^https:\/\/\S+$/, { message: 'imageUrl deve ser uma URL https' })
  imageUrl: string;

  /** null, ausente ou '' = banner sem toque. */
  @ValidateIf((o) => o.linkUrl != null && o.linkUrl !== '')
  @IsString()
  @MaxLength(500)
  @Matches(BANNER_LINK_PATTERN, { message: 'linkUrl deve começar com https:// ou com / (caminho do app)' })
  linkUrl?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateBannerDto extends CreateBannerDto {
  @IsOptional()
  declare title: string;

  @IsOptional()
  declare imageUrl: string;
}
