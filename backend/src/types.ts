export type AssetCategory = 'crypto' | 'forex' | 'commodities' | 'indices';

export type CurrencyCode =
  | 'USD'
  | 'EUR'
  | 'GBP'
  | 'INR'
  | 'BRL'
  | 'IDR'
  | 'JPY'
  | 'NGN'
  | 'TRY'
  | 'AED'
  | 'CAD'
  | 'AUD';

export interface CurrencyConfig {
  code: CurrencyCode;
  symbol: string;
  name: string;
  rateAgainstUSD: number;
  flag: string;
}

export interface Asset {
  id: string;
  name: string;
  category: AssetCategory;
  payout: number;
  currentPrice: number;
  decimalPlaces: number;
  change24h?: number;
  isRealFeed?: boolean;
}

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface Tick {
  assetId: string;
  price: number;
  time: number;
}

export interface Sentiment {
  assetId: string;
  bullPercent: number;
  bearPercent: number;
}

export interface LeaderboardTrader {
  rank: number;
  name: string;
  country: string;
  profit: number;
  winRate: number;
  avatar: string;
  rankChange?: 'UP' | 'DOWN' | 'SAME';
}

export interface RiskSettings {
  enabled: boolean;
  targetWinRate: number; // e.g. 20 for 20% trader wins (2 out of 10)
  mode: 'QUOTEX_OTC' | 'STRICT' | 'BALANCED' | 'ORGANIC';
  microPipSniping: boolean;
  applyToRealOnly: boolean;
  updatedAt?: number;
  updatedBy?: string;
}

export type OrderDirection = 'UP' | 'DOWN';
export type TradeStatus = 'OPEN' | 'WON' | 'LOST' | 'TIE';

export interface Trade {
  id: string;
  userId?: string;
  userName?: string;
  assetId: string;
  direction: OrderDirection;
  amount: number;
  entryPrice: number;
  payout: number;
  openTime: number;
  duration: number;
  expiryTime: number;
  exitPrice?: number;
  profit?: number;
  status: TradeStatus;
  accountType?: 'DEMO' | 'REAL';
  currency?: CurrencyCode;
  targetOutcome?: 'WIN' | 'LOSS';
  snipedAtExpiry?: boolean;
  feedSource?: string;
  entryTimestampMs?: number;
  settledTimestampMs?: number;
}

export type VipLevel = 'STANDARD' | 'PRO' | 'VIP';
export type UserRole = 'ADMIN' | 'MANAGER' | 'TRADER';

export interface AuditLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  targetId?: string;
  targetName?: string;
  details?: string;
  timestamp: number;
}

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  phone?: string;
  aadhaarNumber?: string;
  password?: string;
  role?: UserRole;
  demoBalance: number;
  realBalance: number;
  activeAccountType: 'DEMO' | 'REAL';
  currency: CurrencyCode;
  vipLevel: VipLevel;
  winRateOverride?: number; // Custom target win rate for this user (e.g. 20%)
  customRiskSettings?: {
    enabled: boolean;
    targetWinRate: number;
    mode: 'QUOTEX_OTC' | 'STRICT' | 'BALANCED' | 'ORGANIC';
    microPipSniping: boolean;
  };
  isKycVerified: boolean;
  kycStatus?: 'NOT_SUBMITTED' | 'PENDING' | 'APPROVED' | 'REJECTED';
  kycData?: {
    aadhaarNumber?: string;
    fullName?: string;
    dob?: string;
    gender?: string;
    frontImage?: string;
    backImage?: string;
    hasDocuments?: boolean;
    submittedAt?: number;
    reviewedAt?: number;
    rejectionReason?: string;
  };
  savedBankDetails?: {
    bankName?: string;
    accountNumber?: string;
    ifscCode?: string;
    accountHolderName?: string;
    upiId?: string;
    isLocked?: boolean;
    updatedAt?: number;
  };
  status: 'ACTIVE' | 'FROZEN';
  totalTrades: number;
  totalDepositedUSD: number;
  requiredDepositTurnover?: number;
  completedDepositTurnover?: number;
  lockedBonusBalance?: number;
  requiredBonusTurnover?: number;
  completedBonusTurnover?: number;
  referralCode?: string;
  referredBy?: string;
  dailyStreak?: number;
  lastCheckInDate?: string;
  createdAt?: number;
  createdBy?: string;
}

export interface DepositPaymentSettings {
  upiId: string;
  upiName: string;
  bankName: string;
  accountHolderName: string;
  accountNumber: string;
  ifscCode: string;
  accountType: string;
  branchName: string;
  instructions?: string;
  minDepositINR?: number;
  minDepositUSD?: number;
  minWithdrawalINR?: number;
  cryptoMinINR?: number;
  cryptoEnabled?: boolean;
  usdtTrc20Address?: string;
  usdtBep20Address?: string;
  updatedAt?: number;
  updatedBy?: string;
}

export type TransactionType = 'DEPOSIT' | 'WITHDRAWAL';
export type TransactionStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface Transaction {
  id: string;
  userId: string;
  userName: string;
  type: TransactionType;
  amount: number;
  amountUSD?: number;
  currency: CurrencyCode;
  method: string;
  paymentRail?: 'UPI' | 'BANK' | 'CRYPTO';
  address?: string;
  cryptoDetails?: {
    network?: string;
    walletAddress?: string;
    txHash?: string;
  };
  promoCode?: string;
  status: TransactionStatus;
  timestamp: number;
  rejectReason?: string;
  utrNumber?: string;
  proofImage?: string;
  bankDetails?: {
    accountHolder?: string;
    holderName?: string;
    accountNumber?: string;
    ifsc?: string;
    ifscCode?: string;
    bankName?: string;
    upiId?: string;
    accountType?: string;
    branchName?: string;
  };
}

export interface PromoCoupon {
  id: string;
  code: string;
  bonusPercentage: number;
  maxBonusUSD: number;
  minDepositUSD: number;
  maxBonusINR?: number;
  minDepositINR?: number;
  usageCount: number;
  maxUsage: number;
  isActive: boolean;
  createdAt: number;
}

export interface AdminOverview {
  totalUsers: number;
  activeTradersCount: number;
  totalVolumeUSD: number;
  totalDepositsUSD: number;
  totalWithdrawalsUSD: number;
  houseNetProfitUSD: number;
  pendingTransactionsCount: number;
}

export type WSClientAction =
  | { type: 'SUBSCRIBE_ASSET'; assetId: string; timeframe?: number }
  | { type: 'UNSUBSCRIBE_ASSET'; assetId: string }
  | { type: 'SET_TIMEFRAME'; timeframe: number; assetId?: string }
  | { type: 'PLACE_TRADE'; assetId: string; direction: OrderDirection; amount: number; duration: number; userId?: string }
  | { type: 'SWITCH_ACCOUNT'; accountType: 'DEMO' | 'REAL'; userId?: string }
  | { type: 'SWITCH_CURRENCY'; currency: CurrencyCode; userId?: string }
  | { type: 'RESET_DEMO_BALANCE'; userId?: string }
  | { type: 'DEPOSIT_FUNDS'; amount: number; promoCode?: string; userId?: string }
  | { type: 'WITHDRAW_FUNDS'; amount: number; address: string; userId?: string }
  | { type: 'SYNC_USER'; userId: string }
  | { type: 'CLIENT_AUTH'; token?: string; userId?: string };

export type WSServerAction =
  | { type: 'INIT_STATE'; account: UserAccount; assets: Asset[]; activeTrades: Trade[]; tradeHistory: Trade[]; leaderboard: LeaderboardTrader[] }
  | { type: 'TICK'; tick: Tick }
  | { type: 'CANDLE_UPDATE'; assetId: string; candle: Candle; timeframe?: number }
  | { type: 'CANDLES_HISTORY'; assetId: string; candles: Candle[]; timeframe?: number }
  | { type: 'SENTIMENT_UPDATE'; sentiment: Sentiment }
  | { type: 'TRADE_OPENED'; trade: Trade; newBalance: number }
  | { type: 'TRADE_SETTLED'; trade: Trade; newBalance: number }
  | { type: 'BALANCE_UPDATE'; userId?: string; demoBalance: number; realBalance: number; activeAccountType?: 'DEMO' | 'REAL'; currency?: CurrencyCode; vipLevel?: 'STANDARD' | 'PRO' | 'VIP'; isKycVerified?: boolean; kycStatus?: 'NOT_SUBMITTED' | 'PENDING' | 'APPROVED' | 'REJECTED'; requiredDepositTurnover?: number; completedDepositTurnover?: number; lockedBonusBalance?: number; requiredBonusTurnover?: number; completedBonusTurnover?: number }
  | { type: 'TRANSACTION_SUCCESS'; userId?: string; message: string; demoBalance: number; realBalance: number }
  | { type: 'ASSETS_UPDATE'; assets: Asset[] }
  | { type: 'LEADERBOARD_UPDATE'; leaderboard: LeaderboardTrader[] }
  | { type: 'TRADE_DELETED'; tradeId: string; userId?: string }
  | { type: 'USER_HISTORY_CLEARED'; userId?: string }
  | { type: 'USER_DELETED'; userId: string }
  | { type: 'TRANSACTION_DELETED'; txId: string; userId?: string }
  | { type: 'FORCE_LOGOUT'; reason: string; activeCount?: number; targetRole?: 'TRADER' | 'ALL'; targetUserId?: string; exceptToken?: string }
  | { type: 'SESSION_CONCURRENCY_UPDATE'; activeCount: number; maxLimit: number; targetRole?: 'TRADER' | 'ALL'; targetUserId?: string }
  | { type: 'PAYMENT_SETTINGS_UPDATE'; settings: DepositPaymentSettings }
  | { type: 'SUPPORT_TICKET_UPDATED'; ticket: SupportTicket }
  | { type: 'USER_NOTIFICATION'; userId: string; title: string; message: string; category: 'DEPOSIT' | 'WITHDRAWAL' | 'KYC' | 'SUPPORT' | 'SYSTEM'; timestamp: number }
  | { type: 'ERROR'; message: string };

export type SupportTicketCategory = 'DEPOSIT' | 'WITHDRAWAL' | 'CRYPTO_VIP' | 'KYC' | 'TRADING' | 'GENERAL';
export type SupportTicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';

export interface SupportMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  text: string;
  timestamp: number;
}

export interface SupportTicket {
  id: string;
  userId: string;
  userName: string;
  userEmail?: string;
  category: SupportTicketCategory;
  subject: string;
  status: SupportTicketStatus;
  createdAt: number;
  updatedAt: number;
  resolvedAt?: number;
  resolvedBy?: string;
  messages: SupportMessage[];
}
