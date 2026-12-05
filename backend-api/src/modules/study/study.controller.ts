import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { FirebaseAuthGuard } from '../firebase/guards/firebase-auth.guard';
import { CronSecretGuard } from './cron-secret.guard';
import { RegisterPushTokenDto, UpdateStudySettingsDto } from './dto/study.dto';
import { PUSH_CATEGORIES, PushCategory, PushService } from './push.service';
import { StudyService } from './study.service';

@Controller()
export class StudyController {
  constructor(
    private readonly study: StudyService,
    private readonly push: PushService,
  ) {}

  @Get('study/today')
  @UseGuards(FirebaseAuthGuard)
  getToday(@Request() req) {
    return this.study.getToday(req.user.userId);
  }

  @Patch('study/settings')
  @UseGuards(FirebaseAuthGuard)
  updateSettings(@Request() req, @Body() dto: UpdateStudySettingsDto) {
    return this.study.updateSettings(req.user.userId, dto);
  }

  @Post('push/token')
  @UseGuards(FirebaseAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async registerToken(@Request() req, @Body() dto: RegisterPushTokenDto) {
    await this.push.register(req.user.userId, req.user.deviceId ?? null, dto.token, dto.platform);
  }

  @Delete('push/token')
  @UseGuards(FirebaseAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async unregisterToken(@Request() req) {
    await this.push.unregister(req.user.userId, req.user.deviceId ?? null);
  }

  /** Só o Cloud Scheduler chama. */
  @Post('push/dispatch')
  @UseGuards(CronSecretGuard)
  dispatch(@Query('category') category: string) {
    if (!PUSH_CATEGORIES.includes(category as PushCategory)) {
      throw new BadRequestException('category must be routine or streak');
    }
    return this.push.dispatch(category as PushCategory);
  }
}
