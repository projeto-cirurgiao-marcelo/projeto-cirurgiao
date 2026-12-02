import { Test } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { BannersService } from './banners.service';
import { CreateBannerDto } from './dto/banner.dto';
import { PrismaService } from '../../shared/prisma/prisma.service';

describe('BannersService', () => {
  let service: BannersService;
  let prisma: DeepMockProxy<PrismaService>;

  beforeEach(async () => {
    prisma = mockDeep<PrismaService>();
    const module = await Test.createTestingModule({
      providers: [BannersService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get(BannersService);
  });

  it('listActive devolve só ativos, na ordem de position', async () => {
    prisma.homeBanner.findMany.mockResolvedValue([]);
    await service.listActive();
    expect(prisma.homeBanner.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { isActive: true },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      }),
    );
  });

  it('create grava link vazio como null', async () => {
    await service.create({ title: 'Black Friday', imageUrl: 'https://cdn.x/a.png', linkUrl: '' });
    expect(prisma.homeBanner.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ linkUrl: null }),
    });
  });

  it('update de banner inexistente dá 404', async () => {
    prisma.homeBanner.findUnique.mockResolvedValue(null);
    await expect(service.update('nope', { isActive: false } as any)).rejects.toThrow(NotFoundException);
  });
});

describe('CreateBannerDto.linkUrl', () => {
  const errorsFor = (linkUrl: unknown) =>
    validate(plainToInstance(CreateBannerDto, { title: 'Banner', imageUrl: 'https://cdn.x/a.png', linkUrl }));

  it.each(['https://projetocirurgiao.app/oferta', '/course/abc', '', null, undefined])(
    'aceita %p',
    async (link) => expect(await errorsFor(link)).toHaveLength(0),
  );

  it.each(['javascript:alert(1)', 'http://inseguro.com', '//evil.com', 'course/abc'])(
    'rejeita %p',
    async (link) => expect(await errorsFor(link)).not.toHaveLength(0),
  );
});
