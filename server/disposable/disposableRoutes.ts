import express from 'express';
import type { Express, Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  DISPOSABLE_UPLOAD_DIR,
  approveCartonEntriesAtomic,
  formatCartonNumber,
  getCartonNumberingConfig,
  getDisposableDb,
  hashDisposablePassword,
  mapAuditRow,
  mapCartonEntryRow,
  mapCartonRow,
  mapCorrectionRow,
  mapLooseRow,
  mapLooseSaleRow,
  mapReportRow,
  mapSaleRow,
  mapUserRow,
  mapWastageRow,
  recordCartonSaleAtomic,
  recordLoosePacketSaleAtomic,
  rejectOrRequestCorrectionAtomic,
  scopeFilterSql,
  submitProductionReportAtomic,
  todayIsoDate,
  verifyDisposablePassword,
  writeAuditLog,
} from './disposableDb.ts';
import {
  CUPS_PER_PACKET,
  type CartonStatus,
  type DataScope,
  type DisposableRole,
  type DisposableUser,
} from '../../src/disposable/types.ts';

interface DisposableRequest extends Request {
  disposableUser?: DisposableUser;
  disposableToken?: string;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_WASTAGE_PHOTO_BYTES = 5 * 1024 * 1024;

function parseScope(raw: unknown): DataScope {
  const s = String(raw || 'ALL').toUpperCase();
  if (s === 'REAL' || s === 'DEMO') return s;
  return 'ALL';
}

function detectImageType(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: '.jpg', mime: 'image/jpeg' };
  }
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: '.png', mime: 'image/png' };
  }
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: '.webp', mime: 'image/webp' };
  }
  return null;
}

function ensureMediaTable(): void {
  const db = getDisposableDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS disposable_media_files (
      filename TEXT PRIMARY KEY,
      uploaded_by_user_id TEXT NOT NULL,
      original_name TEXT NOT NULL DEFAULT '',
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

function extractBearerToken(req: Request): string | null {
  const authHeader = String(req.headers.authorization || '').trim();
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    return token || null;
  }
  return null;
}

function requireDisposableAuth(req: DisposableRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required for Disposable Manufacturing System.' });
    return;
  }
  const db = getDisposableDb();
  const session = db
    .prepare(
      `SELECT s.token, s.expires_at, u.*
       FROM disposable_sessions s
       JOIN disposable_users u ON u.id = s.user_pk
       WHERE s.token = ?`
    )
    .get(token) as Record<string, unknown> | undefined;

  if (!session) {
    res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
    return;
  }
  if (new Date(String(session.expires_at)).getTime() < Date.now()) {
    db.prepare(`DELETE FROM disposable_sessions WHERE token = ?`).run(token);
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }
  if (Number(session.is_active) !== 1) {
    res.status(403).json({ error: 'This account has been deactivated by the Disposable Accountant.' });
    return;
  }

  req.disposableUser = mapUserRow(session);
  req.disposableToken = token;
  next();
}

function requireDisposableRole(role: DisposableRole) {
  return (req: DisposableRequest, res: Response, next: NextFunction): void => {
    if (!req.disposableUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.disposableUser.role !== role) {
      res.status(403).json({ error: `Access denied. Only ${role.replace('_', ' ')} can access this resource.` });
      return;
    }
    next();
  };
}

function hydrateReportDetails(reportRow: Record<string, unknown>) {
  const db = getDisposableDb();
  const base = mapReportRow(reportRow);
  const cartonEntries = (
    db
      .prepare(`SELECT * FROM production_carton_entries WHERE report_id = ? ORDER BY rowid ASC`)
      .all(base.id) as Record<string, unknown>[]
  ).map(mapCartonEntryRow);
  const cartons = (
    db
      .prepare(`SELECT * FROM carton_inventory WHERE report_id = ? ORDER BY carton_number ASC`)
      .all(base.id) as Record<string, unknown>[]
  ).map(mapCartonRow);
  const wastages = (
    db
      .prepare(`SELECT * FROM paper_wastage_entries WHERE report_id = ? ORDER BY created_at ASC`)
      .all(base.id) as Record<string, unknown>[]
  ).map(mapWastageRow);
  const looseRow = db
    .prepare(`SELECT * FROM loose_packet_inventory WHERE report_id = ?`)
    .get(base.id) as Record<string, unknown> | undefined;
  const corrections = (
    db
      .prepare(`SELECT * FROM production_correction_requests WHERE report_id = ? ORDER BY created_at DESC`)
      .all(base.id) as Record<string, unknown>[]
  ).map(mapCorrectionRow);

  const wastageTotalKg = Number(wastages.reduce((s, w) => s + w.weightKg, 0).toFixed(3));
  const wastageTotalPieces = wastages.reduce((s, w) => s + w.pieceCount, 0);

  return {
    ...base,
    cartonEntries,
    cartons,
    wastages,
    looseInventory: looseRow ? mapLooseRow(looseRow) : null,
    corrections,
    wastageTotalKg,
    wastageTotalPieces,
  };
}

export type DisposableAuthAttemptResult =
  | { ok: true; found: true; token: string; user: DisposableUser; expiresAt: string }
  | { ok: false; found: boolean; status: number; error: string };

export function authenticateDisposableLogin(
  rawUserId: string,
  rawPassword: string,
  ipAddress = '',
  userAgent = ''
): DisposableAuthAttemptResult {
  const userId = String(rawUserId || '').trim();
  const password = String(rawPassword || '');
  if (!userId || !password) {
    return { ok: false, found: false, status: 400, error: 'User ID and password are required.' };
  }

  const db = getDisposableDb();
  const row = db
    .prepare(`SELECT * FROM disposable_users WHERE user_id = ? COLLATE NOCASE`)
    .get(userId) as Record<string, unknown> | undefined;

  if (!row) {
    return { ok: false, found: false, status: 401, error: 'Invalid User ID or password.' };
  }

  const storedHash = String(row.password_hash);
  const trimmedPassword = password.trim();
  const passwordValid =
    verifyDisposablePassword(password, storedHash) ||
    (trimmedPassword.length > 0 && trimmedPassword !== password && verifyDisposablePassword(trimmedPassword, storedHash));

  if (!passwordValid) {
    return { ok: false, found: true, status: 401, error: 'Invalid User ID or password.' };
  }

  if (Number(row.is_active) !== 1) {
    return {
      ok: false,
      found: true,
      status: 403,
      error: 'Your account is inactive. Contact the Disposable Accountant.',
    };
  }

  const user = mapUserRow(row);
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

  db.prepare(
    `INSERT INTO disposable_sessions (token, user_pk, role, created_at, expires_at, ip_address, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(token, user.id, user.role, now.toISOString(), expiresAt, String(ipAddress || ''), String(userAgent || '').slice(0, 200));

  return { ok: true, found: true, token, user, expiresAt };
}

export function registerDisposableAppRoutes(app: Express): void {
  getDisposableDb();
  ensureMediaTable();

  const router = express.Router();
  router.use(express.json({ limit: '10mb' }));

  // ============================================================================
  // 1. INDEPENDENT AUTHENTICATION (ONLY MACHINE_OPERATOR & DISPOSABLE_ACCOUNTANT)
  // ============================================================================

  router.post('/auth/login', (req: Request, res: Response) => {
    try {
      const result = authenticateDisposableLogin(
        String(req.body?.userId || ''),
        String(req.body?.password || ''),
        String(req.ip || ''),
        String(req.headers['user-agent'] || '')
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ token: result.token, user: result.user, expiresAt: result.expiresAt });
    } catch (err) {
      console.error('Disposable login error:', err);
      res.status(500).json({ error: 'Unable to sign in right now.' });
    }
  });

  router.post('/auth/logout', requireDisposableAuth, (req: DisposableRequest, res: Response) => {
    const db = getDisposableDb();
    if (req.disposableToken) {
      db.prepare(`DELETE FROM disposable_sessions WHERE token = ?`).run(req.disposableToken);
    }
    res.json({ ok: true });
  });

  router.get('/auth/me', requireDisposableAuth, (req: DisposableRequest, res: Response) => {
    res.json({ user: req.disposableUser });
  });

  router.post('/auth/change-password', requireDisposableAuth, (req: DisposableRequest, res: Response) => {
    try {
      const currentPassword = String(req.body?.currentPassword || '');
      const newPassword = String(req.body?.newPassword || '');
      if (newPassword.length < 8) {
        res.status(400).json({ error: 'New password must be at least 8 characters long.' });
        return;
      }
      const db = getDisposableDb();
      const user = req.disposableUser!;
      const row = db
        .prepare(`SELECT password_hash FROM disposable_users WHERE id = ?`)
        .get(user.id) as { password_hash: string } | undefined;
      if (!row || !verifyDisposablePassword(currentPassword, row.password_hash)) {
        res.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }
      const nowIso = new Date().toISOString();
      db.prepare(`UPDATE disposable_users SET password_hash = ?, updated_at = ? WHERE id = ?`).run(
        hashDisposablePassword(newPassword),
        nowIso,
        user.id
      );
      writeAuditLog(db, {
        action: 'PASSWORD_CHANGED',
        actorUserId: user.userId,
        actorName: user.name,
        actorRole: user.role,
        entityType: 'USER',
        entityId: user.id,
        entityRef: user.userId,
        reason: 'User updated own password',
      });
      res.json({ ok: true });
    } catch (err) {
      console.error('Change password error:', err);
      res.status(500).json({ error: 'Failed to update password.' });
    }
  });

  // ============================================================================
  // 2. AUTHENTICATED WASTAGE PHOTO UPLOAD & PROTECTED MEDIA DELIVERY
  // ============================================================================

  router.post('/media/upload', requireDisposableAuth, (req: DisposableRequest, res: Response) => {
    try {
      const dataUrl = String(req.body?.dataUrl || '').trim();
      const originalName = String(req.body?.originalName || 'wastage-photo').slice(0, 120);
      const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl);
      if (!match) {
        res.status(400).json({ error: 'Only JPEG, PNG, or WebP wastage photos are supported.' });
        return;
      }
      const buf = Buffer.from(match[2], 'base64');
      if (buf.length === 0 || buf.length > MAX_WASTAGE_PHOTO_BYTES) {
        res.status(400).json({ error: 'Wastage photo must be under 5 MB.' });
        return;
      }
      const detected = detectImageType(buf);
      if (!detected) {
        res.status(400).json({ error: 'Invalid image file signature. Upload a genuine JPEG, PNG, or WebP photo.' });
        return;
      }

      const filename = `wastage_${crypto.randomUUID()}${detected.ext}`;
      const targetPath = path.resolve(DISPOSABLE_UPLOAD_DIR, filename);
      if (!targetPath.startsWith(DISPOSABLE_UPLOAD_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload destination.' });
        return;
      }
      fs.writeFileSync(targetPath, buf);

      const db = getDisposableDb();
      db.prepare(
        `INSERT INTO disposable_media_files (filename, uploaded_by_user_id, original_name, mime_type, size_bytes, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(filename, req.disposableUser!.id, originalName, detected.mime, buf.length, new Date().toISOString());

      res.status(201).json({ filename, originalName, mimeType: detected.mime, sizeBytes: buf.length });
    } catch (err) {
      console.error('Wastage photo upload error:', err);
      res.status(500).json({ error: 'Failed to store wastage photo.' });
    }
  });

  router.get('/media/:filename', requireDisposableAuth, (req: DisposableRequest, res: Response) => {
    try {
      const safeName = path.basename(String(req.params.filename || ''));
      if (!safeName || safeName !== req.params.filename || !/^[a-zA-Z0-9._-]+$/.test(safeName)) {
        res.status(400).json({ error: 'Invalid filename.' });
        return;
      }
      const resolved = path.resolve(DISPOSABLE_UPLOAD_DIR, safeName);
      if (!resolved.startsWith(DISPOSABLE_UPLOAD_DIR + path.sep) || !fs.existsSync(resolved)) {
        res.status(404).json({ error: 'Wastage photo not found.' });
        return;
      }

      const actor = req.disposableUser!;
      if (actor.role === 'MACHINE_OPERATOR') {
        const db = getDisposableDb();
        const ownsMedia = db
          .prepare(`SELECT 1 FROM disposable_media_files WHERE filename = ? AND uploaded_by_user_id = ?`)
          .get(safeName, actor.id);
        const ownsWastage = db
          .prepare(`SELECT 1 FROM paper_wastage_entries WHERE photo_filename = ? AND operator_user_id = ?`)
          .get(safeName, actor.id);
        if (!ownsMedia && !ownsWastage) {
          res.status(403).json({ error: 'Forbidden: You can only view your own wastage photos.' });
          return;
        }
      }

      const ext = path.extname(safeName).toLowerCase();
      const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      res.setHeader('Content-Type', mime);
      res.setHeader('Content-Disposition', 'inline');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.sendFile(resolved);
    } catch (err) {
      console.error('Wastage photo fetch error:', err);
      res.status(500).json({ error: 'Unable to load wastage photo.' });
    }
  });

  // ============================================================================
  // 3. MACHINE OPERATOR ROUTES (TODAY WORK + TEMPORARY CARTON ENTRIES ONLY)
  // ============================================================================

  router.get(
    '/operator/today',
    requireDisposableAuth,
    requireDisposableRole('MACHINE_OPERATOR'),
    (req: DisposableRequest, res: Response) => {
      const db = getDisposableDb();
      const actor = req.disposableUser!;

      const drafts = (
        db
          .prepare(
            `SELECT * FROM production_reports
             WHERE operator_user_id = ? AND status = 'DRAFT'
             ORDER BY updated_at DESC`
          )
          .all(actor.id) as Record<string, unknown>[]
      ).map(mapReportRow);

      const submittedRows = db
        .prepare(
          `SELECT * FROM production_reports
           WHERE operator_user_id = ? AND status = 'SUBMITTED'
           ORDER BY submitted_at DESC, created_at DESC
           LIMIT 50`
        )
        .all(actor.id) as Record<string, unknown>[];

      const submitted = submittedRows.map(hydrateReportDetails);

      res.json({
        todayDate: todayIsoDate(),
        cupsPerPacket: CUPS_PER_PACKET,
        operator: actor,
        drafts,
        submitted,
      });
    }
  );

  router.post(
    '/operator/draft',
    requireDisposableAuth,
    requireDisposableRole('MACHINE_OPERATOR'),
    (req: DisposableRequest, res: Response) => {
      try {
        const db = getDisposableDb();
        const actor = req.disposableUser!;
        const body = req.body || {};
        const nowIso = new Date().toISOString();
        const cartons = Array.isArray(body.cartons) ? body.cartons : [];
        const wastages = Array.isArray(body.wastages) ? body.wastages : [];
        const totalCartons = cartons.filter((c: { packets?: number }) => Number(c?.packets) > 0).length;
        const totalPackedPackets = cartons.reduce(
          (acc: number, c: { packets?: number }) => acc + Math.max(0, Math.floor(Number(c?.packets || 0))),
          0
        );
        const totalPackedCups = totalPackedPackets * CUPS_PER_PACKET;
        const totalLoosePackets = Math.max(0, Math.floor(Number(body.totalLoosePackets || 0)));
        const totalLooseCups = totalLoosePackets * CUPS_PER_PACKET;
        const totalCups =
          body.totalCups !== undefined && Number(body.totalCups) > 0
            ? Math.floor(Number(body.totalCups))
            : totalPackedCups + totalLooseCups;

        const draftPayloadJson = JSON.stringify({ cartons, wastages });

        if (body.draftId) {
          const existing = db
            .prepare(`SELECT id, operator_user_id, status FROM production_reports WHERE id = ?`)
            .get(String(body.draftId)) as { id: string; operator_user_id: string; status: string } | undefined;
          if (!existing) {
            res.status(404).json({ error: 'Draft not found.' });
            return;
          }
          if (existing.operator_user_id !== actor.id) {
            res.status(403).json({ error: 'Forbidden: Cannot edit another operator draft.' });
            return;
          }
          if (existing.status !== 'DRAFT') {
            res.status(409).json({
              error: 'Submitted reports cannot be edited directly. Submit a Correction Request instead.',
            });
            return;
          }
          db.prepare(
            `UPDATE production_reports
             SET production_date = ?, machine_shift = ?, total_cups = ?, total_cartons = ?,
                 packets_per_carton = 0, total_packed_packets = ?, total_packed_cups = ?,
                 total_loose_packets = ?, total_loose_cups = ?, loose_packing_details = ?,
                 loose_remarks = ?, production_remarks = ?, carton_packing_details = ?,
                 draft_payload_json = ?, updated_at = ?
             WHERE id = ?`
          ).run(
            String(body.productionDate || todayIsoDate()),
            String(body.machineShift || actor.machineShift || ''),
            totalCups,
            totalCartons,
            totalPackedPackets,
            totalPackedCups,
            totalLoosePackets,
            totalLooseCups,
            String(body.loosePackingDetails || ''),
            String(body.looseRemarks || ''),
            String(body.productionRemarks || ''),
            String(body.cartonPackingDetails || ''),
            draftPayloadJson,
            nowIso,
            existing.id
          );
          const updated = mapReportRow(
            db.prepare(`SELECT * FROM production_reports WHERE id = ?`).get(existing.id) as Record<string, unknown>
          );
          res.json({ draft: updated });
          return;
        }

        const draftId = crypto.randomUUID();
        const draftCode = `DRAFT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        db.prepare(
          `INSERT INTO production_reports (
            id, report_number, operator_user_id, operator_code, operator_name,
            production_date, submission_date, submission_time, machine_shift,
            total_cups, total_cartons, packets_per_carton, total_packed_packets, total_packed_cups,
            total_loose_packets, total_loose_cups, loose_packing_details, loose_remarks,
            production_remarks, carton_packing_details, status, verification_status,
            verification_note, draft_payload_json, idempotency_key, is_demo, created_at, updated_at, submitted_at
          ) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', 'PENDING_VERIFICATION', '', ?, NULL, 0, ?, ?, NULL)`
        ).run(
          draftId,
          draftCode,
          actor.id,
          actor.userId,
          actor.name,
          String(body.productionDate || todayIsoDate()),
          String(body.machineShift || actor.machineShift || ''),
          totalCups,
          totalCartons,
          totalPackedPackets,
          totalPackedCups,
          totalLoosePackets,
          totalLooseCups,
          String(body.loosePackingDetails || ''),
          String(body.looseRemarks || ''),
          String(body.productionRemarks || ''),
          String(body.cartonPackingDetails || ''),
          draftPayloadJson,
          nowIso,
          nowIso
        );
        const created = mapReportRow(
          db.prepare(`SELECT * FROM production_reports WHERE id = ?`).get(draftId) as Record<string, unknown>
        );
        res.status(201).json({ draft: created });
      } catch (err) {
        console.error('Save draft error:', err);
        res.status(500).json({ error: 'Unable to save draft.' });
      }
    }
  );

  router.delete(
    '/operator/draft/:id',
    requireDisposableAuth,
    requireDisposableRole('MACHINE_OPERATOR'),
    (req: DisposableRequest, res: Response) => {
      const db = getDisposableDb();
      const actor = req.disposableUser!;
      const row = db
        .prepare(`SELECT id, operator_user_id, status FROM production_reports WHERE id = ?`)
        .get(String(req.params.id)) as { id: string; operator_user_id: string; status: string } | undefined;
      if (!row) {
        res.status(404).json({ error: 'Draft not found.' });
        return;
      }
      if (row.operator_user_id !== actor.id) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }
      if (row.status !== 'DRAFT') {
        res.status(409).json({ error: 'Submitted production reports cannot be deleted.' });
        return;
      }
      db.prepare(`DELETE FROM production_reports WHERE id = ?`).run(row.id);
      res.json({ ok: true });
    }
  );

  router.post(
    '/operator/submit',
    requireDisposableAuth,
    requireDisposableRole('MACHINE_OPERATOR'),
    (req: DisposableRequest, res: Response) => {
      try {
        const db = getDisposableDb();
        const actor = req.disposableUser!;
        const body = req.body || {};
        const cartons = Array.isArray(body.cartons) ? body.cartons : [];

        // RULE: Machine Operator must NEVER generate or assign permanent Carton Numbers
        for (const c of cartons) {
          if (c && typeof c.cartonNumber === 'string' && c.cartonNumber.trim().length > 0) {
            const exists = db
              .prepare(`SELECT 1 FROM carton_inventory WHERE carton_number = ? COLLATE NOCASE`)
              .get(c.cartonNumber.trim());
            if (exists) {
              res.status(409).json({
                error: `Duplicate permanent carton number ${c.cartonNumber.trim()} rejected. Only Disposable Accountant assigns permanent Carton Numbers after verification.`,
              });
              return;
            }
            res.status(403).json({
              error: 'Machine Operator cannot assign permanent Carton Numbers. Submit temporary carton entries for Disposable Accountant verification.',
            });
            return;
          }
        }

        const report = submitProductionReportAtomic(db, actor, {
          draftId: body.draftId ? String(body.draftId) : undefined,
          idempotencyKey: body.idempotencyKey ? String(body.idempotencyKey) : undefined,
          productionDate: String(body.productionDate || todayIsoDate()),
          machineShift: String(body.machineShift || actor.machineShift || ''),
          totalCups: body.totalCups !== undefined && body.totalCups !== '' ? Number(body.totalCups) : undefined,
          cartonPackingDetails: String(body.cartonPackingDetails || ''),
          productionRemarks: String(body.productionRemarks || ''),
          totalLoosePackets: Number(body.totalLoosePackets || 0),
          loosePackingDetails: String(body.loosePackingDetails || ''),
          looseRemarks: String(body.looseRemarks || ''),
          cartons,
          wastages: Array.isArray(body.wastages) ? body.wastages : [],
          isDemo: Boolean(body.isDemo),
        });

        res.status(201).json({ report });
      } catch (err) {
        const e = err as Error & { statusCode?: number };
        res.status(e.statusCode || 400).json({ error: e.message || 'Unable to submit daily work.' });
      }
    }
  );

  router.get(
    '/operator/reports/:id',
    requireDisposableAuth,
    requireDisposableRole('MACHINE_OPERATOR'),
    (req: DisposableRequest, res: Response) => {
      const db = getDisposableDb();
      const actor = req.disposableUser!;
      const row = db
        .prepare(`SELECT * FROM production_reports WHERE id = ?`)
        .get(String(req.params.id)) as Record<string, unknown> | undefined;
      if (!row) {
        res.status(404).json({ error: 'Production report not found.' });
        return;
      }
      if (String(row.operator_user_id) !== actor.id) {
        res.status(403).json({ error: 'Forbidden: You cannot view another Machine Operator production report.' });
        return;
      }
      res.json({ report: hydrateReportDetails(row) });
    }
  );

  router.post(
    '/operator/reports/:id/correction-request',
    requireDisposableAuth,
    requireDisposableRole('MACHINE_OPERATOR'),
    (req: DisposableRequest, res: Response) => {
      try {
        const db = getDisposableDb();
        const actor = req.disposableUser!;
        const row = db
          .prepare(`SELECT * FROM production_reports WHERE id = ?`)
          .get(String(req.params.id)) as Record<string, unknown> | undefined;
        if (!row) {
          res.status(404).json({ error: 'Production report not found.' });
          return;
        }
        if (String(row.operator_user_id) !== actor.id) {
          res.status(403).json({ error: 'Forbidden: You can only request corrections for your own reports.' });
          return;
        }
        if (String(row.status) !== 'SUBMITTED') {
          res.status(400).json({ error: 'Draft reports can be edited directly without a correction request.' });
          return;
        }
        const reason = String(req.body?.reason || '').trim();
        if (!reason) {
          res.status(400).json({ error: 'Correction reason is required.' });
          return;
        }
        const proposed = req.body?.proposedChanges || {};
        const originalSnapshot = {
          totalCups: Number(row.total_cups),
          productionRemarks: String(row.production_remarks || ''),
          cartonPackingDetails: String(row.carton_packing_details || ''),
          loosePackingDetails: String(row.loose_packing_details || ''),
          looseRemarks: String(row.loose_remarks || ''),
          machineShift: String(row.machine_shift || ''),
        };
        const reqId = crypto.randomUUID();
        const nowIso = new Date().toISOString();
        db.prepare(
          `INSERT INTO production_correction_requests (
            id, report_id, report_number, operator_user_id, operator_code, operator_name,
            reason, proposed_changes_json, original_snapshot_json, status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`
        ).run(
          reqId,
          String(row.id),
          String(row.report_number),
          actor.id,
          actor.userId,
          actor.name,
          reason,
          JSON.stringify(proposed),
          JSON.stringify(originalSnapshot),
          nowIso
        );

        writeAuditLog(db, {
          action: 'CORRECTION_REQUESTED',
          actorUserId: actor.userId,
          actorName: actor.name,
          actorRole: actor.role,
          entityType: 'PRODUCTION_REPORT',
          entityId: String(row.id),
          entityRef: String(row.report_number),
          previousValue: originalSnapshot,
          newValue: proposed,
          reason,
          createdAt: nowIso,
        });

        const created = mapCorrectionRow(
          db.prepare(`SELECT * FROM production_correction_requests WHERE id = ?`).get(reqId) as Record<string, unknown>
        );
        res.status(201).json({ correctionRequest: created });
      } catch (err) {
        console.error('Correction request error:', err);
        res.status(500).json({ error: 'Failed to submit correction request.' });
      }
    }
  );

  // ============================================================================
  // 4. DISPOSABLE ACCOUNTANT ROUTES
  // ============================================================================

  router.get(
    '/accountant/dashboard',
    requireDisposableAuth,
    requireDisposableRole('DISPOSABLE_ACCOUNTANT'),
    (req: DisposableRequest, res: Response) => {
      const db = getDisposableDb();
      const scope = parseScope(req.query.scope);
      const today = todayIsoDate();
      const sf = scopeFilterSql(scope);

      const todayProd = db
        .prepare(
          `SELECT COALESCE(SUM(total_cups), 0) AS cups,
                  COALESCE(SUM(total_cartons), 0) AS cartons,
                  COALESCE(SUM(total_packed_packets), 0) AS packets
           FROM production_reports
           WHERE status = 'SUBMITTED' AND production_date = ?${sf}`
        )
        .get(today) as { cups: number; cartons: number; packets: number };

      const totalProd = db
        .prepare(
          `SELECT COALESCE(SUM(total_cups), 0) AS cups,
                  COALESCE(SUM(total_cartons), 0) AS cartons,
                  COALESCE(SUM(total_packed_packets), 0) AS packets
           FROM production_reports
           WHERE status = 'SUBMITTED'${sf}`
        )
        .get() as { cups: number; cartons: number; packets: number };

      const looseAgg = db
        .prepare(
          `SELECT COALESCE(SUM(total_loose_packets), 0) AS total,
                  COALESCE(SUM(total_loose_cups), 0) AS total_cups,
                  COALESCE(SUM(sold_loose_packets), 0) AS sold,
                  COALESCE(SUM(remaining_loose_packets), 0) AS remaining,
                  COALESCE(SUM(remaining_loose_cups), 0) AS remaining_cups
           FROM loose_packet_inventory
           WHERE 1=1${sf}`
        )
        .get() as Record<string, number | null>;

      const wastageAgg = db
        .prepare(
          `SELECT COALESCE(SUM(weight_kg), 0) AS kg,
                  COALESCE(SUM(piece_count), 0) AS pieces
           FROM paper_wastage_entries
           WHERE 1=1${sf}`
        )
        .get() as { kg: number; pieces: number };

      const cartonAgg = db
        .prepare(
          `SELECT
             SUM(CASE WHEN status = 'SOLD' THEN 1 ELSE 0 END) AS sold_cartons,
             SUM(CASE WHEN status = 'IN_STOCK' THEN 1 ELSE 0 END) AS full_available,
             SUM(CASE WHEN status = 'PARTIALLY_SOLD' THEN 1 ELSE 0 END) AS partial_cartons,
             SUM(CASE WHEN status IN ('IN_STOCK', 'PARTIALLY_SOLD') THEN 1 ELSE 0 END) AS total_available,
             SUM(CASE WHEN status IN ('DAMAGED', 'HOLD') THEN 1 ELSE 0 END) AS damaged_hold,
             COALESCE(SUM(CASE WHEN status IN ('IN_STOCK', 'PARTIALLY_SOLD') THEN available_packets ELSE 0 END), 0) AS avail_packets,
             COALESCE(SUM(CASE WHEN status IN ('IN_STOCK', 'PARTIALLY_SOLD') THEN available_cups ELSE 0 END), 0) AS avail_cups,
             COALESCE(SUM(sold_packets), 0) AS sold_packets,
             COALESCE(SUM(sold_cups), 0) AS sold_cups
           FROM carton_inventory
           WHERE 1=1${sf}`
        )
        .get() as Record<string, number | null>;

      const pendingVerReports = db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM production_reports
           WHERE status = 'SUBMITTED' AND verification_status IN ('PENDING_VERIFICATION', 'PARTIALLY_VERIFIED', 'CORRECTION_REQUESTED')${sf}`
        )
        .get() as { cnt: number };

      const pendingVerCartons = db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM production_carton_entries
           WHERE verification_status IN ('PENDING_VERIFICATION', 'CORRECTION_REQUESTED')${sf}`
        )
        .get() as { cnt: number };

      const opCount = db
        .prepare(`SELECT COUNT(*) AS cnt FROM disposable_users WHERE role = 'MACHINE_OPERATOR' AND is_active = 1`)
        .get() as { cnt: number };

      const pendingCorrRows = db
        .prepare(`SELECT * FROM production_correction_requests WHERE status = 'PENDING' ORDER BY created_at DESC LIMIT 20`)
        .all() as Record<string, unknown>[];

      const recentRows = db
        .prepare(
          `SELECT * FROM production_reports
           WHERE status = 'SUBMITTED'${sf}
           ORDER BY submitted_at DESC, created_at DESC
           LIMIT 10`
        )
        .all() as Record<string, unknown>[];

      res.json({
        stats: {
          todayDate: today,
          todayCupsProduced: Number(todayProd.cups || 0),
          todayCartonsProduced: Number(todayProd.cartons || 0),
          todayPacketsProduced: Number(todayProd.packets || 0),
          totalCupsProduced: Number(totalProd.cups || 0),
          totalCartonsProduced: Number(totalProd.cartons || 0),
          totalPacketsProduced: Number(totalProd.packets || 0),
          totalLoosePacketsProduced: Number(looseAgg.total || 0),
          totalLooseCupsProduced: Number(looseAgg.total_cups || 0),
          remainingLoosePackets: Number(looseAgg.remaining || 0),
          remainingLooseCups: Number(looseAgg.remaining_cups || 0),
          soldLoosePackets: Number(looseAgg.sold || 0),
          totalWastageKg: Number(Number(wastageAgg.kg || 0).toFixed(3)),
          totalWastagePieces: Number(wastageAgg.pieces || 0),
          totalCartonsSold: Number(cartonAgg.sold_cartons || 0),
          totalCartonsAvailable: Number(cartonAgg.total_available || 0),
          fullCartonsAvailable: Number(cartonAgg.full_available || 0),
          partialCartonsCount: Number(cartonAgg.partial_cartons || 0),
          damagedOrHoldCartonsCount: Number(cartonAgg.damaged_hold || 0),
          pendingVerificationReportsCount: Number(pendingVerReports.cnt || 0),
          pendingVerificationCartonsCount: Number(pendingVerCartons.cnt || 0),
          totalAvailableCartonPackets: Number(cartonAgg.avail_packets || 0),
          totalAvailableCartonCups: Number(cartonAgg.avail_cups || 0),
          totalSoldCartonPackets: Number(cartonAgg.sold_packets || 0),
          totalSoldCartonCups: Number(cartonAgg.sold_cups || 0),
          activeOperatorsCount: Number(opCount.cnt || 0),
          pendingCorrectionsCount: pendingCorrRows.length,
          recentProduction: recentRows.map(hydrateReportDetails),
          pendingCorrections: pendingCorrRows.map(mapCorrectionRow),
        },
      });
    }
  );

  // --- DEDICATED MENU: PRODUCTION VERIFICATION & CARTON NUMBER ASSIGNMENT ---
  router.get(
    '/accountant/verification',
    requireDisposableAuth,
    requireDisposableRole('DISPOSABLE_ACCOUNTANT'),
    (req: DisposableRequest, res: Response) => {
      const db = getDisposableDb();
      const scope = parseScope(req.query.scope);
      const filterStatus = String(req.query.verificationStatus || 'PENDING').toUpperCase();
      const where: string[] = [`status = 'SUBMITTED'`];
      if (scope === 'REAL') where.push('is_demo = 0');
      if (scope === 'DEMO') where.push('is_demo = 1');

      if (filterStatus === 'PENDING') {
        where.push(`verification_status IN ('PENDING_VERIFICATION', 'PARTIALLY_VERIFIED', 'CORRECTION_REQUESTED')`);
      } else if (['PENDING_VERIFICATION', 'PARTIALLY_VERIFIED', 'VERIFIED', 'REJECTED', 'CORRECTION_REQUESTED'].includes(filterStatus)) {
        where.push(`verification_status = '${filterStatus}'`);
      }

      const rows = db
        .prepare(
          `SELECT * FROM production_reports
           WHERE ${where.join(' AND ')}
           ORDER BY CASE WHEN verification_status IN ('PENDING_VERIFICATION', 'PARTIALLY_VERIFIED') THEN 0 ELSE 1 END,
                    submitted_at DESC, created_at DESC
           LIMIT 200`
        )
        .all() as Record<string, unknown>[];

      const reports = rows.map(hydrateReportDetails);
      const numbering = getCartonNumberingConfig(db);
      res.json({ reports, numbering });
    }
  );

  router.post(
    '/accountant/verification/:reportId/approve',
    requireDisposableAuth,
    requireDisposableRole('DISPOSABLE_ACCOUNTANT'),
    (req: DisposableRequest, res: Response) => {
      try {
        const db = getDisposableDb();
        const actor = req.disposableUser!;
        const reportId = String(req.params.reportId);
        const approveAll = req.body?.approveAll === true || req.body?.entryIds === 'ALL';
        const entryIds: string[] | 'ALL' = approveAll
          ? 'ALL'
          : Array.isArray(req.body?.entryIds)
            ? req.body.entryIds.map((x: unknown) => String(x))
            : [];
        const note = String(req.body?.note || '').trim();

        const result = approveCartonEntriesAtomic(db, actor, reportId, entryIds, note);
        const updatedRow = db
          .prepare(`SELECT * FROM production_reports WHERE id = ?`)
          .get(reportId) as Record<string, unknown>;
        res.status(200).json({
          ...result,
          report: hydrateReportDetails(updatedRow),
          numbering: getCartonNumberingConfig(db),
        });
      } catch (err) {
        const e = err as Error & { statusCode?: number };
        res.status(e.statusCode || 400).json({ error: e.message || 'Unable to approve cartons.' });
      }
    }
  );

  router.post(
    '/accountant/verification/:reportId/reject',
    requireDisposableAuth,
    requireDisposableRole('DISPOSABLE_ACCOUNTANT'),
    (req: DisposableRequest, res: Response) => {
      try {
        const db = getDisposableDb();
        const actor = req.disposableUser!;
        const reportId = String(req.params.reportId);
        const entryId = req.body?.entryId ? String(req.body.entryId) : undefined;
        const reason = String(req.body?.reason || '').trim();

        const result = rejectOrRequestCorrectionAtomic(
          db,
          actor,
          reportId,
          entryId ? 'REJECT_ENTRY' : 'REJECT_REPORT',
          reason,
          entryId
        );
        const updatedRow = db
          .prepare(`SELECT * FROM production_reports WHERE id = ?`)
          .get(reportId) as Record<string, unknown>;
        res.json({ ...result, report: hydrateReportDetails(updatedRow) });
      } catch (err) {
        const e = err as Error & { statusCode?: number };
        res.status(e.statusCode || 400).json({ error: e.message || 'Unable to reject.' });
      }
    }
  );

  router.post(
    '/accountant/verification/:reportId/request-correction',
    requireDisposableAuth,
    requireDisposableRole('DISPOSABLE_ACCOUNTANT'),
    (req: DisposableRequest, res: Response) => {
      try {
        const db = getDisposableDb();
        const actor = req.disposableUser!;
        const reportId = String(req.params.reportId);
        const reason = String(req.body?.reason || '').trim();

        const result = rejectOrRequestCorrectionAtomic(db, actor, reportId, 'REQUEST_CORRECTION', reason);
        const updatedRow = db
          .prepare(`SELECT * FROM production_reports WHERE id = ?`)
          .get(reportId) as Record<string, unknown>;
        res.json({ ...result, report: hydrateReportDetails(updatedRow) });
      } catch (err) {
        const e = err as Error & { statusCode?: number };
        res.status(e.statusCode || 400).json({ error: e.message || 'Unable to request correction.' });
      }
    }
  );

  // --- Machine Operator Management ---
  router.get(
    '/accountant/operators',
    requireDisposableAuth,
    requireDisposableRole('DISPOSABLE_ACCOUNTANT'),
    (_req: DisposableRequest, res: Response) => {
      const db = getDisposableDb();
      const rows = db
        .prepare(
          `SELECT u.*,
                  (SELECT COUNT(*) FROM production_reports pr WHERE pr.operator_user_id = u.id AND pr.status = 'SUBMITTED') AS reports_count,
                  (SELECT COALESCE(SUM(pr.total_cartons), 0) FROM production_reports pr WHERE pr.operator_user_id = u.id AND pr.status = 'SUBMITTED') AS total_cartons,
                  (SELECT COALESCE(SUM(pr.total_packed_packets), 0) FROM production_reports pr WHERE pr.operator_user_id = u.id AND pr.status = 'SUBMITTED') AS total_packets,
                  (SELECT COALESCE(SUM(w.weight_kg), 0) FROM paper_wastage_entries w WHERE w.operator_user_id = u.id) AS total_wastage_kg
           FROM disposable_users u
           WHERE u.role = 'MACHINE_OPERATOR'
           ORDER BY u.is_active DESC, u.created_at DESC`
        )
        .all() as Record<string, unknown>[];

      const operators = rows.map((r) => ({
        ...mapUserRow(r),
        reportsCount: Number(r.reports_count || 0),
        totalCartons: Number(r.total_cartons || 0),
        totalPackets: Number(r.total_packets || 0),
        totalWastageKg: Number(Number(r.total_wastage_kg || 0).toFixed(3)),
      }));
      res.json({ operators });
    }
  );

  router.post(
    '/accountant/operators',
    requireDisposableAuth,
    requireDisposableRole('DISPOSABLE_ACCOUNTANT'),
    (req: DisposableRequest, res: Response) => {
      try {
        const db = getDisposableDb();
        const actor = req.disposableUser!;
        const userId = String(req.body?.userId || '').trim();
        const name = String(req.body?.name || '').trim();
        const password = String(req.body?.password || '');
        const mobile = String(req.body?.mobile || '').trim();
        const joiningDate = String(req.body?.joiningDate || todayIsoDate()).trim();
        const machineShift = String(req.body?.machineShift || '').trim();
        const isActive = req.body?.isActive !== false ? 1 : 0;

        if (!userId || !name) {
          res.status(400).json({ error: 'Operator Name and Unique User ID are required.' });
          return;
        }
        if (!/^[A-Za-z0-9._-]{3,40}$/.test(userId)) {
          res.status(400).json({ error: 'User ID must be 3-40 characters (letters, numbers, ., _, -).' });
          return;
        }
        if (password.length < 6) {
          res.status(400).json({ error: 'Password must be at least 6 characters long.' });
          return;
        }

        const existing = db
          .prepare(`SELECT id FROM disposable_users WHERE user_id = ? COLLATE NOCASE`)
          .get(userId);
        if (existing) {
          res.status(409).json({
            error: `This User ID (${userId}) is already registered in the Disposable Manufacturing System.`,
          });
          return;
        }

        const id = crypto.randomUUID();
        const nowIso = new Date().toISOString();
        db.prepare(
          `INSERT INTO disposable_users
            (id, user_id, name, role, password_hash, mobile, joining_date, machine_shift, is_active, is_demo, created_at, updated_at, created_by)
           VALUES (?, ?, ?, 'MACHINE_OPERATOR', ?, ?, ?, ?, ?, 0, ?, ?, ?)`
        ).run(
          id,
          userId,
          name,
          hashDisposablePassword(password),
          mobile,
          joiningDate,
          machineShift,
          isActive,
          nowIso,
          nowIso,
          actor.userId
        );

        writeAuditLog(db, {
          action: 'OPERATOR_CREATED',
          actorUserId: actor.userId,
          actorName: actor.name,
          actorRole: actor.role,
          entityType: 'OPERATOR',
          entityId: id,
          entityRef: userId,
          newValue: { userId, name, mobile, joiningDate, machineShift, isActive: isActive === 1 },
          reason: 'New Machine Operator account created',
          createdAt: nowIso,
        });

        const created = mapUserRow(
          db.prepare(`SELECT * FROM disposable_users WHERE id = ?`).get(id) as Record<string, unknown>
        );
        res.status(201).json({ operator: created });
      } catch (err) {
        console.error('Create operator error:', err);
        res.status(500).json({ error: 'Unable to create Machine Operator.' });
      }
    }
  );

  router.patch(
    '/accountant/operators/:id',
    requireDisposableAuth,
    requireDisposableRole('DISPOSABLE_ACCOUNTANT'),
    (req: DisposableRequest, res: Response) => {
      const db = getDisposableDb();
      const actor = req.disposableUser!;
      const existingRow = db
        .prepare(`SELECT * FROM disposable_users WHERE id = ? AND role = 'MACHINE_OPERATOR'`)
        .get(String(req.params.id)) as Record<string, unknown> | undefined;
      if (!existingRow) {
        res.status(404).json({ error: 'Machine Operator not found.' });
        return;
      }
      const prev = mapUserRow(existingRow);
      const name = req.body?.name !== undefined ? String(req.body.name).trim() : prev.name;
      const mobile = req.body?.mobile !== undefined ? String(req.body.mobile).trim() : prev.mobile;
      const joiningDate = req.body?.joiningDate !== undefined ? String(req.body.joiningDate).trim() : prev.joiningDate;
      const machineShift = req.body?.machineShift !== undefined ? String(req.body.machineShift).trim() : prev.machineShift;
      const isActive = req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : prev.isActive ? 1 : 0;
      const nowIso = new Date().toISOString();

      db.prepare(
        `UPDATE disposable_users
         SET name = ?, mobile = ?, joining_date = ?, machine_shift = ?, is_active = ?, updated_at = ?
         WHERE id = ?`
      ).run(name, mobile, joiningDate, machineShift, isActive, nowIso, prev.id);

      if (isActive === 0) {
        db.prepare(`DELETE FROM disposable_sessions WHERE user_pk = ?`).run(prev.id);
      }

      writeAuditLog(db, {
        action: 'OPERATOR_UPDATED',
        actorUserId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        entityType: 'OPERATOR',
        entityId: prev.id,
        entityRef: prev.userId,
        previousValue: { name: prev.name, mobile: prev.mobile, machineShift: prev.machineShift, isActive: prev.isActive },
        newValue: { name, mobile, machineShift, isActive: isActive === 1 },
        reason: String(req.body?.reason || 'Operator account details updated'),
        createdAt: nowIso,
      });

      const updated = mapUserRow(
        db.prepare(`SELECT * FROM disposable_users WHERE id = ?`).get(prev.id) as Record<string, unknown>
      );
      res.json({ operator: updated });
    }
  );

  router.post(
    '/accountant/operators/:id/reset-password',
    requireDisposableAuth,
    requireDisposableRole('DISPOSABLE_ACCOUNTANT'),
    (req: DisposableRequest, res: Response) => {
      const db = getDisposableDb();
      const actor = req.disposableUser!;
      const newPassword = String(req.body?.newPassword || '');
      if (newPassword.length < 6) {
        res.status(400).json({ error: 'New password must be at least 6 characters.' });
        return;
      }
      const existingRow = db
        .prepare(`SELECT * FROM disposable_users WHERE id = ? AND role = 'MACHINE_OPERATOR'`)
        .get(String(req.params.id)) as Record<string, unknown> | undefined;
      if (!existingRow) {
        res.status(404).json({ error: 'Machine Operator not found.' });
        return;
      }
      const op = mapUserRow(existingRow);
      const nowIso = new Date().toISOString();
      db.prepare(`UPDATE disposable_users SET password_hash = ?, updated_at = ? WHERE id = ?`).run(
        hashDisposablePassword(newPassword),
        nowIso,
        op.id
      );
      db.prepare(`DELETE FROM disposable_sessions WHERE user_pk = ?`).run(op.id);
      writeAuditLog(db, {
        action: 'OPERATOR_PASSWORD_RESET',
        actorUserId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        entityType: 'OPERATOR',
        entityId: op.id,
        entityRef: op.userId,
        reason: 'Password reset by Disposable Accountant',
        createdAt: nowIso,
      });
      res.json({ ok: true });
    }
  );

  // --- Central Carton Numbering Settings ---
  router.get(
    '/accountant/numbering',
    requireDisposableAuth,
    requireDisposableRole('DISPOSABLE_ACCOUNTANT'),
    (_req: DisposableRequest, res: Response) => {
      const db = getDisposableDb();
      res.json({ config: getCartonNumberingConfig(db) });
    }
  );

  router.put(
    '/accountant/numbering',
    requireDisposableAuth,
    requireDisposableRole('DISPOSABLE_ACCOUNTANT'),
    (req: DisposableRequest, res: Response) => {
      try {
        const db = getDisposableDb();
        const actor = req.disposableUser!;
        const prev = getCartonNumberingConfig(db);

        const prefix = String(req.body?.prefix ?? prev.prefix).trim().toUpperCase();
        const financialYear = String(req.body?.financialYear ?? prev.financialYear).trim();
        const separator = String(req.body?.separator ?? prev.separator).trim() || '/';
        const startingNumber = Math.max(1, Math.floor(Number(req.body?.startingNumber ?? prev.startingNumber)));
        const nextRunningNumber = Math.max(
          startingNumber,
          Math.floor(Number(req.body?.nextRunningNumber ?? prev.nextRunningNumber))
        );
        const numberPadding = Math.min(8, Math.max(2, Math.floor(Number(req.body?.numberPadding ?? prev.numberPadding))));

        if (!/^[A-Z0-9-]{2,16}$/.test(prefix)) {
          res.status(400).json({ error: 'Prefix must be 2-16 uppercase letters, digits, or hyphens.' });
          return;
        }
        if (!/^[A-Za-z0-9-]{2,12}$/.test(financialYear)) {
          res.status(400).json({ error: 'Financial year must be 2-12 characters (e.g. 26-27).' });
          return;
        }
        if (!['/', '-', '_'].includes(separator)) {
          res.status(400).json({ error: 'Separator must be /, -, or _.' });
          return;
        }

        const nextPreview = formatCartonNumber({ prefix, financialYear, separator, numberPadding }, nextRunningNumber);
        const collision = db
          .prepare(`SELECT 1 FROM carton_inventory WHERE carton_number = ? COLLATE NOCASE`)
          .get(nextPreview);
        if (collision) {
          res.status(409).json({
            error: `Cannot set next running number to ${nextRunningNumber} because carton number ${nextPreview} was already issued.`,
          });
          return;
        }

        const nowIso = new Date().toISOString();
        db.prepare(
          `UPDATE carton_numbering_config
           SET prefix = ?, financial_year = ?, separator = ?, starting_number = ?,
               next_running_number = ?, number_padding = ?, updated_at = ?, updated_by = ?
           WHERE id = 1`
        ).run(prefix, financialYear, separator, startingNumber, nextRunningNumber, numberPadding, nowIso, actor.userId);

        const updated = getCartonNumberingConfig(db);
        writeAuditLog(db, {
          action: 'NUMBERING_CONFIG_UPDATED',
          actorUserId: actor.userId,
          actorName: actor.name,
          actorRole: actor.role,
          entityType: 'NUMBERING_CONFIG',
          entityId: '1',
          entityRef: updated.previewNext,
          previousValue: prev as unknown as Record<string, unknown>,
          newValue: updated as unknown as Record<string, unknown>,
          reason: 'Central carton numbering format updated (previously issued cartons preserved unchanged)',
          createdAt: nowIso,
        });

        res.json({ config: updated });
      } catch (err) {
        console.error('Update numbering error:', err);
        res.status(500).json({ error: 'Failed to update carton numbering settings.' });
      }
    }
  );

  // --- Production Reports ---
  router.get(
    '/accountant/reports',
    requireDisposableAuth,
    requireDisposableRole('DISPOSABLE_ACCOUNTANT'),
    (req: DisposableRequest, res: Response) => {
      const db = getDisposableDb();
      const scope = parseScope(req.query.scope);
      const date = String(req.query.date || '').trim();
      const fromDate = String(req.query.fromDate || '').trim();
      const toDate = String(req.query.toDate || '').trim();
      const operatorId = String(req.query.operatorId || '').trim();
      const cartonNumber = String(req.query.cartonNumber || '').trim();
      const status = String(req.query.status || 'SUBMITTED').toUpperCase();

      const where: string[] = ['1=1'];
      const params: (string | number)[] = [];

      if (status === 'SUBMITTED' || status === 'DRAFT') {
        where.push('pr.status = ?');
        params.push(status);
      }
      if (scope === 'REAL') where.push('pr.is_demo = 0');
      if (scope === 'DEMO') where.push('pr.is_demo = 1');
      if (date) {
        where.push('pr.production_date = ?');
        params.push(date);
      }
      if (fromDate) {
        where.push('pr.production_date >= ?');
        params.push(fromDate);
      }
      if (toDate) {
        where.push('pr.production_date <= ?');
        params.push(toDate);
      }
      if (operatorId) {
        where.push('pr.operator_user_id = ?');
        params.push(operatorId);
      }
      if (cartonNumber) {
        where.push(
          `EXISTS (SELECT 1 FROM carton_inventory ci WHERE ci.report_id = pr.id AND ci.carton_number LIKE ? COLLATE NOCASE)`
        );
        params.push(`%${cartonNumber}%`);
      }

      const rows = db
        .prepare(
          `SELECT pr.*
           FROM production_reports pr
           WHERE ${where.join(' AND ')}
           ORDER BY pr.production_date DESC, pr.submitted_at DESC, pr.created_at DESC
           LIMIT 300`
        )
        .all(...params) as Record<string, unknown>[];

      const reports = rows.map(hydrateReportDetails);

      const dailyMap = new Map<
        string,
        { date: string; reports: number; cups: number; cartons: number; packedPackets: number; packedCups: number; loosePackets: number; looseCups: number; wastageKg: number }
      >();
      const opMap = new Map<
        string,
        { operatorId: string; operatorCode: string; operatorName: string; reports: number; cups: number; cartons: number; packedPackets: number; packedCups: number; loosePackets: number; looseCups: number; wastageKg: number }
      >();
      const monthMap = new Map<
        string,
        { month: string; reports: number; cups: number; cartons: number; packedPackets: number; packedCups: number; loosePackets: number; looseCups: number; wastageKg: number }
      >();

      for (const r of reports) {
        const wKg = Number(r.wastageTotalKg || 0);
        const d = dailyMap.get(r.productionDate) || {
          date: r.productionDate,
          reports: 0,
          cups: 0,
          cartons: 0,
          packedPackets: 0,
          packedCups: 0,
          loosePackets: 0,
          looseCups: 0,
          wastageKg: 0,
        };
        d.reports += 1;
        d.cups += r.totalCups;
        d.cartons += r.totalCartons;
        d.packedPackets += r.totalPackedPackets;
        d.packedCups += r.totalPackedCups;
        d.loosePackets += r.totalLoosePackets;
        d.looseCups += r.totalLooseCups;
        d.wastageKg = Number((d.wastageKg + wKg).toFixed(3));
        dailyMap.set(r.productionDate, d);

        const o = opMap.get(r.operatorUserId) || {
          operatorId: r.operatorUserId,
          operatorCode: r.operatorCode,
          operatorName: r.operatorName,
          reports: 0,
          cups: 0,
          cartons: 0,
          packedPackets: 0,
          packedCups: 0,
          loosePackets: 0,
          looseCups: 0,
          wastageKg: 0,
        };
        o.reports += 1;
        o.cups += r.totalCups;
        o.cartons += r.totalCartons;
        o.packedPackets += r.totalPackedPackets;
        o.packedCups += r.totalPackedCups;
        o.loosePackets += r.totalLoosePackets;
        o.looseCups += r.totalLooseCups;
        o.wastageKg = Number((o.wastageKg + wKg).toFixed(3));
        opMap.set(r.operatorUserId, o);

        const monthKey = r.productionDate.slice(0, 7);
        const m = monthMap.get(monthKey) || {
          month: monthKey,
          reports: 0,
          cups: 0,
          cartons: 0,
          packedPackets: 0,
          packedCups: 0,
          loosePackets: 0,
          looseCups: 0,
          wastageKg: 0,
        };
        m.reports += 1;
        m.cups += r.totalCups;
        m.cartons += r.totalCartons;
        m.packedPackets += r.totalPackedPackets;
        m.packedCups += r.totalPackedCups;
        m.loosePackets += r.totalLoosePackets;
        m.looseCups += r.totalLooseCups;
        m.wastageKg = Number((m.wastageKg + wKg).toFixed(3));
        monthMap.set(monthKey, m);
      }

      res.json({
        reports,
        dailySummary: Array.from(dailyMap.values()),
        operatorSummary: Array.from(opMap.values()),
        monthlySummary: Array.from(monthMap.values()),
      });
    }
  );

  router.get(
    '/accountant/reports/:id',
    requireDisposableAuth,
    requireDisposableRole('DISPOSABLE_ACCOUNTANT'),
    (req: DisposableRequest, res: Response) => {
      const db = getDisposableDb();
      const row = db
        .prepare(`SELECT * FROM production_reports WHERE id = ?`)
        .get(String(req.params.id)) as Record<string, unknown> | undefined;
      if (!row) {
        res.status(404).json({ error: 'Production report not found.' });
        return;
      }
      res.json({ report: hydrateReportDetails(row) });
    }
  );

  // --- Controlled Correction Requests ---
  router.get(
    '/accountant/corrections',
    requireDisposableAuth,
    requireDisposableRole('DISPOSABLE_ACCOUNTANT'),
    (_req: DisposableRequest, res: Response) => {
      const db = getDisposableDb();
      const rows = db
        .prepare(`SELECT * FROM production_correction_requests ORDER BY created_at DESC LIMIT 100`)
        .all() as Record<string, unknown>[];
      res.json({ corrections: rows.map(mapCorrectionRow) });
    }
  );

  router.post(
    '/accountant/corrections/:id/review',
    requireDisposableAuth,
    requireDisposableRole('DISPOSABLE_ACCOUNTANT'),
    (req: DisposableRequest, res: Response) => {
      const db = getDisposableDb();
      const actor = req.disposableUser!;
      const decision = String(req.body?.decision || '').toUpperCase();
      const reviewNote = String(req.body?.reviewNote || '').trim();
      if (decision !== 'APPROVED' && decision !== 'REJECTED') {
        res.status(400).json({ error: 'Decision must be APPROVED or REJECTED.' });
        return;
      }

      const corrRow = db
        .prepare(`SELECT * FROM production_correction_requests WHERE id = ?`)
        .get(String(req.params.id)) as Record<string, unknown> | undefined;
      if (!corrRow) {
        res.status(404).json({ error: 'Correction request not found.' });
        return;
      }
      const corr = mapCorrectionRow(corrRow);
      if (corr.status !== 'PENDING') {
        res.status(409).json({ error: `Correction request is already ${corr.status}.` });
        return;
      }

      const nowIso = new Date().toISOString();
      db.exec('BEGIN IMMEDIATE');
      try {
        if (decision === 'APPROVED') {
          const repRow = db
            .prepare(`SELECT * FROM production_reports WHERE id = ?`)
            .get(corr.reportId) as Record<string, unknown> | undefined;
          if (!repRow) throw new Error('Original production report not found.');
          const prevValues = {
            totalCups: Number(repRow.total_cups),
            productionRemarks: String(repRow.production_remarks || ''),
            cartonPackingDetails: String(repRow.carton_packing_details || ''),
            loosePackingDetails: String(repRow.loose_packing_details || ''),
            looseRemarks: String(repRow.loose_remarks || ''),
            machineShift: String(repRow.machine_shift || ''),
          };
          const pc = corr.proposedChanges || {};
          const nextValues = {
            totalCups: pc.totalCups !== undefined ? Math.max(0, Math.floor(Number(pc.totalCups))) : prevValues.totalCups,
            productionRemarks: pc.productionRemarks !== undefined ? String(pc.productionRemarks) : prevValues.productionRemarks,
            cartonPackingDetails: pc.cartonPackingDetails !== undefined ? String(pc.cartonPackingDetails) : prevValues.cartonPackingDetails,
            loosePackingDetails: pc.loosePackingDetails !== undefined ? String(pc.loosePackingDetails) : prevValues.loosePackingDetails,
            looseRemarks: pc.looseRemarks !== undefined ? String(pc.looseRemarks) : prevValues.looseRemarks,
            machineShift: pc.machineShift !== undefined ? String(pc.machineShift) : prevValues.machineShift,
          };

          db.prepare(
            `UPDATE production_reports
             SET total_cups = ?, production_remarks = ?, carton_packing_details = ?,
                 loose_packing_details = ?, loose_remarks = ?, machine_shift = ?, updated_at = ?
             WHERE id = ?`
          ).run(
            nextValues.totalCups,
            nextValues.productionRemarks,
            nextValues.cartonPackingDetails,
            nextValues.loosePackingDetails,
            nextValues.looseRemarks,
            nextValues.machineShift,
            nowIso,
            corr.reportId
          );

          writeAuditLog(db, {
            action: 'PRODUCTION_DATA_CORRECTED',
            actorUserId: actor.userId,
            actorName: actor.name,
            actorRole: actor.role,
            entityType: 'PRODUCTION_REPORT',
            entityId: corr.reportId,
            entityRef: corr.reportNumber,
            previousValue: prevValues,
            newValue: nextValues,
            reason: `Approved correction: ${corr.reason}${reviewNote ? ` | Accountant note: ${reviewNote}` : ''}`,
            createdAt: nowIso,
          });
        } else {
          writeAuditLog(db, {
            action: 'CORRECTION_REJECTED',
            actorUserId: actor.userId,
            actorName: actor.name,
            actorRole: actor.role,
            entityType: 'PRODUCTION_REPORT',
            entityId: corr.reportId,
            entityRef: corr.reportNumber,
            reason: reviewNote || 'Correction request rejected by Disposable Accountant',
            createdAt: nowIso,
          });
        }

        db.prepare(
          `UPDATE production_correction_requests
           SET status = ?, reviewed_by_id = ?, reviewed_by_name = ?, review_note = ?, reviewed_at = ?
           WHERE id = ?`
        ).run(decision, actor.id, actor.name, reviewNote, nowIso, corr.id);

        db.exec('COMMIT');
        const updated = mapCorrectionRow(
          db.prepare(`SELECT * FROM production_correction_requests WHERE id = ?`).get(corr.id) as Record<string, unknown>
        );
        res.json({ correctionRequest: updated });
      } catch (err) {
        db.exec('ROLLBACK');
        console.error('Review correction error:', err);
        res.status(500).json({ error: 'Unable to process correction review.' });
      }
    }
  );

  // --- Carton Inventory & Stock Register (Verified & Numbered Cartons ONLY) ---
  router.get(
    '/accountant/cartons',
    requireDisposableAuth,
    requireDisposableRole('DISPOSABLE_ACCOUNTANT'),
    (req: DisposableRequest, res: Response) => {
      const db = getDisposableDb();
      const scope = parseScope(req.query.scope);
      const productionDate = String(req.query.productionDate || '').trim();
      const operatorId = String(req.query.operatorId || '').trim();
      const status = String(req.query.status || '').trim().toUpperCase();
      const bucket = String(req.query.bucket || 'ALL').trim().toUpperCase();
      const cartonNumber = String(req.query.cartonNumber || '').trim();
      const saleDate = String(req.query.saleDate || '').trim();

      const where: string[] = ['1=1'];
      const params: (string | number)[] = [];

      if (scope === 'REAL') where.push('is_demo = 0');
      if (scope === 'DEMO') where.push('is_demo = 1');
      if (productionDate) {
        where.push('production_date = ?');
        params.push(productionDate);
      }
      if (operatorId) {
        where.push('operator_user_id = ?');
        params.push(operatorId);
      }
      if (status && ['IN_STOCK', 'PARTIALLY_SOLD', 'SOLD', 'DAMAGED', 'HOLD'].includes(status)) {
        where.push('status = ?');
        params.push(status);
      }
      if (bucket === 'FULL_AVAILABLE') {
        where.push(`status = 'IN_STOCK' AND available_packets = original_packets`);
      } else if (bucket === 'PARTIAL') {
        where.push(`status = 'PARTIALLY_SOLD'`);
      } else if (bucket === 'SOLD') {
        where.push(`status = 'SOLD'`);
      } else if (bucket === 'DAMAGED_HOLD') {
        where.push(`status IN ('DAMAGED', 'HOLD')`);
      } else if (bucket === 'AVAILABLE_FOR_SALE') {
        where.push(`status IN ('IN_STOCK', 'PARTIALLY_SOLD') AND available_packets > 0`);
      }
      if (cartonNumber) {
        where.push('carton_number LIKE ? COLLATE NOCASE');
        params.push(`%${cartonNumber}%`);
      }
      if (saleDate) {
        where.push(
          `EXISTS (SELECT 1 FROM carton_sales cs WHERE cs.carton_id = carton_inventory.id AND cs.sale_date = ?)`
        );
        params.push(saleDate);
      }

      const rows = db
        .prepare(
          `SELECT * FROM carton_inventory
           WHERE ${where.join(' AND ')}
           ORDER BY carton_number ASC`
        )
        .all(...params) as Record<string, unknown>[];

      const cartons = rows.map(mapCartonRow);
      const summary = {
        totalCount: cartons.length,
        fullAvailableCount: cartons.filter((c) => c.status === 'IN_STOCK').length,
        partialCount: cartons.filter((c) => c.status === 'PARTIALLY_SOLD').length,
        soldCount: cartons.filter((c) => c.status === 'SOLD').length,
        damagedHoldCount: cartons.filter((c) => c.status === 'DAMAGED' || c.status === 'HOLD').length,
        originalPacketsTotal: cartons.reduce((s, c) => s + c.originalPackets, 0),
        originalCupsTotal: cartons.reduce((s, c) => s + c.originalCups, 0),
        soldPacketsTotal: cartons.reduce((s, c) => s + c.soldPackets, 0),
        soldCupsTotal: cartons.reduce((s, c) => s + c.soldCups, 0),
        availablePacketsTotal: cartons.reduce((s, c) => s + c.availablePackets, 0),
        availableCupsTotal: cartons.reduce((s, c) => s + c.availableCups, 0),
      };

      res.json({ cartons, summary });
    }
  );

  router.get(
    '/accountant/cartons/lookup/:cartonNumber',
    requireDisposableAuth,
    requireDisposableRole('DISPOSABLE_ACCOUNTANT'),
    (req: DisposableRequest, res: Response) => {
      const db = getDisposableDb();
      const target = decodeURIComponent(String(req.params.cartonNumber || '')).trim();
      const row = db
        .prepare(`SELECT * FROM carton_inventory WHERE carton_number = ? COLLATE NOCASE`)
        .get(target) as Record<string, unknown> | undefined;
      if (!row) {
        res.status(404).json({ error: `Carton ${target} not found in verified manufacturing inventory.` });
        return;
      }
      const carton = mapCartonRow(row);
      const sales = (
        db
          .prepare(`SELECT * FROM carton_sales WHERE carton_id = ? ORDER BY created_at ASC`)
          .all(carton.id) as Record<string, unknown>[]
      ).map(mapSaleRow);
      const reportRow = db
        .prepare(`SELECT * FROM production_reports WHERE id = ?`)
        .get(carton.reportId) as Record<string, unknown> | undefined;
      const auditHistory = (
        db
          .prepare(`SELECT * FROM disposable_audit_logs WHERE entity_ref = ? COLLATE NOCASE ORDER BY created_at ASC`)
          .all(carton.cartonNumber) as Record<string, unknown>[]
      ).map(mapAuditRow);

      res.json({
        carton,
        productionReport: reportRow ? mapReportRow(reportRow) : null,
        salesHistory: sales,
        auditHistory,
      });
    }
  );

  router.post(
    '/accountant/cartons/:id/status',
    requireDisposableAuth,
    requireDisposableRole('DISPOSABLE_ACCOUNTANT'),
    (req: DisposableRequest, res: Response) => {
      const db = getDisposableDb();
      const actor = req.disposableUser!;
      const nextStatus = String(req.body?.status || '').toUpperCase() as CartonStatus;
      const reason = String(req.body?.reason || '').trim();

      if (!['IN_STOCK', 'DAMAGED', 'HOLD'].includes(nextStatus)) {
        res.status(400).json({ error: 'Allowed manual status transitions: IN_STOCK, DAMAGED, HOLD.' });
        return;
      }
      if (!reason) {
        res.status(400).json({ error: 'Reason is required for status adjustment.' });
        return;
      }

      const row = db
        .prepare(`SELECT * FROM carton_inventory WHERE id = ?`)
        .get(String(req.params.id)) as Record<string, unknown> | undefined;
      if (!row) {
        res.status(404).json({ error: 'Carton not found.' });
        return;
      }
      const prev = mapCartonRow(row);
      if (prev.status === 'SOLD' || prev.availablePackets === 0) {
        res.status(409).json({ error: 'Fully sold cartons cannot change stock status.' });
        return;
      }

      const resolvedStatus: CartonStatus =
        nextStatus === 'IN_STOCK' && prev.soldPackets > 0 ? 'PARTIALLY_SOLD' : nextStatus;
      const nowIso = new Date().toISOString();

      db.prepare(
        `UPDATE carton_inventory SET status = ?, status_remarks = ?, updated_at = ? WHERE id = ?`
      ).run(resolvedStatus, reason, nowIso, prev.id);

      writeAuditLog(db, {
        action: resolvedStatus === 'DAMAGED' ? 'CARTON_MARKED_DAMAGED' : 'STOCK_ADJUSTMENT',
        actorUserId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        entityType: 'CARTON',
        entityId: prev.id,
        entityRef: prev.cartonNumber,
        previousValue: { status: prev.status, statusRemarks: prev.statusRemarks },
        newValue: { status: resolvedStatus, statusRemarks: reason },
        reason,
        createdAt: nowIso,
      });

      const updated = mapCartonRow(
        db.prepare(`SELECT * FROM carton_inventory WHERE id = ?`).get(prev.id) as Record<string, unknown>
      );
      res.json({ carton: updated });
    }
  );

  // --- Carton Sales / Dispatch ---
  router.get(
    '/accountant/sales',
    requireDisposableAuth,
    requireDisposableRole('DISPOSABLE_ACCOUNTANT'),
    (req: DisposableRequest, res: Response) => {
      const db = getDisposableDb();
      const scope = parseScope(req.query.scope);
      const fromDate = String(req.query.fromDate || '').trim();
      const toDate = String(req.query.toDate || '').trim();
      const search = String(req.query.search || '').trim();

      const where: string[] = ['1=1'];
      const params: (string | number)[] = [];
      if (scope === 'REAL') where.push('is_demo = 0');
      if (scope === 'DEMO') where.push('is_demo = 1');
      if (fromDate) {
        where.push('sale_date >= ?');
        params.push(fromDate);
      }
      if (toDate) {
        where.push('sale_date <= ?');
        params.push(toDate);
      }
      if (search) {
        where.push(
          '(carton_number LIKE ? COLLATE NOCASE OR customer_name LIKE ? COLLATE NOCASE OR sale_ref LIKE ? COLLATE NOCASE)'
        );
        params.push(`%${search}%`, `%${search}%`, `%${search}%`);
      }

      const rows = db
        .prepare(`SELECT * FROM carton_sales WHERE ${where.join(' AND ')} ORDER BY sale_date DESC, created_at DESC LIMIT 300`)
        .all(...params) as Record<string, unknown>[];
      res.json({ sales: rows.map(mapSaleRow) });
    }
  );

  router.post(
    '/accountant/sales',
    requireDisposableAuth,
    requireDisposableRole('DISPOSABLE_ACCOUNTANT'),
    (req: DisposableRequest, res: Response) => {
      try {
        const db = getDisposableDb();
        const actor = req.disposableUser!;
        const body = req.body || {};
        const result = recordCartonSaleAtomic(db, actor, {
          cartonId: body.cartonId ? String(body.cartonId) : undefined,
          cartonNumber: body.cartonNumber ? String(body.cartonNumber) : undefined,
          saleDate: body.saleDate ? String(body.saleDate) : undefined,
          saleTime: body.saleTime ? String(body.saleTime) : undefined,
          customerName: String(body.customerName || ''),
          customerMobile: String(body.customerMobile || ''),
          packetsSold: Number(body.packetsSold || 0),
          saleQuantity: body.saleQuantity ? String(body.saleQuantity) : undefined,
          ratePerPacket: body.ratePerPacket !== undefined && body.ratePerPacket !== '' ? Number(body.ratePerPacket) : null,
          saleAmount: body.saleAmount !== undefined && body.saleAmount !== '' ? Number(body.saleAmount) : null,
          paymentStatus: body.paymentStatus || 'PAID',
          remarks: String(body.remarks || ''),
          idempotencyKey: body.idempotencyKey ? String(body.idempotencyKey) : undefined,
          isDemo: body.isDemo !== undefined ? Boolean(body.isDemo) : undefined,
        });
        res.status(201).json(result);
      } catch (err) {
        const e = err as Error & { statusCode?: number };
        res.status(e.statusCode || 400).json({ error: e.message || 'Unable to record carton sale.' });
      }
    }
  );

  // --- Loose Packet Inventory & Sales ---
  router.get(
    '/accountant/loose-packets',
    requireDisposableAuth,
    requireDisposableRole('DISPOSABLE_ACCOUNTANT'),
    (req: DisposableRequest, res: Response) => {
      const db = getDisposableDb();
      const scope = parseScope(req.query.scope);
      const sf = scopeFilterSql(scope);

      const records = (
        db
          .prepare(`SELECT * FROM loose_packet_inventory WHERE 1=1${sf} ORDER BY production_date DESC, created_at DESC`)
          .all() as Record<string, unknown>[]
      ).map(mapLooseRow);

      const sales = (
        db
          .prepare(`SELECT * FROM loose_packet_sales WHERE 1=1${sf} ORDER BY sale_date DESC, created_at DESC LIMIT 200`)
          .all() as Record<string, unknown>[]
      ).map(mapLooseSaleRow);

      res.json({
        records,
        sales,
        summary: {
          totalProduced: records.reduce((s, r) => s + r.totalLoosePackets, 0),
          totalProducedCups: records.reduce((s, r) => s + r.totalLooseCups, 0),
          totalSold: records.reduce((s, r) => s + r.soldLoosePackets, 0),
          totalSoldCups: records.reduce((s, r) => s + r.soldLooseCups, 0),
          totalRemaining: records.reduce((s, r) => s + r.remainingLoosePackets, 0),
          totalRemainingCups: records.reduce((s, r) => s + r.remainingLooseCups, 0),
        },
      });
    }
  );

  router.post(
    '/accountant/loose-packets/:id/sell',
    requireDisposableAuth,
    requireDisposableRole('DISPOSABLE_ACCOUNTANT'),
    (req: DisposableRequest, res: Response) => {
      try {
        const db = getDisposableDb();
        const actor = req.disposableUser!;
        const body = req.body || {};
        const result = recordLoosePacketSaleAtomic(db, actor, String(req.params.id), {
          saleDate: body.saleDate ? String(body.saleDate) : undefined,
          saleTime: body.saleTime ? String(body.saleTime) : undefined,
          customerName: String(body.customerName || ''),
          customerMobile: String(body.customerMobile || ''),
          packetsSold: Number(body.packetsSold || 0),
          ratePerPacket: body.ratePerPacket !== undefined && body.ratePerPacket !== '' ? Number(body.ratePerPacket) : null,
          saleAmount: body.saleAmount !== undefined && body.saleAmount !== '' ? Number(body.saleAmount) : null,
          paymentStatus: body.paymentStatus || 'PAID',
          remarks: String(body.remarks || ''),
        });
        res.status(201).json(result);
      } catch (err) {
        const e = err as Error & { statusCode?: number };
        res.status(e.statusCode || 400).json({ error: e.message || 'Unable to record loose packet sale.' });
      }
    }
  );

  // --- Paper Wastage Register ---
  router.get(
    '/accountant/wastage',
    requireDisposableAuth,
    requireDisposableRole('DISPOSABLE_ACCOUNTANT'),
    (req: DisposableRequest, res: Response) => {
      const db = getDisposableDb();
      const scope = parseScope(req.query.scope);
      const fromDate = String(req.query.fromDate || '').trim();
      const toDate = String(req.query.toDate || '').trim();
      const operatorId = String(req.query.operatorId || '').trim();

      const where: string[] = ['1=1'];
      const params: (string | number)[] = [];
      if (scope === 'REAL') where.push('is_demo = 0');
      if (scope === 'DEMO') where.push('is_demo = 1');
      if (fromDate) {
        where.push('production_date >= ?');
        params.push(fromDate);
      }
      if (toDate) {
        where.push('production_date <= ?');
        params.push(toDate);
      }
      if (operatorId) {
        where.push('operator_user_id = ?');
        params.push(operatorId);
      }

      const entries = (
        db
          .prepare(`SELECT * FROM paper_wastage_entries WHERE ${where.join(' AND ')} ORDER BY production_date DESC, created_at DESC`)
          .all(...params) as Record<string, unknown>[]
      ).map(mapWastageRow);

      const dailyMap = new Map<string, { date: string; entries: number; weightKg: number; pieces: number }>();
      const opMap = new Map<
        string,
        { operatorId: string; operatorCode: string; operatorName: string; entries: number; weightKg: number; pieces: number }
      >();
      const monthMap = new Map<string, { month: string; entries: number; weightKg: number; pieces: number }>();

      for (const e of entries) {
        const d = dailyMap.get(e.productionDate) || { date: e.productionDate, entries: 0, weightKg: 0, pieces: 0 };
        d.entries += 1;
        d.weightKg = Number((d.weightKg + e.weightKg).toFixed(3));
        d.pieces += e.pieceCount;
        dailyMap.set(e.productionDate, d);

        const o = opMap.get(e.operatorUserId) || {
          operatorId: e.operatorUserId,
          operatorCode: e.operatorCode,
          operatorName: e.operatorName,
          entries: 0,
          weightKg: 0,
          pieces: 0,
        };
        o.entries += 1;
        o.weightKg = Number((o.weightKg + e.weightKg).toFixed(3));
        o.pieces += e.pieceCount;
        opMap.set(e.operatorUserId, o);

        const mk = e.productionDate.slice(0, 7);
        const m = monthMap.get(mk) || { month: mk, entries: 0, weightKg: 0, pieces: 0 };
        m.entries += 1;
        m.weightKg = Number((m.weightKg + e.weightKg).toFixed(3));
        m.pieces += e.pieceCount;
        monthMap.set(mk, m);
      }

      res.json({
        entries,
        dailySummary: Array.from(dailyMap.values()),
        operatorSummary: Array.from(opMap.values()),
        monthlySummary: Array.from(monthMap.values()),
        totals: {
          entriesCount: entries.length,
          totalWeightKg: Number(entries.reduce((s, e) => s + e.weightKg, 0).toFixed(3)),
          totalPieces: entries.reduce((s, e) => s + e.pieceCount, 0),
          withPhotosCount: entries.filter((e) => Boolean(e.photoFilename)).length,
        },
      });
    }
  );

  // --- Complete Audit History ---
  router.get(
    '/accountant/audit',
    requireDisposableAuth,
    requireDisposableRole('DISPOSABLE_ACCOUNTANT'),
    (req: DisposableRequest, res: Response) => {
      const db = getDisposableDb();
      const action = String(req.query.action || '').trim();
      const search = String(req.query.search || '').trim();
      const where: string[] = ['1=1'];
      const params: (string | number)[] = [];
      if (action) {
        where.push('action = ?');
        params.push(action);
      }
      if (search) {
        where.push(
          '(entity_ref LIKE ? COLLATE NOCASE OR actor_name LIKE ? COLLATE NOCASE OR reason LIKE ? COLLATE NOCASE OR action LIKE ? COLLATE NOCASE)'
        );
        params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
      }
      const rows = db
        .prepare(`SELECT * FROM disposable_audit_logs WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT 300`)
        .all(...params) as Record<string, unknown>[];
      res.json({ logs: rows.map(mapAuditRow) });
    }
  );

  app.use('/api/disposable', router);
}
