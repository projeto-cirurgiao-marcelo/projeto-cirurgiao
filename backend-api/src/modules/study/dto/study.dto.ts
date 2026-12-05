import { IsBoolean, IsIn, IsOptional, IsString, Matches } from 'class-validator';

export const GOAL_OPTIONS = [5, 10, 15, 30];

export class UpdateStudySettingsDto {
  @IsOptional()
  @IsIn(GOAL_OPTIONS)
  dailyGoalMinutes?: number;

  @IsOptional()
  @IsBoolean()
  pushRoutine?: boolean;

  @IsOptional()
  @IsBoolean()
  pushStreak?: boolean;
}

export class RegisterPushTokenDto {
  @IsString()
  @Matches(/^Expo(nent)?PushToken\[[^\]]+\]$/)
  token: string;

  @IsIn(['ios', 'android'])
  platform: string;
}
