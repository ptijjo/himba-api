import { IsEnum } from 'class-validator';
import { ArtistKycMethod } from '../../generated/prisma/client';

export class ChooseKycMethodDto {
  @IsEnum(ArtistKycMethod)
  method!: ArtistKycMethod;
}
