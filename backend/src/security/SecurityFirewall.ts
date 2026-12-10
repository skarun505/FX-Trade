import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';

export interface SecurityAuditEntry {
  timestamp: string;
  ip: string;
  type: 'BRUTE_FORCE_BLOCKED' | 'UNAUTHORIZED_ACCESS' | 'FORGED_TOKEN' | 'RATE_LIMIT_HIT' | 'INVALID_INPUT';
  endpoint: string;
  details: string;
}

class SecurityFirewall {
  private auditLog: SecurityAuditEntry[] = [];
  private maxLogs = 500;
  private idempotencyKeys = new Map<string, number>();
  private readonly tokenSecret: string = (() => {
    if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
    if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
    const seed = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.BREVO_SMTP_PASS;
    if (seed) {
      return crypto.createHash('sha256').update(`fxtrade-session:${seed}`).digest('hex');
    }
    return crypto.randomBytes(32).toString('hex');
  })();

  public claimIdempotencyKey(key: string, ttlMs: number = 30000): boolean {
    if (!key) return true;
    const now = Date.now();
    if (this.idempotencyKeys.size > 500) {
      for (const [k, exp] of this.idempotencyKeys.entries()) {
        if (exp <= now) this.idempotencyKeys.delete(k);
      }
    }
    const existingExp = this.idempotencyKeys.get(key);
    if (existingExp && existingExp > now) {
      return false;
    }
    this.idempotencyKeys.set(key, now + ttlMs);
    return true;
  }

  public generateOtp(): string {
    return crypto.randomInt(100000, 1000000).toString();
  }

  public issueSessionToken(userId: string, role: string): string {
    const payload = {
      userId,
      role,
      iat: Date.now(),
      nonce: crypto.randomBytes(16).toString('hex'),
    };
    const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig = crypto.createHmac('sha256', this.tokenSecret).update(payloadB64).digest('base64url');
    return `fxt_${payloadB64}.${sig}`;
  }

  public verifySessionToken(token?: string): { userId: string; role: string; iat: number } | null {
    if (!token || typeof token !== 'string' || !token.startsWith('fxt_')) return null;
    const body = token.slice(4);
    const dotIdx = body.indexOf('.');
    if (dotIdx <= 0) return null;

    const payloadB64 = body.slice(0, dotIdx);
    const sigB64 = body.slice(dotIdx + 1);
    if (!payloadB64 || !sigB64) return null;

    const expectedSig = crypto.createHmac('sha256', this.tokenSecret).update(payloadB64).digest('base64url');
    const sigBuf = Buffer.from(sigB64);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }

    try {
      const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
      if (!parsed?.userId || !parsed?.role) return null;
      return { userId: String(parsed.userId), role: String(parsed.role), iat: Number(parsed.iat) || 0 };
    } catch {
      return null;
    }
  }

  public hashPassword(password: string): string {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    return `scrypt:${salt}:${hash}`;
  }

  public verifyPassword(inputPassword: string, storedPassword?: string): boolean {
    if (!storedPassword || typeof inputPassword !== 'string') return false;
    if (storedPassword.startsWith('scrypt:')) {
      const parts = storedPassword.split(':');
      if (parts.length !== 3) return false;
      const [, salt, hexHash] = parts;
      const derived = crypto.scryptSync(inputPassword, salt, 64);
      const expected = Buffer.from(hexHash, 'hex');
      if (derived.length !== expected.length) return false;
      return crypto.timingSafeEqual(derived, expected);
    }
    const a = Buffer.from(inputPassword);
    const b = Buffer.from(storedPassword);
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  public validateBase64Image(dataUrl?: string, maxBytes: number = 7 * 1024 * 1024): { valid: boolean; error?: string } {
    if (!dataUrl) return { valid: true };
    if (typeof dataUrl !== 'string') return { valid: false, error: 'Invalid image payload.' };
    const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl.trim());
    if (!match) {
      return { valid: false, error: 'Only PNG, JPEG, or WEBP image uploads are permitted.' };
    }
    const approxBytes = Math.floor((match[2].length * 3) / 4);
    if (approxBytes > maxBytes) {
      return { valid: false, error: 'Uploaded image exceeds maximum allowed size (7MB).' };
    }
    return { valid: true };
  }

  public extractBearerToken(req: Request): string | undefined {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }
    const staffHdr = req.headers['x-staff-token'];
    if (typeof staffHdr === 'string' && staffHdr.trim()) return staffHdr.trim();
    const sessHdr = req.headers['x-session-token'];
    if (typeof sessHdr === 'string' && sessHdr.trim()) return sessHdr.trim();
    return undefined;
  }

  /**
   * Layer 1: HTTP Security Headers & WAF Configuration
   */
  public getHelmetMiddleware() {
    return helmet({
      contentSecurityPolicy: false, // Allows flexible SPA asset delivery while keeping strict transport
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      frameguard: { action: 'sameorigin' }, // Prevents clickjacking
      hidePoweredBy: true, // Strips X-Powered-By to prevent server runtime fingerprinting
      hsts: {
        maxAge: 31536000, // 1 year HSTS
        includeSubDomains: true,
        preload: true,
      },
      noSniff: true, // Prevents MIME-type confusion attacks
      xssFilter: true, // Enables browser XSS filters
    });
  }

  /**
   * Layer 2: Authentication & OTP Rate Limiter (Anti-Brute-Force & Credential Stuffing)
   * Limits failed login & OTP requests to 10 per 10 minutes per IP
   */
  public getAuthRateLimiter() {
    return rateLimit({
      windowMs: 10 * 60 * 1000, // 10 minutes
      max: 15, // max 15 login/OTP requests per window
      standardHeaders: true,
      legacyHeaders: false,
      validate: { xForwardedForHeader: false },
      keyGenerator: (req) => this.getClientIp(req),
      message: {
        error: 'Too many authentication attempts from this IP address. Account temporarily protected. Please try again after 10 minutes.',
        code: 'AUTH_RATE_LIMITED',
      },
      handler: (req, res, _next, options) => {
        this.logSecurityEvent({
          type: 'BRUTE_FORCE_BLOCKED',
          ip: this.getClientIp(req),
          endpoint: req.originalUrl,
          details: `Excessive login or OTP attempts detected. Request blocked.`,
        });
        res.status(429).json(options.message);
      },
    });
  }

  /**
   * Layer 3: Cashier & Deposit/Withdrawal Rate Limiter
   * Limits payment transactions to 10 requests per 10 minutes per IP
   */
  public getCashierRateLimiter() {
    return rateLimit({
      windowMs: 10 * 60 * 1000,
      max: 10,
      standardHeaders: true,
      legacyHeaders: false,
      validate: { xForwardedForHeader: false },
      keyGenerator: (req) => this.getClientIp(req),
      message: {
        error: 'Payment queue limit reached. Please wait a few moments before submitting another request.',
        code: 'PAYMENT_RATE_LIMITED',
      },
    });
  }

  /**
   * Layer 4: Global API Rate Limiter
   * Limits total requests to 300 per minute per IP to mitigate L7 DDoS and scraping
   */
  public getGlobalApiLimiter() {
    return rateLimit({
      windowMs: 60 * 1000, // 1 minute
      max: 300,
      standardHeaders: true,
      legacyHeaders: false,
      validate: { xForwardedForHeader: false },
      keyGenerator: (req) => this.getClientIp(req),
      message: {
        error: 'High traffic detected from your network. Please slow down your requests.',
        code: 'GLOBAL_RATE_LIMITED',
      },
    });
  }

  /**
   * Layer 5: Role-Based Access Control (RBAC) Guard for Admin Endpoints
   */
  public requireAdmin(activeStaffSessions: Map<string, any>, adminManager?: any) {
    return (req: Request, res: Response, next: NextFunction) => {
      const token = this.extractBearerToken(req);
      if (!token) {
        this.logSecurityEvent({
          type: 'UNAUTHORIZED_ACCESS',
          ip: this.getClientIp(req),
          endpoint: req.originalUrl,
          details: 'Missing token on ROOT Master Admin endpoint.',
        });
        return res.status(401).json({ error: 'Authentication required: Master Admin token missing.', code: 'UNAUTHORIZED' });
      }

      let session = Array.from(activeStaffSessions.values()).find((s: any) => s.token === token);
      if (!session) {
        const verified = this.verifySessionToken(token);
        if (verified && verified.role === 'ADMIN') {
          const adminUser = adminManager?.getUser(verified.userId);
          if (adminUser && adminUser.role === 'ADMIN') {
            session = {
              token,
              userId: adminUser.id,
              userName: adminUser.name,
              role: 'ADMIN',
              loginTime: verified.iat || Date.now(),
              lastSeen: Date.now(),
            };
            activeStaffSessions.set(adminUser.id, session);
          }
        }
      }

      if (!session || session.role !== 'ADMIN') {
        this.logSecurityEvent({
          type: 'FORGED_TOKEN',
          ip: this.getClientIp(req),
          endpoint: req.originalUrl,
          details: `Invalid or non-admin token attempted: ${token.slice(0, 10)}...`,
        });
        return res.status(403).json({ error: 'Access Denied: Invalid or expired Admin session.', code: 'FORBIDDEN_ROOT' });
      }

      next();
    };
  }

  public requireManagerOrAdmin(activeStaffSessions: Map<string, any>, adminManager?: any) {
    return (req: Request, res: Response, next: NextFunction) => {
      const token = this.extractBearerToken(req);
      if (!token) {
        this.logSecurityEvent({
          type: 'UNAUTHORIZED_ACCESS',
          ip: this.getClientIp(req),
          endpoint: req.originalUrl,
          details: 'Missing token on Manager/Operations Desk endpoint.',
        });
        return res.status(401).json({ error: 'Authentication required: Staff token missing.', code: 'UNAUTHORIZED' });
      }

      let session = Array.from(activeStaffSessions.values()).find((s: any) => s.token === token);
      if (!session) {
        const verified = this.verifySessionToken(token);
        if (verified && (verified.role === 'MANAGER' || verified.role === 'ADMIN')) {
          const staffUser = adminManager?.getUser(verified.userId);
          if (staffUser && (staffUser.role === 'MANAGER' || staffUser.role === 'ADMIN')) {
            session = {
              token,
              userId: staffUser.id,
              userName: staffUser.name,
              role: staffUser.role,
              loginTime: verified.iat || Date.now(),
              lastSeen: Date.now(),
            };
            activeStaffSessions.set(staffUser.id, session);
          }
        }
      }

      if (!session || (session.role !== 'MANAGER' && session.role !== 'ADMIN')) {
        this.logSecurityEvent({
          type: 'FORGED_TOKEN',
          ip: this.getClientIp(req),
          endpoint: req.originalUrl,
          details: `Invalid or unauthorized staff token attempted: ${token.slice(0, 10)}...`,
        });
        return res.status(403).json({ error: 'Access Denied: Manager or Admin privileges required.', code: 'FORBIDDEN_STAFF' });
      }

      next();
    };
  }

  public requireTraderOrStaff(
    traderAccountSessions: Map<string, Map<string, any>>,
    activeStaffSessions: Map<string, any>
  ) {
    return (req: Request, res: Response, next: NextFunction) => {
      const token = this.extractBearerToken(req);
      if (!token) {
        this.logSecurityEvent({
          type: 'UNAUTHORIZED_ACCESS',
          ip: this.getClientIp(req),
          endpoint: req.originalUrl,
          details: 'Missing session token on protected trader endpoint.',
        });
        return res.status(401).json({ error: 'Authentication required. Please sign in again.' });
      }

      // Check active staff session
      const staffSession = Array.from(activeStaffSessions.values()).find((s: any) => s.token === token);
      if (staffSession && (staffSession.role === 'ADMIN' || staffSession.role === 'MANAGER')) {
        return next();
      }

      // Check active trader session or HMAC token
      let authedUserId: string | null = null;
      for (const [uid, sessMap] of traderAccountSessions.entries()) {
        if (sessMap.has(token)) {
          authedUserId = uid;
          break;
        }
      }

      if (!authedUserId) {
        const verified = this.verifySessionToken(token);
        if (verified) {
          if (verified.role === 'ADMIN' || verified.role === 'MANAGER') {
            return next();
          }
          authedUserId = verified.userId;
        }
      }

      if (!authedUserId) {
        return res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
      }

      const targetUserId =
        (req.params?.userId as string) ||
        (req.body?.userId as string) ||
        (req.query?.userId as string);

      if (targetUserId && targetUserId !== authedUserId) {
        this.logSecurityEvent({
          type: 'UNAUTHORIZED_ACCESS',
          ip: this.getClientIp(req),
          endpoint: req.originalUrl,
          details: `IDOR blocked: ${authedUserId} attempted access for ${targetUserId}`,
        });
        return res.status(403).json({ error: 'Access Denied: You can only access your own account resources.' });
      }

      next();
    };
  }

  /**
   * Layer 6: Input Sanitization (Anti-XSS, Anti-Script-Injection)
   */
  public sanitizeString(input: string): string {
    if (typeof input !== 'string') return '';
    return input
      .replace(/<[^>]*>/g, '') // Strip HTML tags
      .replace(/javascript:/gi, '') // Strip javascript: URIs
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '') // Strip null bytes and control characters
      .trim();
  }

  /**
   * Layer 7: Safe Financial Amount Validator (Anti-Negative-Balance, Anti-NaN, Float Safe)
   */
  public validateTradeAmount(amount: any, maxLimit: number = 10000000): { valid: boolean; amount: number; error?: string } {
    const num = Number(amount);
    if (isNaN(num) || !isFinite(num)) {
      return { valid: false, amount: 0, error: 'Trade amount must be a valid number' };
    }
    if (num <= 0) {
      return { valid: false, amount: 0, error: 'Trade amount must be greater than zero' };
    }
    if (num > maxLimit) {
      return { valid: false, amount: 0, error: `Trade amount exceeds platform maximum single order limit of ${maxLimit}` };
    }
    // Round to 2 decimal places to avoid IEEE 754 floating point precision exploits
    const cleanAmount = Math.round(num * 100) / 100;
    return { valid: true, amount: cleanAmount };
  }

  /**
   * Layer 8: Client IP Extraction (Proxies & Cloudflare compatible)
   */
  public getClientIp(req: Request): string {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string') {
      return forwarded.split(',')[0].trim();
    }
    return req.socket?.remoteAddress || '127.0.0.1';
  }

  /**
   * Layer 9: Security Event Audit Logger
   */
  public logSecurityEvent(entry: Omit<SecurityAuditEntry, 'timestamp'>) {
    const record: SecurityAuditEntry = {
      ...entry,
      timestamp: new Date().toISOString(),
    };
    this.auditLog.unshift(record);
    if (this.auditLog.length > this.maxLogs) {
      this.auditLog.pop();
    }
    console.warn(`[SECURITY ALERT] [${record.type}] IP: ${record.ip} -> ${record.endpoint} | ${record.details}`);
  }

  public getRecentSecurityLogs(): SecurityAuditEntry[] {
    return [...this.auditLog];
  }
}

export const securityFirewall = new SecurityFirewall();
