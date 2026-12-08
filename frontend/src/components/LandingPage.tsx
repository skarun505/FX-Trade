import React, { useState } from 'react';
import { FXTradeLogo } from './FXTradeLogo';
import { Theme } from '../types';
import {
  ArrowRight,
  ShieldCheck,
  Zap,
  Smartphone,
  Award,
  CheckCircle2,
  Sun,
  Moon,
  ChevronDown,
  MessageCircle,
  Globe,
  Lock,
  Wallet,
  Crown,
  BarChart3,
  Clock,
  Flame,
  Gift,
  Layers,
} from 'lucide-react';

interface LandingPageProps {
  onSignIn: () => void;
  onSignUp: () => void;
  onNavigateLegal?: (path: string) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onSignIn,
  onSignUp,
  onNavigateLegal,
}) => {
  const [theme, setTheme] = useState<Theme>(
    () => (localStorage.getItem('quotex_theme') as Theme) || 'dark'
  );
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [activeMarketTab, setActiveMarketTab] = useState<'FOREX' | 'CRYPTO' | 'COMMODITIES' | 'INDICES'>('FOREX');
  const isLight = theme === 'light';

  const toggleTheme = () => {
    const next = isLight ? 'dark' : 'light';
    setTheme(next);
    localStorage.setItem('quotex_theme', next);
  };

  const marketCatalog: Record<
    'FOREX' | 'CRYPTO' | 'COMMODITIES' | 'INDICES',
    { name: string; pair: string; price: string; change: string; payout: string; up: boolean }[]
  > = {
    FOREX: [
      { name: 'Euro / US Dollar OTC', pair: 'EUR/USD OTC', price: '1.08642', change: '+0.42%', payout: '99%', up: true },
      { name: 'British Pound / USD OTC', pair: 'GBP/USD OTC', price: '1.27190', change: '-0.18%', payout: '99%', up: false },
      { name: 'US Dollar / Japanese Yen', pair: 'USD/JPY OTC', price: '154.320', change: '+0.64%', payout: '99%', up: true },
      { name: 'US Dollar / Indian Rupee', pair: 'USD/INR OTC', price: '84.4200', change: '+0.11%', payout: '99%', up: true },
    ],
    CRYPTO: [
      { name: 'Bitcoin / Tether', pair: 'BTC/USDT', price: '96,420.50', change: '+1.85%', payout: '99%', up: true },
      { name: 'Ethereum / Tether', pair: 'ETH/USDT', price: '3,412.80', change: '+2.14%', payout: '99%', up: true },
      { name: 'Solana / Tether', pair: 'SOL/USDT', price: '218.45', change: '-0.52%', payout: '99%', up: false },
      { name: 'Ripple / Tether', pair: 'XRP/USDT', price: '1.4820', change: '+3.10%', payout: '99%', up: true },
    ],
    COMMODITIES: [
      { name: 'Gold Spot', pair: 'XAU/USD', price: '2,658.40', change: '+0.31%', payout: '99%', up: true },
      { name: 'Silver Spot', pair: 'XAG/USD', price: '31.42', change: '+0.74%', payout: '99%', up: true },
      { name: 'WTI Crude Oil', pair: 'USOIL', price: '71.85', change: '-0.44%', payout: '99%', up: false },
      { name: 'Brent Crude', pair: 'UKOIL', price: '75.30', change: '+0.19%', payout: '99%', up: true },
    ],
    INDICES: [
      { name: 'NASDAQ 100 OTC', pair: 'NDX100', price: '20,890.25', change: '+0.88%', payout: '99%', up: true },
      { name: 'S&P 500 OTC', pair: 'SPX500', price: '5,994.10', change: '+0.47%', payout: '99%', up: true },
      { name: 'NIFTY 50 Index', pair: 'NIFTY50', price: '24,312.60', change: '+0.56%', payout: '99%', up: true },
      { name: 'Dow Jones 30', pair: 'US30', price: '43,920.00', change: '-0.12%', payout: '99%', up: false },
    ],
  };

  const faqs = [
    {
      q: 'What is the minimum deposit and withdrawal on FX Trade?',
      a: 'You can start trading live with a minimum deposit of $10 (₹950 via UPI Instant QR or Direct Bank Transfer). Minimum withdrawal is ₹2,500 after completing Aadhaar KYC and the 1x deposit turnover requirement.',
    },
    {
      q: 'How does the Demo Account work?',
      a: 'Every new trader receives a free ₹7,00,000 (or equivalent currency) practice Demo account with real-time market feeds, chart indicators (SMA, EMA, Bollinger Bands), and one-click balance refill so you can test strategies risk-free.',
    },
    {
      q: 'How do 1x Deposit Turnover and 3x Bonus Wagering work?',
      a: 'Deposited funds require 1x trading volume before withdrawal (e.g., ₹1,000 deposited = ₹1,000 in placed trades). Promotional deposit bonuses carry a transparent 3x wagering rule—you can track your exact unlock percentage live inside the Cashier.',
    },
    {
      q: 'Are Crypto Deposits & Withdrawals supported?',
      a: 'Yes! High-value USDT (TRC20 / BEP20) deposits and withdrawals above ₹1,00,000 (1 Lakh) are supported exclusively through our dedicated Support Team desk for institutional-grade settlement.',
    },
    {
      q: 'How fast are withdrawals processed?',
      a: 'All Aadhaar-verified withdrawal requests are processed within 24 working hours directly to your locked UPI ID or Bank Account matching your verified Aadhaar name.',
    },
    {
      q: 'How do Daily Streaks and Referral Rewards work?',
      a: 'Check in daily from your Profile Center to build a 7-day streak and unlock a 3x-wagered bonus reward. Share your personal referral code (FXT-...) to invite friends.',
    },
  ];

  return (
    <div
      className={`min-h-screen w-full overflow-x-hidden transition-colors duration-200 ${
        isLight ? 'bg-[#f4f7fb] text-slate-900' : 'bg-[#0b0e16] text-gray-100'
      }`}
    >
      {/* Sticky Top Navbar */}
      <header
        className={`sticky top-0 z-40 backdrop-blur-xl border-b ${
          isLight
            ? 'bg-white/85 border-slate-200'
            : 'bg-[#0b0e16]/85 border-[#22283a]'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center space-x-2.5">
            <FXTradeLogo size="sm" />
            <div>
              <span className="text-lg font-black tracking-tight block leading-none">
                FX <span className="text-emerald-400">TRADE</span>
              </span>
              <span className="text-[10px] font-bold text-gray-400 tracking-widest uppercase">
                Institutional Options
              </span>
            </div>
          </div>

          <nav className="hidden lg:flex items-center space-x-6 text-xs font-bold">
            <a href="#markets" className="hover:text-emerald-400 transition">
              Markets
            </a>
            <a href="#features" className="hover:text-emerald-400 transition">
              Features
            </a>
            <a href="#vip-tiers" className="hover:text-emerald-400 transition">
              VIP Tiers
            </a>
            <a href="#how-it-works" className="hover:text-emerald-400 transition">
              How It Works
            </a>
            <a href="#cashier-rules" className="hover:text-emerald-400 transition">
              Cashier Policy
            </a>
            <a href="#faq" className="hover:text-emerald-400 transition">
              FAQ
            </a>
          </nav>

          <div className="flex items-center space-x-2 sm:space-x-3">
            <button
              onClick={toggleTheme}
              className={`p-2 rounded-xl border transition ${
                isLight
                  ? 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                  : 'bg-[#151a28] border-[#262d40] text-gray-300 hover:text-white'
              }`}
              title="Toggle theme"
            >
              {isLight ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            <button
              onClick={onSignIn}
              className={`px-3.5 sm:px-4 py-2 rounded-xl text-xs font-black border transition ${
                isLight
                  ? 'border-slate-300 text-slate-800 hover:bg-slate-100'
                  : 'border-[#2b344d] text-gray-200 hover:bg-[#161c2c]'
              }`}
            >
              Sign In
            </button>
            <button
              onClick={onSignUp}
              className="px-3.5 sm:px-5 py-2 rounded-xl text-xs font-black bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 shadow-lg shadow-emerald-500/20 transition active:scale-95"
            >
              Sign Up
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative pt-10 pb-16 sm:pt-16 sm:pb-24 px-4 sm:px-6 overflow-hidden">
        <div className="absolute -top-24 -left-24 w-96 h-96 bg-emerald-500/10 rounded-full blur-[120px] pointer-events-none" />
        <div className="absolute top-1/3 -right-24 w-96 h-96 bg-sky-500/10 rounded-full blur-[120px] pointer-events-none" />

        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 items-center relative z-10">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center space-x-2 px-3.5 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold">
              <Zap className="w-3.5 h-3.5" />
              <span>Real-Time Tick Engine • Up to 99% Fixed Payout • 5s–5m Expiries</span>
            </div>

            <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight leading-[1.08]">
              Smart, Fast &amp; Transparent{' '}
              <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-sky-400 bg-clip-text text-transparent">
                Digital Trading
              </span>
            </h1>

            <p
              className={`text-sm sm:text-base max-w-2xl leading-relaxed ${
                isLight ? 'text-slate-600' : 'text-gray-400'
              }`}
            >
              Trade global Forex, Crypto, Commodities, and Indices on a mobile-first terminal engineered for precision. Start risk-free with a <strong>₹7,00,000 Demo account</strong>, or switch to Live trading from just <strong>$10 (₹950)</strong> with UPI, Bank Transfer, and VIP Crypto support.
            </p>

            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <button
                onClick={onSignUp}
                className="w-full sm:w-auto px-7 py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-sm flex items-center justify-center space-x-2 shadow-xl shadow-emerald-500/25 transition active:scale-95"
              >
                <span>Create Free Account</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={onSignIn}
                className={`w-full sm:w-auto px-7 py-3.5 rounded-2xl font-black text-sm border flex items-center justify-center space-x-2 transition ${
                  isLight
                    ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                    : 'bg-[#141926] border-[#293246] text-white hover:bg-[#1a2030]'
                }`}
              >
                <span>Sign In to Terminal</span>
              </button>
            </div>

            {/* Key Metrics Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4">
              {[
                { label: 'Fixed Payout', value: '99%' },
                { label: 'Min Deposit', value: '$10 / ₹950' },
                { label: 'Min Withdrawal', value: '₹2,500' },
                { label: 'Free Demo', value: '₹7,00,000' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className={`p-3.5 rounded-2xl border ${
                    isLight
                      ? 'bg-white border-slate-200'
                      : 'bg-[#131825] border-[#232b3e]'
                  }`}
                >
                  <div className="text-lg sm:text-xl font-black text-emerald-400">
                    {stat.value}
                  </div>
                  <div className="text-[11px] font-semibold text-gray-400">
                    {stat.label}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right Preview Card */}
          <div className="lg:col-span-5">
            <div
              className={`rounded-3xl border p-5 sm:p-6 shadow-2xl space-y-5 ${
                isLight
                  ? 'bg-white border-slate-200'
                  : 'bg-gradient-to-b from-[#161c2b] to-[#10141f] border-[#283147]'
              }`}
            >
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                    Live Market Preview
                  </span>
                  <h3 className="text-lg font-black">EUR/USD OTC • 1m</h3>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-black">
                  +99% Return
                </span>
              </div>

              <div className="space-y-2.5">
                {marketCatalog.FOREX.map((row) => (
                  <div
                    key={row.pair}
                    className={`flex items-center justify-between p-3 rounded-2xl border ${
                      isLight
                        ? 'bg-slate-50 border-slate-200'
                        : 'bg-[#0d111a] border-[#1f2638]'
                    }`}
                  >
                    <div>
                      <span className="text-xs font-bold block">{row.pair}</span>
                      <span className="text-[10px] text-gray-400">{row.name}</span>
                    </div>
                    <div className="flex items-center space-x-3">
                      <span className="text-xs font-mono font-bold">{row.price}</span>
                      <span
                        className={`text-[11px] font-black px-2 py-0.5 rounded-lg ${
                          row.up
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-rose-500/15 text-rose-400'
                        }`}
                      >
                        {row.change}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  onClick={onSignUp}
                  className="py-3 rounded-xl bg-[#00c679] hover:bg-[#00e089] text-white font-black text-xs shadow-lg shadow-emerald-500/20 transition"
                >
                  UP (CALL) ▲
                </button>
                <button
                  onClick={onSignUp}
                  className="py-3 rounded-xl bg-[#ff3d5a] hover:bg-[#ff546e] text-white font-black text-xs shadow-lg shadow-rose-500/20 transition"
                >
                  DOWN (PUT) ▼
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Markets Explorer */}
      <section id="markets" className="py-14 px-4 sm:px-6 border-t border-white/5">
        <div className="max-w-7xl mx-auto space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <span className="text-xs font-black uppercase tracking-widest text-emerald-400">
                Multi-Asset Coverage
              </span>
              <h2 className="text-2xl sm:text-3xl font-black mt-1">
                Trade Global Markets 24/7
              </h2>
            </div>

            <div className="flex flex-wrap gap-2">
              {(['FOREX', 'CRYPTO', 'COMMODITIES', 'INDICES'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveMarketTab(tab)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-black border transition ${
                    activeMarketTab === tab
                      ? 'bg-emerald-500 text-slate-950 border-emerald-500'
                      : isLight
                      ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      : 'bg-[#131825] border-[#232b3e] text-gray-300 hover:text-white'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {marketCatalog[activeMarketTab].map((item) => (
              <div
                key={item.pair}
                className={`p-4 rounded-2xl border space-y-3 ${
                  isLight ? 'bg-white border-slate-200' : 'bg-[#131825] border-[#232b3e]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black">{item.pair}</span>
                  <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400">
                    +{item.payout}
                  </span>
                </div>
                <div className="text-[11px] text-gray-400">{item.name}</div>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-base font-mono font-black">{item.price}</span>
                  <span
                    className={`text-xs font-bold ${
                      item.up ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {item.change}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features (6-Card Grid) */}
      <section id="features" className="py-14 px-4 sm:px-6 border-t border-white/5">
        <div className="max-w-7xl mx-auto space-y-8">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <span className="text-xs font-black uppercase tracking-widest text-emerald-400">
              Platform Advantages
            </span>
            <h2 className="text-2xl sm:text-3xl font-black">
              Built for Simplicity, Speed &amp; Security
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                icon: BarChart3,
                title: 'Technical Indicators & Sentiment',
                desc: 'Built-in SMA, EMA, and Bollinger Bands overlays plus live bull/bear next-candle sentiment bar.',
              },
              {
                icon: Smartphone,
                title: 'Mobile-First Thumb Terminal',
                desc: 'Large 48px+ UP/DOWN buttons, Safe Confirm Guard toggle, and instant bottom-sheet trade history.',
              },
              {
                icon: Clock,
                title: 'Flexible 5s to 5m Expiries',
                desc: 'Execute ultra-fast 5-second scalps or structured 1m–5m trades with 1% / 2% / 5% risk sizing.',
              },
              {
                icon: ShieldCheck,
                title: 'Aadhaar KYC & Bank Lock',
                desc: 'Verified payouts matched strictly to your Aadhaar identity and locked bank/UPI details.',
              },
              {
                icon: Flame,
                title: 'Daily Streaks & Referral Rewards',
                desc: 'Check in daily for 7-day bonus milestones and share your FXT referral code with friends.',
              },
              {
                icon: Globe,
                title: 'Multi-Currency & OTP Protection',
                desc: 'Switch seamlessly between INR & USD with 6-digit Brevo email OTP and 2-device session guard.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className={`p-5 rounded-2xl border space-y-2.5 ${
                    isLight
                      ? 'bg-white border-slate-200'
                      : 'bg-[#131825] border-[#232b3e]'
                  }`}
                >
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm font-black">{item.title}</h3>
                  <p className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-gray-400'}`}>
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* VIP Account Tiers */}
      <section id="vip-tiers" className="py-14 px-4 sm:px-6 border-t border-white/5">
        <div className="max-w-7xl mx-auto space-y-8">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <span className="text-xs font-black uppercase tracking-widest text-amber-400">
              Account Tiers
            </span>
            <h2 className="text-2xl sm:text-3xl font-black">
              Grow from Standard to VIP Institutional Desk
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              {
                tier: 'STANDARD',
                threshold: 'From $10 (₹950)',
                accent: 'border-[#283147]',
                badge: 'bg-slate-500/20 text-gray-300',
                perks: [
                  '₹7,00,000 Free Demo Refills',
                  'UPI QR & Direct Bank Deposits',
                  '99% Fixed Payout on OTC Pairs',
                  'Min Withdrawal: ₹2,500',
                ],
              },
              {
                tier: 'PRO',
                threshold: '₹1,00,000+ Balance',
                accent: 'border-sky-500/40',
                badge: 'bg-sky-500/20 text-sky-300',
                perks: [
                  'All Standard Features Included',
                  'VIP Crypto Desk Unlocked (> ₹1L)',
                  'Priority Operations Desk Review',
                  'Higher Promo Bonus Caps',
                ],
              },
              {
                tier: 'VIP',
                threshold: '₹5,00,000+ Balance',
                accent: 'border-amber-500/50',
                badge: 'bg-amber-500/20 text-amber-300',
                perks: [
                  'All Pro Features Included',
                  'Dedicated Support Desk Manager',
                  'High-Value USDT TRC20/BEP20 Rails',
                  'Fastest 24h Settlement Queue',
                ],
              },
            ].map((card) => (
              <div
                key={card.tier}
                className={`p-6 rounded-3xl border space-y-4 ${
                  isLight ? 'bg-white border-slate-200' : `bg-[#131825] ${card.accent}`
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-black px-3 py-1 rounded-full ${card.badge}`}>
                    {card.tier}
                  </span>
                  <Crown className="w-5 h-5 text-amber-400" />
                </div>
                <div className="text-lg font-black">{card.threshold}</div>
                <ul className="space-y-2 text-xs">
                  {card.perks.map((p) => (
                    <li key={p} className="flex items-center space-x-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>{p}</span>
                    </li>
                  ))}
                </ul>
                <button
                  onClick={onSignUp}
                  className="w-full py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-400 font-black text-xs transition"
                >
                  Start with {card.tier}
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="py-14 px-4 sm:px-6 border-t border-white/5">
        <div className="max-w-7xl mx-auto space-y-8">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <span className="text-xs font-black uppercase tracking-widest text-sky-400">
              3 Simple Steps
            </span>
            <h2 className="text-2xl sm:text-3xl font-black">Start Trading in Under 2 Minutes</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              {
                step: '01',
                icon: Layers,
                title: 'Sign Up & Practice Free',
                desc: 'Register with Email OTP in seconds. Practice strategies with ₹7,00,000 Demo funds and live charts.',
              },
              {
                step: '02',
                icon: Wallet,
                title: 'Verify KYC & Deposit ($10 Min)',
                desc: 'Fund your Real account via UPI QR, Bank Transfer, or VIP Crypto (> ₹1,00,000 via Support Team).',
              },
              {
                step: '03',
                icon: Gift,
                title: 'Trade & Withdraw (Min ₹2,500)',
                desc: 'Complete 1x deposit turnover (3x for bonus) and request payouts to your verified bank/UPI.',
              },
            ].map((s) => {
              const StepIcon = s.icon;
              return (
                <div
                  key={s.step}
                  className={`p-6 rounded-2xl border space-y-2.5 ${
                    isLight ? 'bg-white border-slate-200' : 'bg-[#131825] border-[#232b3e]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-2xl font-black text-emerald-400 font-mono">{s.step}</span>
                    <StepIcon className="w-5 h-5 text-sky-400" />
                  </div>
                  <h3 className="text-base font-black">{s.title}</h3>
                  <p className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-gray-400'}`}>
                    {s.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Cashier Rules & VIP Crypto Highlight */}
      <section id="cashier-rules" className="py-14 px-4 sm:px-6 border-t border-white/5">
        <div className="max-w-5xl mx-auto rounded-3xl border p-6 sm:p-8 bg-gradient-to-br from-emerald-500/10 via-sky-500/5 to-amber-500/10 border-emerald-500/25 grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
          <div className="space-y-3">
            <div className="inline-flex items-center space-x-1.5 text-xs font-black text-amber-400 uppercase tracking-wider">
              <Wallet className="w-4 h-4" />
              <span>Transparent Cashier Policy</span>
            </div>
            <h3 className="text-xl sm:text-2xl font-black">
              Clear Limits, Fair Turnover &amp; VIP Crypto Desk
            </h3>
            <ul className="space-y-2 text-xs">
              <li className="flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Minimum Deposit: <strong>$10 (₹950)</strong> via UPI or Bank</span>
              </li>
              <li className="flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Minimum Withdrawal: <strong>₹2,500</strong> after 1x deposit turnover</span>
              </li>
              <li className="flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Bonus Wagering: <strong>3x</strong> bonus turnover to unlock bonus cash</span>
              </li>
              <li className="flex items-center space-x-2">
                <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Crypto (USDT): Open exclusively above <strong>₹1,00,000 (1 Lakh)</strong> via Support Team</span>
              </li>
            </ul>
          </div>

          <div className="flex flex-col space-y-3">
            <button
              onClick={onSignUp}
              className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 font-black text-sm shadow-lg shadow-emerald-500/20"
            >
              Open Free Trading Account
            </button>
            <a
              href="https://wa.me/919180169771?text=Hello%20FX%20Trade%20Support%2C%20I%20would%20like%20to%20know%20more%20about%20FX%20Trade."
              target="_blank"
              rel="noreferrer"
              className={`w-full py-3 px-5 rounded-2xl border text-xs font-bold flex items-center justify-center space-x-2 transition ${
                isLight
                  ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                  : 'bg-[#121622] border-[#293246] text-gray-200 hover:bg-[#1a2030]'
              }`}
            >
              <MessageCircle className="w-4 h-4 text-emerald-400" />
              <span>Chat with Support Team (+91 9180169771)</span>
            </a>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="py-14 px-4 sm:px-6 border-t border-white/5">
        <div className="max-w-3xl mx-auto space-y-4">
          <h2 className="text-2xl font-black text-center mb-6">Frequently Asked Questions</h2>
          {faqs.map((item, idx) => (
            <div
              key={item.q}
              className={`rounded-2xl border overflow-hidden ${
                isLight ? 'bg-white border-slate-200' : 'bg-[#131825] border-[#232b3e]'
              }`}
            >
              <button
                type="button"
                onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                className="w-full p-4 text-left flex items-center justify-between gap-3 text-xs sm:text-sm font-black"
              >
                <span>{item.q}</span>
                <ChevronDown
                  className={`w-4 h-4 shrink-0 transition-transform ${
                    openFaq === idx ? 'rotate-180 text-emerald-400' : ''
                  }`}
                />
              </button>
              {openFaq === idx && (
                <div
                  className={`px-4 pb-4 text-xs leading-relaxed ${
                    isLight ? 'text-slate-600' : 'text-gray-400'
                  }`}
                >
                  {item.a}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer
        className={`border-t py-8 px-4 sm:px-6 text-xs ${
          isLight ? 'bg-white border-slate-200 text-slate-600' : 'bg-[#090b12] border-[#1f2536] text-gray-400'
        }`}
      >
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center space-x-2">
            <Award className="w-4 h-4 text-emerald-400" />
            <span className="font-bold">© {new Date().getFullYear()} FX Trade. All rights reserved.</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4 font-semibold">
            <button onClick={() => onNavigateLegal?.('/terms')} className="hover:text-emerald-400">
              Terms
            </button>
            <button onClick={() => onNavigateLegal?.('/privacy')} className="hover:text-emerald-400">
              Privacy
            </button>
            <button onClick={() => onNavigateLegal?.('/refund')} className="hover:text-emerald-400">
              Refund Policy
            </button>
            <button onClick={() => onNavigateLegal?.('/legal')} className="hover:text-emerald-400">
              Risk Disclosure
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
