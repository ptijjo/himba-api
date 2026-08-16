import { IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

/** Pays UEMOA francophones démarrage Himba. */
const HUB2_COUNTRY = /^(SN|CI|BJ|ML)$/;

export class Hub2AttemptPaymentDto {
  @IsString()
  @Matches(HUB2_COUNTRY)
  country!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(32)
  provider!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(20)
  msisdn!: string;

  @IsOptional()
  @IsString()
  @MaxLength(12)
  otp?: string;

  /** Token JWT Hub2 renvoyé à la création de l’intent. */
  @IsString()
  @MinLength(20)
  token!: string;
}

export class Hub2AuthenticateDto {
  @IsString()
  @MinLength(20)
  token!: string;

  @IsString()
  @MinLength(4)
  @MaxLength(12)
  confirmationCode!: string;
}
