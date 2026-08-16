import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  User,
  UserRole,
  UserStatus,
} from '../generated/prisma/client';
import {
  parsePage,
  parsePageLimit,
  pageSkip,
  toPageResult,
} from '../common/pagination/page.dto';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { UpdateProfileDto } from './dto/update-profile.dto';

export type PublicUser = Omit<User, 'passwordHash'>;

export type AdminUserListItem = PublicUser & {
  artistId: string | null;
};

export type AdminUsersListResponse = {
  items: AdminUserListItem[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

/** Profil visible par un autre compte — jamais email / hash / status. */
export type UserPublicProfile = {
  id: string;
  username: string;
  bio: string | null;
  avatarUrl: string | null;
  artistId: string | null;
};

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });
  }

  findByUsername(username: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { username } });
  }

  /** Login = email (insensible à la casse) ou pseudo exact. */
  async findByLogin(login: string): Promise<User | null> {
    const normalized = login.trim();
    const byEmail = await this.prisma.user.findUnique({
      where: { email: normalized.toLowerCase() },
    });
    if (byEmail) {
      return byEmail;
    }
    return this.prisma.user.findUnique({ where: { username: normalized } });
  }

  async getMe(userId: string): Promise<PublicUser> {
    const user = await this.findById(userId);
    if (!user) {
      throw new NotFoundException('Utilisateur introuvable');
    }
    return this.toPublic(user);
  }

  /**
   * Profil public d’un autre utilisateur (auth requise au niveau guard).
   * 1. Charger username / bio / avatar / artistId uniquement
   * 2. Masquer les comptes BANNED (404)
   */
  async getPublicProfile(userId: string): Promise<UserPublicProfile> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        bio: true,
        avatarUrl: true,
        status: true,
        artist: { select: { id: true } },
      },
    });
    if (!user || user.status === 'BANNED') {
      throw new NotFoundException('Utilisateur introuvable');
    }
    return {
      id: user.id,
      username: user.username,
      bio: user.bio,
      avatarUrl: this.storage.resolvePublicUrl(user.avatarUrl),
      artistId: user.artist?.id ?? null,
    };
  }

  async updateMe(
    userId: string,
    dto: UpdateProfileDto,
    avatar?: Express.Multer.File,
  ): Promise<PublicUser> {
    const data: {
      bio?: string | null;
      avatarUrl?: string;
      username?: string;
    } = {};
    if (dto.bio !== undefined) {
      data.bio = dto.bio;
    }
    if (dto.username !== undefined) {
      const username = dto.username.trim();
      const current = await this.findById(userId);
      if (!current) {
        throw new NotFoundException('Utilisateur introuvable');
      }
      if (username !== current.username) {
        // 1. Unicité (hors soi-même) · 2. Appliquer le nouveau pseudo
        const taken = await this.findByUsername(username);
        if (taken && taken.id !== userId) {
          throw new ConflictException('Nom d’utilisateur déjà utilisé');
        }
        data.username = username;

        // Si le nom d’artiste était encore égal à l’ancien pseudo → le suivre
        const artist = await this.prisma.artist.findUnique({
          where: { userId },
          select: { id: true, displayName: true },
        });
        if (artist && artist.displayName === current.username) {
          await this.prisma.artist.update({
            where: { id: artist.id },
            data: { displayName: username },
          });
        }
      }
    }
    if (avatar) {
      const uploaded = await this.storage.uploadImage(
        avatar,
        'avatar',
        `avatars/${userId}`,
      );
      data.avatarUrl =
        uploaded.publicUrl ?? `r2://${uploaded.objectKey}`;
    }

    const user = await this.prisma.user.update({
      where: { id: userId },
      data,
    });
    return this.toPublic(user);
  }

  async setRole(userId: string, role: UserRole): Promise<User> {
    return this.prisma.user.update({
      where: { id: userId },
      data: { role },
    });
  }

  toPublic(user: User): PublicUser {
    const { passwordHash: _passwordHash, avatarUrl, ...rest } = user;
    return {
      ...rest,
      avatarUrl: this.storage.resolvePublicUrl(avatarUrl),
    };
  }

  async assertUsernameAvailable(username: string): Promise<void> {
    const existing = await this.findByUsername(username);
    if (existing) {
      throw new ConflictException('Nom d’utilisateur déjà utilisé');
    }
  }

  /**
   * Liste ADMIN — sans passwordHash ; filtres q / role / status.
   */
  async listForAdmin(query: {
    page?: number;
    limit?: number;
    q?: string;
    role?: UserRole;
    status?: UserStatus;
  }): Promise<AdminUsersListResponse> {
    const page = parsePage(query.page);
    const limit = parsePageLimit(query.limit);
    const skip = pageSkip(page, limit);
    const q = query.q?.trim();

    const where: Prisma.UserWhereInput = {
      ...(query.role ? { role: query.role } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(q
        ? {
            OR: [
              { email: { contains: q, mode: 'insensitive' } },
              { username: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          artist: { select: { id: true } },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    return toPageResult(
      rows.map((row) => {
        const { artist, ...user } = row;
        return {
          ...this.toPublic(user),
          artistId: artist?.id ?? null,
        };
      }),
      total,
      page,
      limit,
    );
  }

  /**
   * Modération ADMIN — statut / rôle (pas de promotion ADMIN).
   * Les comptes ADMIN seedés sont protégés.
   */
  async updateForAdmin(
    id: string,
    data: { status?: UserStatus; role?: UserRole },
  ): Promise<AdminUserListItem> {
    const existing = await this.prisma.user.findUnique({
      where: { id },
      include: { artist: { select: { id: true } } },
    });
    if (!existing) {
      throw new NotFoundException('Utilisateur introuvable');
    }
    if (existing.role === UserRole.ADMIN) {
      throw new ForbiddenException(
        'Le compte administrateur seedé ne peut pas être modifié ici',
      );
    }
    if (!data.status && !data.role) {
      throw new BadRequestException('Aucun champ à mettre à jour');
    }
    if (data.role === UserRole.ADMIN) {
      throw new ForbiddenException(
        'Impossible d’attribuer le rôle ADMIN depuis le back-office',
      );
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        ...(data.status ? { status: data.status } : {}),
        ...(data.role ? { role: data.role } : {}),
      },
      include: { artist: { select: { id: true } } },
    });

    const { artist, ...user } = updated;
    return {
      ...this.toPublic(user),
      artistId: artist?.id ?? null,
    };
  }

  /** Suppression ADMIN — cascade Prisma ; comptes ADMIN protégés. */
  async deleteForAdmin(id: string): Promise<{ message: string }> {
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Utilisateur introuvable');
    }
    if (existing.role === UserRole.ADMIN) {
      throw new ForbiddenException(
        'Le compte administrateur seedé ne peut pas être supprimé',
      );
    }
    await this.prisma.user.delete({ where: { id } });
    return {
      message: `Compte « ${existing.username} » supprimé.`,
    };
  }

  /**
   * Stats ADMIN — inscriptions (total + jour / semaine / mois + séries).
   * Basé sur User.createdAt (UTC).
   */
  async getSignupStatsForAdmin(): Promise<AdminSignupStatsResponse> {
    const now = new Date();
    const startOfToday = startOfUtcDay(now);
    const startOfWeek = startOfUtcWeek(now);
    const startOfMonth = startOfUtcMonth(now);
    const dailyFrom = addUtcDays(startOfToday, -29);
    const weeklyFrom = addUtcDays(startOfUtcWeek(now), -7 * 11);
    const monthlyFrom = addUtcMonths(startOfUtcMonth(now), -11);
    const earliest = minDate(dailyFrom, weeklyFrom, monthlyFrom);

    const [total, today, week, month, rows] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { createdAt: { gte: startOfToday } } }),
      this.prisma.user.count({ where: { createdAt: { gte: startOfWeek } } }),
      this.prisma.user.count({ where: { createdAt: { gte: startOfMonth } } }),
      this.prisma.user.findMany({
        where: { createdAt: { gte: earliest } },
        select: { createdAt: true },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    const dates = rows.map((r) => r.createdAt);

    return {
      totals: { all: total, today, week, month },
      series: {
        daily: buildCountDailySeries(dates, dailyFrom, startOfToday),
        weekly: buildCountWeeklySeries(dates, weeklyFrom, startOfWeek),
        monthly: buildCountMonthlySeries(dates, monthlyFrom, startOfMonth),
      },
    };
  }
}

export type AdminSignupStatsResponse = {
  totals: {
    all: number;
    today: number;
    week: number;
    month: number;
  };
  series: {
    daily: AdminSignupPoint[];
    weekly: AdminSignupPoint[];
    monthly: AdminSignupPoint[];
  };
};

export type AdminSignupPoint = {
  key: string;
  label: string;
  count: number;
};

function startOfUtcDay(d: Date): Date {
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
}

function startOfUtcWeek(d: Date): Date {
  const day = startOfUtcDay(d);
  const weekday = day.getUTCDay();
  const mondayOffset = weekday === 0 ? -6 : 1 - weekday;
  return addUtcDays(day, mondayOffset);
}

function startOfUtcMonth(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}

function addUtcDays(d: Date, days: number): Date {
  const next = new Date(d);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function addUtcMonths(d: Date, months: number): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1));
}

function minDate(...dates: Date[]): Date {
  return new Date(Math.min(...dates.map((d) => d.getTime())));
}

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function monthKey(d: Date): string {
  return d.toISOString().slice(0, 7);
}

function weekKey(monday: Date): string {
  return `W${dayKey(monday)}`;
}

function buildCountDailySeries(
  dates: Date[],
  from: Date,
  to: Date,
): AdminSignupPoint[] {
  const map = new Map<string, number>();
  for (let cursor = new Date(from); cursor <= to; cursor = addUtcDays(cursor, 1)) {
    map.set(dayKey(cursor), 0);
  }
  for (const at of dates) {
    const key = dayKey(startOfUtcDay(at));
    if (map.has(key)) map.set(key, (map.get(key) ?? 0) + 1);
  }
  return [...map.entries()].map(([key, count]) => ({
    key,
    label: key,
    count,
  }));
}

function buildCountWeeklySeries(
  dates: Date[],
  fromMonday: Date,
  toMonday: Date,
): AdminSignupPoint[] {
  const map = new Map<string, { monday: Date; count: number }>();
  for (
    let cursor = new Date(fromMonday);
    cursor <= toMonday;
    cursor = addUtcDays(cursor, 7)
  ) {
    map.set(weekKey(cursor), { monday: new Date(cursor), count: 0 });
  }
  for (const at of dates) {
    const monday = startOfUtcWeek(at);
    const key = weekKey(monday);
    const entry = map.get(key);
    if (entry) entry.count += 1;
  }
  return [...map.entries()].map(([key, { monday, count }]) => ({
    key,
    label: `Sem. ${dayKey(monday)}`,
    count,
  }));
}

function buildCountMonthlySeries(
  dates: Date[],
  from: Date,
  to: Date,
): AdminSignupPoint[] {
  const map = new Map<string, number>();
  for (
    let cursor = new Date(from);
    cursor <= to;
    cursor = addUtcMonths(cursor, 1)
  ) {
    map.set(monthKey(cursor), 0);
  }
  for (const at of dates) {
    const key = monthKey(startOfUtcMonth(at));
    if (map.has(key)) map.set(key, (map.get(key) ?? 0) + 1);
  }
  return [...map.entries()].map(([key, count]) => ({
    key,
    label: key,
    count,
  }));
}
