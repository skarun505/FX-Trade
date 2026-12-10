import React, { useState, useEffect } from 'react';
import { useTrading } from '../context/TradingContext';
import { CURRENCY_CONFIGS, formatCurrency, getQuickAmountChips } from '../utils/currency';
import { ArrowUp, ArrowDown, Clock, Plus, Minus } from 'lucide-react';

const DURATION_PRESETS = [
  { label: '5s', seconds: 5 },
  { label: '15s', seconds: 15 },
  { label: '30s', seconds: 30 },
  { label: '1m', seconds: 60 },
  { label: '5m', seconds: 300 },
  { label: '10m', seconds: 600 },
  { label: '15m', seconds: 900 },
  { label: '30m', seconds: 1800 },
  { label: '45m', seconds: 2700 },
];

export const OrderPanel: React.FC = () => {
  const { selectedAsset, placeTrade, account, theme, sentiment } = useTrading();
  const [duration, setDuration] = useState<number>(60);
  const [confirmBeforeTrade, setConfirmBeforeTrade] = useState<boolean>(() => {
    try {
      return localStorage.getItem('fxt_confirm_trade') === 'true';
    } catch {
      return false;
    }
  });
  const [pendingDirection, setPendingDirection] = useState<'UP' | 'DOWN' | null>(null);

  const toggleConfirmBeforeTrade = () => {
    setConfirmBeforeTrade((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('fxt_confirm_trade', String(next));
      } catch {}
      setPendingDirection(null);
      return next;
    });
  };

  const isLight = theme === 'light';
  const curr = CURRENCY_CONFIGS[account.currency] || CURRENCY_CONFIGS.USD;
  const quickChips = getQuickAmountChips(account.currency);
  const [amount, setAmount] = useState<number>(() => quickChips[0] || (account.currency === 'INR' ? 500 : 50));

  // Automatically adjust amount to default chip when currency switches
  useEffect(() => {
    const primaryChip = quickChips[0] || (account.currency === 'INR' ? 500 : 50);
    setAmount(primaryChip);
  }, [account.currency]);

  // Default to 99% fixed return
  const payout = selectedAsset?.payout ?? 99;
  const profit = Number((amount * (payout / 100)).toFixed(2));
  const totalReturn = Number((amount + profit).toFixed(2));

  const bullPct = sentiment?.bullPercent ?? 68;
  const bearPct = sentiment?.bearPercent ?? 32;

  const currentBalance = account.activeAccountType === 'DEMO' ? account.demoBalance : account.realBalance;
  const isInsufficient = isNaN(amount) || currentBalance < amount || amount <= 0;

  const getCurrencyStep = (code: string) => {
    switch (code) {
      case 'INR': return 100;
      case 'IDR': return 50000;
      case 'JPY': return 500;
      case 'NGN': return 5000;
      case 'BRL':
      case 'TRY':
      case 'AED': return 25;
      default: return 5;
    }
  };

  const handleAdjustAmount = (multiplier: number) => {
    const step = getCurrencyStep(account.currency);
    const validAmount = isNaN(amount) || amount <= 0 ? step : amount;
    const newAmount = Math.max(step, validAmount + multiplier * step);
    setAmount(newAmount);
  };

  const handleSetQuickLocalAmount = (localAmount: number) => {
    if (localAmount > 0) {
      setAmount(localAmount);
    }
  };

  const handlePercentOfBalance = (percent: number) => {
    if (currentBalance <= 0) return;
    const step = getCurrencyStep(account.currency);
    const calculated = (currentBalance * percent) / 100;
    setAmount(Math.max(step, Math.round(calculated)));
  };

  const handleTrade = (direction: 'UP' | 'DOWN') => {
    if (isInsufficient) return;
    if (confirmBeforeTrade && pendingDirection !== direction) {
      setPendingDirection(direction);
      return;
    }
    setPendingDirection(null);
    const finalAmount = Math.max(1, Number(amount.toFixed(2)));
    placeTrade(direction, finalAmount, duration);
  };

  // Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;

      if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') {
        e.preventDefault();
        handleTrade('UP');
      } else if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') {
        e.preventDefault();
        handleTrade('DOWN');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [amount, duration, isInsufficient, currentBalance]);

  return (
    <>
      {/* ================= DESKTOP ORDER PANEL (lg:flex) ================= */}
      <div className={`hidden lg:flex w-80 border-l p-5 flex-col justify-between select-none transition-colors duration-200 ${
        isLight ? 'bg-white border-slate-200 text-slate-800' : 'bg-[#181c27] border-[#2e354b] text-white'
      }`}>
        <div className="space-y-5">
          {/* Time Selector */}
          <div>
            <div className="flex items-center justify-between text-xs font-semibold mb-2">
              <span className={`flex items-center space-x-1.5 ${isLight ? 'text-slate-500' : 'text-gray-400'}`}>
                <Clock className="w-3.5 h-3.5" />
                <span>Expiry Duration</span>
              </span>
              <span className={`font-bold ${isLight ? 'text-slate-800' : 'text-gray-200'}`}>{duration}s</span>
            </div>

            <div className={`grid grid-cols-5 gap-1.5 p-1.5 rounded-xl border transition-colors ${
              isLight ? 'bg-slate-100 border-slate-200' : 'bg-[#121620] border-[#2e354b]'
            }`}>
              {DURATION_PRESETS.map((preset) => (
                <button
                  key={preset.seconds}
                  onClick={() => setDuration(preset.seconds)}
                  className={`py-2 rounded-lg text-xs font-bold transition ${
                    duration === preset.seconds
                      ? (isLight
                          ? 'bg-emerald-600 text-white shadow-md'
                          : 'bg-[#222838] text-emerald-400 shadow-md border border-emerald-500/30')
                      : (isLight ? 'text-slate-600 hover:text-slate-900' : 'text-gray-400 hover:text-gray-200')
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Investment Amount */}
          <div>
            <div className="flex items-center justify-between text-xs font-semibold mb-2">
              <span className={isLight ? 'text-slate-600' : 'text-gray-400'}>Investment Amount</span>
              <span className={`text-[11px] font-mono font-bold ${isLight ? 'text-slate-800' : 'text-gray-300'}`}>
                {formatCurrency(amount, account.currency)}
              </span>
            </div>

            <div className={`flex items-center border rounded-2xl px-3 py-2 transition-colors ${
              isLight ? 'bg-slate-100 border-slate-200' : 'bg-[#121620] border-[#2e354b]'
            }`}>
              <button
                type="button"
                onClick={() => handleAdjustAmount(-1)}
                className={`p-2 rounded-xl transition ${
                  isLight ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-200' : 'text-gray-400 hover:text-white hover:bg-[#222838]'
                }`}
              >
                <Minus className="w-4 h-4" />
              </button>
              <div className="flex-1 text-center">
                <span className={`text-sm font-bold mr-1 ${isLight ? 'text-slate-500' : 'text-gray-400'}`}>{curr.symbol}</span>
                <input
                  type="number"
                  inputMode="decimal"
                  pattern="[0-9]*"
                  value={amount || ''}
                  placeholder="500"
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw === '') {
                      setAmount(0);
                      return;
                    }
                    const val = parseFloat(raw);
                    if (!isNaN(val) && val >= 0) {
                      setAmount(val);
                    }
                  }}
                  className={`w-32 bg-transparent text-center text-xl font-black mono-num focus:outline-none ${
                    isLight ? 'text-slate-900' : 'text-white'
                  }`}
                />
              </div>
              <button
                type="button"
                onClick={() => handleAdjustAmount(1)}
                className={`p-2 rounded-xl transition ${
                  isLight ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-200' : 'text-gray-400 hover:text-white hover:bg-[#222838]'
                }`}
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Amount Chips in Local Currency */}
            <div className="flex justify-between items-center gap-1.5 mt-2">
              {quickChips.map((chip) => {
                const isActive = Math.abs(amount - chip) < 1;
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => handleSetQuickLocalAmount(chip)}
                    className={`flex-1 py-1.5 text-xs rounded-xl border font-bold transition truncate ${
                      isActive
                        ? (isLight ? 'border-emerald-500 bg-emerald-50 text-emerald-700' : 'border-emerald-500/50 bg-emerald-500/10 text-emerald-400')
                        : (isLight ? 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200' : 'border-[#2e354b] bg-[#121620] text-gray-400 hover:text-white')
                    }`}
                  >
                    {curr.symbol}{chip >= 1000 ? `${(chip / 1000).toFixed(0)}k` : chip}
                  </button>
                );
              })}
            </div>

            {/* Balance % chips */}
            <div className="flex justify-between items-center gap-1.5 mt-2">
              {[10, 25, 50, 100].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => handlePercentOfBalance(pct)}
                  className={`flex-1 py-1 text-[11px] font-bold rounded-lg border transition ${
                    isLight
                      ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                      : 'bg-[#222838]/60 hover:bg-[#222838] text-gray-400 hover:text-gray-200 border-[#2e354b]'
                  }`}
                >
                  {pct === 100 ? 'MAX' : `${pct}%`}
                </button>
              ))}
            </div>
          </div>

          {/* Payout & Projected Profit Card */}
          <div className={`border rounded-2xl p-4 shadow-inner transition-colors ${
            isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#121620] border-[#2e354b]'
          }`}>
            <div className={`flex justify-between items-center text-xs mb-1 ${isLight ? 'text-slate-500' : 'text-gray-400'}`}>
              <span>Payout Rate</span>
              <span className="font-extrabold text-emerald-500">+{payout}%</span>
            </div>
            <div className="flex justify-between items-baseline">
              <span className={`text-xs ${isLight ? 'text-slate-500' : 'text-gray-400'}`}>Projected Return</span>
              <div className="text-right">
                <div className={`text-lg font-black mono-num ${isLight ? 'text-slate-900' : 'text-white'}`}>
                  {formatCurrency(totalReturn, account.currency)}
                </div>
                <div className="text-xs font-bold text-emerald-500 mono-num">
                  (+{formatCurrency(profit, account.currency)})
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Live Next Candle Predictor & Sentiment Indicator */}
        <div className={`mt-3 p-3 rounded-2xl border transition ${
          isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#141824] border-white/5'
        }`}>
          <div className="flex items-center justify-between text-[11px] font-black tracking-wide mb-1.5">
            <div className="flex items-center space-x-1.5 text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>BUY / CALL {bullPct}%</span>
            </div>
            <div className="text-[10px] text-gray-400 uppercase tracking-widest font-bold">
              NEXT CANDLE:{' '}
              <span className={bullPct >= 50 ? 'text-emerald-400' : 'text-rose-400'}>
                {bullPct >= 50 ? 'BULLISH ▲' : 'BEARISH ▼'}
              </span>
            </div>
            <div className="flex items-center space-x-1.5 text-rose-400">
              <span>SELL / PUT {bearPct}%</span>
              <span className="w-2 h-2 rounded-full bg-rose-400 animate-pulse" />
            </div>
          </div>

          {/* Dual Split Animated Gradient Indicator Bar */}
          <div className="w-full h-3 bg-[#0c0f17] rounded-full overflow-hidden flex relative border border-white/5 shadow-inner">
            <div
              style={{ width: `${bullPct}%` }}
              className="h-full bg-gradient-to-r from-emerald-600 via-emerald-400 to-trade-green transition-all duration-500 rounded-l-full shadow-sm shadow-emerald-500/50"
            />
            <div
              style={{ width: `${bearPct}%` }}
              className="h-full bg-gradient-to-r from-trade-red via-rose-500 to-rose-600 transition-all duration-500 rounded-r-full shadow-sm shadow-rose-500/50"
            />
          </div>

          <div className="flex items-center justify-between text-[9px] text-gray-400 mt-1.5 font-semibold px-0.5">
            <span className="flex items-center space-x-1">
              <span className="text-amber-400">⚡</span>
              <span>Live Market Indicator</span>
            </span>
            <span className={bullPct >= 60 ? 'text-emerald-400 font-bold' : bearPct >= 60 ? 'text-rose-400 font-bold' : 'text-gray-400'}>
              {bullPct >= 60 ? 'Strong Call / Up Momentum' : bearPct >= 60 ? 'Strong Put / Down Momentum' : 'Consolidation / Range'}
            </span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="space-y-3 pt-3">
          {isInsufficient && (
            <div className="text-xs text-center text-rose-500 font-bold bg-rose-500/10 py-1.5 rounded-xl border border-rose-500/20">
              Insufficient funds
            </div>
          )}

          {/* UP (CALL) */}
          <button
            disabled={isInsufficient}
            onClick={() => handleTrade('UP')}
            className="w-full bg-[#00c679] hover:bg-[#00e089] disabled:opacity-50 disabled:cursor-not-allowed text-white font-black py-4 px-6 rounded-2xl flex items-center justify-between shadow-xl shadow-emerald-500/25 transition transform active:scale-[0.98] group"
          >
            <div className="text-left">
              <div className="flex items-center space-x-2">
                <span className="text-2xl font-black tracking-wider leading-none">UP</span>
                <span className="text-[10px] font-bold bg-black/25 px-1.5 py-0.5 rounded text-white/90">
                  [W]
                </span>
              </div>
              <div className="text-[10px] font-bold opacity-80 uppercase tracking-widest mt-1">CALL OPTION</div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center group-hover:scale-110 transition">
              <ArrowUp className="w-6 h-6 stroke-[3]" />
            </div>
          </button>

          {/* DOWN (PUT) */}
          <button
            disabled={isInsufficient}
            onClick={() => handleTrade('DOWN')}
            className="w-full bg-[#ff3d5a] hover:bg-[#ff546e] disabled:opacity-50 disabled:cursor-not-allowed text-white font-black py-4 px-6 rounded-2xl flex items-center justify-between shadow-xl shadow-rose-500/25 transition transform active:scale-[0.98] group"
          >
            <div className="text-left">
              <div className="flex items-center space-x-2">
                <span className="text-2xl font-black tracking-wider leading-none">DOWN</span>
                <span className="text-[10px] font-bold bg-black/25 px-1.5 py-0.5 rounded text-white/90">
                  [S]
                </span>
              </div>
              <div className="text-[10px] font-bold opacity-80 uppercase tracking-widest mt-1">PUT OPTION</div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center group-hover:scale-110 transition">
              <ArrowDown className="w-6 h-6 stroke-[3]" />
            </div>
          </button>
        </div>
      </div>

      {/* ================= MOBILE BOTTOM ORDER CONTROLS (lg:hidden) ================= */}
      <div className={`lg:hidden w-full flex-shrink-0 border-t p-2 sm:p-2.5 space-y-2 select-none shadow-2xl z-20 transition-colors duration-200 ${
        isLight ? 'bg-white border-slate-200 text-slate-800' : 'bg-[#181c27] border-[#2e354b] text-white'
      }`}>
        {/* Quick Amount Chips on Mobile */}
        <div className="flex items-center space-x-1.5 overflow-x-auto pb-0.5 no-scrollbar scrollbar-none">
          {quickChips.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => handleSetQuickLocalAmount(chip)}
              className={`px-2 py-1 text-[10px] font-bold rounded-lg whitespace-nowrap transition active:scale-95 border ${
                Math.abs(amount - chip) < 1
                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40 font-black'
                  : isLight
                  ? 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                  : 'bg-[#121620] text-gray-400 border-[#2e354b] hover:text-white'
              }`}
            >
              {curr.symbol}{chip >= 1000 ? `${(chip / 1000).toFixed(chip % 1000 === 0 ? 0 : 1)}k` : chip}
            </button>
          ))}
          <div className="flex space-x-1 pl-1 border-l border-white/10">
            {[25, 50, 100].map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => handlePercentOfBalance(pct)}
                className={`px-1.5 py-1 text-[9px] font-extrabold rounded-lg whitespace-nowrap transition active:scale-95 border ${
                  isLight
                    ? 'bg-slate-200 text-slate-700 border-slate-300'
                    : 'bg-[#222838] text-gray-300 border-[#2e354b] hover:text-white'
                }`}
              >
                {pct === 100 ? 'MAX' : `${pct}%`}
              </button>
            ))}
          </div>
        </div>

        {/* Row 1: Duration Selector & Amount in compact row */}
        <div className="flex items-center space-x-2">
          {/* Duration Chips (5s to 45m) */}
          <div className={`flex items-center border rounded-xl p-0.5 sm:p-1 space-x-1 overflow-x-auto max-w-[140px] sm:max-w-[200px] ${
            isLight ? 'bg-slate-100 border-slate-200' : 'bg-[#121620] border-[#2e354b]'
          }`}>
            {DURATION_PRESETS.map((p) => (
              <button
                key={p.seconds}
                onClick={() => setDuration(p.seconds)}
                className={`px-1.5 sm:px-2 py-1 text-[10px] sm:text-[11px] font-bold rounded-lg transition active:scale-95 ${
                  duration === p.seconds
                    ? (isLight ? 'bg-emerald-600 text-white shadow-sm' : 'bg-[#222838] text-emerald-400 border border-emerald-500/30')
                    : (isLight ? 'text-slate-600' : 'text-gray-400')
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Amount Stepper with Manual Number Entry */}
          <div className={`flex-1 flex items-center border rounded-xl px-1 sm:px-2 py-1 justify-between transition-colors ${
            isLight ? 'bg-slate-100 border-slate-300 focus-within:border-emerald-500' : 'bg-[#121620] border-[#2e354b] focus-within:border-emerald-500/60'
          }`}>
            <button
              type="button"
              onClick={() => handleAdjustAmount(-1)}
              className={`p-1.5 rounded-lg active:scale-90 transition shrink-0 ${isLight ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-200' : 'text-gray-400 hover:text-white hover:bg-white/10'}`}
              title="Decrease amount"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <div className="flex items-center justify-center flex-1 px-1">
              <span className={`text-xs font-bold mr-0.5 ${isLight ? 'text-slate-500' : 'text-gray-400'}`}>
                {curr.symbol}
              </span>
              <input
                type="number"
                inputMode="decimal"
                pattern="[0-9]*"
                value={amount || ''}
                placeholder="500"
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw === '') {
                    setAmount(0);
                    return;
                  }
                  const val = parseFloat(raw);
                  if (!isNaN(val) && val >= 0) {
                    setAmount(val);
                  }
                }}
                className={`w-16 sm:w-20 bg-transparent text-center text-xs sm:text-sm font-black mono-num focus:outline-none ${
                  isLight ? 'text-slate-900' : 'text-white'
                }`}
              />
            </div>
            <button
              type="button"
              onClick={() => handleAdjustAmount(1)}
              className={`p-1.5 rounded-lg active:scale-90 transition shrink-0 ${isLight ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-200' : 'text-gray-400 hover:text-white hover:bg-white/10'}`}
              title="Increase amount"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Projected Profit Tag & Safe Confirm Toggle */}
          <button
            type="button"
            onClick={toggleConfirmBeforeTrade}
            className={`text-[10px] font-bold px-2 py-1.5 rounded-xl border text-center flex-shrink-0 transition ${
              confirmBeforeTrade
                ? 'bg-amber-500/20 border-amber-500/40 text-amber-400'
                : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
            }`}
            title="Toggle 2-tap trade confirmation guard"
          >
            {confirmBeforeTrade ? '🛡 Guard' : `+${payout}%`}
          </button>
        </div>

        {pendingDirection && (
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-[11px] font-bold text-amber-300">
            <span>Tap {pendingDirection} again to confirm {formatCurrency(amount, account.currency)}</span>
            <button
              type="button"
              onClick={() => setPendingDirection(null)}
              className="text-rose-400 hover:text-rose-300 underline"
            >
              Cancel
            </button>
          </div>
        )}

        {/* Warning if insufficient funds */}
        {isInsufficient && (
          <div className="text-[10px] text-center text-rose-500 font-bold bg-rose-500/10 py-1 rounded-lg border border-rose-500/20">
            ⚠️ Insufficient funds ({formatCurrency(currentBalance, account.currency)} available)
          </div>
        )}

        {/* Mobile Live Next Candle Predictor & Indicator Bar */}
        <div className="bg-[#121622]/95 border border-white/10 rounded-xl px-2.5 py-1.5 shadow-md">
          <div className="flex items-center justify-between text-[10px] font-black tracking-tight mb-1">
            <div className="flex items-center space-x-1 text-emerald-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>BUY {bullPct}%</span>
            </div>
            <div className="text-[9px] text-gray-300 font-bold uppercase tracking-wider flex items-center space-x-1">
              <span className="text-gray-400">NEXT CANDLE:</span>
              <span className={bullPct >= 50 ? 'text-emerald-400 font-black' : 'text-rose-400 font-black'}>
                {bullPct >= 50 ? 'BULLISH ▲' : 'BEARISH ▼'}
              </span>
            </div>
            <div className="flex items-center space-x-1 text-rose-400">
              <span>SELL {bearPct}%</span>
              <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />
            </div>
          </div>

          {/* Dual Split Animated Gradient Indicator Bar */}
          <div className="w-full h-2 bg-[#0b0e14] rounded-full overflow-hidden flex relative border border-white/10 shadow-inner">
            <div
              style={{ width: `${bullPct}%` }}
              className="h-full bg-gradient-to-r from-emerald-600 via-emerald-400 to-trade-green transition-all duration-500 rounded-l-full shadow-sm shadow-emerald-500/50"
            />
            <div
              style={{ width: `${bearPct}%` }}
              className="h-full bg-gradient-to-r from-trade-red via-rose-500 to-rose-600 transition-all duration-500 rounded-r-full shadow-sm shadow-rose-500/50"
            />
          </div>
        </div>

        {/* Row 2: Big Dual UP and DOWN Buttons side-by-side with Return Amount */}
        <div className="grid grid-cols-2 gap-2">
          <button
            disabled={isInsufficient}
            onClick={() => handleTrade('UP')}
            className="min-h-[48px] bg-[#00c679] hover:bg-[#00e089] active:bg-[#00a866] disabled:opacity-50 text-white font-black py-3 px-3.5 rounded-2xl flex items-center justify-between shadow-lg shadow-emerald-500/20 active:scale-[0.97] transition touch-manipulation"
          >
            <div className="flex items-center space-x-1.5">
              <ArrowUp className="w-5 h-5 stroke-[3]" />
              <div className="text-left leading-tight">
                <span className="text-sm sm:text-base font-black tracking-wide block">UP</span>
                <span className="text-[9px] text-white/80 font-normal">CALL</span>
              </div>
            </div>
            <span className="text-[11px] font-mono font-bold bg-black/25 px-1.5 py-0.5 rounded">
              +{formatCurrency(profit, account.currency)}
            </span>
          </button>

          <button
            disabled={isInsufficient}
            onClick={() => handleTrade('DOWN')}
            className="min-h-[48px] bg-[#ff3d5a] hover:bg-[#ff546e] active:bg-[#e62a47] disabled:opacity-50 text-white font-black py-3 px-3.5 rounded-2xl flex items-center justify-between shadow-lg shadow-rose-500/20 active:scale-[0.97] transition touch-manipulation"
          >
            <div className="flex items-center space-x-1.5">
              <ArrowDown className="w-5 h-5 stroke-[3]" />
              <div className="text-left leading-tight">
                <span className="text-sm sm:text-base font-black tracking-wide block">DOWN</span>
                <span className="text-[9px] text-white/80 font-normal">PUT</span>
              </div>
            </div>
            <span className="text-[11px] font-mono font-bold bg-black/25 px-1.5 py-0.5 rounded">
              +{formatCurrency(profit, account.currency)}
            </span>
          </button>
        </div>
      </div>
    </>
  );
};
