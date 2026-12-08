export interface ActiveSession {
  token: string;
  userId: string;
  userName: string;
  role: string;
  loginTime: number;
  lastSeen: number;
}

export const MAX_DEVICES_PER_TRADER_ACCOUNT = 2;

// In-memory active authenticated TRADER sessions: userId -> Map<token, ActiveSession>
export const traderAccountSessions = new Map<string, Map<string, ActiveSession>>();
// In-memory active administrative staff (Admin & Manager)
export const activeStaffSessions = new Map<string, ActiveSession>();

export function getTotalActiveTraderDevices(): number {
  let count = 0;
  for (const sessMap of traderAccountSessions.values()) {
    count += sessMap.size;
  }
  return count;
}

export interface PendingRegistrationOtp {
  email: string;
  name: string;
  password?: string;
  phone?: string;
  currency?: string;
  demoBalance?: number;
  realBalance?: number;
  vipLevel?: 'STANDARD' | 'PRO' | 'VIP';
  otp: string;
  expiresAt: number;
}

export const pendingRegisterOtps = new Map<string, PendingRegistrationOtp>();

export interface PendingLoginOtp {
  email: string;
  userId: string;
  userName: string;
  otp: string;
  expiresAt: number;
}

export const pendingLoginOtps = new Map<string, PendingLoginOtp>();

// In-memory tracker for failed password login attempts (unlocks OTP after 5 fails)
export const failedAttemptsMap = new Map<string, { count: number; lastFailed: number }>();
