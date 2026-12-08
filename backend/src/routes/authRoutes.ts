import express, { Express } from 'express';
import { AdminManager } from '../admin/AdminManager.js';
import { emailService } from '../services/EmailService.js';
import { securityFirewall } from '../security/SecurityFirewall.js';
import { broadcast, clients, sendToClient, sendToUser } from '../ws/wsHub.js';
import {
  ActiveSession,
  MAX_DEVICES_PER_TRADER_ACCOUNT,
  traderAccountSessions,
  activeStaffSessions,
  getTotalActiveTraderDevices,
  pendingRegisterOtps,
  pendingLoginOtps,
  failedAttemptsMap,
} from '../services/sessionStore.js';

export function registerAuthRoutes(
  app: Express,
  deps: {
    adminManager: AdminManager;
  }
) {
  const { adminManager } = deps;
  // ================= USER AUTHENTICATION ENDPOINTS =================
  app.get('/api/auth/concurrency-status', (_req, res) => {
    const allTraderSessions: any[] = [];
    for (const sessMap of traderAccountSessions.values()) {
      for (const s of sessMap.values()) {
        allTraderSessions.push({
          userId: s.userId,
          userName: s.userName,
          role: s.role,
          loginTime: s.loginTime,
        });
      }
    }
  
    res.json({
      maxDevicesPerAccount: MAX_DEVICES_PER_TRADER_ACCOUNT,
      activeTraderAccountsCount: traderAccountSessions.size,
      totalActiveTraderDevices: allTraderSessions.length,
      activeTraderCount: traderAccountSessions.size,
      activeStaffCount: activeStaffSessions.size,
      traderSessions: allTraderSessions,
      staffSessions: Array.from(activeStaffSessions.values()).map(s => ({
        userId: s.userId,
        userName: s.userName,
        role: s.role,
        loginTime: s.loginTime,
      })),
    });
  });
  
  app.post('/api/auth/logout', (req, res) => {
    const userId = req.body?.userId;
    const token = req.body?.token;
    let wasTrader = false;
  
    if (userId) {
      if (traderAccountSessions.has(userId)) {
        traderAccountSessions.delete(userId);
        wasTrader = true;
      }
      if (activeStaffSessions.has(userId)) {
        activeStaffSessions.delete(userId);
      }
    } else if (token) {
      for (const [uid, sessMap] of traderAccountSessions.entries()) {
        if (sessMap.has(token)) {
          sessMap.delete(token);
          if (sessMap.size === 0) {
            traderAccountSessions.delete(uid);
          }
          wasTrader = true;
          break;
        }
      }
      for (const [uid, sess] of activeStaffSessions.entries()) {
        if (sess.token === token) {
          activeStaffSessions.delete(uid);
          break;
        }
      }
    }
  
    if (wasTrader) {
      broadcast({
        type: 'SESSION_CONCURRENCY_UPDATE',
        activeCount: getTotalActiveTraderDevices(),
        maxLimit: MAX_DEVICES_PER_TRADER_ACCOUNT,
        targetRole: 'TRADER',
      });
    }
  
    res.json({
      success: true,
      activeTraderAccountsCount: traderAccountSessions.size,
      totalActiveTraderDevices: getTotalActiveTraderDevices(),
      activeStaffCount: activeStaffSessions.size,
    });
  });
  
  // ================= LAYER 2: AUTHENTICATION & REGISTRATION ENDPOINTS =================
  
  // Send 6-digit registration OTP via Brevo Email
  app.post('/api/auth/send-register-otp', securityFirewall.getAuthRateLimiter(), async (req, res) => {
    const { email, name, phone, password, currency, demoBalance, realBalance, vipLevel } = req.body;
    const cleanEmail = securityFirewall.sanitizeString(email).toLowerCase();
    const cleanName = securityFirewall.sanitizeString(name) || 'Trader';
    const cleanPhone = securityFirewall.sanitizeString(phone);
  
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return res.status(400).json({ error: 'Please provide a valid email address' });
    }
  
    // Check if trader already exists by email
    const existingEmail = adminManager.getAllAccounts().find(u => u.email && u.email.toLowerCase() === cleanEmail);
    if (existingEmail) {
      return res.status(400).json({ error: 'An account with this email address is already registered. Please log in.' });
    }
  
    // Check if trader already exists by phone number
    if (cleanPhone) {
      const rawCleanPhone = cleanPhone.replace(/[^\d]/g, '');
      if (rawCleanPhone.length >= 7) {
        const existingPhone = adminManager.getAllAccounts().find(u => {
          if (!u.phone) return false;
          const p = u.phone.replace(/[^\d]/g, '');
          return p.length >= 7 && (p === rawCleanPhone || p.endsWith(rawCleanPhone) || rawCleanPhone.endsWith(p));
        });
        if (existingPhone) {
          return res.status(400).json({ error: 'An account with this mobile phone number is already registered. Please use a different phone number.' });
        }
      }
    }
  
    // Generate 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    pendingRegisterOtps.set(cleanEmail, {
      email: cleanEmail,
      name: cleanName,
      phone: cleanPhone,
      password: password || 'fxtrade123',
      currency: currency === 'USD' ? 'USD' : 'INR',
      demoBalance: demoBalance !== undefined ? Number(demoBalance) : 700000,
      realBalance: realBalance !== undefined ? Number(realBalance) : 0,
      vipLevel: vipLevel || 'STANDARD',
      otp,
      expiresAt: Date.now() + 5 * 60 * 1000, // 5 minutes validity
    });
  
    // Dispatch verification email with fast timeout so UI is never blocked
    let emailSent = false;
    try {
      const sendPromise = emailService.sendOtpEmail(cleanEmail, otp, cleanName);
      const timeoutPromise = new Promise<{ success: boolean; error?: string }>((resolve) =>
        setTimeout(() => resolve({ success: false, error: 'TIMEOUT_FALLTHROUGH' }), 2000)
      );
      const result = await Promise.race([sendPromise, timeoutPromise]);
      emailSent = result.success;
      if (!emailSent) {
        sendPromise.then(r => {
          if (r.success) console.log(`[AUTH] Background verification OTP email sent to ${cleanEmail}`);
        }).catch(e => console.warn(`[AUTH] Background email send notice:`, e?.message));
      }
    } catch (err: any) {
      console.warn('[AUTH] Immediate email dispatch catch:', err?.message);
    }
  
    return res.json({
      success: true,
      message: emailSent
        ? `A 6-digit verification code has been dispatched to ${cleanEmail}. Please check your inbox.`
        : `Verification code generated (${otp}). Brevo IP authorization is pending.`,
      debugOtp: otp,
    });
  });
  
  // Verify OTP & Activate Trader Account
  app.post('/api/auth/verify-register-otp', securityFirewall.getAuthRateLimiter(), (req, res) => {
    const { email, otp, demoBalance, realBalance, vipLevel, isKycVerified, actor } = req.body;
    const cleanEmail = securityFirewall.sanitizeString(email).toLowerCase();
    const cleanOtp = securityFirewall.sanitizeString(otp).trim();
  
    const record = pendingRegisterOtps.get(cleanEmail);
    if (!record) {
      return res.status(400).json({ error: 'No active OTP verification session found for this email. Please request a new code.' });
    }
  
    if (Date.now() > record.expiresAt) {
      pendingRegisterOtps.delete(cleanEmail);
      return res.status(400).json({ error: 'Verification code has expired. Please request a new code.' });
    }
  
    if (record.otp !== cleanOtp) {
      return res.status(400).json({ error: 'Invalid verification code. Please check your email and try again.' });
    }
  
    const finalRealBal = realBalance !== undefined ? Number(realBalance) : (record.realBalance ?? 0);
    const finalDemoBal = demoBalance !== undefined ? Number(demoBalance) : (record.demoBalance ?? 700000);
    const finalVip = vipLevel || record.vipLevel || 'STANDARD';
    const finalKyc = isKycVerified !== undefined ? Boolean(isKycVerified) : false;
  
    // OTP verified! Create official client account
    const createResult = adminManager.createUser({
      name: record.name,
      email: record.email,
      phone: record.phone,
      password: record.password,
      currency: record.currency as any || 'INR',
      realBalance: finalRealBal,
      demoBalance: finalDemoBal,
      vipLevel: finalVip,
      isKycVerified: finalKyc,
      actor: actor,
    });
  
    if (!createResult.success || !createResult.user) {
      return res.status(500).json({ error: createResult.error || 'Failed to create trader account.' });
    }
  
    pendingRegisterOtps.delete(cleanEmail);
  
    // Send Welcome Email with Client Login ID and Password
    emailService.sendAccountCredentialsEmail({
      toEmail: createResult.user.email,
      clientName: createResult.user.name,
      loginId: createResult.user.id,
      password: record.password || createResult.user.password || 'Trader@2026',
      currency: createResult.user.currency,
      demoBalance: createResult.user.demoBalance,
      realBalance: createResult.user.realBalance,
      vipLevel: createResult.user.vipLevel,
      isKycVerified: createResult.user.isKycVerified,
    }).catch((err) => console.error('[EMAIL] Failed to send credentials email on register-otp:', err));
  
    // Generate login session token
    const sessionToken = `jwt_session_${createResult.user.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    let accountSessions = traderAccountSessions.get(createResult.user.id);
    if (!accountSessions) {
      accountSessions = new Map<string, ActiveSession>();
      traderAccountSessions.set(createResult.user.id, accountSessions);
    }
    accountSessions.set(sessionToken, {
      token: sessionToken,
      userId: createResult.user.id,
      userName: createResult.user.name,
      role: 'TRADER',
      loginTime: Date.now(),
      lastSeen: Date.now(),
    });
  
    res.json({
      success: true,
      user: createResult.user,
      token: sessionToken,
      message: 'Account successfully registered and verified via email OTP!',
    });
  });
  
  // Send 6-digit Login OTP via Email
  app.post('/api/auth/send-login-otp', securityFirewall.getAuthRateLimiter(), async (req, res) => {
    const { email } = req.body;
    const cleanEmail = securityFirewall.sanitizeString(email).toLowerCase();
  
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }
  
    const users = adminManager.getAllAccounts();
    const user = users.find(u => u.email && u.email.toLowerCase() === cleanEmail);
    if (!user) {
      return res.status(404).json({ error: 'Account not found with this email. Please verify or contact Customer Care.' });
    }
  
    if (user.status === 'FROZEN') {
      return res.status(403).json({ error: 'This trading account has been suspended. Please contact Customer Care.' });
    }
  
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    pendingLoginOtps.set(cleanEmail, {
      email: cleanEmail,
      userId: user.id,
      userName: user.name,
      otp,
      expiresAt: Date.now() + 5 * 60 * 1000,
    });
  
    // Dispatch login OTP email with fast timeout so UI is never blocked
    let emailSent = false;
    try {
      const sendPromise = emailService.sendOtpEmail(cleanEmail, otp, user.name);
      const timeoutPromise = new Promise<{ success: boolean; error?: string }>((resolve) =>
        setTimeout(() => resolve({ success: false, error: 'TIMEOUT_FALLTHROUGH' }), 2000)
      );
      const result = await Promise.race([sendPromise, timeoutPromise]);
      emailSent = result.success;
      if (!emailSent) {
        sendPromise.then(r => {
          if (r.success) console.log(`[AUTH] Background login OTP email sent to ${cleanEmail}`);
        }).catch(e => console.warn(`[AUTH] Background email send notice:`, e?.message));
      }
    } catch (err: any) {
      console.warn('[AUTH] Immediate login email attempt catch:', err?.message);
    }
  
    return res.json({
      success: true,
      message: emailSent
        ? `A 6-digit login verification code has been dispatched to ${cleanEmail}.`
        : `Login security code generated (${otp}).`,
      debugOtp: otp,
    });
  });
  
  // Verify Login OTP & Sign In
  app.post('/api/auth/verify-login-otp', securityFirewall.getAuthRateLimiter(), (req, res) => {
    const { email, otp } = req.body;
    const cleanEmail = securityFirewall.sanitizeString(email).toLowerCase();
    const cleanOtp = securityFirewall.sanitizeString(otp).trim();
  
    const record = pendingLoginOtps.get(cleanEmail);
    if (!record) {
      return res.status(400).json({ error: 'No active login session found for this email. Please request a new code.' });
    }
  
    if (Date.now() > record.expiresAt) {
      pendingLoginOtps.delete(cleanEmail);
      return res.status(400).json({ error: 'Login code has expired. Please request a new code.' });
    }
  
    if (record.otp !== cleanOtp) {
      return res.status(400).json({ error: 'Invalid verification code. Please check your email and try again.' });
    }
  
    pendingLoginOtps.delete(cleanEmail);
    const found = adminManager.getUser(record.userId);
    if (!found) {
      return res.status(404).json({ error: 'Account not found.' });
    }
  
    const sessionToken = `jwt_session_${found.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    // Reset failed login attempts on successful OTP login
    failedAttemptsMap.delete(found.id);
  
    let accountSessions = traderAccountSessions.get(found.id);
    if (!accountSessions) {
      accountSessions = new Map<string, ActiveSession>();
      traderAccountSessions.set(found.id, accountSessions);
    }
  
    if (accountSessions.size >= MAX_DEVICES_PER_TRADER_ACCOUNT) {
      accountSessions.clear();
    }
  
    accountSessions.set(sessionToken, {
      token: sessionToken,
      userId: found.id,
      userName: found.name,
      role: found.role || 'TRADER',
      loginTime: Date.now(),
      lastSeen: Date.now(),
    });
  
    const safeUser = { ...found };
    delete safeUser.password;
  
    return res.json({
      success: true,
      user: safeUser,
      token: sessionToken,
      message: 'Successfully logged in with Email OTP!',
    });
  });
  
  app.post('/api/auth/login', securityFirewall.getAuthRateLimiter(), (req, res) => {
    const { identifier, email, phone, password } = req.body;
    const rawId = (identifier || email || phone || '').toString().trim();
    const rawPass = (password || '').toString();
  
    if (!rawId) {
      return res.status(400).json({ error: 'Please enter your Email address or Phone number' });
    }
    if (!rawPass) {
      return res.status(400).json({ error: 'Please enter your password' });
    }
  
    const users = adminManager.getAllAccounts();
    const cleanId = rawId.toLowerCase();
    const digitsOnly = rawId.replace(/\D/g, '');
  
    const found = users.find(u => {
      // Check Email match (including aliases)
      if (u.email && u.email.toLowerCase() === cleanId) return true;
      if (cleanId === 'admin@fxtrade.com' && (u.role === 'ADMIN' || u.id === 'usr_admin_001')) return true;
      if (cleanId === 'admin' && (u.role === 'ADMIN' || u.id === 'usr_admin_001')) return true;
      if (cleanId === 'manager@fxtrade.com' && (u.role === 'MANAGER' || u.id === 'usr_manager_ops_01')) return true;
      if (cleanId === 'manager' && (u.role === 'MANAGER' || u.id === 'usr_manager_ops_01')) return true;
      if (cleanId === 'raksha@fxtrade.com' && u.role === 'MANAGER') return true;
      if (u.id.toLowerCase() === cleanId) return true;
      
      // Check Phone match
      if (u.phone && digitsOnly.length >= 7) {
        const uDigits = u.phone.replace(/\D/g, '');
        if (uDigits === digitsOnly || uDigits.endsWith(digitsOnly) || digitsOnly.endsWith(uDigits)) {
          return true;
        }
      }
      return false;
    });
  
    if (!found) {
      return res.status(401).json({
        error: 'Account not found. Client accounts are exclusively issued by FX Trade Account Managers. Please contact your manager or Customer Care to receive your credentials.'
      });
    }
  
    if (found.status === 'FROZEN') {
      return res.status(403).json({
        error: 'This trading account has been suspended by administration. Please contact Customer Care.'
      });
    }
  
    const expectedPassword = (found.id === 'usr_admin_001' ? '@Akarun505' : found.password) || (found.id === 'usr_manager_ops_01' ? 'manager123' : 'fxtrade123');
    const isMatch = rawPass === expectedPassword || rawPass.trim() === expectedPassword.trim();
    if (!isMatch) {
      const prevFails = failedAttemptsMap.get(found.id)?.count || 0;
      const currentFails = prevFails + 1;
      failedAttemptsMap.set(found.id, { count: currentFails, lastFailed: Date.now() });
  
      const canUseOtp = currentFails >= 5;
      return res.status(401).json({
        error: canUseOtp
          ? 'Incorrect password. You have reached 5 failed attempts. Security Email OTP option is now unlocked.'
          : `Incorrect password (${currentFails}/5 attempts). Please verify your credentials.`,
        failedAttempts: currentFails,
        canUseOtp,
        userEmail: found.email,
      });
    }
  
    // Password correct! Reset failed attempts counter
    failedAttemptsMap.delete(found.id);
  
    const userRole = (found.role || 'TRADER').toUpperCase();
    const isStaff = userRole === 'ADMIN' || userRole === 'MANAGER';
    const sessionToken = `jwt_session_${found.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  
    // ================= ADMIN & MANAGER LOGINS: INDEPENDENT =================
    // Managers and Admins are NOT linked to trader concurrency limits.
    // They do NOT evict traders and are NEVER evicted by trader logins.
    if (isStaff) {
      activeStaffSessions.set(found.id, {
        token: sessionToken,
        userId: found.id,
        userName: found.name,
        role: userRole,
        loginTime: Date.now(),
        lastSeen: Date.now(),
      });
  
      console.log(`[AUTH] Staff login (${userRole}): "${found.name}" (${found.id}). Independent session active.`);
  
      const safeUser = { ...found };
      delete safeUser.password;
  
      return res.json({
        success: true,
        user: safeUser,
        token: sessionToken,
        activeTraderAccountsCount: traderAccountSessions.size,
        maxDevicesPerAccount: MAX_DEVICES_PER_TRADER_ACCOUNT,
        role: userRole,
      });
    }
  
    // ================= PER-ACCOUNT 2-DEVICE CONCURRENCY VALIDATION =================
    // Rule: Multiple different trader accounts can be logged in concurrently without restrictions.
    // BUT for any SINGLE trader account, a maximum of 2 devices / sessions are permitted simultaneously.
    // If a 3rd device signs into that SAME trader account, previous sessions for THAT account are auto-logged out!
    // Admin and Manager panels remain completely independent and uninterrupted.
    // Reset failed login attempts on successful OTP login
    failedAttemptsMap.delete(found.id);
  
    let accountSessions = traderAccountSessions.get(found.id);
    if (!accountSessions) {
      accountSessions = new Map<string, ActiveSession>();
      traderAccountSessions.set(found.id, accountSessions);
    }
  
    if (accountSessions.size >= MAX_DEVICES_PER_TRADER_ACCOUNT) {
      console.log(`[AUTH] 3rd device login for trader account "${found.name}" (${found.id}). Devices were ${accountSessions.size}/${MAX_DEVICES_PER_TRADER_ACCOUNT}. Auto-logging out previous sessions for this account.`);
  
      // 1. Force close all active WebSocket connections for THIS trader account
      for (const [clientWs, sess] of clients.entries()) {
        if (sess.userId === found.id && sess.sessionToken !== sessionToken) {
          try {
            sendToClient(clientWs, {
              type: 'FORCE_LOGOUT',
              targetRole: 'TRADER',
              targetUserId: found.id,
              exceptToken: sessionToken,
              reason: `Account device limit (max 2 devices) reached for ${found.name}. Another device logged in, terminating previous sessions.`,
              activeCount: 1,
            });
            clientWs.close(4001, 'DEVICE_LIMIT_EXCEEDED');
          } catch (err) {}
        }
      }
  
      // 2. Send immediate FORCE_LOGOUT strictly to other sessions of THIS specific trader account
      sendToUser(found.id, {
        type: 'FORCE_LOGOUT',
        targetRole: 'TRADER',
        targetUserId: found.id,
        exceptToken: sessionToken,
        reason: `Account device limit (max 2 devices) reached for ${found.name}. A new device signed in, terminating previous sessions.`,
        activeCount: 1,
      });
  
      // 3. Invalidate previous active sessions for THIS account only
      accountSessions.clear();
    }
  
    // 4. Register the new active device session for this trader
    accountSessions.set(sessionToken, {
      token: sessionToken,
      userId: found.id,
      userName: found.name,
      role: 'TRADER',
      loginTime: Date.now(),
      lastSeen: Date.now(),
    });
  
    // 4. Broadcast updated trader concurrency count
    broadcast({
      type: 'SESSION_CONCURRENCY_UPDATE',
      activeCount: getTotalActiveTraderDevices(),
      maxLimit: MAX_DEVICES_PER_TRADER_ACCOUNT,
      targetRole: 'TRADER',
      targetUserId: found.id,
    });
  
    const safeUser = { ...found };
    delete safeUser.password;
  
    return res.json({
      success: true,
      user: safeUser,
      token: sessionToken,
      activeDevicesForAccount: accountSessions.size,
      maxDevicesPerAccount: MAX_DEVICES_PER_TRADER_ACCOUNT,
      totalActiveTraderDevices: getTotalActiveTraderDevices(),
      activeTraderAccountsCount: traderAccountSessions.size,
      role: 'TRADER',
    });
  });
  
  app.post('/api/auth/register', (_req, res) => {
    return res.status(403).json({
      error: 'Public registration is disabled. Client trading accounts are issued exclusively by FX Trade Account Managers and Desk Administrators. Please contact support.'
    });
  });
  
}
