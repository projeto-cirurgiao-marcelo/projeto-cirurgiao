import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { CreateBannerDto, UpdateBannerDto } from './dto/banner.dto';

const ORDER = [{ position: 'asc' as const }, { createdAt: 'asc' as const }];

@Injectable()
export class BannersService {
  constructor(private readonly prisma: PrismaService) {}

  /** Admin: todos, ativos e inativos. */
  listAll() {
    return this.prisma.homeBanner.findMany({ orderBy: ORDER });
  }

  /** App: só os ativos, só o que a Home precisa. */
  listActive() {
    return this.prisma.homeBanner.findMany({
      where: { isActive: true },
      orderBy: ORDER,
      select: { id: true, title: true, imageUrl: true, linkUrl: true },
    });
  }

  create(dto: CreateBannerDto) {
    return this.prisma.homeBanner.create({ data: { ...dto, linkUrl: dto.linkUrl || null } });
  }

  async update(id: string, dto: UpdateBannerDto) {
    await this.ensureExists(id);
    return this.prisma.homeBanner.update({
      where: { id },
      data: { ...dto, ...('linkUrl' in dto ? { linkUrl: dto.linkUrl || null } : {}) },
    });
  }

  async remove(id: string) {
    await this.ensureExists(id);
    await this.prisma.homeBanner.delete({ where: { id } });
    return { id };
  }

  private async ensureExists(id: string) {
    const banner = await this.prisma.homeBanner.findUnique({ where: { id }, select: { id: true } });
    if (!banner) throw new NotFoundException('Banner não encontrado');
  }
}
