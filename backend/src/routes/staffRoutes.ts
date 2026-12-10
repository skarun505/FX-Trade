import express, { Express } from 'express';
import { MarketEngine } from '../market/MarketEngine.js';
import { SettlementEngine } from '../engine/SettlementEngine.js';
import { AdminManager } from '../admin/AdminManager.js';
import { emailService } from '../services/EmailService.js';
import { securityFirewall } from '../security/SecurityFirewall.js';
import { SupabaseDb } from '../db/supabase.js';
import { broadcast, clients, sendToClient, sendToUser, sendToStaff } from '../ws/wsHub.js';
import {
  activeStaffSessions,
  traderAccountSessions,
  pendingRegisterOtps,
} from '../services/sessionStore.js';

export function registerStaffRoutes(
  app: Express,
  deps: {
    marketEngine: MarketEngine;
    settlementEngine: SettlementEngine;
    adminManager: AdminManager;
  }
) {
  const { marketEngine, settlementEngine, adminManager } = deps;
  // ================= ADMIN DASHBOARD ENDPOINTS =================
  app.use('/api/admin', securityFirewall.requireAdmin(activeStaffSessions, adminManager));
  app.use('/api/manager', securityFirewall.requireManagerOrAdmin(activeStaffSessions, adminManager));
  const requireTrader = securityFirewall.requireTraderOrStaff(traderAccountSessions, activeStaffSessions);
  app.get('/api/admin/overview', (req, res) => {
    res.json(adminManager.getOverview());
  });
  
  app.get('/api/admin/email/status', async (req, res) => {
    const to = (req.query.to as string) || 'fxtrade.supportteam@gmail.com';
    const testRes = await emailService.sendMail({
      to,
      subject: 'FX Trade: Email Dispatch Health Check',
      html: '<div style="font-family: sans-serif; padding: 20px; background: #0c0f17; color: #fff; border-radius: 8px;"><h2 style="color: #00c679;">FX TRADE</h2><p>Your transactional email infrastructure is verified and operational!</p></div>'
    });
    res.json({
      success: testRes.success,
      error: testRes.error || null,
      testedRecipient: to,
    });
  });
  
  app.get('/api/admin/users', (req, res) => {
    res.json(adminManager.getUsers());
  });
  
  app.delete('/api/admin/users/:userId', async (req, res) => {
    const userId = req.params.userId;
    const targetUser = adminManager.getUser(userId);
    const userEmail = targetUser?.email?.toLowerCase();
  
    const result = await adminManager.deleteUser(userId);
    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }
  
    // Clear trade history from settlement engine
    try {
      settlementEngine.clearUserHistory(userId);
    } catch {}
  
    // 1. Purge active trader sessions
    if (traderAccountSessions.has(userId)) {
      traderAccountSessions.delete(userId);
    }
  
    // 2. Clear any pending registration OTP for this email so it can be re-registered immediately
    if (userEmail && pendingRegisterOtps.has(userEmail)) {
      pendingRegisterOtps.delete(userEmail);
    }
  
    // 3. Force logout active WebSockets for this deleted account
    for (const [clientWs, sess] of clients.entries()) {
      if (sess.userId === userId) {
        try {
          sendToClient(clientWs, {
            type: 'FORCE_LOGOUT',
            targetRole: 'TRADER',
            targetUserId: userId,
            reason: 'This trading account has been deleted by Super Admin.',
          });
          clientWs.close(4003, 'ACCOUNT_DELETED');
        } catch {}
      }
    }
  
    // 4. Broadcast deletion to all staff dashboards
    broadcast({
      type: 'USER_DELETED',
      userId,
    });
  
    console.log(`[ADMIN] Trader account ${userId} (${userEmail || 'no-email'}) completely purged from memory, DB, and sessions.`);
    res.json(result);
  });
  
  app.delete('/api/manager/users/:userId', (req, res) => {
    return res.status(403).json({
      error: 'Access Denied: Managers do not have permission to delete trader accounts. Only Super Admin has user deletion privileges.'
    });
  });
  
  // Admin Password Reset Endpoint
  app.post('/api/admin/users/:userId/reset-password', (req, res) => {
    const { newPassword, actorName } = req.body;
    const result = adminManager.resetUserPassword(req.params.userId, newPassword, {
      id: 'admin_root',
      name: actorName || 'Super Admin',
      role: 'ADMIN',
    });
    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }
  
    const user = adminManager.getUser(req.params.userId);
    if (user && user.email) {
      emailService.sendMail({
        to: user.email,
        subject: 'FX Trade: Security Notice - Your Password Has Been Updated',
        html: `
          <div style="background-color: #0c0f17; color: #ffffff; font-family: sans-serif; padding: 30px; max-width: 500px; margin: 0 auto; border-radius: 12px; border: 1px solid #1f2738;">
            <h2 style="color: #00c679; margin: 0;">FX TRADE</h2>
            <p style="color: #64748b; font-size: 11px; text-transform: uppercase;">Security Alert Desk</p>
            <div style="background: #141926; padding: 20px; border-radius: 8px; margin-top: 15px;">
              <p style="color: #cbd5e1; font-size: 14px;">Hello <strong>${user.name}</strong>,</p>
              <p style="color: #94a3b8; font-size: 13px;">Your trader account password has been updated by operations desk.</p>
              <div style="background: #090c13; padding: 12px; border-radius: 6px; margin: 15px 0; font-family: monospace; font-size: 16px; color: #f59e0b; font-weight: bold;">
                New Password: ${newPassword}
              </div>
              <p style="color: #64748b; font-size: 11px;">If you did not authorize this change, contact FX Trade Customer Care immediately.</p>
            </div>
          </div>
        `,
      }).catch(err => console.error('[EMAIL] Failed to send password reset email:', err));
    }
  
    res.json({ success: true, message: 'Password reset successfully' });
  });
  
  // Manager Password Reset Endpoint
  app.post('/api/manager/users/:userId/reset-password', (req, res) => {
    const { newPassword, actorName, actorId } = req.body;
    const result = adminManager.resetUserPassword(req.params.userId, newPassword, {
      id: actorId || 'mgr_01',
      name: actorName || 'Operations Manager',
      role: 'MANAGER',
    });
    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }
  
    const user = adminManager.getUser(req.params.userId);
    if (user && user.email) {
      emailService.sendMail({
        to: user.email,
        subject: 'FX Trade: Security Notice - Your Password Has Been Updated',
        html: `
          <div style="background-color: #0c0f17; color: #ffffff; font-family: sans-serif; padding: 30px; max-width: 500px; margin: 0 auto; border-radius: 12px; border: 1px solid #1f2738;">
            <h2 style="color: #00c679; margin: 0;">FX TRADE</h2>
            <p style="color: #64748b; font-size: 11px; text-transform: uppercase;">Security Alert Desk</p>
            <div style="background: #141926; padding: 20px; border-radius: 8px; margin-top: 15px;">
              <p style="color: #cbd5e1; font-size: 14px;">Hello <strong>${user.name}</strong>,</p>
              <p style="color: #94a3b8; font-size: 13px;">Your trader account password has been updated by operations desk.</p>
              <div style="background: #090c13; padding: 12px; border-radius: 6px; margin: 15px 0; font-family: monospace; font-size: 16px; color: #f59e0b; font-weight: bold;">
                New Password: ${newPassword}
              </div>
              <p style="color: #64748b; font-size: 11px;">If you did not authorize this change, contact FX Trade Customer Care immediately.</p>
            </div>
          </div>
        `,
      }).catch(err => console.error('[EMAIL] Failed to send password reset email:', err));
    }
  
    res.json({ success: true, message: 'Password reset successfully' });
  });
  
  app.post('/api/admin/users/create', (req, res) => {
    const result = adminManager.createUser(req.body);
    if (!result.success || !result.user) {
      return res.status(400).json({ error: result.error });
    }
  
    // Send Welcome Email with Client Login ID and Password
    emailService.sendAccountCredentialsEmail({
      toEmail: result.user.email,
      clientName: result.user.name,
      loginId: result.user.id,
      password: req.body.password || result.user.password || 'Trader@2026',
      currency: result.user.currency,
      demoBalance: result.user.demoBalance,
      realBalance: result.user.realBalance,
      vipLevel: result.user.vipLevel,
      isKycVerified: result.user.isKycVerified,
    }).catch((err) => console.error('[EMAIL] Failed to send credentials email on admin create:', err));
  
    res.json(result);
  });
  
  app.post('/api/admin/users/:userId/adjust-balance', (req, res) => {
    const { userId } = req.params;
    const { accountType, action, amount, reason, currency, inputCurrency } = req.body;
  
    const user = adminManager.getUser(userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
  
    const USD_INR_RATE = 95.0;
  
    // Strict 2-currency support: INR (default) or USD
    const targetCurrency: 'INR' | 'USD' = currency === 'USD' ? 'USD' : 'INR';
    const fromCurrency: 'INR' | 'USD' = user.currency === 'USD' ? 'USD' : 'INR';
  
    // 1. If currency is changing between USD and INR, convert existing balances
    if (targetCurrency !== fromCurrency) {
      if (targetCurrency === 'INR' && fromCurrency === 'USD') {
        user.realBalance = Number((user.realBalance * USD_INR_RATE).toFixed(2));
        user.demoBalance = Number((user.demoBalance * USD_INR_RATE).toFixed(2));
      } else if (targetCurrency === 'USD' && fromCurrency === 'INR') {
        user.realBalance = Number((user.realBalance / USD_INR_RATE).toFixed(2));
        user.demoBalance = Number((user.demoBalance / USD_INR_RATE).toFixed(2));
      }
      user.currency = targetCurrency;
      adminManager.updateUser(userId, {
        currency: targetCurrency,
        realBalance: user.realBalance,
        demoBalance: user.demoBalance,
      });
    }
  
    // 2. Cross-currency auto-calculation:
    // Admin can input in either INR or USD (default: INR)
    const enteredAmount = Math.abs(Number(amount) || 0);
    const effectiveInputCurrency: 'INR' | 'USD' = inputCurrency === 'USD' ? 'USD' : 'INR';
  
    let adjustedAmount = enteredAmount;
    if (effectiveInputCurrency === 'USD' && targetCurrency === 'INR') {
      adjustedAmount = Number((enteredAmount * USD_INR_RATE).toFixed(2));
    } else if (effectiveInputCurrency === 'INR' && targetCurrency === 'USD') {
      adjustedAmount = Number((enteredAmount / USD_INR_RATE).toFixed(2));
    }
  
    let result;
    if (adjustedAmount > 0) {
      const auditReason = reason
        ? `${reason} [Input: ${effectiveInputCurrency} ${enteredAmount.toLocaleString()} -> Applied: ${targetCurrency} ${adjustedAmount.toLocaleString()}]`
        : `Admin Adjustment (${effectiveInputCurrency} ${enteredAmount.toLocaleString()} -> ${targetCurrency} ${adjustedAmount.toLocaleString()})`;
  
      result = adminManager.adjustUserBalance({
        userId,
        accountType: accountType || 'REAL',
        action: action || 'ADD',
        amount: adjustedAmount,
        reason: auditReason,
      });
    } else {
      const updated = adminManager.getUser(userId);
      result = { success: true, user: updated ? { ...updated } : undefined };
    }
  
    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }
  
    // Notify client over WebSocket of updated balance & currency
    if (result.user) {
      sendToUser(result.user.id, {
        type: 'BALANCE_UPDATE',
        userId: result.user.id,
        demoBalance: result.user.demoBalance,
        realBalance: result.user.realBalance,
        activeAccountType: result.user.activeAccountType,
        currency: result.user.currency,
      });
    }
  
    res.json({
      ...result,
      conversion: {
        inputCurrency: effectiveInputCurrency,
        inputAmount: enteredAmount,
        targetCurrency,
        appliedAmount: adjustedAmount,
        rate: USD_INR_RATE,
      },
    });
  });
  
  app.post('/api/admin/users/:userId/update', (req, res) => {
    const { userId } = req.params;
    const result = adminManager.updateUser(userId, req.body);
    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }
  
    const u = result.user!;
    sendToUser(u.id, {
      type: 'BALANCE_UPDATE',
      userId: u.id,
      demoBalance: u.demoBalance,
      realBalance: u.realBalance,
      activeAccountType: u.activeAccountType,
      currency: u.currency,
      isKycVerified: u.isKycVerified,
      kycStatus: u.kycStatus,
    });
  
    res.json(result);
  });
  
  // ================= EASIEST DIRECT BALANCE EDIT (NO MENTAL MATH) =================
  app.post('/api/admin/users/:userId/set-balances', (req, res) => {
    const { userId } = req.params;
    const { realBalance, demoBalance, currency, activeAccountType, actorName } = req.body;
    const user = adminManager.getUser(userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
  
    const prevReal = user.realBalance;
    const prevDemo = user.demoBalance;
  
    if (realBalance !== undefined && !isNaN(Number(realBalance))) {
      user.realBalance = Math.max(0, Number(Number(realBalance).toFixed(2)));
    }
    if (demoBalance !== undefined && !isNaN(Number(demoBalance))) {
      user.demoBalance = Math.max(0, Number(Number(demoBalance).toFixed(2)));
    }
    if (currency !== undefined) {
      user.currency = currency === 'USD' ? 'USD' : 'INR';
    }
    if (activeAccountType !== undefined) {
      user.activeAccountType = activeAccountType === 'REAL' ? 'REAL' : 'DEMO';
    }
    if (req.body.totalDepositedUSD !== undefined && !isNaN(Number(req.body.totalDepositedUSD))) {
      user.totalDepositedUSD = Math.max(0, Number(Number(req.body.totalDepositedUSD).toFixed(2)));
    }
  
    adminManager.updateUser(userId, {
      realBalance: user.realBalance,
      demoBalance: user.demoBalance,
      currency: user.currency,
      activeAccountType: user.activeAccountType,
      totalDepositedUSD: user.totalDepositedUSD,
    });
  
    adminManager.addAuditLog(
      'admin_sys',
      actorName || 'Desk Administrator',
      'MANAGER',
      'DIRECT_BALANCE_UPDATE',
      user.id,
      user.name,
      `Directly set funds: Real ${user.currency} ${prevReal} -> ${user.realBalance}, Demo ${user.currency} ${prevDemo} -> ${user.demoBalance}`
    );
  
    sendToUser(user.id, {
      type: 'BALANCE_UPDATE',
      userId: user.id,
      demoBalance: user.demoBalance,
      realBalance: user.realBalance,
      activeAccountType: user.activeAccountType,
      currency: user.currency,
    });
  
    res.json({ success: true, user: { ...user } });
  });
  
  app.post('/api/manager/users/:userId/set-balances', (req, res) => {
    const { userId } = req.params;
    const { realBalance, demoBalance, currency, activeAccountType, actorName } = req.body;
    const user = adminManager.getUser(userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
  
    const prevReal = user.realBalance;
    const prevDemo = user.demoBalance;
  
    if (realBalance !== undefined && !isNaN(Number(realBalance))) {
      user.realBalance = Math.max(0, Number(Number(realBalance).toFixed(2)));
    }
    if (demoBalance !== undefined && !isNaN(Number(demoBalance))) {
      user.demoBalance = Math.max(0, Number(Number(demoBalance).toFixed(2)));
    }
    if (currency !== undefined) {
      user.currency = currency === 'USD' ? 'USD' : 'INR';
    }
    if (activeAccountType !== undefined) {
      user.activeAccountType = activeAccountType === 'REAL' ? 'REAL' : 'DEMO';
    }
    if (req.body.totalDepositedUSD !== undefined && !isNaN(Number(req.body.totalDepositedUSD))) {
      user.totalDepositedUSD = Math.max(0, Number(Number(req.body.totalDepositedUSD).toFixed(2)));
    }
  
    adminManager.updateUser(userId, {
      realBalance: user.realBalance,
      demoBalance: user.demoBalance,
      currency: user.currency,
      activeAccountType: user.activeAccountType,
      totalDepositedUSD: user.totalDepositedUSD,
    });
  
    adminManager.addAuditLog(
      'manager_desk',
      actorName || 'Operations Manager',
      'MANAGER',
      'DIRECT_BALANCE_UPDATE',
      user.id,
      user.name,
      `Manager directly set funds: Real ${user.currency} ${prevReal} -> ${user.realBalance}, Demo ${user.currency} ${prevDemo} -> ${user.demoBalance}`
    );
  
    sendToUser(user.id, {
      type: 'BALANCE_UPDATE',
      userId: user.id,
      demoBalance: user.demoBalance,
      realBalance: user.realBalance,
      activeAccountType: user.activeAccountType,
      currency: user.currency,
    });
  
    res.json({ success: true, user: { ...user } });
  });
  
  // Explicit security rule: Manager can NEVER delete transactions
  app.delete('/api/manager/transactions/:id', (_req, res) => {
    return res.status(403).json({ error: 'Access Denied: Managers cannot delete deposit or withdrawal records.' });
  });
  
  app.get('/api/admin/transactions', (req, res) => {
    res.json(adminManager.getTransactions());
  });
  
  app.get('/api/admin/users/:userId/transactions', (req, res) => {
    const { userId } = req.params;
    const user = adminManager.getUser(userId);
    if (!user) {
      return res.status(404).json({ error: 'Trader not found' });
    }
    const txns = adminManager.getTransactionsForUser(userId);
    res.json({ success: true, user, transactions: txns });
  });
  
  app.get('/api/manager/users/:userId/transactions', (req, res) => {
    const { userId } = req.params;
    const user = adminManager.getUser(userId);
    if (!user) {
      return res.status(404).json({ error: 'Trader not found' });
    }
    const txns = adminManager.getTransactionsForUser(userId);
    res.json({ success: true, user, transactions: txns });
  });
  
  app.post('/api/admin/transactions/:id/approve', (req, res) => {
    const idemKey = (req.headers['x-idempotency-key'] as string) || `tx_approve_${req.params.id}`;
    if (!securityFirewall.claimIdempotencyKey(idemKey, 15000)) {
      return res.status(409).json({ error: 'Transaction approval is already being processed.' });
    }
    const result = adminManager.approveTransaction(req.params.id);
    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }
  
    const tx = result.transaction!;
    const user = adminManager.getUser(tx.userId);
    if (user) {
      sendToUser(user.id, {
        type: 'BALANCE_UPDATE',
        userId: user.id,
        demoBalance: user.demoBalance,
        realBalance: user.realBalance,
        activeAccountType: user.activeAccountType,
        currency: user.currency,
      });
  
      const isDeposit = tx.type === 'DEPOSIT';
      const message = isDeposit
        ? `Deposit of ${tx.currency} ${tx.amount.toLocaleString()} has been approved and credited to your live account!`
        : `Withdrawal of ${tx.currency} ${tx.amount.toLocaleString()} has been approved and processed!`;
  
      sendToUser(user.id, {
        type: 'TRANSACTION_SUCCESS',
        userId: user.id,
        message,
        demoBalance: user.demoBalance,
        realBalance: user.realBalance,
      });
      sendToUser(user.id, {
        type: 'USER_NOTIFICATION',
        userId: user.id,
        title: isDeposit ? 'Deposit Approved' : 'Withdrawal Approved',
        message,
        category: isDeposit ? 'DEPOSIT' : 'WITHDRAWAL',
        timestamp: Date.now(),
      });
  
      // Automated Security Notification: Dispatch emails
      if (tx.type === 'WITHDRAWAL' && user.email) {
        emailService.sendWithdrawalApprovedEmail(
          user.email,
          user.name,
          tx.amount,
          tx.currency,
          tx.id,
          tx.method
        ).catch(e => console.error('[EMAIL] Failed to dispatch withdrawal approved email:', e));
      } else if (tx.type === 'DEPOSIT' && user.email) {
        emailService.sendDepositApprovedEmail(
          user.email,
          user.name,
          tx.amount,
          tx.currency,
          tx.id,
          user.realBalance
        ).catch(e => console.error('[EMAIL] Failed to dispatch deposit approved email:', e));
      }
    }
  
    res.json(result);
  });
  
  app.post('/api/admin/transactions/:id/reject', (req, res) => {
    const { reason } = req.body;
    const result = adminManager.rejectTransaction(req.params.id, reason);
    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }
  
    const user = adminManager.getUser(result.transaction!.userId);
    if (user) {
      sendToUser(user.id, {
        type: 'BALANCE_UPDATE',
        userId: user.id,
        demoBalance: user.demoBalance,
        realBalance: user.realBalance,
        activeAccountType: user.activeAccountType,
        currency: user.currency,
      });
      sendToUser(user.id, {
        type: 'USER_NOTIFICATION',
        userId: user.id,
        title: `${result.transaction!.type === 'DEPOSIT' ? 'Deposit' : 'Withdrawal'} Rejected`,
        message: reason ? `Reason: ${reason}` : 'Your transaction request was declined. Check your email or contact Support.',
        category: result.transaction!.type === 'DEPOSIT' ? 'DEPOSIT' : 'WITHDRAWAL',
        timestamp: Date.now(),
      });
  
      if (user.email) {
        emailService.sendTransactionRejectedEmail(
          user.email,
          user.name,
          result.transaction!.amount,
          result.transaction!.currency,
          result.transaction!.id,
          result.transaction!.type,
          reason
        ).catch(e => console.error('[EMAIL] Failed to dispatch transaction rejected email:', e));
      }
    }
  
    res.json(result);
  });
  
  // Admin-Only: Delete deposit / transaction record and recalculate Total Deposits
  app.delete('/api/admin/transactions/:id', (req, res) => {
    const deductBalance = req.query.deductBalance === 'true';
    const result = adminManager.deleteTransaction(req.params.id, deductBalance, {
      id: 'admin_master',
      name: 'Super Admin',
      role: 'ADMIN',
    });
  
    if (!result.success) {
      return res.status(404).json({ error: result.error });
    }
  
    const tx = result.deletedTx!;
    const user = adminManager.getUser(tx.userId);
    if (user) {
      sendToUser(user.id, {
        type: 'BALANCE_UPDATE',
        userId: user.id,
        demoBalance: user.demoBalance,
        realBalance: user.realBalance,
        activeAccountType: user.activeAccountType,
        currency: user.currency,
      });
    }
  
    broadcast({
      type: 'TRANSACTION_DELETED',
      txId: tx.id,
      userId: tx.userId,
    });
  
    res.json({ success: true, message: `Transaction ${tx.id} deleted successfully.`, transaction: tx });
  });
  
  // Admin-Only: Delete / clear all deposit records for a specific trader
  app.delete('/api/admin/users/:userId/deposits', (req, res) => {
    const deductBalance = req.query.deductBalance === 'true';
    const result = adminManager.deleteUserDeposits(req.params.userId, deductBalance, {
      id: 'admin_master',
      name: 'Super Admin',
      role: 'ADMIN',
    });
  
    if (!result.success) {
      return res.status(404).json({ error: result.error });
    }
  
    const user = adminManager.getUser(req.params.userId);
    if (user) {
      sendToUser(user.id, {
        type: 'BALANCE_UPDATE',
        userId: user.id,
        demoBalance: user.demoBalance,
        realBalance: user.realBalance,
        activeAccountType: user.activeAccountType,
        currency: user.currency,
      });
    }
  
    res.json({ success: true, message: `All deposits cleared for user ${req.params.userId}`, deletedCount: result.deletedCount });
  });
  app.get('/api/admin/security/audit-logs', (_req: express.Request, res: express.Response) => {
    res.json(securityFirewall.getRecentSecurityLogs());
  });
  
  // Public & Client Coupon Validation
  app.get('/api/coupons', (_req: express.Request, res: express.Response) => {
    res.json(adminManager.getCoupons().filter((c) => c.isActive));
  });
  
  app.post('/api/coupons/validate', (req: express.Request, res: express.Response) => {
    const { code, depositAmount, currency } = req.body;
    const result = adminManager.validateCoupon(
      String(code || ''),
      Number(depositAmount) || 0,
      (currency === 'USD' ? 'USD' : 'INR')
    );
    res.json(result);
  });
  
  app.get('/api/admin/coupons', (req, res) => {
    res.json(adminManager.getCoupons());
  });
  
  app.post('/api/admin/coupons', (req, res) => {
    const result = adminManager.createCoupon(req.body);
    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }
    res.json(result);
  });
  
  app.post('/api/admin/coupons/:id/toggle', (req, res) => {
    const result = adminManager.toggleCoupon(req.params.id);
    res.json(result);
  });
  
  app.delete('/api/admin/coupons/:id', (req, res) => {
    const success = adminManager.deleteCoupon(req.params.id);
    res.json({ success });
  });
  
  // Admin Bank & UPI Payment Receiving Settings
  app.post('/api/admin/payment/settings', (req: express.Request, res: express.Response) => {
    const { actorName, actorId, ...settings } = req.body;
    const updated = adminManager.updatePaymentSettings(settings, {
      id: actorId || 'admin_01',
      name: actorName || 'Administrator',
      role: 'ADMIN',
    });
    broadcast({ type: 'PAYMENT_SETTINGS_UPDATE', settings: updated });
    res.json({ success: true, settings: updated });
  });
  
  // ================= RISK & WIN-RATE ENGINE ENDPOINTS (QUOTEX 20% WIN RATE) =================
  app.get('/api/admin/risk/settings', (_req: express.Request, res: express.Response) => {
    res.json({ success: true, settings: adminManager.getRiskSettings() });
  });
  
  app.post('/api/admin/risk/settings', (req: express.Request, res: express.Response) => {
    const { actorName, ...settings } = req.body;
    const updated = adminManager.updateRiskSettings(settings, actorName || 'Administrator');
    res.json({ success: true, settings: updated });
  });
  
  app.get('/api/manager/risk/settings', (_req: express.Request, res: express.Response) => {
    res.json({ success: true, settings: adminManager.getRiskSettings() });
  });
  
  app.post('/api/manager/risk/settings', (req: express.Request, res: express.Response) => {
    const { actorName, ...settings } = req.body;
    const updated = adminManager.updateRiskSettings(settings, actorName || 'Operations Manager');
    res.json({ success: true, settings: updated });
  });
  
  // ================= INDIVIDUAL RISK ENGINE ENDPOINTS =================
  app.get('/api/manager/users/:userId/risk', (req: express.Request, res: express.Response) => {
    const userId = String(req.params.userId);
    const user = adminManager.getUser(userId);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({
      success: true,
      customRiskSettings: user.customRiskSettings || {
        enabled: false,
        targetWinRate: 20,
        mode: 'QUOTEX_OTC',
        microPipSniping: true,
      },
      globalRiskSettings: adminManager.getRiskSettings(),
    });
  });
  
  app.post('/api/manager/users/:userId/risk', (req: express.Request, res: express.Response) => {
    const userId = String(req.params.userId);
    const { enabled, targetWinRate, mode, microPipSniping, actorName } = req.body;
    const result = adminManager.updateUserCustomRisk(
      userId,
      { enabled, targetWinRate, mode, microPipSniping },
      actorName || 'Operations Manager'
    );
    if (!result.success) return res.status(400).json({ error: result.error });
    res.json(result);
  });
  
  app.get('/api/admin/users/:userId/risk', (req: express.Request, res: express.Response) => {
    const userId = String(req.params.userId);
    const user = adminManager.getUser(userId);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({
      success: true,
      customRiskSettings: user.customRiskSettings || {
        enabled: false,
        targetWinRate: 20,
        mode: 'QUOTEX_OTC',
        microPipSniping: true,
      },
      globalRiskSettings: adminManager.getRiskSettings(),
    });
  });
  
  app.post('/api/admin/users/:userId/risk', (req: express.Request, res: express.Response) => {
    const userId = String(req.params.userId);
    const { enabled, targetWinRate, mode, microPipSniping, actorName } = req.body;
    const result = adminManager.updateUserCustomRisk(
      userId,
      { enabled, targetWinRate, mode, microPipSniping },
      actorName || 'Administrator'
    );
    if (!result.success) return res.status(400).json({ error: result.error });
    res.json(result);
  });
  
  // ================= KYC ENDPOINTS (AADHAAR BASED) =================
  app.post('/api/user/kyc/submit', express.json({ limit: '10mb' }), requireTrader, (req: express.Request, res: express.Response) => {
    const { userId, fullName, aadhaarNumber, dob, gender, frontImage, backImage } = req.body;
    if (!userId || !fullName || !aadhaarNumber) {
      return res.status(400).json({ error: 'User ID, Full Legal Name, and 12-digit Aadhaar Number are required.' });
    }
    if (!frontImage || !backImage) {
      return res.status(400).json({ error: 'Both Front and Back photos of Aadhaar Card are strictly mandatory.' });
    }
    const frontCheck = securityFirewall.validateBase64Image(frontImage);
    const backCheck = securityFirewall.validateBase64Image(backImage);
    if (!frontCheck.valid || !backCheck.valid) {
      return res.status(400).json({ error: frontCheck.error || backCheck.error || 'Invalid Aadhaar image format.' });
    }
    const result = adminManager.submitKycData(String(userId), { fullName, aadhaarNumber, dob, gender, frontImage, backImage });
    if (!result.success) return res.status(400).json({ error: result.error });
    res.json(result);
  });
  
  app.post('/api/manager/users/:id/kyc/review', (req: express.Request, res: express.Response) => {
    const { isApproved, reason, actorName } = req.body;
    const result = adminManager.reviewKyc(
      String(req.params.id),
      Boolean(isApproved),
      reason,
      actorName || 'Operations Manager'
    );
    if (!result.success) return res.status(400).json({ error: result.error });
  
    if (result.user) {
      sendToUser(result.user.id, {
        type: 'BALANCE_UPDATE',
        userId: result.user.id,
        demoBalance: result.user.demoBalance,
        realBalance: result.user.realBalance,
        activeAccountType: result.user.activeAccountType,
        currency: result.user.currency,
        isKycVerified: result.user.isKycVerified,
        kycStatus: result.user.kycStatus,
      });
      sendToUser(result.user.id, {
        type: 'USER_NOTIFICATION',
        userId: result.user.id,
        title: isApproved ? 'KYC Verified' : 'KYC Verification Update',
        message: isApproved
          ? 'Your identity verification is complete. Full withdrawal limits are now unlocked.'
          : `KYC needs attention: ${reason || 'Please re-submit clear identity documents.'}`,
        category: 'KYC',
        timestamp: Date.now(),
      });
    }
  
    res.json(result);
  });
  
  app.post('/api/admin/users/:id/kyc/review', (req: express.Request, res: express.Response) => {
    const { isApproved, reason, actorName } = req.body;
    const result = adminManager.reviewKyc(
      String(req.params.id),
      Boolean(isApproved),
      reason,
      actorName || 'Administrator'
    );
    if (!result.success) return res.status(400).json({ error: result.error });
  
    if (result.user) {
      sendToUser(result.user.id, {
        type: 'BALANCE_UPDATE',
        userId: result.user.id,
        demoBalance: result.user.demoBalance,
        realBalance: result.user.realBalance,
        activeAccountType: result.user.activeAccountType,
        currency: result.user.currency,
        isKycVerified: result.user.isKycVerified,
        kycStatus: result.user.kycStatus,
      });
      sendToUser(result.user.id, {
        type: 'USER_NOTIFICATION',
        userId: result.user.id,
        title: isApproved ? 'KYC Verified' : 'KYC Verification Update',
        message: isApproved
          ? 'Your identity verification is complete. Full withdrawal limits are now unlocked.'
          : `KYC needs attention: ${reason || 'Please re-submit clear identity documents.'}`,
        category: 'KYC',
        timestamp: Date.now(),
      });
    }
  
    res.json(result);
  });
  
  // ================= BANK DETAILS LOCK & EDIT =================
  app.post('/api/user/bank-details', requireTrader, (req: express.Request, res: express.Response) => {
    const { userId, ...details } = req.body;
    if (!userId) return res.status(400).json({ error: 'User ID is required' });
    const result = adminManager.saveBankDetails(String(userId), details, false);
    if (!result.success) return res.status(400).json({ error: result.error });
    res.json(result);
  });
  
  app.post('/api/manager/users/:userId/bank-details', (req: express.Request, res: express.Response) => {
    const result = adminManager.saveBankDetails(String(req.params.userId), req.body, true);
    if (!result.success) return res.status(400).json({ error: result.error });
    res.json(result);
  });
  
  app.post('/api/admin/users/:userId/bank-details', (req: express.Request, res: express.Response) => {
    const result = adminManager.saveBankDetails(String(req.params.userId), req.body, true);
    if (!result.success) return res.status(400).json({ error: result.error });
    res.json(result);
  });
  
  // ================= MANAGER PROMO COUPON ENDPOINTS =================
  app.get('/api/manager/coupons', (_req: express.Request, res: express.Response) => {
    res.json(adminManager.getCoupons());
  });
  
  app.post('/api/manager/coupons', (req: express.Request, res: express.Response) => {
    const result = adminManager.createCoupon(req.body);
    if (!result.success) return res.status(400).json({ error: result.error });
    res.json(result);
  });
  
  app.post('/api/manager/coupons/:id/toggle', (req: express.Request, res: express.Response) => {
    const result = adminManager.toggleCoupon(String(req.params.id));
    res.json(result);
  });
  
  app.delete('/api/manager/coupons/:id', (req: express.Request, res: express.Response) => {
    const success = adminManager.deleteCoupon(String(req.params.id));
    res.json({ success });
  });
  
  // ================= MANAGER DESK ENDPOINTS =================
  app.get('/api/manager/overview', (req: express.Request, res: express.Response) => {
    res.json(adminManager.getManagerOverview());
  });
  
  app.get('/api/manager/users', (req: express.Request, res: express.Response) => {
    // Only Super Admin can view passwords and complete credentials; strip passwords for Manager
    const users = adminManager.getUsers().map((u) => {
      const { password, ...safeUser } = u;
      return safeUser;
    });
    res.json(users);
  });
  
  app.post('/api/manager/users/create', (req: express.Request, res: express.Response) => {
    const { name, email, phone, password, demoBalance, realBalance, currency, vipLevel, actorName, actorId } = req.body;
    const result = adminManager.createUser({
      name,
      email,
      phone,
      password,
      demoBalance,
      realBalance,
      currency,
      vipLevel,
      role: 'TRADER',
      actor: {
        id: actorId || 'mgr_01',
        name: actorName || 'Operations Manager',
        role: 'MANAGER',
      },
    });
    if (!result.success || !result.user) return res.status(400).json({ error: result.error });
  
    // Send Welcome Email with Client Login ID and Password
    emailService.sendAccountCredentialsEmail({
      toEmail: result.user.email,
      clientName: result.user.name,
      loginId: result.user.id,
      password: password || result.user.password || 'Trader@2026',
      currency: result.user.currency,
      demoBalance: result.user.demoBalance,
      realBalance: result.user.realBalance,
      vipLevel: result.user.vipLevel,
      isKycVerified: result.user.isKycVerified,
    }).catch((err) => console.error('[EMAIL] Failed to send credentials email on manager create:', err));
  
    res.json(result);
  });
  
  app.post('/api/manager/users/:id/kyc', (req: express.Request, res: express.Response) => {
    const { isVerified, actorName, actorId } = req.body;
    const result = adminManager.setUserKyc(String(req.params.id), Boolean(isVerified), {
      id: actorId || 'mgr_01',
      name: actorName || 'Operations Manager',
      role: 'MANAGER',
    });
    if (!result.success) return res.status(400).json({ error: result.error });
  
    if (result.user) {
      sendToUser(result.user.id, {
        type: 'BALANCE_UPDATE',
        userId: result.user.id,
        demoBalance: result.user.demoBalance,
        realBalance: result.user.realBalance,
        activeAccountType: result.user.activeAccountType,
        currency: result.user.currency,
        isKycVerified: result.user.isKycVerified,
        kycStatus: result.user.kycStatus,
      });
    }
  
    res.json(result);
  });
  
  app.post('/api/manager/users/:id/status', (req: express.Request, res: express.Response) => {
    const { status, actorName, actorId } = req.body;
    const result = adminManager.setUserStatus(String(req.params.id), status, {
      id: actorId || 'mgr_01',
      name: actorName || 'Operations Manager',
      role: 'MANAGER',
    });
    if (!result.success) return res.status(400).json({ error: result.error });
    res.json(result);
  });
  
  app.post('/api/manager/users/:id/reset-demo', (req: express.Request, res: express.Response) => {
    const { actorName, actorId } = req.body;
    const result = adminManager.resetUserDemo(String(req.params.id), {
      id: actorId || 'mgr_01',
      name: actorName || 'Operations Manager',
      role: 'MANAGER',
    });
    if (!result.success) return res.status(400).json({ error: result.error });
    res.json(result);
  });
  
  app.get('/api/manager/transactions', (req: express.Request, res: express.Response) => {
    res.json(adminManager.getTransactions());
  });
  
  app.post('/api/manager/transactions/:id/approve', (req: express.Request, res: express.Response) => {
    const idemKey = (req.headers['x-idempotency-key'] as string) || `tx_approve_${req.params.id}`;
    if (!securityFirewall.claimIdempotencyKey(idemKey, 15000)) {
      return res.status(409).json({ error: 'Transaction approval is already being processed.' });
    }
    const { actorName, actorId } = req.body;
    const result = adminManager.approveTransaction(String(req.params.id), {
      id: actorId || 'mgr_01',
      name: actorName || 'Operations Manager',
      role: 'MANAGER',
    });
    if (!result.success) return res.status(400).json({ error: result.error });
  
    const user = adminManager.getUser(result.transaction!.userId);
    if (user) {
      sendToUser(user.id, {
        type: 'BALANCE_UPDATE',
        userId: user.id,
        demoBalance: user.demoBalance,
        realBalance: user.realBalance,
        activeAccountType: user.activeAccountType,
        currency: user.currency,
      });
      sendToUser(user.id, {
        type: 'TRANSACTION_SUCCESS',
        userId: user.id,
        message: `${result.transaction!.type === 'DEPOSIT' ? 'Deposit' : 'Withdrawal'} of ${user.currency} ${(result.transaction!.amount * (user.currency === 'INR' ? 95 : 1)).toFixed(2)} has been approved and processed!`,
        demoBalance: user.demoBalance,
        realBalance: user.realBalance,
      });
      sendToUser(user.id, {
        type: 'USER_NOTIFICATION',
        userId: user.id,
        title: result.transaction!.type === 'DEPOSIT' ? 'Deposit Approved' : 'Withdrawal Approved',
        message: `${result.transaction!.type === 'DEPOSIT' ? 'Deposit' : 'Withdrawal'} of ${user.currency} ${(result.transaction!.amount * (user.currency === 'INR' ? 95 : 1)).toFixed(2)} has been approved and processed!`,
        category: result.transaction!.type === 'DEPOSIT' ? 'DEPOSIT' : 'WITHDRAWAL',
        timestamp: Date.now(),
      });
  
      // Automated Security Notification: Dispatch emails
      if (result.transaction!.type === 'WITHDRAWAL' && user.email) {
        emailService.sendWithdrawalApprovedEmail(
          user.email,
          user.name,
          result.transaction!.amount,
          result.transaction!.currency,
          result.transaction!.id,
          result.transaction!.method
        ).catch(e => console.error('[EMAIL] Failed to dispatch withdrawal approved email:', e));
      } else if (result.transaction!.type === 'DEPOSIT' && user.email) {
        emailService.sendDepositApprovedEmail(
          user.email,
          user.name,
          result.transaction!.amount,
          result.transaction!.currency,
          result.transaction!.id,
          user.realBalance
        ).catch(e => console.error('[EMAIL] Failed to dispatch deposit approved email:', e));
      }
    }
    res.json(result);
  });
  
  app.post('/api/manager/transactions/:id/reject', (req: express.Request, res: express.Response) => {
    const { reason, actorName, actorId } = req.body;
    const result = adminManager.rejectTransaction(String(req.params.id), reason, {
      id: actorId || 'mgr_01',
      name: actorName || 'Operations Manager',
      role: 'MANAGER',
    });
    if (!result.success) return res.status(400).json({ error: result.error });
  
    const user = adminManager.getUser(result.transaction!.userId);
    if (user) {
      sendToUser(user.id, {
        type: 'BALANCE_UPDATE',
        userId: user.id,
        demoBalance: user.demoBalance,
        realBalance: user.realBalance,
        activeAccountType: user.activeAccountType,
        currency: user.currency,
      });
      sendToUser(user.id, {
        type: 'USER_NOTIFICATION',
        userId: user.id,
        title: `${result.transaction!.type === 'DEPOSIT' ? 'Deposit' : 'Withdrawal'} Rejected`,
        message: reason ? `Reason: ${reason}` : 'Your transaction request was declined. Check your email or contact Support.',
        category: result.transaction!.type === 'DEPOSIT' ? 'DEPOSIT' : 'WITHDRAWAL',
        timestamp: Date.now(),
      });
  
      if (user.email) {
        emailService.sendTransactionRejectedEmail(
          user.email,
          user.name,
          result.transaction!.amount,
          result.transaction!.currency,
          result.transaction!.id,
          result.transaction!.type,
          reason
        ).catch(e => console.error('[EMAIL] Failed to dispatch transaction rejected email:', e));
      }
    }
    res.json(result);
  });
  
  const handleGetAllPlatformTrades = (req: express.Request, res: express.Response) => {
    const allUsers = adminManager.getUsers();
    const allTrades: any[] = [];
    for (const u of allUsers) {
      const userTrades = settlementEngine.getTradesForUser(u.id);
      if (userTrades) {
        const active = (userTrades.activeTrades || []).map((t) => ({
          ...t,
          userName: u.name,
          currency: u.currency || 'INR',
        }));
        const history = (userTrades.tradeHistory || []).map((t) => ({
          ...t,
          userName: u.name,
          currency: u.currency || 'INR',
        }));
        allTrades.push(...active, ...history);
      }
    }
    allTrades.sort((a, b) => b.openTime - a.openTime);
    res.json(allTrades.slice(0, 200));
  };
  
  app.get('/api/admin/trades', handleGetAllPlatformTrades);
  app.get('/api/manager/trades', handleGetAllPlatformTrades);
  
  app.get('/api/manager/audit-logs', (req: express.Request, res: express.Response) => {
    res.json(adminManager.getAuditLogs());
  });
  
  app.post('/api/manager/payment/settings', (req: express.Request, res: express.Response) => {
    const { actorName, actorId, ...settings } = req.body;
    const updated = adminManager.updatePaymentSettings(settings, {
      id: actorId || 'mgr_01',
      name: actorName || 'Operations Manager',
      role: 'MANAGER',
    });
    broadcast({ type: 'PAYMENT_SETTINGS_UPDATE', settings: updated });
    res.json({ success: true, settings: updated });
  });
  
  app.get('/api/admin/payout/status', (_req, res) => {
    res.json({
      fixed99: marketEngine.isFixed99Return(),
      assetsCount: marketEngine.getAssets().length,
    });
  });
  
  app.post('/api/admin/assets/payout/bulk', (req, res) => {
    const { payout, fixed99 } = req.body;
    if (typeof fixed99 === 'boolean') {
      marketEngine.setFixed99Return(fixed99);
    } else {
      const numPayout = Math.max(10, Math.min(99, Number(payout) || 99));
      marketEngine.setAllAssetsPayout(numPayout);
    }
    const assets = marketEngine.getAssets();
    broadcast({ type: 'ASSETS_UPDATE', assets });
    res.json({ success: true, fixed99: marketEngine.isFixed99Return(), assets });
  });
  
  app.post('/api/admin/assets/:id/payout', (req, res) => {
    const { payout } = req.body;
    const success = marketEngine.setAssetPayout(req.params.id, Number(payout));
    if (!success) {
      return res.status(400).json({ error: 'Asset not found' });
    }
    const assets = marketEngine.getAssets();
    broadcast({ type: 'ASSETS_UPDATE', assets });
    res.json({ success, payout });
  });
  
  app.post('/api/manager/assets/:id/payout', (_req, res) => {
    return res.status(403).json({ error: 'Permission denied: Only Super Admin can modify asset payout margins.' });
  });
  
  // Admin & Manager Trade Management Endpoints
  app.get('/api/admin/users/:userId/trades', (req: express.Request, res: express.Response) => {
    const userId = String(req.params.userId);
    const trades = settlementEngine.getTradesForUser(userId);
    res.json(trades);
  });
  
  app.delete('/api/admin/trades/:tradeId', (req: express.Request, res: express.Response) => {
    const tradeId = String(req.params.tradeId);
    const success = settlementEngine.deleteTrade(tradeId);
    res.json({ success });
  });
  
  app.delete('/api/admin/users/:userId/trades', (req: express.Request, res: express.Response) => {
    const userId = String(req.params.userId);
    const count = settlementEngine.clearUserHistory(userId);
    const user = adminManager.getUser(userId);
    if (user) {
      user.totalTrades = 0;
      adminManager.saveLocalUsers();
      adminManager.persistUser(user);
    }
    res.json({ success: true, count });
  });
  
  // Manager Trade Management Endpoints
  app.get('/api/manager/users/:userId/trades', (req: express.Request, res: express.Response) => {
    const userId = String(req.params.userId);
    const trades = settlementEngine.getTradesForUser(userId);
    res.json(trades);
  });
  
  app.delete('/api/manager/trades/:tradeId', (req: express.Request, res: express.Response) => {
    const tradeId = String(req.params.tradeId);
    const success = settlementEngine.deleteTrade(tradeId);
    res.json({ success });
  });
  
  app.delete('/api/manager/users/:userId/trades', (_req: express.Request, res: express.Response) => {
    return res.status(403).json({ error: 'Permission denied: Only Super Admin can delete complete trader trade history. Managers can only delete individual trades.' });
  });
  
}
