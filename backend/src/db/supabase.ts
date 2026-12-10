import { createClient, SupabaseClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';

// Ensure .env is loaded
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const rawSupabaseUrl = process.env.SUPABASE_URL?.trim() || '';
const rawSupabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
const hasValidSupabaseConfig =
  Boolean(rawSupabaseUrl) &&
  Boolean(rawSupabaseKey) &&
  !rawSupabaseKey.includes('PASTE_YOUR_');

if (!hasValidSupabaseConfig) {
  const msg = '⚠️ SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing or unconfigured in .env.';
  if (process.env.NODE_ENV === 'production') {
    throw new Error(`${msg} Refusing to start in production without Supabase credentials.`);
  }
  console.warn(`${msg} Running in memory-only mode.`);
}

export const supabase: SupabaseClient = createClient(
  hasValidSupabaseConfig ? rawSupabaseUrl : 'https://placeholder.supabase.co',
  hasValidSupabaseConfig ? rawSupabaseKey : 'placeholder-service-role-key',
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  }
);

export class SupabaseDb {
  public static isConnected = false;

  public static async init() {
    if (!hasValidSupabaseConfig) {
      SupabaseDb.isConnected = false;
      return;
    }
    try {
      const { data, error } = await supabase.from('users').select('id').limit(1);
      if (error) {
        console.warn('⚠️ Supabase connection warning:', error.message);
      } else {
        SupabaseDb.isConnected = true;
        console.log('✅ Supabase PostgreSQL live & synced for FX Trade!');
      }
    } catch (e: any) {
      console.warn('⚠️ Supabase init caught error:', e.message);
    }
  }

  // --- Users ---
  public static async loadUsers(): Promise<any[]> {
    try {
      const { data, error } = await supabase.from('users').select('*').neq('status', 'DELETED');
      if (error) throw error;
      return (data || []).filter((row) => row.status !== 'DELETED').map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        demoBalance: parseFloat(row.demo_balance),
        realBalance: parseFloat(row.real_balance),
        activeAccountType: row.active_account_type,
        currency: row.currency,
        vipLevel: row.vip_level,
        isKycVerified: row.is_kyc_verified,
        status: row.status,
        totalTrades: row.total_trades,
        totalDepositedUSD: parseFloat(row.total_deposited_usd),
      }));
    } catch (err: any) {
      console.error('Failed to load users from Supabase:', err.message);
      return [];
    }
  }

  public static async saveUser(user: any): Promise<void> {
    try {
      await supabase.from('users').upsert({
        id: user.id,
        name: user.name,
        email: user.email,
        demo_balance: user.demoBalance,
        real_balance: user.realBalance,
        active_account_type: user.activeAccountType,
        currency: user.currency,
        vip_level: user.vipLevel,
        is_kyc_verified: user.isKycVerified,
        status: user.status,
        total_trades: user.totalTrades,
        total_deposited_usd: user.totalDepositedUSD,
        updated_at: new Date().toISOString(),
      });
    } catch (err: any) {
      console.error('Failed to save user to Supabase:', err.message);
    }
  }

  // --- Transactions ---
  public static async loadTransactions(): Promise<any[]> {
    try {
      const { data, error } = await supabase.from('transactions').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return (data || [])
        .filter((row) => !['SYSTEM_SETTINGS', 'USER_TOMBSTONE', 'USER_BANK_DETAILS', 'AUDIT_LOG', 'USER_AUTH', 'SUPPORT_TICKET'].includes(row.type))
        .map((row) => ({
          id: row.id,
          userId: row.user_id,
          type: row.type,
          amount: parseFloat(row.amount),
          currency: row.currency,
          amountUSD: parseFloat(row.amount_usd),
          status: row.status,
          timestamp: new Date(row.created_at).getTime(),
          paymentMethod: row.payment_method,
          reference: row.reference,
          utrNumber: row.utr_number,
          proofImage: row.proof_image,
          bankDetails: row.bank_details,
          promoCode: row.promo_code,
        }));
    } catch (err: any) {
      console.error('Failed to load transactions from Supabase:', err.message);
      return [];
    }
  }

  public static async saveTransaction(txn: any): Promise<void> {
    try {
      const { error } = await supabase.from('transactions').upsert({
        id: txn.id,
        user_id: txn.userId,
        type: txn.type,
        amount: txn.amount,
        currency: txn.currency,
        amount_usd: txn.amountUSD || (txn.currency === 'INR' ? txn.amount / 95 : txn.amount),
        status: txn.status,
        payment_method: txn.method || txn.paymentMethod || 'IMPS',
        reference: txn.reference || txn.utrNumber || txn.id || 'TX_REF',
        utr_number: txn.utrNumber || txn.reference,
        proof_image: txn.proofImage,
        bank_details: txn.bankDetails,
        promo_code: txn.promoCode,
        created_at: new Date(txn.timestamp || Date.now()).toISOString(),
      });
      if (error) console.error('Failed to save transaction to Supabase:', error.message);
    } catch (err: any) {
      console.error('Failed to save transaction to Supabase:', err.message);
    }
  }

  public static async deleteTransaction(txId: string): Promise<void> {
    try {
      const { error } = await supabase.from('transactions').delete().eq('id', txId);
      if (error) console.error('Failed to delete transaction from Supabase:', error.message);
    } catch (err: any) {
      console.error('Failed to delete transaction from Supabase:', err.message);
    }
  }

  public static async deleteUserDeposits(userId: string): Promise<void> {
    try {
      const { error } = await supabase.from('transactions').delete().eq('user_id', userId).eq('type', 'DEPOSIT');
      if (error) console.error('Failed to delete user deposits from Supabase:', error.message);
    } catch (err: any) {
      console.error('Failed to delete user deposits from Supabase:', err.message);
    }
  }

  // --- Trades ---
  public static async loadTrades(): Promise<any[]> {
    try {
      const { data, error } = await supabase.from('trades').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []).map((row) => ({
        id: row.id,
        userId: row.user_id,
        assetId: row.asset_id,
        direction: row.direction,
        amount: parseFloat(row.amount),
        duration: row.duration,
        entryPrice: parseFloat(row.entry_price),
        exitPrice: row.exit_price ? parseFloat(row.exit_price) : undefined,
        openTime: parseInt(row.open_time || row.entry_time, 10) || Date.now(),
        entryTime: parseInt(row.entry_time || row.open_time, 10) || Date.now(),
        expiryTime: parseInt(row.expiry_time, 10),
        status: row.status,
        payout: parseFloat(row.payout),
        profit: row.profit ? parseFloat(row.profit) : undefined,
        accountType: row.account_type,
      }));
    } catch (err: any) {
      console.error('Failed to load trades from Supabase:', err.message);
      return [];
    }
  }

  public static async saveTrade(trade: any): Promise<void> {
    try {
      await supabase.from('trades').upsert({
        id: trade.id,
        user_id: trade.userId,
        asset_id: trade.assetId,
        direction: trade.direction,
        amount: trade.amount,
        duration: trade.duration,
        entry_price: trade.entryPrice,
        exit_price: trade.exitPrice,
        entry_time: trade.openTime || trade.entryTime || Date.now(),
        expiry_time: trade.expiryTime,
        status: trade.status,
        payout: trade.payout,
        profit: trade.profit,
        account_type: trade.accountType || 'DEMO',
        created_at: new Date(trade.openTime || trade.entryTime || Date.now()).toISOString(),
      });
    } catch (err: any) {
      console.error('Failed to save trade to Supabase:', err.message);
    }
  }

  public static async deleteTrade(tradeId: string): Promise<void> {
    try {
      await supabase.from('trades').delete().eq('id', tradeId);
    } catch (err: any) {
      console.error('Failed to delete trade from Supabase:', err.message);
    }
  }

  public static async deleteUserTrades(userId: string): Promise<void> {
    try {
      await supabase.from('trades').delete().eq('user_id', userId);
    } catch (err: any) {
      console.error('Failed to delete user trades from Supabase:', err.message);
    }
  }

  public static async deleteUser(userId: string): Promise<boolean> {
    try {
      // 1. Record permanent tombstone in Supabase transactions table so reboots/container redeploys NEVER resurrect this account
      await supabase.from('transactions').upsert({
        id: `tombstone_${userId}`,
        user_id: 'usr_quotex_vip_99',
        type: 'USER_TOMBSTONE',
        amount: 0,
        currency: 'INR',
        amount_usd: 0,
        status: 'DELETED',
        payment_method: 'SYSTEM',
        reference: userId,
        promo_code: 'DELETED_USER_TOMBSTONE',
        created_at: new Date().toISOString(),
      });

      // 2. Mark status = 'DELETED' so any simultaneous queries discard it immediately
      await supabase.from('users').update({ status: 'DELETED' }).eq('id', userId);

      // 3. Delete child records first to prevent foreign key errors
      const { error: tErr } = await supabase.from('trades').delete().eq('user_id', userId);
      if (tErr) console.warn('[SUPABASE] Warning deleting trades for user:', tErr.message);

      const { error: txErr } = await supabase.from('transactions').delete().eq('user_id', userId).neq('type', 'USER_TOMBSTONE');
      if (txErr) console.warn('[SUPABASE] Warning deleting transactions for user:', txErr.message);

      // 4. Delete parent row from users table
      const { error: uErr } = await supabase.from('users').delete().eq('id', userId);
      if (uErr) {
        console.warn('[SUPABASE] Notice on row delete:', uErr.message);
      }
      return true;
    } catch (err: any) {
      console.error('Failed to delete user from Supabase:', err.message);
      return false;
    }
  }

  public static async loadDeletedUserIds(): Promise<string[]> {
    try {
      const { data, error } = await supabase
        .from('transactions')
        .select('reference')
        .eq('type', 'USER_TOMBSTONE');
      if (error) throw error;
      return (data || []).map((row) => row.reference).filter(Boolean);
    } catch (err: any) {
      console.warn('Failed to load deleted user tombstones from Supabase:', err.message);
      return [];
    }
  }

  // --- Payment Receiving Settings (Bank & UPI Details) ---
  public static async loadPaymentSettings(): Promise<any | null> {
    try {
      const { data, error } = await supabase
        .from('transactions')
        .select('bank_details')
        .eq('id', 'sys_payment_settings')
        .maybeSingle();
      if (error) throw error;
      return data?.bank_details || null;
    } catch (err: any) {
      console.warn('Failed to load payment settings from Supabase:', err.message);
      return null;
    }
  }

  public static async savePaymentSettings(settings: any): Promise<boolean> {
    try {
      const { error } = await supabase.from('transactions').upsert({
        id: 'sys_payment_settings',
        user_id: 'usr_quotex_vip_99',
        type: 'SYSTEM_SETTINGS',
        amount: 0,
        currency: 'INR',
        amount_usd: 0,
        status: 'ACTIVE',
        payment_method: 'SYSTEM',
        reference: 'PAYMENT_SETTINGS',
        bank_details: settings,
        created_at: new Date().toISOString(),
      });
      if (error) throw error;
      console.log('✅ Payment receiving bank account saved to Supabase (previous bank account deleted/replaced)!');
      return true;
    } catch (err: any) {
      console.error('Failed to save payment settings to Supabase:', err.message);
      return false;
    }
  }

  // --- Quotex Risk Engine Settings ---
  public static async loadRiskSettings(): Promise<any | null> {
    try {
      const { data, error } = await supabase
        .from('transactions')
        .select('bank_details')
        .eq('id', 'sys_risk_settings')
        .maybeSingle();
      if (error) throw error;
      return data?.bank_details || null;
    } catch (err: any) {
      return null;
    }
  }

  public static async saveRiskSettings(settings: any): Promise<boolean> {
    try {
      const { error } = await supabase.from('transactions').upsert({
        id: 'sys_risk_settings',
        user_id: 'usr_quotex_vip_99',
        type: 'SYSTEM_SETTINGS',
        amount: 0,
        currency: 'INR',
        amount_usd: 0,
        status: 'ACTIVE',
        payment_method: 'SYSTEM',
        reference: 'RISK_SETTINGS',
        bank_details: settings,
        created_at: new Date().toISOString(),
      });
      if (error) throw error;
      return true;
    } catch (err: any) {
      console.error('Failed to save risk settings to Supabase:', err.message);
      return false;
    }
  }

  // --- Platform Metrics (Volume & Cumulative Stats) ---
  public static async loadPlatformMetrics(): Promise<{ totalVolumeUSD?: number } | null> {
    try {
      const { data, error } = await supabase
        .from('transactions')
        .select('bank_details')
        .eq('id', 'sys_platform_metrics')
        .maybeSingle();
      if (error) throw error;
      return data?.bank_details || null;
    } catch (err: any) {
      return null;
    }
  }

  // --- Asset Payout Margins & 99% Fixed Return Settings ---
  public static async loadPayoutSettings(): Promise<{ fixed99?: boolean; customPayouts?: Record<string, number> } | null> {
    try {
      const { data, error } = await supabase
        .from('transactions')
        .select('bank_details')
        .eq('id', 'sys_payout_settings')
        .maybeSingle();
      if (error) throw error;
      return data?.bank_details || null;
    } catch {
      return null;
    }
  }

  public static async savePayoutSettings(settings: { fixed99: boolean; customPayouts: Record<string, number> }): Promise<boolean> {
    try {
      const { error } = await supabase.from('transactions').upsert({
        id: 'sys_payout_settings',
        user_id: 'usr_quotex_vip_99',
        type: 'SYSTEM_SETTINGS',
        amount: settings.fixed99 ? 99 : 0,
        currency: 'USD',
        amount_usd: settings.fixed99 ? 99 : 0,
        status: 'ACTIVE',
        payment_method: 'SYSTEM',
        reference: 'PAYOUT_SETTINGS',
        bank_details: settings,
        created_at: new Date().toISOString(),
      });
      if (error) throw error;
      return true;
    } catch {
      return false;
    }
  }

  public static async savePlatformMetrics(metrics: { totalVolumeUSD: number }): Promise<boolean> {
    try {
      const { error } = await supabase.from('transactions').upsert({
        id: 'sys_platform_metrics',
        user_id: 'usr_quotex_vip_99',
        type: 'SYSTEM_SETTINGS',
        amount: metrics.totalVolumeUSD || 0,
        currency: 'USD',
        amount_usd: metrics.totalVolumeUSD || 0,
        status: 'ACTIVE',
        payment_method: 'SYSTEM',
        reference: 'PLATFORM_METRICS',
        bank_details: metrics,
        created_at: new Date().toISOString(),
      });
      if (error) throw error;
      return true;
    } catch (err: any) {
      return false;
    }
  }

  // --- Audit Logs (Manager & Admin Activity History) ---
  public static async loadAuditLogs(): Promise<any[]> {
    try {
      const { data, error } = await supabase
        .from('transactions')
        .select('bank_details')
        .eq('type', 'AUDIT_LOG')
        .order('created_at', { ascending: false })
        .limit(300);
      if (error) throw error;
      return (data || []).map((row: any) => row.bank_details).filter(Boolean);
    } catch (err: any) {
      console.error('Failed to load audit logs from Supabase:', err.message);
      return [];
    }
  }

  public static async saveAuditLog(entry: any): Promise<boolean> {
    try {
      const auditId = entry.id ? (entry.id.startsWith('aud_') ? entry.id : `aud_${entry.id}`) : `aud_${Date.now()}`;
      const { error } = await supabase.from('transactions').upsert({
        id: auditId,
        user_id: entry.targetId || 'usr_quotex_vip_99',
        type: 'AUDIT_LOG',
        amount: 0,
        currency: 'INR',
        amount_usd: 0,
        status: 'COMPLETED',
        payment_method: entry.actorRole || 'MANAGER',
        reference: entry.action || 'AUDIT_ACTION',
        bank_details: entry,
        created_at: new Date(entry.timestamp || Date.now()).toISOString(),
      });
      if (error) throw error;
      return true;
    } catch (err: any) {
      return false;
    }
  }

  // --- User Saved Withdrawal Bank Details ---
  public static async saveUserBankDetails(userId: string, bankDetails: any): Promise<boolean> {
    try {
      const { error } = await supabase.from('transactions').upsert({
        id: `bank_details_${userId}`,
        user_id: userId,
        type: 'USER_BANK_DETAILS',
        amount: 0,
        currency: 'INR',
        amount_usd: 0,
        status: 'ACTIVE',
        payment_method: 'SYSTEM',
        reference: 'USER_BANK_DETAILS',
        bank_details: bankDetails,
        created_at: new Date().toISOString(),
      });
      if (error) throw error;
      return true;
    } catch (err: any) {
      return false;
    }
  }

  public static async loadUserBankDetails(userId: string): Promise<any | null> {
    try {
      const { data, error } = await supabase
        .from('transactions')
        .select('bank_details')
        .eq('id', `bank_details_${userId}`)
        .maybeSingle();
      if (error) throw error;
      return data?.bank_details || null;
    } catch (err: any) {
      return null;
    }
  }

  // --- Coupons ---
  public static async loadCoupons(): Promise<any[]> {
    try {
      const { data, error } = await supabase.from('coupons').select('*');
      if (error) throw error;
      return (data || []).map((row) => {
        const minUsd = parseFloat(row.min_deposit_usd);
        const maxUsd = parseFloat(row.max_bonus_usd);
        let minInr = Math.round(minUsd * 95);
        let maxInr = Math.round(maxUsd * 95);

        // Clean integer INR milestones for standard named codes
        if (row.code === 'GROW10K') { minInr = 10000; maxInr = 1000; }
        else if (row.code === 'GROW50K') { minInr = 50000; maxInr = 5000; }
        else if (row.code === 'GROW100K') { minInr = 100000; maxInr = 12000; }
        else if (row.code === 'GROW500K') { minInr = 500000; maxInr = 75000; }
        else if (row.code === 'GROW1M') { minInr = 1000000; maxInr = 200000; }
        else if (row.code === 'WELCOME50') { minInr = 500; maxInr = 25000; }
        else if (row.code === 'VIP100') { minInr = 2500; maxInr = 50000; }
        else if (row.code === 'FXTRADE50') { minInr = 1000; maxInr = 10000; }

        return {
          id: `cpn_${row.code}`,
          code: row.code,
          bonusPercentage: parseFloat(row.bonus_percentage),
          minDepositUSD: minUsd,
          maxBonusUSD: maxUsd,
          minDepositINR: minInr,
          maxBonusINR: maxInr,
          isActive: row.is_active,
          usageCount: row.total_uses,
          maxUsage: 500,
          createdAt: new Date(row.created_at).getTime(),
        };
      });
    } catch (err: any) {
      console.error('Failed to load coupons from Supabase:', err.message);
      return [];
    }
  }

  public static async saveCoupon(coupon: any): Promise<void> {
    try {
      await supabase.from('coupons').upsert({
        code: coupon.code,
        bonus_percentage: coupon.bonusPercentage,
        min_deposit_usd: coupon.minDepositUSD,
        max_bonus_usd: coupon.maxBonusUSD,
        is_active: coupon.isActive,
        total_uses: coupon.usageCount || 0,
      });
    } catch (err: any) {
      console.error('Failed to save coupon to Supabase:', err.message);
    }
  }

  public static async deleteCoupon(code: string): Promise<void> {
    try {
      await supabase.from('coupons').delete().eq('code', code);
    } catch (err: any) {
      console.error('Failed to delete coupon from Supabase:', err.message);
    }
  }

  // --- Persistent User Authentication Credentials (Password & Phone & Extended Profile) ---
  public static async saveUserAuth(userId: string, authData: {
    password?: string;
    phone?: string;
    role?: string;
    customRiskSettings?: any;
    kycStatus?: string;
    kycData?: any;
    aadhaarNumber?: string;
    savedBankDetails?: any;
    requiredDepositTurnover?: number;
    completedDepositTurnover?: number;
    lockedBonusBalance?: number;
    requiredBonusTurnover?: number;
    completedBonusTurnover?: number;
    referralCode?: string;
    referredBy?: string;
    dailyStreak?: number;
    lastCheckInDate?: string;
  }): Promise<boolean> {
    try {
      if (!userId) return false;
      const { error } = await supabase.from('transactions').upsert({
        id: `auth_${userId}`,
        user_id: userId,
        type: 'USER_AUTH',
        amount: 0,
        currency: 'INR',
        amount_usd: 0,
        status: 'ACTIVE',
        payment_method: 'SYSTEM',
        reference: 'USER_AUTH_CREDENTIALS',
        bank_details: {
          password: authData.password,
          phone: authData.phone,
          role: authData.role,
          customRiskSettings: authData.customRiskSettings,
          kycStatus: authData.kycStatus,
          kycData: authData.kycData,
          aadhaarNumber: authData.aadhaarNumber,
          savedBankDetails: authData.savedBankDetails,
          requiredDepositTurnover: authData.requiredDepositTurnover,
          completedDepositTurnover: authData.completedDepositTurnover,
          lockedBonusBalance: authData.lockedBonusBalance,
          requiredBonusTurnover: authData.requiredBonusTurnover,
          completedBonusTurnover: authData.completedBonusTurnover,
          referralCode: authData.referralCode,
          referredBy: authData.referredBy,
          dailyStreak: authData.dailyStreak,
          lastCheckInDate: authData.lastCheckInDate,
          updatedAt: Date.now(),
        },
        created_at: new Date().toISOString(),
      });
      if (error) {
        console.error(`[SUPABASE] Failed to save user auth for ${userId}:`, error.message);
        return false;
      }
      return true;
    } catch (err: any) {
      console.error(`[SUPABASE] Error saving user auth for ${userId}:`, err.message);
      return false;
    }
  }

  public static async loadAllUserAuth(): Promise<Map<string, {
    password?: string;
    phone?: string;
    role?: string;
    customRiskSettings?: any;
    kycStatus?: string;
    kycData?: any;
    aadhaarNumber?: string;
    savedBankDetails?: any;
    requiredDepositTurnover?: number;
    completedDepositTurnover?: number;
    lockedBonusBalance?: number;
    requiredBonusTurnover?: number;
    completedBonusTurnover?: number;
    referralCode?: string;
    referredBy?: string;
    dailyStreak?: number;
    lastCheckInDate?: string;
    updatedAt?: number;
  }>> {
    const authMap = new Map<string, any>();
    try {
      const { data, error } = await supabase
        .from('transactions')
        .select('user_id, bank_details')
        .eq('type', 'USER_AUTH');
      if (error) {
        console.warn('[SUPABASE] Warning loading user auth credentials:', error.message);
        return authMap;
      }
      for (const row of data || []) {
        if (row.user_id && row.bank_details) {
          authMap.set(row.user_id, row.bank_details);
        }
      }
      console.log(`[SUPABASE] Successfully loaded persistent credentials for ${authMap.size} user accounts.`);
    } catch (err: any) {
      console.warn('[SUPABASE] Failed to load all user auth records:', err.message);
    }
    return authMap;
  }

  // --- Support Tickets Persistent History ---
  public static async saveSupportTicket(ticket: any): Promise<boolean> {
    try {
      if (!ticket?.id) return false;
      const { error } = await supabase.from('transactions').upsert({
        id: ticket.id,
        user_id: ticket.userId,
        type: 'SUPPORT_TICKET',
        amount: 0,
        currency: 'INR',
        amount_usd: 0,
        status: ticket.status,
        payment_method: ticket.category,
        reference: ticket.subject,
        bank_details: ticket,
        created_at: new Date(ticket.createdAt || Date.now()).toISOString(),
      });
      if (error) {
        console.warn('[SUPABASE] Failed to save support ticket:', error.message);
        return false;
      }
      return true;
    } catch (err: any) {
      console.warn('[SUPABASE] Error saving support ticket:', err.message);
      return false;
    }
  }

  public static async loadSupportTickets(): Promise<any[]> {
    try {
      const { data, error } = await supabase
        .from('transactions')
        .select('bank_details')
        .eq('type', 'SUPPORT_TICKET')
        .order('created_at', { ascending: false });
      if (error) {
        console.warn('[SUPABASE] Failed to load support tickets:', error.message);
        return [];
      }
      return (data || [])
        .map((row) => row.bank_details)
        .filter((t) => Boolean(t && t.id));
    } catch (err: any) {
      console.warn('[SUPABASE] Error loading support tickets:', err.message);
      return [];
    }
  }

  // --- Daily Keep-Alive Heartbeat (prevents Supabase free-tier inactivity pause) ---
  private static keepAliveTimer: NodeJS.Timeout | null = null;

  public static async keepAlive(): Promise<boolean> {
    if (!hasValidSupabaseConfig) return false;
    try {
      await supabase.from('users').select('id').limit(1);
      const { error } = await supabase.from('transactions').upsert({
        id: 'sys_daily_heartbeat',
        user_id: 'system',
        type: 'SYSTEM_SETTINGS',
        amount: 0,
        currency: 'INR',
        amount_usd: 0,
        status: 'ACTIVE',
        payment_method: 'SYSTEM',
        reference: 'DAILY_KEEPALIVE',
        bank_details: {
          lastPingAt: Date.now(),
          date: new Date().toISOString().slice(0, 10),
          status: 'ACTIVE',
        },
        created_at: new Date().toISOString(),
      });
      if (error) {
        console.warn('[SUPABASE] Keep-alive heartbeat warning:', error.message);
        return false;
      }
      console.log(`💚 [SUPABASE] Daily keep-alive heartbeat synced (${new Date().toISOString().slice(0, 10)})`);
      return true;
    } catch (err: any) {
      console.warn('[SUPABASE] Keep-alive heartbeat error:', err.message);
      return false;
    }
  }

  public static startKeepAliveSchedule() {
    if (!hasValidSupabaseConfig || this.keepAliveTimer) return;
    setTimeout(() => {
      this.keepAlive().catch(() => {});
    }, 5000).unref();
    // Run every 12 hours to guarantee daily activity
    this.keepAliveTimer = setInterval(() => {
      this.keepAlive().catch(() => {});
    }, 12 * 60 * 60 * 1000);
    this.keepAliveTimer.unref();
  }
}

