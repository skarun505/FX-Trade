import React, { useState } from 'react';
import { useTrading } from '../context/TradingContext';
import { CURRENCY_CONFIGS, formatCurrency } from '../utils/currency';
import { apiUrl, getAuthHeaders } from '../utils/api';
import {
  X,
  ShieldCheck,
  RefreshCw,
  LogOut,
  Moon,
  Sun,
  Volume2,
  VolumeX,
  Copy,
  Check,
  ChevronRight,
  Flame,
  Gift,
  CheckCircle2,
  MessageSquare,
} from 'lucide-react';

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenKycModal: () => void;
  onOpenCashierModal: () => void;
  onOpenCurrencyModal: () => void;
  onOpenSupportModal?: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  onClose,
  onOpenKycModal,
  onOpenCashierModal,
  onOpenCurrencyModal,
  onOpenSupportModal,
}) => {
  const {
    account,
    tradeHistory,
    resetDemoBalance,
    theme,
    toggleTheme,
    isMuted,
    toggleMute,
  } = useTrading();

  const settledTrades = (tradeHistory || []).filter((t) => t.status === 'WON' || t.status === 'LOST');
  const wonTrades = settledTrades.filter((t) => t.status === 'WON').length;
  const winRatePct = settledTrades.length > 0 ? Math.round((wonTrades / settledTrades.length) * 100) : 0;
  const netPnl = settledTrades.reduce((sum, t) => {
    if (t.status === 'WON') return sum + (t.profit ?? 0);
    return sum - t.amount;
  }, 0);
  const assetStats: Record<string, number> = {};
  for (const t of settledTrades) {
    assetStats[t.assetId] = (assetStats[t.assetId] || 0) + (t.status === 'WON' ? (t.profit ?? 0) : -t.amount);
  }
  const bestAssetEntry = Object.entries(assetStats).sort((a, b) => b[1] - a[1])[0];

  const isLight = theme === 'light';
  const [copiedId, setCopiedId] = useState(false);
  const [copiedReferral, setCopiedReferral] = useState(false);
  const [isRefilling, setIsRefilling] = useState(false);
  const [isClaimingStreak, setIsClaimingStreak] = useState(false);
  const [streakMsg, setStreakMsg] = useState<string | null>(null);
  const [localStreak, setLocalStreak] = useState<number>(account.dailyStreak || 0);

  if (!isOpen) return null;

  const referralCode = account.referralCode || `FXT-${(account.id || 'TRADER').slice(-6).toUpperCase()}`;

  const handleCopyReferral = () => {
    navigator.clipboard.writeText(referralCode);
    setCopiedReferral(true);
    setTimeout(() => setCopiedReferral(false), 2000);
  };

  const handleClaimDailyStreak = async () => {
    if (!account.id) return;
    setIsClaimingStreak(true);
    setStreakMsg(null);
    try {
      const res = await fetch(apiUrl('/api/user/daily-checkin'), {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ userId: account.id }),
      });
      const data = await res.json();
      if (data.dailyStreak !== undefined) setLocalStreak(data.dailyStreak);
      setStreakMsg(data.message || 'Check-in recorded!');
    } catch {
      setStreakMsg('Unable to check in right now.');
    } finally {
      setIsClaimingStreak(false);
    }
  };

  const handleCopyId = () => {
    navigator.clipboard.writeText(account.id);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const handleRefillDemo = () => {
    setIsRefilling(true);
    resetDemoBalance();
    setTimeout(() => setIsRefilling(false), 800);
  };

  const handleLogout = async () => {
    if (!confirm('Are you sure you want to log out of your trading terminal?')) return;
    try {
      const token =
        sessionStorage.getItem('fxtrade_tab_token') ||
        localStorage.getItem('fxtrade_trader_token') ||
        localStorage.getItem('fxtrade_auth_token');
      await fetch(apiUrl('/api/auth/logout'), {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ token, userId: account.id }),
      });
    } catch {}
    localStorage.removeItem('quotex_trader_user');
    localStorage.removeItem('quotex_current_user');
    localStorage.removeItem('fxtrade_trader_token');
    localStorage.removeItem('fxtrade_auth_token');
    sessionStorage.removeItem('fxtrade_tab_token');
    window.history.pushState({}, '', '/login');
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  const initials = account.name
    ? account.name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()
    : 'TR';

  const isKycApproved = account.isKycVerified || account.kycStatus === 'APPROVED';
  const isKycPending = account.kycStatus === 'PENDING';
  const curr = CURRENCY_CONFIGS[account.currency] || CURRENCY_CONFIGS.USD;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md animate-in fade-in select-none">
      <div className={`w-full max-w-md rounded-3xl border shadow-2xl overflow-hidden flex flex-col max-h-[92dvh] transition-colors ${
        isLight ? 'bg-white border-slate-200 text-slate-800' : 'bg-[#151a26] border-[#293246] text-white'
      }`}>
        {/* Header */}
        <div className={`px-5 py-4 border-b flex items-center justify-between ${
          isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#1a2130] border-[#293246]'
        }`}>
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-400 text-slate-950 font-black flex items-center justify-center shadow-lg shadow-emerald-500/20 text-sm">
              {initials}
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-base font-black truncate max-w-[180px]">{account.name}</h3>
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 uppercase">
                  {account.vipLevel || 'VIP'}
                </span>
              </div>
              <p className={`text-xs ${isLight ? 'text-slate-500' : 'text-gray-400'}`}>
                FX Trade Verified Institutional Trader
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className={`p-2 rounded-xl transition ${
              isLight ? 'text-slate-400 hover:text-slate-700 hover:bg-slate-200' : 'text-gray-400 hover:text-white hover:bg-white/10'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Account Identifiers */}
          <div className={`p-4 rounded-2xl border space-y-2.5 ${
            isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#10141f] border-[#252c40]'
          }`}>
            <div className="flex items-center justify-between text-xs">
              <span className="text-gray-400">Account ID:</span>
              <button
                type="button"
                onClick={handleCopyId}
                className="font-mono font-bold flex items-center space-x-1.5 text-sky-400 hover:text-sky-300 transition"
              >
                <span>{account.id}</span>
                {copiedId ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 opacity-70" />}
              </button>
            </div>

            {account.email && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-gray-400">Email:</span>
                <span className="font-medium truncate max-w-[200px]">{account.email}</span>
              </div>
            )}

            {account.phone && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-gray-400">Mobile:</span>
                <span className="font-mono font-medium">{account.phone}</span>
              </div>
            )}

            <div className="flex items-center justify-between text-xs pt-1 border-t border-white/5">
              <span className="text-gray-400">Base Currency:</span>
              <button
                onClick={() => {
                  onClose();
                  onOpenCurrencyModal();
                }}
                className="flex items-center space-x-1.5 text-xs font-bold text-sky-400 hover:underline"
              >
                <span>{curr.flag} {curr.code} ({curr.symbol})</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Trader Performance Analytics */}
          <div className={`p-4 rounded-2xl border space-y-2.5 ${
            isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#10141f] border-[#252c40]'
          }`}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">Trader Performance</span>
              <span className={`text-[11px] font-bold ${winRatePct >= 50 ? 'text-emerald-400' : 'text-amber-400'}`}>
                {winRatePct}% Win Rate
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className={`p-2 rounded-xl ${isLight ? 'bg-white' : 'bg-[#171c2b]'}`}>
                <div className="text-[10px] text-gray-400">Trades</div>
                <div className="text-xs font-extrabold">{settledTrades.length}</div>
              </div>
              <div className={`p-2 rounded-xl ${isLight ? 'bg-white' : 'bg-[#171c2b]'}`}>
                <div className="text-[10px] text-gray-400">Net P&amp;L</div>
                <div className={`text-xs font-extrabold ${netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {netPnl >= 0 ? '+' : ''}{formatCurrency(netPnl, account.currency)}
                </div>
              </div>
              <div className={`p-2 rounded-xl ${isLight ? 'bg-white' : 'bg-[#171c2b]'}`}>
                <div className="text-[10px] text-gray-400">Top Asset</div>
                <div className="text-xs font-extrabold truncate">{bestAssetEntry ? bestAssetEntry[0].replace('_OTC', '') : '—'}</div>
              </div>
            </div>
          </div>

          {/* Aadhaar Identity KYC Section */}
          <div className={`p-4 rounded-2xl border ${
            isKycApproved
              ? 'bg-emerald-500/10 border-emerald-500/30'
              : isKycPending
              ? 'bg-amber-500/10 border-amber-500/30'
              : 'bg-rose-500/10 border-rose-500/30'
          }`}>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center space-x-2">
                <ShieldCheck className={`w-4 h-4 ${
                  isKycApproved ? 'text-emerald-400' : isKycPending ? 'text-amber-400' : 'text-rose-400'
                }`} />
                <span className="text-xs font-bold uppercase tracking-wider">
                  Aadhaar Identity KYC
                </span>
              </div>
              <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                isKycApproved
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                  : isKycPending
                  ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                  : 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
              }`}>
                {isKycApproved ? 'VERIFIED' : isKycPending ? 'CONFIRMATION PENDING' : 'NOT VERIFIED'}
              </span>
            </div>

            {isKycApproved ? (
              <div>
                <p className="text-xs text-gray-300">
                  Your identity has been fully verified. Real account instant payouts and settlements are unlocked.
                </p>
                {account.aadhaarNumber && (
                  <div className="mt-2 text-xs font-mono font-bold text-emerald-400 bg-black/25 px-2.5 py-1 rounded-lg border border-emerald-500/20 inline-block">
                    Aadhaar: {account.aadhaarNumber}
                  </div>
                )}
              </div>
            ) : isKycPending ? (
              <div className="space-y-2">
                <p className="text-xs text-gray-300">
                  Your Aadhaar number and front/back documents have been submitted. Our compliance team is verifying your profile.
                </p>
                <div className="text-[11px] font-mono text-amber-400">
                  Aadhaar: {account.aadhaarNumber || 'Submitted on terminal'}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-gray-300">
                  Identity verification is required for full cashier withdrawals and higher limits.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenKycModal();
                  }}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-xs transition shadow-md flex items-center justify-center space-x-1.5"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Submit Aadhaar Verification (KYC)</span>
                </button>
              </div>
            )}
          </div>

          {/* 3-Step Onboarding, Daily Streak & Referral Rewards */}
          <div className={`p-4 rounded-2xl border space-y-3 ${
            isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#10141f] border-[#252c40]'
          }`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-emerald-400">
                Trader Onboarding &amp; Rewards
              </span>
              <span className="text-[10px] font-bold text-gray-400">
                {[account.totalTrades >= 3, isKycApproved, account.totalDepositedUSD >= 10].filter(Boolean).length}/3 Done
              </span>
            </div>

            <div className="space-y-1.5 text-xs">
              {[
                { label: 'Place 3 Practice or Live Trades', done: account.totalTrades >= 3 },
                { label: 'Complete Aadhaar KYC Verification', done: isKycApproved },
                { label: 'Make First Deposit ($10+ / ₹950+)', done: account.totalDepositedUSD >= 10 },
              ].map((step) => (
                <div key={step.label} className="flex items-center space-x-2">
                  <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${step.done ? 'text-emerald-400' : 'text-gray-500'}`} />
                  <span className={step.done ? 'line-through text-gray-400' : ''}>{step.label}</span>
                </div>
              ))}
            </div>

            {/* Daily Check-In Streak */}
            <div className="pt-2 border-t border-white/5 flex items-center justify-between gap-2">
              <div className="flex items-center space-x-2">
                <Flame className="w-4 h-4 text-amber-400 shrink-0" />
                <div>
                  <div className="text-xs font-bold">Daily Streak: {localStreak} Day(s)</div>
                  <div className="text-[10px] text-gray-400">Day 7 awards a 3x-wagered bonus</div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleClaimDailyStreak}
                disabled={isClaimingStreak}
                className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] shrink-0 transition"
              >
                {isClaimingStreak ? 'Checking...' : 'Check In'}
              </button>
            </div>
            {streakMsg && (
              <div className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg px-2.5 py-1.5">
                {streakMsg}
              </div>
            )}

            {/* Referral Invite Code */}
            <div className="pt-2 border-t border-white/5 flex items-center justify-between gap-2">
              <div className="flex items-center space-x-2 min-w-0">
                <Gift className="w-4 h-4 text-sky-400 shrink-0" />
                <div className="truncate">
                  <div className="text-[10px] text-gray-400 font-bold uppercase">Your Referral Code</div>
                  <div className="text-xs font-mono font-black text-sky-400 truncate">{referralCode}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyReferral}
                className="px-2.5 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 font-bold text-[11px] flex items-center space-x-1 shrink-0"
              >
                {copiedReferral ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedReferral ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            {onOpenSupportModal && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSupportModal();
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-400 font-black text-xs flex items-center justify-center space-x-2 transition"
              >
                <MessageSquare className="w-4 h-4" />
                <span>Open Support Tickets &amp; Live Chat</span>
              </button>
            )}
          </div>

          {/* Account Balances Card with Demo Refill */}
          <div className={`p-4 rounded-2xl border space-y-3 ${
            isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#10141f] border-[#252c40]'
          }`}>
            <span className="text-xs font-black uppercase tracking-wider text-gray-400 block">
              Trading Balances
            </span>

            {/* Real Balance Row */}
            <div className="flex items-center justify-between p-3 rounded-xl bg-black/25 border border-white/5">
              <div>
                <div className="text-xs font-bold text-gray-300">Live Real Account</div>
                <div className="text-base font-black text-emerald-400 mono-num mt-0.5">
                  {formatCurrency(account.realBalance, account.currency)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCashierModal();
                }}
                className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition shadow"
              >
                + Deposit
              </button>
            </div>

            {/* Demo Balance Row with Refill Button */}
            <div className="flex items-center justify-between p-3 rounded-xl bg-black/25 border border-white/5">
              <div>
                <div className="text-xs font-bold text-gray-300">Practice Demo Account</div>
                <div className="text-base font-black text-amber-400 mono-num mt-0.5">
                  {formatCurrency(account.demoBalance, account.currency)}
                </div>
              </div>
              <button
                type="button"
                onClick={handleRefillDemo}
                title="Refill practice demo balance back to default"
                className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 font-bold text-xs transition flex items-center space-x-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefilling ? 'animate-spin' : ''}`} />
                <span>Refill</span>
              </button>
            </div>
          </div>

          {/* App Preferences */}
          <div className={`p-4 rounded-2xl border space-y-2.5 ${
            isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#10141f] border-[#252c40]'
          }`}>
            <span className="text-xs font-black uppercase tracking-wider text-gray-400 block mb-1">
              Terminal Settings
            </span>

            <div className="flex items-center justify-between text-xs">
              <span className="text-gray-300">Terminal Theme</span>
              <button
                onClick={toggleTheme}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition ${
                  isLight ? 'bg-white border-slate-300 text-slate-700' : 'bg-white/5 border-white/10 text-white'
                }`}
              >
                {isLight ? <Sun className="w-3.5 h-3.5 text-amber-500" /> : <Moon className="w-3.5 h-3.5 text-sky-400" />}
                <span>{isLight ? 'Light' : 'Dark'}</span>
              </button>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-gray-300">Audio Sound Effects</span>
              <button
                onClick={toggleMute}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition ${
                  isLight ? 'bg-white border-slate-300 text-slate-700' : 'bg-white/5 border-white/10 text-white'
                }`}
              >
                {isMuted ? <VolumeX className="w-3.5 h-3.5 text-gray-400" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
                <span>{isMuted ? 'Muted' : 'Sound ON'}</span>
              </button>
            </div>
          </div>

          {/* Logout Action */}
          <button
            type="button"
            onClick={handleLogout}
            className="w-full py-3 rounded-2xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 border border-rose-500/30 text-xs font-bold transition flex items-center justify-center space-x-2"
          >
            <LogOut className="w-4 h-4" />
            <span>Log Out of Trading Terminal</span>
          </button>
        </div>
      </div>
    </div>
  );
};
