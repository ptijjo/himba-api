import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { ArtistKycDocType } from '../../generated/prisma/client';

export class UploadKycDocQueryDto {
  @IsEnum(ArtistKycDocType)
  docType!: ArtistKycDocType;
}

export class RejectArtistKycDto {
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class ListArtistKycQueryDto {
  @IsOptional()
  @IsString()
  status?: 'PENDING' | 'RESTRICTED' | 'VERIFIED';
}
