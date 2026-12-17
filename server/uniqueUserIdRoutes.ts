import type { Express, Request, Response, NextFunction } from 'express';
import {
  loadState,
  saveState,
  verifyPassword,
  checkUserIdAvailability,
  changeUniqueUserIdAtomic,
  listUserIdChangeHistory,
  DUPLICATE_USER_ID_MESSAGE,
  type DbState,
  type StoredUser,
} from './db.ts';
import { isAdminRole } from './rbac.ts';
import type { UserRole } from '../src/types/index.ts';

interface AuthedReq extends Request {
  authUser?: StoredUser;
}

interface UniqueUserIdRouteDeps {
  requireAuth: (req: AuthedReq, res: Response, next: NextFunction) => void;
  requireRoles: (...roles: UserRole[]) => (req: AuthedReq, res: Response, next: NextFunction) => void;
  pushAudit: (
    state: DbState,
    actor: { id?: string; name: string; role: UserRole },
    actionType: string,
    title: string,
    details: string,
    extra?: Record<string, unknown>
  ) => void;
  pushNotif: (
    state: DbState,
    n: {
      title: string;
      message: string;
      hindiMessage: string;
      type: 'INFO' | 'SUCCESS' | 'WARNING' | 'ALERT';
      targetRoles?: UserRole[];
      targetRole?: UserRole;
      targetUserId?: string;
      relatedId?: string;
    }
  ) => void;
}

function canActorChangeTargetUserId(actor: StoredUser, target: StoredUser): { allowed: boolean; error?: string } {
  if (isAdminRole(actor.role)) {
    return { allowed: true };
  }
  if (actor.role === 'BILLER') {
    if (!actor.billerPermissions?.changeUserIds) {
      return {
        allowed: false,
        error: 'Access denied: Admin has not granted Change User ID permission to your Biller account.',
      };
    }
    if (isAdminRole(target.role) || target.role === 'BILLER' || target.role !== 'RETAILER') {
      return {
        allowed: false,
        error: 'Access denied: Billers can only change User IDs for permitted Shopkeeper accounts (never Admin, Biller, or Staff accounts).',
      };
    }
    return { allowed: true };
  }
  return {
    allowed: false,
    error: 'Access denied: Only Admin or an explicitly authorized Biller can change a User ID.',
  };
}

export function registerUniqueUserIdRoutes(app: Express, deps: UniqueUserIdRouteDeps): void {
  const { requireAuth, requireRoles, pushAudit, pushNotif } = deps;

  // Live case-insensitive & trimmed availability check
  app.get('/api/user-ids/check', (req: Request, res: Response) => {
    const candidate = String(req.query?.userId || '');
    const excludeUserId = req.query?.excludeUserId ? String(req.query.excludeUserId) : undefined;
    const state = loadState();
    const result = checkUserIdAvailability(candidate, excludeUserId, state);
    res.json({
      available: result.available,
      normalized: result.normalized,
      message: result.available
        ? 'User ID is available.'
        : result.error || DUPLICATE_USER_ID_MESSAGE,
    });
  });

  // Restricted User ID Change Audit History
  app.get(
    '/api/user-ids/history',
    requireAuth,
    requireRoles('ADMIN', 'BILLER'),
    (req: AuthedReq, res: Response) => {
      const actor = req.authUser!;
      const isAdmin = isAdminRole(actor.role);
      if (!isAdmin && !actor.billerPermissions?.changeUserIds) {
        res.status(403).json({ error: 'Access denied: Change User ID audit history requires Admin or authorized Biller access.' });
        return;
      }
      const state = loadState();
      const targetUserId = req.query?.userId ? String(req.query.userId) : undefined;
      const permittedIds = isAdmin
        ? targetUserId
          ? [targetUserId]
          : undefined
        : state.users
            .filter((u) => u.role === 'RETAILER' && (!targetUserId || u.id === targetUserId))
            .map((u) => u.id);

      const history = listUserIdChangeHistory({ limit: 200, userIds: permittedIds });
      res.json({
        history,
        canChangeUserIds: isAdmin || Boolean(actor.billerPermissions?.changeUserIds),
      });
    }
  );

  // Authorized Change User ID Workflow (requires Confirm Password / Re-authentication)
  app.post(
    '/api/user-ids/:userId/change',
    requireAuth,
    requireRoles('ADMIN', 'BILLER'),
    (req: AuthedReq, res: Response) => {
      const actor = req.authUser!;
      const newUserId = String(req.body?.newUserId || '');
      const reason = String(req.body?.reason || '').trim();
      const confirmPassword = String(req.body?.confirmPassword || '');

      if (!confirmPassword) {
        res.status(400).json({ error: 'Please confirm your current password to authorize this User ID change.' });
        return;
      }
      if (!verifyPassword(confirmPassword, actor.passwordHash)) {
        res.status(401).json({ error: 'Re-authentication failed: Your confirmation password is incorrect.' });
        return;
      }
      if (reason.length < 3) {
        res.status(400).json({ error: 'Reason for User ID change (at least 3 characters) is required.' });
        return;
      }

      const state = loadState();
      const target = state.users.find((u) => u.id === req.params.userId);
      if (!target) {
        res.status(404).json({ error: 'Target user account not found.' });
        return;
      }

      const permCheck = canActorChangeTargetUserId(actor, target);
      if (!permCheck.allowed) {
        res.status(403).json({ error: permCheck.error });
        return;
      }

      const verifiedChannel = target.email
        ? `IN_APP + EMAIL (${target.email})`
        : target.phone
        ? `IN_APP + SMS_LOG (${target.phone})`
        : 'IN_APP_PORTAL';
      const notifStatus = target.email && state.securityPolicy?.smtpConfigured ? 'NOTIFIED_IN_APP_AND_EMAIL' : 'NOTIFIED_IN_APP';

      const result = changeUniqueUserIdAtomic({
        targetUser: target,
        newRawUserId: newUserId,
        actor: { id: actor.id, name: actor.name, role: actor.role },
        reason,
        notificationChannel: verifiedChannel,
        notificationStatus: notifStatus,
        state,
      });

      if (!result.ok) {
        const statusCode = result.error === DUPLICATE_USER_ID_MESSAGE ? 409 : 400;
        res.status(statusCode).json({ error: result.error });
        return;
      }

      // Notify the target user about the User ID change via their verified account channel
      pushNotif(state, {
        title: 'Your Monika Industries User ID Has Been Updated',
        message: `Your login User ID was updated from "${result.oldUserId}" to "${result.newUserId}" by ${actor.name} (${actor.role}). Please use "${result.newUserId}" for future sign-ins. Reason: ${reason}`,
        hindiMessage: `आपका लॉगिन User ID "${result.oldUserId}" से बदलकर "${result.newUserId}" कर दिया गया है (${actor.name})। अब लॉगिन के लिए नया User ID उपयोग करें। कारण: ${reason}`,
        type: 'WARNING',
        targetRole: target.role,
        targetUserId: target.id,
        relatedId: target.id,
      });

      if (!isAdminRole(actor.role)) {
        pushNotif(state, {
          title: `User ID Changed by Biller (${actor.name})`,
          message: `${actor.name} changed User ID for ${target.name} (${target.role}): ${result.oldUserId} → ${result.newUserId}. Reason: ${reason}`,
          hindiMessage: `${actor.name} ने ${target.name} का User ID बदला: ${result.oldUserId} → ${result.newUserId}। कारण: ${reason}`,
          type: 'INFO',
          targetRoles: ['ADMIN'],
          relatedId: target.id,
        });
      }

      pushAudit(
        state,
        actor,
        'SECURITY_EVENT',
        `User ID Changed: ${target.name} (${target.role})`,
        `${result.oldUserId} → ${result.newUserId} (Internal ID ${target.id} preserved, sessions revoked). Reason: ${reason}`,
        {
          module: 'USERS',
          relatedId: target.id,
          oldValue: result.oldUserId,
          newValue: result.newUserId,
          reason,
        }
      );
      saveState(state);

      res.json({
        success: true,
        message: `User ID successfully updated from "${result.oldUserId}" to "${result.newUserId}". Old User ID is now deactivated for login.`,
        oldUserId: result.oldUserId,
        newUserId: result.newUserId,
        accountId: target.id,
        historyRecord: result.historyRecord,
      });
    }
  );
}
