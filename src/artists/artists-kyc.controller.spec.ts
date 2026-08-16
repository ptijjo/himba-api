import { Test, TestingModule } from '@nestjs/testing';
import { JwtAuthGuardGlobal } from '../auth/guards/jwt-auth.guard.global';
import { RolesGuard } from '../auth/guards/roles.guard';
import { allowAllGuard, mockAuthenticatedUser } from '../test/mocks/guards.mock';
import { ArtistsKycController } from './artists-kyc.controller';
import { ArtistsService } from './artists.service';

describe('ArtistsKycController', () => {
  let controller: ArtistsKycController;
  let artistsService: {
    chooseKycMethod: jest.Mock;
    uploadKycDocument: jest.Mock;
    submitManualKyc: jest.Mock;
    listManualKycForAdmin: jest.Mock;
    getManualKycForAdmin: jest.Mock;
    approveManualKyc: jest.Mock;
    rejectManualKyc: jest.Mock;
  };

  beforeEach(async () => {
    artistsService = {
      chooseKycMethod: jest.fn(),
      uploadKycDocument: jest.fn(),
      submitManualKyc: jest.fn(),
      listManualKycForAdmin: jest.fn(),
      getManualKycForAdmin: jest.fn(),
      approveManualKyc: jest.fn(),
      rejectManualKyc: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ArtistsKycController],
      providers: [{ provide: ArtistsService, useValue: artistsService }],
    })
      .overrideGuard(JwtAuthGuardGlobal)
      .useValue(allowAllGuard)
      .overrideGuard(RolesGuard)
      .useValue(allowAllGuard)
      .compile();
    controller = module.get(ArtistsKycController);
  });

  it('chooseMethod délègue', async () => {
    await controller.chooseMethod(mockAuthenticatedUser(), {
      method: 'MANUAL' as never,
    });
    expect(artistsService.chooseKycMethod).toHaveBeenCalledWith(
      'user-1',
      'MANUAL',
    );
  });

  it('approve délègue', async () => {
    await controller.approve('a1');
    expect(artistsService.approveManualKyc).toHaveBeenCalledWith('a1');
  });

  it('listForAdmin délègue', async () => {
    await controller.listForAdmin({ status: 'PENDING' });
    expect(artistsService.listManualKycForAdmin).toHaveBeenCalledWith(
      'PENDING',
    );
  });

  it('reject délègue', async () => {
    await controller.reject('a1', { reason: 'Illisible' });
    expect(artistsService.rejectManualKyc).toHaveBeenCalledWith(
      'a1',
      'Illisible',
    );
  });

  it('getForAdmin délègue', async () => {
    await controller.getForAdmin('a1');
    expect(artistsService.getManualKycForAdmin).toHaveBeenCalledWith('a1');
  });

  it('submit délègue', async () => {
    await controller.submit(mockAuthenticatedUser());
    expect(artistsService.submitManualKyc).toHaveBeenCalledWith('user-1');
  });

  it('uploadDocument délègue', async () => {
    const file = { buffer: Buffer.from('x') } as Express.Multer.File;
    await controller.uploadDocument(
      mockAuthenticatedUser(),
      { docType: 'ID_FRONT' as never },
      file,
    );
    expect(artistsService.uploadKycDocument).toHaveBeenCalledWith(
      'user-1',
      'ID_FRONT',
      file,
    );
  });

  it('kycReviewPage envoie le HTML admin', () => {
    const chunks: string[] = [];
    const res = {
      status: jest.fn().mockReturnThis(),
      setHeader: jest.fn().mockReturnThis(),
      send: jest.fn((html: string) => {
        chunks.push(html);
      }),
    };
    controller.kycReviewPage(res as never);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(chunks[0]).toContain('Revue KYC artistes');
    expect(chunks[0]).toContain('/moderation/artists/kyc');
    expect(chunks[0]).toContain('approve');
  });
});
