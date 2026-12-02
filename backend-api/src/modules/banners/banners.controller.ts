import { Controller, Get, UseGuards } from '@nestjs/common';
import { FirebaseAuthGuard } from '../firebase/guards/firebase-auth.guard';
import { BannersService } from './banners.service';

/** Lado do aluno: banners ativos para o carrossel da Home do app. */
@Controller('banners')
@UseGuards(FirebaseAuthGuard)
export class BannersController {
  constructor(private readonly service: BannersService) {}

  @Get()
  list() {
    return this.service.listActive();
  }
}
