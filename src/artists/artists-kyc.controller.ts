import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { ArtistKycStatus, UserRole } from '../generated/prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import {
  ListArtistKycQueryDto,
  RejectArtistKycDto,
  UploadKycDocQueryDto,
} from './dto/artist-kyc.dto';
import { ChooseKycMethodDto } from './dto/choose-kyc-method.dto';
import { ArtistsService } from './artists.service';

@Controller()
export class ArtistsKycController {
  constructor(private readonly artistsService: ArtistsService) {}

  /**
   * Page HTML admin — revue KYC manuel (CNI / selfie).
   * Alignée sur /moderation/security : coller un accessToken ADMIN.
   */
  @Public()
  @Get('moderation/kyc')
  kycReviewPage(@Res() res: Response): void {
    res
      .status(HttpStatus.OK)
      .setHeader('Content-Type', 'text/html; charset=utf-8')
      // Signed R2 URLs = autre host → img-src https: obligatoire
      .setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: https:; frame-src https:",
      )
      .send(renderKycReviewHtml());
  }

  @Post('artists/me/kyc/method')
  chooseMethod(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChooseKycMethodDto,
  ) {
    return this.artistsService.chooseKycMethod(user.id, dto.method);
  }

  @Post('artists/me/kyc/documents')
  @Throttle({ global: { limit: 20, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file'))
  uploadDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: UploadKycDocQueryDto,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.artistsService.uploadKycDocument(
      user.id,
      query.docType,
      file,
    );
  }

  @Post('artists/me/kyc/submit')
  submit(@CurrentUser() user: AuthenticatedUser) {
    return this.artistsService.submitManualKyc(user.id);
  }

  @SkipThrottle()
  @Get('moderation/artists/kyc')
  @Roles(UserRole.ADMIN)
  listForAdmin(@Query() query: ListArtistKycQueryDto) {
    const status = query.status
      ? (query.status as ArtistKycStatus)
      : undefined;
    return this.artistsService.listManualKycForAdmin(status);
  }

  @SkipThrottle()
  @Get('moderation/artists/:artistId/kyc')
  @Roles(UserRole.ADMIN)
  getForAdmin(@Param('artistId') artistId: string) {
    return this.artistsService.getManualKycForAdmin(artistId);
  }

  @SkipThrottle()
  @Post('moderation/artists/:artistId/kyc/approve')
  @Roles(UserRole.ADMIN)
  async approve(@Param('artistId') artistId: string) {
    await this.artistsService.approveManualKyc(artistId);
    return { ok: true };
  }

  @SkipThrottle()
  @Post('moderation/artists/:artistId/kyc/reject')
  @Roles(UserRole.ADMIN)
  async reject(
    @Param('artistId') artistId: string,
    @Body() dto: RejectArtistKycDto,
  ) {
    await this.artistsService.rejectManualKyc(artistId, dto.reason);
    return { ok: true };
  }
}

function renderKycReviewHtml(): string {
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Revue KYC artistes — Himba</title>
  <style>
    :root {
      --bg: #0B0618; --card: #1E1730; --text: #F5F0FF;
      --muted: rgba(245,240,255,0.65); --accent: #E85D04;
      --ok: #2A9D8F; --bad: #E83A4A; --line: rgba(245,240,255,0.12);
      --warn: #E9C46A;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0; font-family: "Segoe UI", system-ui, sans-serif;
      background: radial-gradient(1200px 600px at 10% -10%, #2a1848, var(--bg));
      color: var(--text); min-height: 100vh; padding: 24px;
    }
    h1 { margin: 0 0 8px; font-size: 1.5rem; }
    .sub, .hint { color: var(--muted); margin: 0 0 12px; }
    .hint { font-size: 0.85rem; }
    .bar {
      display: flex; flex-wrap: wrap; gap: 10px; align-items: end;
      background: var(--card); padding: 16px; border-radius: 14px; margin-bottom: 12px;
      border: 1px solid var(--line);
    }
    label { display: block; font-size: 0.8rem; color: var(--muted); margin-bottom: 4px; }
    input, select, button, textarea {
      font: inherit; border-radius: 10px; border: 1px solid var(--line);
      background: #120c22; color: var(--text); padding: 10px 12px;
    }
    input[type="password"] { min-width: 280px; flex: 1; }
    button { background: var(--accent); border: none; font-weight: 700; cursor: pointer; }
    button.ok { background: var(--ok); }
    button.danger { background: var(--bad); }
    button:disabled { opacity: 0.55; cursor: wait; }
    .err {
      display: none; background: rgba(232,58,74,0.15); border: 1px solid var(--bad);
      color: #ffb4ba; padding: 10px 12px; border-radius: 10px; margin-bottom: 12px;
    }
    .err.visible { display: block; }
    .okmsg {
      display: none; background: rgba(42,157,143,0.15); border: 1px solid var(--ok);
      color: #9fe8dc; padding: 10px 12px; border-radius: 10px; margin-bottom: 12px;
    }
    .okmsg.visible { display: block; }
    .grid { display: grid; gap: 16px; grid-template-columns: 1fr; }
    @media (min-width: 980px) { .grid { grid-template-columns: 340px 1fr; } }
    section {
      background: var(--card); border-radius: 14px; padding: 16px;
      border: 1px solid var(--line);
    }
    h2 { margin: 0 0 12px; font-size: 1.05rem; }
    .list { display: flex; flex-direction: column; gap: 8px; max-height: 70vh; overflow: auto; }
    .item {
      text-align: left; width: 100%; background: #120c22; border: 1px solid var(--line);
      border-radius: 12px; padding: 12px; cursor: pointer; color: var(--text);
    }
    .item.active { border-color: var(--accent); }
    .item .name { font-weight: 700; margin-bottom: 4px; }
    .item .meta { font-size: 0.8rem; color: var(--muted); }
    .pill {
      display: inline-block; padding: 2px 8px; border-radius: 999px;
      font-size: 0.72rem; font-weight: 700; margin-right: 6px;
    }
    .pending { background: rgba(233,196,106,0.2); color: var(--warn); }
    .verified { background: rgba(42,157,143,0.2); color: var(--ok); }
    .restricted { background: rgba(232,58,74,0.2); color: var(--bad); }
    .empty { color: var(--muted); }
    .docs { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); }
    .doc {
      background: #120c22; border: 1px solid var(--line); border-radius: 12px; padding: 10px;
    }
    .doc h3 { margin: 0 0 8px; font-size: 0.9rem; }
    .doc img, .doc iframe {
      width: 100%; max-height: 320px; object-fit: contain; border-radius: 8px;
      background: #0a0614; display: block;
    }
    .actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 16px; align-items: end; }
    .actions textarea { flex: 1; min-width: 220px; min-height: 44px; resize: vertical; }
    code { font-size: 0.8rem; }
  </style>
</head>
<body>
  <h1>Revue KYC artistes</h1>
  <p class="sub">Dossiers manuels (CNI + selfie) — valider ou refuser. Rôle <strong>ADMIN</strong>.</p>
  <p class="hint">1) <code>POST /auth/login</code> compte ADMIN → 2) copie <code>accessToken</code> → 3) colle ici → 4) Charger.</p>

  <div class="bar">
    <div style="flex:2">
      <label for="token">Access token ADMIN</label>
      <input id="token" type="password" placeholder="Colle accessToken (sans Bearer)" autocomplete="off" />
    </div>
    <div>
      <label for="statusFilter">Statut</label>
      <select id="statusFilter">
        <option value="PENDING" selected>PENDING</option>
        <option value="RESTRICTED">RESTRICTED</option>
        <option value="VERIFIED">VERIFIED</option>
        <option value="">Tous (soumis)</option>
      </select>
    </div>
    <button type="button" id="refreshBtn">Charger</button>
  </div>
  <div id="status" class="err" role="alert"></div>
  <div id="ok" class="okmsg" role="status"></div>

  <div class="grid">
    <section>
      <h2>File d’attente</h2>
      <div id="list" class="list"><p class="empty">Colle un token puis charge.</p></div>
    </section>
    <section>
      <h2>Dossier</h2>
      <div id="detail"><p class="empty">Sélectionne un artiste à gauche.</p></div>
    </section>
  </div>

  <script>
(function () {
  var tokenEl = document.getElementById('token');
  var statusFilter = document.getElementById('statusFilter');
  var statusEl = document.getElementById('status');
  var okEl = document.getElementById('ok');
  var listEl = document.getElementById('list');
  var detailEl = document.getElementById('detail');
  var refreshBtn = document.getElementById('refreshBtn');
  var KEY = 'himba_admin_token';
  var selectedId = null;

  tokenEl.value = sessionStorage.getItem(KEY) || '';

  function normalizeToken(raw) {
    var t = String(raw || '').trim();
    if (t.toLowerCase().indexOf('bearer ') === 0) t = t.slice(7).trim();
    return t;
  }
  function token() {
    var t = normalizeToken(tokenEl.value);
    sessionStorage.setItem(KEY, t);
    tokenEl.value = t;
    return t;
  }
  function showErr(msg) {
    okEl.classList.remove('visible');
    statusEl.textContent = msg || '';
    statusEl.classList.toggle('visible', !!msg);
  }
  function showOk(msg) {
    statusEl.classList.remove('visible');
    okEl.textContent = msg || '';
    okEl.classList.toggle('visible', !!msg);
  }
  function pillClass(s) {
    if (s === 'VERIFIED') return 'verified';
    if (s === 'RESTRICTED') return 'restricted';
    return 'pending';
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function api(path, opts) {
    var t = token();
    if (!t) return Promise.reject(new Error('Colle un accessToken ADMIN.'));
    opts = opts || {};
    var headers = Object.assign({ Authorization: 'Bearer ' + t }, opts.headers || {});
    return fetch(path, Object.assign({}, opts, { headers: headers })).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
        if (!res.ok) {
          var detail = (data && data.message) ? (Array.isArray(data.message) ? data.message.join(', ') : data.message) : ('HTTP ' + res.status);
          if (res.status === 401) detail = 'Token invalide / expiré (401).';
          if (res.status === 403) detail = 'Compte non ADMIN (403).';
          throw new Error(detail);
        }
        return data;
      });
    });
  }

  function renderList(items) {
    if (!items || !items.length) {
      listEl.innerHTML = '<p class="empty">Aucun dossier pour ce filtre.</p>';
      return;
    }
    listEl.innerHTML = items.map(function (it) {
      var active = it.id === selectedId ? ' active' : '';
      return '<button type="button" class="item' + active + '" data-id="' + esc(it.id) + '">'
        + '<div class="name">' + esc(it.displayName) + '</div>'
        + '<div class="meta"><span class="pill ' + pillClass(it.kycStatus) + '">' + esc(it.kycStatus) + '</span>'
        + esc(it.email) + ' · ' + (it.documentsCount || 0) + ' doc(s)</div>'
        + '</button>';
    }).join('');
    Array.prototype.forEach.call(listEl.querySelectorAll('.item'), function (btn) {
      btn.addEventListener('click', function () {
        selectedId = btn.getAttribute('data-id');
        loadDetail(selectedId);
        Array.prototype.forEach.call(listEl.querySelectorAll('.item'), function (b) {
          b.classList.toggle('active', b.getAttribute('data-id') === selectedId);
        });
      });
    });
  }

  function docLabel(t) {
    if (t === 'ID_FRONT') return 'CNI recto';
    if (t === 'ID_BACK') return 'CNI verso';
    if (t === 'SELFIE') return 'Selfie';
    return t;
  }

  function renderDetail(d) {
    if (!d) {
      detailEl.innerHTML = '<p class="empty">Sélectionne un artiste.</p>';
      return;
    }
    var docsHtml = (d.documents || []).map(function (doc) {
      var body;
      if (doc.mimeType === 'application/pdf') {
        body = '<iframe src="' + esc(doc.signedUrl) + '" title="' + esc(doc.docType) + '"></iframe>'
          + '<p class="meta"><a href="' + esc(doc.signedUrl) + '" target="_blank" rel="noopener">Ouvrir PDF</a></p>';
      } else {
        body = '<img src="' + esc(doc.signedUrl) + '" alt="' + esc(doc.docType) + '" />';
      }
      return '<div class="doc"><h3>' + esc(docLabel(doc.docType)) + '</h3>' + body + '</div>';
    }).join('') || '<p class="empty">Aucun document.</p>';

    detailEl.innerHTML =
      '<p><strong>' + esc(d.displayName) + '</strong> · @' + esc(d.username) + '<br/>'
      + '<span class="pill ' + pillClass(d.kycStatus) + '">' + esc(d.kycStatus) + '</span> '
      + esc(d.email) + '</p>'
      + (d.kycRejectReason ? '<p class="meta">Motif rejet : ' + esc(d.kycRejectReason) + '</p>' : '')
      + '<div class="docs">' + docsHtml + '</div>'
      + '<div class="actions">'
      + '<button type="button" class="ok" id="approveBtn" ' + (d.kycStatus === 'VERIFIED' ? 'disabled' : '') + '>Valider</button>'
      + '<textarea id="rejectReason" placeholder="Motif de refus (obligatoire)"></textarea>'
      + '<button type="button" class="danger" id="rejectBtn">Refuser</button>'
      + '</div>';

    document.getElementById('approveBtn').addEventListener('click', function () {
      approve(d.id);
    });
    document.getElementById('rejectBtn').addEventListener('click', function () {
      reject(d.id);
    });
  }

  function loadList() {
    showErr('');
    showOk('');
    var q = statusFilter.value ? ('?status=' + encodeURIComponent(statusFilter.value)) : '';
    refreshBtn.disabled = true;
    return api('/moderation/artists/kyc' + q)
      .then(function (data) {
        renderList((data && data.items) || []);
        if (selectedId) {
          var still = ((data && data.items) || []).some(function (i) { return i.id === selectedId; });
          if (still) return loadDetail(selectedId);
          selectedId = null;
          renderDetail(null);
        }
      })
      .catch(function (e) { showErr(e.message || String(e)); })
      .then(function () { refreshBtn.disabled = false; });
  }

  function loadDetail(id) {
    showErr('');
    return api('/moderation/artists/' + encodeURIComponent(id) + '/kyc')
      .then(function (d) { renderDetail(d); })
      .catch(function (e) { showErr(e.message || String(e)); detailEl.innerHTML = '<p class="empty">Erreur chargement.</p>'; });
  }

  function approve(id) {
    if (!confirm('Valider ce dossier KYC ? L’artiste passera VERIFIED / ARTIST.')) return;
    api('/moderation/artists/' + encodeURIComponent(id) + '/kyc/approve', { method: 'POST' })
      .then(function () { showOk('Dossier validé.'); return loadList(); })
      .catch(function (e) { showErr(e.message || String(e)); });
  }

  function reject(id) {
    var reason = (document.getElementById('rejectReason').value || '').trim();
    if (reason.length < 3) { showErr('Motif de refus trop court (min 3 caractères).'); return; }
    api('/moderation/artists/' + encodeURIComponent(id) + '/kyc/reject', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: reason }),
    })
      .then(function () { showOk('Dossier refusé.'); return loadList(); })
      .catch(function (e) { showErr(e.message || String(e)); });
  }

  refreshBtn.addEventListener('click', loadList);
  statusFilter.addEventListener('change', function () { selectedId = null; loadList(); });
})();
  </script>
</body>
</html>`;
}
