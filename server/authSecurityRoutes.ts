import crypto from 'node:crypto';
import type { Express, Request, Response, NextFunction } from 'express';
import {
  loadState,
  saveState,
  hashPassword,
  revokeAllUserSessions,
  listActiveSessions,
  checkCanonicalAccountLock,
  clearCanonicalLoginLock,
  logAccountLockHistory,
  listAccountLockHistory,
  listLoginSecurityEvents,
  type DbState,
  type StoredUser,
} from './db.ts';
import { isAdminRole } from './rbac.ts';
import type { SecurityPolicy, UserRole } from '../src/types/index.ts';

interface AuthedReq extends Request {
  authUser?: StoredUser;
  authToken?: string;
}

interface AuthSecurityRouteDeps {
  requireAuth: (req: AuthedReq, res: Response, next: NextFunction) => void;
  requireRoles: (...roles: UserRole[]) => (req: AuthedReq, res: Response, next: NextFunction) => void;
  validatePasswordAgainstPolicy: (password: string, policy?: SecurityPolicy) => string | null;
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
      targetRoles: UserRole[];
      relatedId?: string;
    }
  ) => void;
}

function generateSecureTempPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const all = upper + lower + digits;
  const pick = (pool: string) => pool[crypto.randomInt(0, pool.length)];
  const chars = [pick(upper), pick(lower), pick(digits), pick(upper), pick(digits), pick(lower)];
  for (let i = 0; i < 4; i++) chars.push(pick(all));
  return `MI-${chars.join('')}`;
}

function getActorCapabilities(actor: StoredUser): {
  isAdmin: boolean;
  canUnlock: boolean;
  canResetPassword: boolean;
  canSuspend: boolean;
} {
  const admin = isAdminRole(actor.role);
  if (admin) {
    return { isAdmin: true, canUnlock: true, canResetPassword: true, canSuspend: true };
  }
  if (actor.role === 'BILLER') {
    const bp = actor.billerPermissions;
    return {
      isAdmin: false,
      canUnlock: Boolean(bp?.unlockLockedAccounts),
      canResetPassword: Boolean(bp?.resetShopkeeperPasswords),
      canSuspend: false,
    };
  }
  return { isAdmin: false, canUnlock: false, canResetPassword: false, canSuspend: false };
}

function isTargetPermittedForActor(actor: StoredUser, target: StoredUser): boolean {
  if (isAdminRole(actor.role)) return true;
  if (actor.role === 'BILLER') {
    // Billers can only manage Shopkeeper (RETAILER) accounts within their granted permissions — never Admin/Biller/Staff
    return target.role === 'RETAILER';
  }
  return false;
}

export function registerAuthSecurityRoutes(app: Express, deps: AuthSecurityRouteDeps): void {
  const { requireAuth, requireRoles, validatePasswordAgainstPolicy, pushAudit, pushNotif } = deps;

  app.get(
    '/api/security/lock-management/overview',
    requireAuth,
    requireRoles('ADMIN', 'BILLER'),
    (req: AuthedReq, res: Response) => {
      const actor = req.authUser!;
      const caps = getActorCapabilities(actor);
      if (!caps.isAdmin && !caps.canUnlock && !caps.canResetPassword) {
        res.status(403).json({
          error:
            'You do not have Admin permission to view or manage locked accounts. Please request Unlock Locked Accounts or Reset Shopkeeper Passwords permission from Admin.',
        });
        return;
      }

      const state = loadState();
      const permittedUsers = state.users.filter((u) => isTargetPermittedForActor(actor, u));
      const permittedIds = caps.isAdmin ? undefined : permittedUsers.map((u) => u.id);

      const sessions = listActiveSessions(state);
      const sessionCountByUser = new Map<string, number>();
      for (const s of sessions) {
        sessionCountByUser.set(s.userId, (sessionCountByUser.get(s.userId) || 0) + 1);
      }

      const retailerById = new Map(state.retailers.map((r) => [r.id, r]));

      const accountSummaries = permittedUsers.map((u) => {
        const lockInfo = checkCanonicalAccountLock(u, u.username || u.phone || u.id, state);
        const ret = u.retailerId ? retailerById.get(u.retailerId) : undefined;
        const isSuspended = Boolean(
          u.isBlocked ||
            u.isDisabled ||
            u.status === 'INACTIVE' ||
            u.employmentStatus === 'SUSPENDED' ||
            u.employmentStatus === 'RESIGNED' ||
            ret?.fullLoginLocked ||
            ret?.status === 'BLOCKED'
        );
        return {
          userId: u.id,
          name: u.name,
          shopName: ret?.shopName,
          username: u.username || u.employeeId || u.id,
          phone: u.phone,
          email: u.email,
          role: u.role,
          status: u.status,
          employmentStatus: u.employmentStatus,
          isLocked: lockInfo.locked,
          lockedUntil: lockInfo.lockedUntil || u.lockedUntil,
          lockedAt: u.lockedAt,
          remainingSeconds: lockInfo.remainingSeconds,
          failedLoginAttempts: lockInfo.attempts,
          lockReason: u.lockReason || (lockInfo.locked ? '5 consecutive unsuccessful login attempts (24-hour lock)' : undefined),
          isSuspended,
          blockReason: u.blockReason || ret?.fullLockReason,
          blockedBy: u.blockedBy,
          blockedAt: u.blockedAt,
          mustChangePassword: Boolean(u.mustChangePassword),
          lastLoginAt: u.lastLoginAt,
          activeSessions: sessionCountByUser.get(u.id) || 0,
        };
      });

      const lockedOrFlaggedAccounts = accountSummaries
        .filter((a) => a.isLocked || a.isSuspended || a.failedLoginAttempts > 0)
        .sort((a, b) => {
          if (a.isLocked !== b.isLocked) return a.isLocked ? -1 : 1;
          if (a.isSuspended !== b.isSuspended) return a.isSuspended ? -1 : 1;
          return b.failedLoginAttempts - a.failedLoginAttempts;
        });

      const lockHistory = listAccountLockHistory({ limit: 200, userIds: permittedIds });
      const securityEvents = listLoginSecurityEvents({ limit: 200, userIds: permittedIds });

      const since24h = Date.now() - 24 * 60 * 60 * 1000;
      const failed24hCount = securityEvents.filter(
        (e) =>
          Date.parse(e.createdAt) >= since24h &&
          (e.eventType === 'LOGIN_FAILED' ||
            e.eventType === 'LOGIN_LOCKED_5_FAILS' ||
            e.eventType === 'OTP_LOGIN_FAILED' ||
            e.eventType === 'LOGIN_BLOCKED_LOCKED')
      ).length;
      const suspiciousAlerts24h = securityEvents.filter(
        (e) => Date.parse(e.createdAt) >= since24h && (e.eventType === 'SUSPICIOUS_PATTERN' || e.eventType === 'RATE_LIMITED')
      ).length;
      const totalUnlocksLogged = lockHistory.filter(
        (h) => h.action === 'MANUAL_UNLOCK' || h.action === 'RESET_PASSWORD_AND_UNLOCK'
      ).length;

      const lockoutMinutes = Math.max(60, state.securityPolicy?.lockoutMinutes || 1440);
      const maxLoginAttempts = Math.min(5, Math.max(3, state.securityPolicy?.maxLoginAttempts || 5));

      res.json({
        viewerCapabilities: caps,
        policy: {
          maxLoginAttempts,
          lockoutMinutes,
          lockoutHours: Math.round(lockoutMinutes / 60),
        },
        summary: {
          lockedCount: accountSummaries.filter((a) => a.isLocked).length,
          suspendedCount: accountSummaries.filter((a) => a.isSuspended).length,
          failed24hCount,
          suspiciousAlerts24h,
          totalUnlocksLogged,
          activeSessionsCount: caps.isAdmin
            ? sessions.length
            : sessions.filter((s) => permittedUsers.some((u) => u.id === s.userId)).length,
        },
        accounts: lockedOrFlaggedAccounts,
        allManageableAccounts: accountSummaries,
        lockHistory,
        securityEvents,
      });
    }
  );

  app.post(
    '/api/security/accounts/:userId/unlock',
    requireAuth,
    requireRoles('ADMIN', 'BILLER'),
    (req: AuthedReq, res: Response) => {
      const actor = req.authUser!;
      const caps = getActorCapabilities(actor);
      if (!caps.canUnlock) {
        res.status(403).json({ error: 'Access denied: You do not have permission to unlock locked accounts.' });
        return;
      }

      const reason = String(req.body?.reason || '').trim();
      if (reason.length < 3) {
        res.status(400).json({ error: 'An unlock reason (at least 3 characters) is mandatory for audit logging.' });
        return;
      }

      const state = loadState();
      const target = state.users.find((u) => u.id === req.params.userId);
      if (!target) {
        res.status(404).json({ error: 'Target account not found.' });
        return;
      }

      if (!isTargetPermittedForActor(actor, target)) {
        res.status(403).json({
          error: 'Access denied: Billers can only unlock permitted Shopkeeper accounts.',
        });
        return;
      }

      const prevLock = checkCanonicalAccountLock(target, target.username || target.phone || target.id, state);
      const ipAddress = String(req.ip || '127.0.0.1');
      const deviceInfo = String(req.headers['user-agent'] || 'Web Browser').slice(0, 140);

      clearCanonicalLoginLock(target, state);

      const historyEntry = logAccountLockHistory({
        userId: target.id,
        username: target.username || target.employeeId,
        userName: target.name,
        userRole: target.role,
        action: 'MANUAL_UNLOCK',
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        reason,
        ipAddress,
        deviceInfo,
        failedAttemptsAtEvent: prevLock.attempts,
      });

      pushAudit(
        state,
        actor,
        'SECURITY_EVENT',
        `Account Unlocked: ${target.name} (${target.role})`,
        `Unlocked by ${actor.name} (${actor.role}). Reason: ${reason}`,
        { module: 'SECURITY', targetId: target.id }
      );

      if (!caps.isAdmin) {
        pushNotif(state, {
          title: `Account Unlocked by Biller (${actor.name})`,
          message: `${actor.name} unlocked ${target.name} (${target.username || target.phone}). Reason: ${reason}`,
          hindiMessage: `${actor.name} ने ${target.name} का लॉक खाता अनलॉक किया। कारण: ${reason}`,
          type: 'INFO',
          targetRoles: ['ADMIN'],
          relatedId: target.id,
        });
      }

      saveState(state);

      res.json({
        success: true,
        message: `Account ${target.name} has been unlocked and failed login counter has been reset.`,
        historyEntry,
      });
    }
  );

  app.post(
    '/api/security/accounts/:userId/reset-password-unlock',
    requireAuth,
    requireRoles('ADMIN', 'BILLER'),
    (req: AuthedReq, res: Response) => {
      const actor = req.authUser!;
      const caps = getActorCapabilities(actor);
      if (!caps.canResetPassword) {
        res.status(403).json({ error: 'Access denied: You do not have permission to reset passwords.' });
        return;
      }

      const reason = String(req.body?.reason || '').trim();
      if (reason.length < 3) {
        res.status(400).json({ error: 'A recovery reason (at least 3 characters) is mandatory for audit logging.' });
        return;
      }

      const state = loadState();
      const target = state.users.find((u) => u.id === req.params.userId);
      if (!target) {
        res.status(404).json({ error: 'Target account not found.' });
        return;
      }

      if (!isTargetPermittedForActor(actor, target)) {
        res.status(403).json({
          error: 'Access denied: Billers can only reset passwords for permitted Shopkeeper accounts.',
        });
        return;
      }

      const requestedPassword = String(req.body?.newPassword || '').trim();
      const temporaryPassword = requestedPassword || generateSecureTempPassword();
      const policyErr = validatePasswordAgainstPolicy(temporaryPassword, state.securityPolicy);
      if (policyErr) {
        res.status(400).json({ error: policyErr });
        return;
      }

      const prevLock = checkCanonicalAccountLock(target, target.username || target.phone || target.id, state);
      const nowIso = new Date().toISOString();
      const tempPasswordExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      target.passwordHash = hashPassword(temporaryPassword);
      target.mustChangePassword = true;
      target.tempPasswordExpiresAt = tempPasswordExpiresAt;
      target.lastPasswordResetAt = nowIso;

      const revokedSessions = revokeAllUserSessions(target.id);
      clearCanonicalLoginLock(target, state);

      const ipAddress = String(req.ip || '127.0.0.1');
      const deviceInfo = String(req.headers['user-agent'] || 'Web Browser').slice(0, 140);

      const historyEntry = logAccountLockHistory({
        userId: target.id,
        username: target.username || target.employeeId,
        userName: target.name,
        userRole: target.role,
        action: 'RESET_PASSWORD_AND_UNLOCK',
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        reason,
        ipAddress,
        deviceInfo,
        failedAttemptsAtEvent: prevLock.attempts,
      });

      pushAudit(
        state,
        actor,
        'SECURITY_EVENT',
        `Password Reset & Account Unlocked: ${target.name}`,
        `Temporary password issued (force change on next login) and ${revokedSessions} session(s) revoked by ${actor.name}. Reason: ${reason}`,
        { module: 'SECURITY', targetId: target.id }
      );

      if (!caps.isAdmin) {
        pushNotif(state, {
          title: `Shopkeeper Password Reset by Biller (${actor.name})`,
          message: `${actor.name} reset password & unlocked ${target.name}. Reason: ${reason}`,
          hindiMessage: `${actor.name} ने ${target.name} का पासवर्ड रीसेट कर खाता अनलॉक किया। कारण: ${reason}`,
          type: 'WARNING',
          targetRoles: ['ADMIN'],
          relatedId: target.id,
        });
      }

      saveState(state);

      res.json({
        success: true,
        message: `Temporary password generated, account unlocked, and ${revokedSessions} active session(s) revoked.`,
        temporaryPassword,
        tempPasswordExpiresAt,
        revokedSessions,
        historyEntry,
      });
    }
  );

  app.post(
    '/api/security/accounts/:userId/suspend',
    requireAuth,
    requireRoles('ADMIN'),
    (req: AuthedReq, res: Response) => {
      const actor = req.authUser!;
      const reason = String(req.body?.reason || '').trim();
      if (reason.length < 3) {
        res.status(400).json({ error: 'A suspension reason (at least 3 characters) is mandatory.' });
        return;
      }

      const state = loadState();
      const target = state.users.find((u) => u.id === req.params.userId);
      if (!target) {
        res.status(404).json({ error: 'Target account not found.' });
        return;
      }
      if (target.id === actor.id) {
        res.status(400).json({ error: 'You cannot suspend your own Admin account.' });
        return;
      }

      const nowIso = new Date().toISOString();
      target.isBlocked = true;
      target.isDisabled = true;
      target.status = 'INACTIVE';
      target.employmentStatus = 'SUSPENDED';
      target.blockReason = reason;
      target.blockedBy = actor.name;
      target.blockedAt = nowIso;

      if (target.role === 'RETAILER' && target.retailerId) {
        const ret = state.retailers.find((r) => r.id === target.retailerId);
        if (ret) {
          ret.fullLoginLocked = true;
          ret.fullLockReason = reason;
        }
      }

      const revokedSessions = revokeAllUserSessions(target.id);
      const ipAddress = String(req.ip || '127.0.0.1');
      const deviceInfo = String(req.headers['user-agent'] || 'Web Browser').slice(0, 140);

      const historyEntry = logAccountLockHistory({
        userId: target.id,
        username: target.username || target.employeeId,
        userName: target.name,
        userRole: target.role,
        action: 'SUSPENDED',
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        reason,
        ipAddress,
        deviceInfo,
        failedAttemptsAtEvent: target.failedLoginAttempts || 0,
      });

      pushAudit(
        state,
        actor,
        'SECURITY_EVENT',
        `Account Suspended Permanently: ${target.name}`,
        `Suspended by ${actor.name} (${revokedSessions} session(s) revoked). Reason: ${reason}`,
        { module: 'SECURITY', targetId: target.id }
      );

      saveState(state);

      res.json({
        success: true,
        message: `Account ${target.name} has been suspended and ${revokedSessions} active session(s) terminated.`,
        revokedSessions,
        historyEntry,
      });
    }
  );

  app.post(
    '/api/security/accounts/:userId/reactivate',
    requireAuth,
    requireRoles('ADMIN'),
    (req: AuthedReq, res: Response) => {
      const actor = req.authUser!;
      const reason = String(req.body?.reason || '').trim();
      if (reason.length < 3) {
        res.status(400).json({ error: 'A reactivation reason (at least 3 characters) is mandatory.' });
        return;
      }

      const state = loadState();
      const target = state.users.find((u) => u.id === req.params.userId);
      if (!target) {
        res.status(404).json({ error: 'Target account not found.' });
        return;
      }

      target.isBlocked = false;
      target.isDisabled = false;
      target.status = 'ACTIVE';
      target.employmentStatus = 'ACTIVE';
      target.blockReason = undefined;
      target.blockedBy = undefined;
      target.blockedAt = undefined;

      if (target.role === 'RETAILER' && target.retailerId) {
        const ret = state.retailers.find((r) => r.id === target.retailerId);
        if (ret) {
          ret.fullLoginLocked = false;
          ret.fullLockReason = undefined;
          if (ret.status === 'BLOCKED') ret.status = 'APPROVED';
        }
      }

      clearCanonicalLoginLock(target, state);

      const ipAddress = String(req.ip || '127.0.0.1');
      const deviceInfo = String(req.headers['user-agent'] || 'Web Browser').slice(0, 140);

      const historyEntry = logAccountLockHistory({
        userId: target.id,
        username: target.username || target.employeeId,
        userName: target.name,
        userRole: target.role,
        action: 'REACTIVATED',
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        reason,
        ipAddress,
        deviceInfo,
        failedAttemptsAtEvent: 0,
      });

      pushAudit(
        state,
        actor,
        'SECURITY_EVENT',
        `Account Reactivated: ${target.name}`,
        `Reactivated and unlocked by ${actor.name}. Reason: ${reason}`,
        { module: 'SECURITY', targetId: target.id }
      );

      saveState(state);

      res.json({
        success: true,
        message: `Account ${target.name} has been reactivated and unlocked.`,
        historyEntry,
      });
    }
  );
}
