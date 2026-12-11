import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { useTrading } from '../context/TradingContext';
import { CURRENCY_CONFIGS, formatCurrency } from '../utils/currency';
import { apiUrl, getAuthHeaders } from '../utils/api';
import { DepositPaymentSettings } from '../types';
import { 
  X, 
  Check, 
  ShieldCheck, 
  ArrowDownCircle, 
  ArrowUpCircle, 
  Tag, 
  Sparkles, 
  QrCode, 
  Copy, 
  Upload, 
  AlertCircle, 
  CheckCircle2, 
  Building2, 
  Smartphone,
  Info,
  Clock,
  History,
  RefreshCw,
  Lock,
  MessageCircle,
  ShieldAlert
} from 'lucide-react';
import confetti from 'canvas-confetti';

interface CashierModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenKycModal?: () => void;
}

export const CashierModal: React.FC<CashierModalProps> = ({ isOpen, onClose, onOpenKycModal }) => {
  const { account, theme } = useTrading();
  const isLight = theme === 'light';

  const [activeTab, setActiveTab] = useState<'DEPOSIT' | 'WITHDRAW' | 'HISTORY'>('DEPOSIT');
  const [userTransactions, setUserTransactions] = useState<any[]>([]);
  const [isLoadingTxns, setIsLoadingTxns] = useState(false);

  const fetchUserTransactions = () => {
    if (!account.id) return;
    setIsLoadingTxns(true);
    fetch(apiUrl(`/api/user/${account.id}/transactions`), { headers: getAuthHeaders() })
      .then((res) => res.json())
      .then((data) => {
        if (data && Array.isArray(data.transactions)) {
          setUserTransactions(data.transactions);
        } else {
          setUserTransactions([]);
        }
      })
      .catch((err) => {
        console.warn('Could not fetch user transactions:', err);
        setUserTransactions([]);
      })
      .finally(() => setIsLoadingTxns(false));
  };

  useEffect(() => {
    if (isOpen) {
      fetchUserTransactions();
    }
  }, [isOpen, account.id]);

  // Dynamic Bank and UPI Settings fetched from Server
  const [paymentSettings, setPaymentSettings] = useState<DepositPaymentSettings>({
    upiId: 'paytm.s2bn2jy@pty',
    upiName: 'FX Trade Official Settlement',
    bankName: 'DCB bank',
    accountHolderName: 'FX Trade Global Settlement Pvt Ltd',
    accountNumber: '03014700002233',
    ifscCode: 'DCBL0000030',
    accountType: 'Current Account',
    branchName: 'Corporate Banking Branch',
    instructions: '1. Transfer funds via IMPS, NEFT, RTGS or UPI to the official company account above.\n2. Note down the 12-digit UTR / Reference number.\n3. Upload clear screenshot showing complete 12-digit UTR/Reference number for verification.',
    minDepositINR: 500,
  });

  // Deposit Rail: UPI vs Direct Bank Account Transfer vs High-Value Crypto (> 1 Lakh)
  const [depositRail, setDepositRail] = useState<'UPI' | 'BANK' | 'CRYPTO'>('UPI');
  const [cryptoNetwork, setCryptoNetwork] = useState<'USDT (TRC20)' | 'USDT (BEP20)'>('USDT (TRC20)');
  const [withdrawCryptoAddress, setWithdrawCryptoAddress] = useState('');
  const [copiedBankAcc, setCopiedBankAcc] = useState(false);
  const [copiedIfsc, setCopiedIfsc] = useState(false);
  const [copiedAllBank, setCopiedAllBank] = useState(false);

  // Deposit Form State
  const curr = CURRENCY_CONFIGS[account.currency] || CURRENCY_CONFIGS.USD;
  const initialLocalAmount = Math.round(50 * curr.rateAgainstUSD).toString();
  const [depositAmountInput, setDepositAmountInput] = useState<string>(initialLocalAmount);
  const [promoCodeInput, setPromoCodeInput] = useState<string>('');
  const [appliedPromo, setAppliedPromo] = useState<string | null>(null);
  const [promoBonusAmount, setPromoBonusAmount] = useState<number>(0);
  const [promoBonusPct, setPromoBonusPct] = useState<number>(0);
  const [promoSuccessMsg, setPromoSuccessMsg] = useState<string | null>(null);
  const [isValidatingPromo, setIsValidatingPromo] = useState<boolean>(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [utrNumber, setUtrNumber] = useState('');
  const [proofImage, setProofImage] = useState<string | null>(null);
  const [proofFileName, setProofFileName] = useState<string | null>(null);
  const [isSubmittingDeposit, setIsSubmittingDeposit] = useState(false);
  const [depositError, setDepositError] = useState<string | null>(null);
  const [depositSuccessData, setDepositSuccessData] = useState<{ reference: string; amount: number; transactionId?: string; rail?: string } | null>(null);
  const [realQrDataUrl, setRealQrDataUrl] = useState<string>('');
  const [depositStep, setDepositStep] = useState<'DETAILS' | 'GATEWAY'>('DETAILS');
  const [gatewayTimerSec, setGatewayTimerSec] = useState<number>(900);
  const [gatewayOrderId, setGatewayOrderId] = useState<string>('');

  useEffect(() => {
    if (!isOpen || activeTab !== 'DEPOSIT') {
      setDepositStep('DETAILS');
    }
  }, [isOpen, activeTab]);

  useEffect(() => {
    if (!isOpen || activeTab !== 'DEPOSIT' || depositStep !== 'GATEWAY' || depositSuccessData) return;
    const timer = setInterval(() => {
      setGatewayTimerSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [isOpen, activeTab, depositStep, depositSuccessData]);

  // Fetch live payment settings whenever modal is opened
  useEffect(() => {
    if (!isOpen) return;
    fetch(apiUrl('/api/payment/settings'))
      .then((res) => res.json())
      .then((data) => {
        if (data?.settings) {
          setPaymentSettings(data.settings);
        }
      })
      .catch((err) => console.warn('Could not fetch payment settings:', err));
  }, [isOpen]);

  // Withdrawal Form State & Bank Details Lock
  const savedBank = account.savedBankDetails;
  const isBankDetailsLocked = !!(savedBank?.isLocked || (savedBank?.accountNumber && savedBank?.accountNumber.trim()) || (savedBank?.upiId && savedBank?.upiId.trim()));

  const [withdrawAmountInput, setWithdrawAmountInput] = useState<string>(account.currency === 'INR' ? '2500' : Math.ceil((2500 / 95) * curr.rateAgainstUSD).toString());
  const [withdrawType, setWithdrawType] = useState<'UPI' | 'BANK' | 'CRYPTO'>('UPI');
  const [withdrawUpiId, setWithdrawUpiId] = useState(savedBank?.upiId || '');
  const [bankHolderName, setBankHolderName] = useState(savedBank?.accountHolderName || account.name || '');
  const [bankAccountNumber, setBankAccountNumber] = useState(savedBank?.accountNumber || '');
  const [bankIfsc, setBankIfsc] = useState(savedBank?.ifscCode || '');
  const [bankName, setBankName] = useState(savedBank?.bankName || '');
  const [isSubmittingWithdraw, setIsSubmittingWithdraw] = useState(false);
  const [withdrawError, setWithdrawError] = useState<string | null>(null);
  const [withdrawSuccessData, setWithdrawSuccessData] = useState<{ reference: string; amount: number } | null>(null);

  useEffect(() => {
    if (savedBank) {
      if (savedBank.upiId) setWithdrawUpiId(savedBank.upiId);
      if (savedBank.accountHolderName) setBankHolderName(savedBank.accountHolderName);
      if (savedBank.accountNumber) setBankAccountNumber(savedBank.accountNumber);
      if (savedBank.ifscCode) setBankIfsc(savedBank.ifscCode);
      if (savedBank.bankName) setBankName(savedBank.bankName);
    }
  }, [savedBank]);

  const activeUpiId = paymentSettings.upiId || 'fxtrade@icici';
  const numericDeposit = Number(depositAmountInput) || 0;
  const depositAmountUSD = numericDeposit / curr.rateAgainstUSD;

  // Preset Chips in Local Currency based on active currency
  const getDepositPresetChips = (currencyCode: string): number[] => {
    switch (currencyCode) {
      case 'INR': return [500, 1000, 2500, 5000, 10000, 25000];
      case 'IDR': return [100000, 250000, 500000, 1000000, 2500000, 5000000];
      case 'BRL': return [50, 100, 250, 500, 1000, 2500];
      case 'TRY': return [250, 500, 1000, 2500, 5000, 10000];
      case 'NGN': return [10000, 25000, 50000, 100000, 250000, 500000];
      case 'AED': return [50, 100, 200, 500, 1000, 2000];
      case 'JPY': return [1500, 3000, 7500, 15000, 30000, 75000];
      default: return [10, 25, 50, 100, 250, 500]; // USD, EUR, GBP
    }
  };
  const depositPresetChips = getDepositPresetChips(account.currency);

  // Dynamic Server-Validated Promo Calculation
  const bonusAmountLocal = appliedPromo ? promoBonusAmount : 0;
  const totalCreditedLocal = numericDeposit + bonusAmountLocal;

  // Generate standard scannable UPI string for all Indian apps (GPay, PhonePe, Paytm, Navi, BHIM)
  // MUST run before any conditional returns to obey React Rules of Hooks
  useEffect(() => {
    if (!isOpen) return;
    const upiUri = `upi://pay?pa=${encodeURIComponent(activeUpiId)}&pn=${encodeURIComponent(paymentSettings.upiName || 'FX Trade')}&am=${numericDeposit > 0 ? numericDeposit.toFixed(2) : '100.00'}&cu=INR&tn=${encodeURIComponent('FXTrade Deposit')}`;
    QRCode.toDataURL(upiUri, {
      width: 280,
      margin: 1,
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => setRealQrDataUrl(url))
      .catch((err) => console.error('QR generation error:', err));
  }, [isOpen, activeUpiId, paymentSettings.upiName, numericDeposit]);

  if (!isOpen) return null;

  const handleApplyPromo = async () => {
    setPromoError(null);
    setPromoSuccessMsg(null);
    const code = promoCodeInput.trim().toUpperCase();
    if (!code) {
      setPromoError('Please enter a coupon code');
      return;
    }
    if (numericDeposit <= 0) {
      setPromoError('Please enter a valid deposit amount first');
      return;
    }
    setIsValidatingPromo(true);
    try {
      const res = await fetch(apiUrl('/api/coupons/validate'), {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          code,
          depositAmount: numericDeposit,
          currency: account.currency || 'INR',
        }),
      });
      const data = await res.json();
      if (data.valid) {
        setAppliedPromo(code);
        setPromoBonusAmount(data.bonus || 0);
        setPromoBonusPct(data.bonusPercentage || 0);
        setPromoSuccessMsg(data.message || 'Promo code applied!');
      } else {
        setAppliedPromo(null);
        setPromoBonusAmount(0);
        setPromoBonusPct(0);
        setPromoError(data.message || 'Invalid or ineligible coupon code.');
      }
    } catch {
      setPromoError('Unable to connect to verification server. Please retry.');
    } finally {
      setIsValidatingPromo(false);
    }
  };

  const handleCopyUpi = () => {
    navigator.clipboard.writeText(activeUpiId);
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 2000);
  };

  const handleCopyBankAcc = () => {
    navigator.clipboard.writeText(paymentSettings.accountNumber);
    setCopiedBankAcc(true);
    setTimeout(() => setCopiedBankAcc(false), 2000);
  };

  const handleCopyIfsc = () => {
    navigator.clipboard.writeText(paymentSettings.ifscCode);
    setCopiedIfsc(true);
    setTimeout(() => setCopiedIfsc(false), 2000);
  };

  const handleCopyAllBankDetails = () => {
    const text = `FX TRADE OFFICIAL BANK DETAILS:
Bank Name: ${paymentSettings.bankName}
Account Holder: ${paymentSettings.accountHolderName}
Account Number: ${paymentSettings.accountNumber}
IFSC Code: ${paymentSettings.ifscCode}
Account Type: ${paymentSettings.accountType}
Branch: ${paymentSettings.branchName}
Deposit Amount: ${curr.symbol}${numericDeposit.toLocaleString()} (${account.currency})`;

    navigator.clipboard.writeText(text);
    setCopiedAllBank(true);
    setTimeout(() => setCopiedAllBank(false), 2500);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setProofFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        try {
          const maxWidth = 1200;
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const compressed = canvas.toDataURL('image/jpeg', 0.82);
            setProofImage(compressed);
            return;
          }
        } catch (err) {
          console.warn('Canvas compression fallback:', err);
        }
        setProofImage(rawDataUrl);
      };
      img.onerror = () => {
        setProofImage(rawDataUrl);
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleProceedToGateway = () => {
    setDepositError(null);
    if (numericDeposit <= 0) {
      setDepositError('Please enter a valid deposit amount');
      return;
    }
    const minDepositUSD = paymentSettings.minDepositUSD || 10;
    const minDepositINR = Math.round(minDepositUSD * 95);
    const depositINR = account.currency === 'INR' ? numericDeposit : depositAmountUSD * 95;
    const cryptoMinINR = paymentSettings.cryptoMinINR || 100000;

    if (depositAmountUSD < minDepositUSD - 0.01) {
      setDepositError(
        account.currency === 'INR'
          ? `Minimum deposit is $${minDepositUSD} (₹${minDepositINR.toLocaleString()}).`
          : `Minimum deposit is $${minDepositUSD}.`
      );
      return;
    }

    if (depositRail === 'CRYPTO' && depositINR <= cryptoMinINR) {
      setDepositError(`Crypto deposit is only open for amounts above ₹${cryptoMinINR.toLocaleString()} (1 Lakh) and must be coordinated with our Support Team.`);
      return;
    }

    setGatewayOrderId(`FXT-GW-${Math.floor(100000 + Math.random() * 900000)}`);
    setGatewayTimerSec(900);
    setDepositStep('GATEWAY');
  };

  const formatGatewayTimer = (sec: number) => {
    const m = Math.floor(sec / 60).toString().padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const handleSubmitDepositProof = async () => {
    if (numericDeposit <= 0) {
      setDepositError('Please enter a valid deposit amount');
      return;
    }
    const minDepositUSD = paymentSettings.minDepositUSD || 10;
    const minDepositINR = Math.round(minDepositUSD * 95);
    const depositINR = account.currency === 'INR' ? numericDeposit : depositAmountUSD * 95;
    const cryptoMinINR = paymentSettings.cryptoMinINR || 100000;

    if (depositAmountUSD < minDepositUSD - 0.01) {
      setDepositError(
        account.currency === 'INR'
          ? `Minimum deposit is $${minDepositUSD} (₹${minDepositINR.toLocaleString()}).`
          : `Minimum deposit is $${minDepositUSD}.`
      );
      return;
    }

    if (depositRail === 'CRYPTO' && depositINR <= cryptoMinINR) {
      setDepositError(`Crypto deposit is only open for amounts above ₹${cryptoMinINR.toLocaleString()} (1 Lakh) and must be coordinated with our Support Team.`);
      return;
    }

    const finalUtr = utrNumber.trim();
    if (!finalUtr || finalUtr.length < 4) {
      setDepositError(
        depositRail === 'CRYPTO'
          ? 'Please enter the Crypto TxHash or Support Request Reference from our Support Team'
          : 'Please enter your 12-digit transaction UTR / Reference number from your payment receipt'
      );
      return;
    }

    setDepositError(null);
    setIsSubmittingDeposit(true);

    try {
      const response = await fetch(apiUrl('/api/payment/deposit-proof'), {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          userId: account.id,
          userName: account.name,
          amount: numericDeposit,
          currency: account.currency,
          amountUSD: depositAmountUSD,
          utrNumber: finalUtr,
          proofImage: proofImage || undefined,
          promoCode: appliedPromo || undefined,
          paymentRail: depositRail,
          cryptoDetails: depositRail === 'CRYPTO' ? {
            network: cryptoNetwork,
            txHash: finalUtr,
          } : undefined,
          bankDetails: depositRail === 'BANK' ? {
            bankName: paymentSettings.bankName,
            holderName: paymentSettings.accountHolderName,
            accountNumber: paymentSettings.accountNumber,
            ifscCode: paymentSettings.ifscCode,
            accountType: paymentSettings.accountType,
            branchName: paymentSettings.branchName,
          } : depositRail === 'UPI' ? {
            upiId: activeUpiId,
            holderName: paymentSettings.upiName,
          } : undefined,
        }),
      });

      const data = await response.json();
      if (data.success) {
        setDepositSuccessData({
          reference: data.reference || 'FXT-DEP-' + Math.floor(100000 + Math.random() * 900000),
          amount: numericDeposit,
          transactionId: data.transactionId,
          rail: depositRail,
        });
        confetti({
          particleCount: 100,
          spread: 70,
          origin: { y: 0.6 },
        });
      } else {
        setDepositError(data.error || 'Failed to submit deposit proof');
      }
    } catch {
      setDepositError('Network error while submitting deposit proof. Please check your connection and try again.');
    } finally {
      setIsSubmittingDeposit(false);
    }
  };

  const numericWithdraw = Number(withdrawAmountInput) || 0;
  const withdrawAmountUSD = numericWithdraw / curr.rateAgainstUSD;
  const realBalanceLocal = account.realBalance;
  const minWithdrawalINR = paymentSettings.minWithdrawalINR || 2500;
  const cryptoMinINR = paymentSettings.cryptoMinINR || 100000;
  const withdrawINR = account.currency === 'INR' ? numericWithdraw : withdrawAmountUSD * 95;
  const depositINR = account.currency === 'INR' ? numericDeposit : depositAmountUSD * 95;
  const isCryptoDepositUnlocked = depositINR > cryptoMinINR;
  const isCryptoWithdrawUnlocked = withdrawINR > cryptoMinINR;

  const reqDepositTurnover = account.requiredDepositTurnover || 0;
  const doneDepositTurnover = account.completedDepositTurnover || 0;
  const depositTurnoverRemaining = Math.max(0, Number((reqDepositTurnover - doneDepositTurnover).toFixed(2)));
  const lockedBonus = account.lockedBonusBalance || 0;
  const reqBonusTurnover = account.requiredBonusTurnover || 0;
  const doneBonusTurnover = account.completedBonusTurnover || 0;
  const isBonusLocked = lockedBonus > 0 && doneBonusTurnover < reqBonusTurnover;
  const bonusTurnoverRemaining = isBonusLocked ? Math.max(0, Number((reqBonusTurnover - doneBonusTurnover).toFixed(2))) : 0;
  const withdrawableBalance = isBonusLocked
    ? Math.max(0, Number((account.realBalance - lockedBonus).toFixed(2)))
    : account.realBalance;

  const handleSubmitWithdrawal = async () => {
    if (!account.isKycVerified) {
      setWithdrawError('Aadhaar KYC Verification is strictly required before requesting withdrawals. Please complete your Aadhaar identity verification first.');
      return;
    }

    if (numericWithdraw <= 0) {
      setWithdrawError('Please enter a valid withdrawal amount');
      return;
    }
    if (withdrawINR < minWithdrawalINR) {
      setWithdrawError(
        account.currency === 'INR'
          ? `Minimum withdrawal is ₹${minWithdrawalINR.toLocaleString()}.`
          : `Minimum withdrawal is $${Math.ceil(minWithdrawalINR / 95)} (₹${minWithdrawalINR.toLocaleString()}).`
      );
      return;
    }
    if (depositTurnoverRemaining > 0) {
      setWithdrawError(`Please trade ${formatCurrency(depositTurnoverRemaining, account.currency)} more (1x deposited amount) before withdrawing.`);
      return;
    }
    if (numericWithdraw > withdrawableBalance) {
      if (isBonusLocked && numericWithdraw <= account.realBalance) {
        setWithdrawError(`Bonus funds (${formatCurrency(lockedBonus, account.currency)}) require 3x wagering. Trade ${formatCurrency(bonusTurnoverRemaining, account.currency)} more to unlock bonus withdrawal.`);
        return;
      }
      setWithdrawError(`Insufficient withdrawable balance. You have ${formatCurrency(withdrawableBalance, account.currency)} available to withdraw.`);
      return;
    }

    if (withdrawType === 'CRYPTO') {
      if (!isCryptoWithdrawUnlocked) {
        setWithdrawError(`Crypto withdrawal is only open for amounts above ₹${cryptoMinINR.toLocaleString()} (1 Lakh) via Support Team.`);
        return;
      }
      if (!withdrawCryptoAddress.trim() || withdrawCryptoAddress.trim().length < 10) {
        setWithdrawError('Please enter a valid Crypto wallet address.');
        return;
      }
    } else if (withdrawType === 'UPI') {
      if (!withdrawUpiId.trim() || !withdrawUpiId.includes('@')) {
        setWithdrawError('Please enter a valid UPI ID (e.g. yourname@okhdfcbank)');
        return;
      }
    } else {
      if (!bankAccountNumber.trim() || !bankIfsc.trim() || !bankHolderName.trim()) {
        setWithdrawError('Please fill in Account Holder, Account Number and IFSC Code');
        return;
      }
    }

    setWithdrawError(null);
    setIsSubmittingWithdraw(true);

    try {
      const response = await fetch(apiUrl('/api/payment/withdraw-request'), {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          userId: account.id,
          amount: numericWithdraw,
          amountUSD: withdrawAmountUSD,
          payoutMethod: withdrawType,
          cryptoDetails: withdrawType === 'CRYPTO' ? {
            network: cryptoNetwork,
            walletAddress: withdrawCryptoAddress.trim(),
          } : undefined,
          bankDetails: withdrawType === 'UPI' 
            ? { upiId: withdrawUpiId.trim() } 
            : withdrawType === 'BANK' ? { 
                accountHolder: bankHolderName.trim(), 
                accountNumber: bankAccountNumber.trim(), 
                ifsc: bankIfsc.trim().toUpperCase(), 
                bankName: bankName.trim() || 'Bank Transfer' 
              } : undefined,
        }),
      });

      const data = await response.json();
      if (data.success) {
        // Automatically save and lock bank details upon first successful withdrawal request
        try {
          fetch(apiUrl('/api/user/bank-details'), {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({
              userId: account.id,
              bankName: bankName.trim(),
              accountNumber: bankAccountNumber.trim(),
              ifscCode: bankIfsc.trim().toUpperCase(),
              accountHolderName: bankHolderName.trim(),
              upiId: withdrawUpiId.trim(),
            }),
          }).catch(() => {});
        } catch (err) {}

        setWithdrawSuccessData({
          reference: data.reference || 'FXT-WDR-' + Math.floor(100000 + Math.random() * 900000),
          amount: numericWithdraw,
        });
      } else {
        setWithdrawError(data.error || 'Failed to submit withdrawal request');
      }
    } catch {
      setWithdrawError('Network error while submitting withdrawal request. Please check your connection and try again.');
    } finally {
      setIsSubmittingWithdraw(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-2 sm:p-4 animate-in fade-in duration-200">
      <div className={`w-full max-w-2xl rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[94dvh] border transition-colors ${
        isLight ? 'bg-white border-slate-200 text-slate-800' : 'bg-[#151a26] border-[#293246] text-gray-100'
      }`}>
        {/* Top Header */}
        <div className={`p-4 sm:p-5 border-b flex items-center justify-between ${
          isLight ? 'border-slate-200 bg-slate-50' : 'border-[#293246] bg-[#1a2130]'
        }`}>
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center shadow-lg shadow-emerald-500/20 text-slate-950 font-black">
              FG
            </div>
            <div>
              <h2 className={`text-base font-black ${isLight ? 'text-slate-900' : 'text-white'}`}>
                Deposit & Withdrawal
              </h2>
              <p className={`text-xs ${isLight ? 'text-slate-500' : 'text-gray-400'}`}>
                Instant UPI & Net Banking Settlement
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            <a
              href={`https://wa.me/919180169771?text=${encodeURIComponent(`Hello FX Trade Customer Care,\n\nI need assistance with Cashier / Deposit / Withdrawal.\nTrader Name: ${account.name}\nAccount ID: ${account.id}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30 text-xs font-bold transition shadow-sm"
              title="Chat with Customer Care on WhatsApp"
            >
              <MessageCircle className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="hidden sm:inline">Customer Care</span>
            </a>
            <button
              onClick={onClose}
              className={`p-2 rounded-xl transition ${
                isLight ? 'text-slate-400 hover:text-slate-700 hover:bg-slate-200' : 'text-gray-400 hover:text-white hover:bg-white/10'
              }`}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Deposit vs Withdraw vs History Tabs */}
        <div className={`grid grid-cols-3 border-b ${
          isLight ? 'bg-slate-100 border-slate-200' : 'bg-[#10141f] border-[#293246]'
        }`}>
          <button
            onClick={() => {
              setActiveTab('DEPOSIT');
              setDepositSuccessData(null);
              setWithdrawSuccessData(null);
            }}
            className={`py-3.5 text-[11px] sm:text-xs font-black uppercase tracking-wider flex items-center justify-center space-x-1.5 transition ${
              activeTab === 'DEPOSIT'
                ? isLight 
                  ? 'border-b-2 border-emerald-600 text-emerald-600 bg-white' 
                  : 'border-b-2 border-emerald-400 text-emerald-400 bg-[#151a26]'
                : isLight ? 'text-slate-500 hover:text-slate-800' : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            <ArrowDownCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>Deposit</span>
          </button>
          <button
            onClick={() => {
              setActiveTab('WITHDRAW');
              setDepositSuccessData(null);
              setWithdrawSuccessData(null);
            }}
            className={`py-3.5 text-[11px] sm:text-xs font-black uppercase tracking-wider flex items-center justify-center space-x-1.5 transition ${
              activeTab === 'WITHDRAW'
                ? isLight 
                  ? 'border-b-2 border-emerald-600 text-emerald-600 bg-white' 
                  : 'border-b-2 border-emerald-400 text-emerald-400 bg-[#151a26]'
                : isLight ? 'text-slate-500 hover:text-slate-800' : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            <ArrowUpCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>Withdraw</span>
          </button>
          <button
            onClick={() => {
              fetchUserTransactions();
              setActiveTab('HISTORY');
              setDepositSuccessData(null);
              setWithdrawSuccessData(null);
            }}
            className={`py-3.5 text-[11px] sm:text-xs font-black uppercase tracking-wider flex items-center justify-center space-x-1.5 transition ${
              activeTab === 'HISTORY'
                ? isLight 
                  ? 'border-b-2 border-emerald-600 text-emerald-600 bg-white' 
                  : 'border-b-2 border-emerald-400 text-emerald-400 bg-[#151a26]'
                : isLight ? 'text-slate-500 hover:text-slate-800' : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            <History className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>History</span>
            {(userTransactions || []).filter((t) => t.status === 'PENDING').length > 0 && (
              <span className="bg-amber-500 text-slate-950 text-[9px] font-black px-1.5 py-0.2 rounded-full">
                {(userTransactions || []).filter((t) => t.status === 'PENDING').length}
              </span>
            )}
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* ================= DEPOSIT TAB ================= */}
          {activeTab === 'DEPOSIT' && (
            depositSuccessData ? (
              /* Success Pop-up: Waiting for Confirmation */
              <div className="py-6 sm:py-8 flex flex-col items-center text-center space-y-4 animate-in zoom-in-95">
                <div className="w-16 h-16 rounded-full bg-amber-500/20 border-2 border-amber-500 flex items-center justify-center text-amber-400 animate-pulse">
                  <Clock className="w-9 h-9" />
                </div>

                <div className="space-y-1">
                  <h3 className={`text-xl font-black ${isLight ? 'text-slate-900' : 'text-white'}`}>
                    Waiting for Confirmation
                  </h3>
                  <div className="inline-block bg-amber-500/15 border border-amber-500/30 text-amber-500 font-extrabold text-xs px-3.5 py-1 rounded-full uppercase tracking-wide">
                    ⏳ Waiting for Confirmation
                  </div>
                </div>

                <div className={`w-full max-w-md p-4 rounded-2xl border text-left text-xs space-y-2.5 ${
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#10141f] border-[#293246]'
                }`}>
                  <div className="flex justify-between">
                    <span className={isLight ? 'text-slate-500' : 'text-gray-400'}>Reference ID:</span>
                    <span className="font-mono font-bold text-amber-400">{depositSuccessData.reference}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className={isLight ? 'text-slate-500' : 'text-gray-400'}>Deposit Amount:</span>
                    <span className="font-extrabold text-emerald-400">
                      {curr.symbol}{numericDeposit.toLocaleString()} ({formatCurrency(depositAmountUSD, 'USD')})
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className={isLight ? 'text-slate-500' : 'text-gray-400'}>Payment Rail:</span>
                    <span className="font-semibold">{depositSuccessData.rail === 'BANK' ? '🏛️ Direct Bank Transfer' : '⚡ UPI Instant QR'}</span>
                  </div>
                  {utrNumber && (
                    <div className="flex justify-between">
                      <span className={isLight ? 'text-slate-500' : 'text-gray-400'}>UTR Reference:</span>
                      <span className="font-mono font-semibold text-emerald-400">{utrNumber}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className={isLight ? 'text-slate-500' : 'text-gray-400'}>Verification Status:</span>
                    <span className="text-amber-500 font-black">PENDING VERIFICATION</span>
                  </div>
                </div>

                <p className={`text-xs max-w-md leading-relaxed ${isLight ? 'text-slate-600' : 'text-gray-400'}`}>
                  Your payment receipt and UTR reference have been forwarded to the verification desk. Your transaction is <strong>Waiting for Confirmation</strong>. Once Customer Care verifies your deposit, the funds will immediately reflect in your live trading account balance.
                </p>

                <button
                  type="button"
                  onClick={() => {
                    const msg = `Hello FX Trade Customer Care,\n\nI have submitted a deposit and request instant verification & approval:\nTrader Name: ${account.name}\nTrader ID: ${account.id}\nDeposit Amount: ${curr.symbol}${numericDeposit.toLocaleString()}\nReference ID: ${depositSuccessData?.reference || 'N/A'}\nUTR Number: ${utrNumber || 'N/A'}\n\nPlease verify and credit my live trading balance.`;
                    window.open(`https://wa.me/919180169771?text=${encodeURIComponent(msg)}`, '_blank');
                  }}
                  className="w-full max-w-md py-3.5 px-4 rounded-2xl bg-[#25D366] hover:bg-[#20ba5a] text-slate-950 font-black text-xs flex items-center justify-center space-x-2 shadow-lg shadow-emerald-500/10 transition active:scale-98"
                >
                  <MessageCircle className="w-4 h-4 fill-current" />
                  <span>WhatsApp for Instant Approval & Verification</span>
                </button>

                <div className="w-full max-w-md flex flex-col sm:flex-row gap-2.5">
                  <button
                    onClick={() => {
                      fetchUserTransactions();
                      setActiveTab('HISTORY');
                      setWithdrawSuccessData(null);
                    }}
                    className="flex-1 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-400 font-bold py-3 px-4 rounded-2xl text-xs transition"
                  >
                    View Status in History →
                  </button>
                  <button
                    onClick={onClose}
                    className="flex-1 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black py-3 px-4 rounded-2xl shadow-xl shadow-emerald-500/20 transition transform active:scale-95 text-xs"
                  >
                    Return to Floor
                  </button>
                </div>
              </div>
            ) : (
              /* Deposit Form */
              <div className="space-y-5">
                {depositError && (
                  <div className="bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs p-3.5 rounded-2xl flex items-center space-x-2 animate-in fade-in">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{depositError}</span>
                  </div>
                )}

                {depositStep === 'DETAILS' ? (
                  <>
                {/* Step 1: Enter Any Amount (No 3-digit lock!) */}
                <div>
                  <label className={`text-xs font-bold block mb-2 ${isLight ? 'text-slate-700' : 'text-gray-300'}`}>
                    1. Deposit Amount ({curr.code})
                  </label>
                  <div className={`flex items-center border rounded-2xl px-4 py-3 transition ${
                    isLight ? 'bg-slate-50 border-slate-300 focus-within:border-emerald-500' : 'bg-[#10141f] border-[#293246] focus-within:border-emerald-500/60'
                  }`}>
                    <span className={`text-xl font-black mr-2 ${isLight ? 'text-slate-600' : 'text-gray-400'}`}>
                      {curr.symbol}
                    </span>
                    <input
                      type="text"
                      value={depositAmountInput}
                      onChange={(e) => {
                        const val = e.target.value.replace(/[^0-9.]/g, '');
                        setDepositAmountInput(val);
                      }}
                      placeholder="Enter any amount"
                      className={`w-full bg-transparent text-xl font-black mono-num focus:outline-none ${
                        isLight ? 'text-slate-900' : 'text-white'
                      }`}
                    />
                  </div>

                  {/* Preset quick selection chips */}
                  <div className="flex flex-wrap gap-2 mt-2">
                    {depositPresetChips.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setDepositAmountInput(preset.toString())}
                        className={`py-1.5 px-3 rounded-xl border text-xs font-bold transition ${
                          depositAmountInput === preset.toString()
                            ? 'border-emerald-500 bg-emerald-500/15 text-emerald-500'
                            : isLight 
                              ? 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200' 
                              : 'border-[#293246] bg-[#10141f] text-gray-400 hover:text-white'
                        }`}
                      >
                        {curr.symbol}{preset.toLocaleString()}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Step 2: Promo Code (Manual Apply only!) */}
                <div>
                  <label className={`text-xs font-bold block mb-2 flex items-center justify-between ${
                    isLight ? 'text-slate-700' : 'text-gray-300'
                  }`}>
                    <span className="flex items-center space-x-1.5">
                      <Tag className="w-3.5 h-3.5 text-amber-500" />
                      <span>Special Promo Bonus Code (Optional)</span>
                    </span>
                    {appliedPromo && (
                      <span className="text-xs text-amber-500 font-black flex items-center space-x-1">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>+{promoBonusPct}% Bonus Applied ({curr.symbol}{promoBonusAmount.toLocaleString()})</span>
                      </span>
                    )}
                  </label>
                  <div className="flex space-x-2">
                    <input
                      type="text"
                      value={promoCodeInput}
                      onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                      placeholder="Enter promo code"
                      className={`flex-1 border rounded-2xl px-4 py-2.5 text-xs font-mono font-bold uppercase focus:outline-none ${
                        isLight 
                          ? 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400' 
                          : 'bg-[#10141f] border-[#293246] text-white placeholder-gray-500'
                      }`}
                    />
                    <button
                      type="button"
                      disabled={isValidatingPromo}
                      onClick={handleApplyPromo}
                      className="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black text-xs rounded-2xl transition"
                    >
                      {isValidatingPromo ? 'Checking...' : 'Apply'}
                    </button>
                  </div>
                  {promoSuccessMsg && (
                    <div className="text-[11px] text-emerald-400 mt-1 font-semibold flex items-center space-x-1">
                      <Check className="w-3.5 h-3.5" />
                      <span>{promoSuccessMsg}</span>
                    </div>
                  )}
                  {promoError && (
                    <div className="text-[11px] text-rose-500 mt-1 font-semibold">{promoError}</div>
                  )}
                </div>

                {/* Step 2: Payment Method Rail (UPI vs Bank Account) */}
                <div className="space-y-2">
                  <label className={`text-xs font-bold block ${isLight ? 'text-slate-700' : 'text-gray-300'}`}>
                    2. Select Payment Transfer Rail
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setDepositRail('UPI')}
                      className={`p-3 rounded-2xl border text-xs font-black transition flex items-center space-x-2.5 text-left ${
                        depositRail === 'UPI'
                          ? 'bg-gradient-to-r from-emerald-500/20 to-teal-500/20 border-emerald-500 text-emerald-400 shadow-lg shadow-emerald-500/10'
                          : isLight
                          ? 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                          : 'bg-[#10141f] border-[#293246] text-gray-400 hover:text-white'
                      }`}
                    >
                      <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0 text-emerald-400">
                        <Smartphone className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="font-bold">UPI Instant QR</div>
                        <div className="text-[10px] font-normal opacity-75">Min $10 (₹950)</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDepositRail('BANK')}
                      className={`p-3 rounded-2xl border text-xs font-black transition flex items-center space-x-2.5 text-left ${
                        depositRail === 'BANK'
                          ? 'bg-gradient-to-r from-sky-500/20 to-indigo-500/20 border-sky-500 text-sky-400 shadow-lg shadow-sky-500/10'
                          : isLight
                          ? 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                          : 'bg-[#10141f] border-[#293246] text-gray-400 hover:text-white'
                      }`}
                    >
                      <div className="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center shrink-0 text-sky-400">
                        <Building2 className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="font-bold">Bank Account</div>
                        <div className="text-[10px] font-normal opacity-75">IMPS • NEFT • RTGS</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDepositRail('CRYPTO')}
                      className={`p-3 rounded-2xl border text-xs font-black transition flex items-center space-x-2.5 text-left relative ${
                        depositRail === 'CRYPTO'
                          ? 'bg-gradient-to-r from-amber-500/20 to-orange-500/20 border-amber-500 text-amber-400 shadow-lg shadow-amber-500/10'
                          : isLight
                          ? 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                          : 'bg-[#10141f] border-[#293246] text-gray-400 hover:text-white'
                      }`}
                    >
                      <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0 text-amber-400">
                        {isCryptoDepositUnlocked ? <Sparkles className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                      </div>
                      <div>
                        <div className="font-bold flex items-center space-x-1">
                          <span>Crypto USDT</span>
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-black">&gt; ₹1L</span>
                        </div>
                        <div className="text-[10px] font-normal opacity-75">Support Team Desk</div>
                      </div>
                    </button>
                  </div>
                </div>
                  </>
                ) : (
                  <div className="space-y-4 animate-in fade-in duration-150">
                    {/* Dedicated Payment Gateway Checkout Header + Live Countdown Timer */}
                    <div className={`p-3.5 sm:p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
                      isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#10141f] border-[#293246]'
                    }`}>
                      <div className="flex items-center space-x-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setDepositError(null);
                            setDepositStep('DETAILS');
                          }}
                          className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold transition ${
                            isLight ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100' : 'bg-[#182030] border-[#293246] text-gray-300 hover:text-white'
                          }`}
                        >
                          ← Back
                        </button>
                        <div>
                          <div className="flex items-center space-x-1.5">
                            <ShieldCheck className="w-4 h-4 text-emerald-500" />
                            <span className={`text-xs font-black uppercase tracking-wider ${isLight ? 'text-slate-900' : 'text-white'}`}>
                              FX Trade Payment Gateway
                            </span>
                          </div>
                          <div className="text-[10px] font-mono text-gray-400">
                            Order Ref: <strong className="text-sky-400">{gatewayOrderId}</strong>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center space-x-2">
                        <div className={`px-3 py-1.5 rounded-xl border font-mono text-xs font-black flex items-center space-x-1.5 ${
                          gatewayTimerSec <= 60
                            ? 'bg-rose-500/15 border-rose-500/40 text-rose-400 animate-pulse'
                            : 'bg-amber-500/15 border-amber-500/30 text-amber-400'
                        }`}>
                          <Clock className="w-3.5 h-3.5" />
                          <span>{gatewayTimerSec > 0 ? formatGatewayTimer(gatewayTimerSec) : 'EXPIRED'}</span>
                        </div>
                        {gatewayTimerSec === 0 && (
                          <button
                            type="button"
                            onClick={() => setGatewayTimerSec(900)}
                            className="px-2.5 py-1.5 rounded-xl bg-emerald-500 text-slate-950 font-black text-[11px] flex items-center space-x-1"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Refresh</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Payable Amount Summary */}
                    <div className={`p-3.5 rounded-2xl border flex items-center justify-between ${
                      isLight ? 'bg-emerald-50 border-emerald-200' : 'bg-emerald-500/10 border-emerald-500/30'
                    }`}>
                      <div>
                        <span className="text-[11px] font-semibold text-gray-400 block">Payable Amount ({depositRail})</span>
                        <span className="text-lg font-black text-emerald-400 mono-num">
                          {curr.symbol}{numericDeposit.toLocaleString()} {curr.code}
                        </span>
                      </div>
                      {appliedPromo && (
                        <div className="text-right">
                          <span className="text-[10px] text-amber-400 font-bold block">Promo {appliedPromo}</span>
                          <span className="text-xs font-black text-amber-300">+{curr.symbol}{promoBonusAmount.toLocaleString()} Bonus</span>
                        </div>
                      )}
                    </div>

                {/* Step 3A: UPI Instant QR View */}
                {depositRail === 'UPI' && (
                  <div className={`p-4 sm:p-5 rounded-2xl border space-y-4 animate-in fade-in duration-150 ${
                    isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#10141f] border-[#293246]'
                  }`}>
                    <div className="flex items-center justify-between">
                      <span className={`text-xs font-black uppercase tracking-wider flex items-center space-x-1.5 ${
                        isLight ? 'text-slate-800' : 'text-gray-200'
                      }`}>
                        <QrCode className="w-4 h-4 text-emerald-500" />
                        <span>3. Scan QR or Pay to Official UPI</span>
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500">
                        Zero Processing Fee
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center gap-4">
                      {/* Dynamic Real Scannable UPI QR Code */}
                      <div className="w-36 h-36 bg-white rounded-2xl p-2 shadow-lg flex flex-col items-center justify-center shrink-0 border border-slate-300">
                        {realQrDataUrl ? (
                          <img
                            src={realQrDataUrl}
                            alt="FX Trade UPI QR"
                            className="w-full h-full object-contain rounded-lg"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-gray-400 text-xs">
                            Generating QR...
                          </div>
                        )}
                        <span className="text-[9px] font-black text-slate-700 tracking-wider mt-0.5">GPay • PhonePe • Paytm</span>
                      </div>

                      <div className="flex-1 space-y-2 text-center sm:text-left w-full">
                        <div className={`text-xs ${isLight ? 'text-slate-600' : 'text-gray-400'}`}>
                          Payable Amount: <strong className="text-emerald-500 font-mono text-base">{curr.symbol}{numericDeposit.toLocaleString()}</strong>
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <span className={`text-[11px] font-semibold ${isLight ? 'text-slate-500' : 'text-gray-400'}`}>
                              Official FX Trade UPI ID:
                            </span>
                            <span className="text-[10px] text-gray-400">
                              {paymentSettings.upiName}
                            </span>
                          </div>
                          <div className={`flex items-center justify-between border rounded-xl px-3 py-2 font-mono text-xs font-bold ${
                            isLight ? 'bg-white border-slate-300 text-slate-800' : 'bg-[#182030] border-[#293246] text-emerald-400'
                          }`}>
                            <span className="truncate mr-2">{activeUpiId}</span>
                            <button
                              type="button"
                              onClick={handleCopyUpi}
                              className={`p-1.5 rounded-lg transition ${
                                isLight ? 'hover:bg-slate-100 text-slate-600' : 'hover:bg-white/10 text-gray-300'
                              }`}
                              title="Copy UPI ID"
                            >
                              {copiedUpi ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>

                        <p className={`text-[10px] leading-relaxed ${isLight ? 'text-slate-500' : 'text-gray-400'}`}>
                          Scan the dynamic QR from any UPI App or tap a recommended payment app below.
                        </p>
                      </div>
                    </div>

                    {/* Proper Payment Gateway: Pay using UPI Apps + Other UPI Apps */}
                    <div className="pt-3 border-t border-white/10 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className={`text-[11px] font-black uppercase tracking-wider flex items-center space-x-1.5 ${isLight ? 'text-slate-700' : 'text-gray-200'}`}>
                          <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Pay using UPI Apps</span>
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                          Instant • 0% Fee
                        </span>
                      </div>

                      {(() => {
                        const upiParams = `pa=${encodeURIComponent(activeUpiId)}&pn=${encodeURIComponent(paymentSettings.upiName || 'FX Trade')}&am=${numericDeposit}&cu=INR&tn=${encodeURIComponent(gatewayOrderId || 'FXTradeDeposit')}`;
                        const genericUpiUrl = `upi://pay?${upiParams}`;
                        const upiApps = [
                          {
                            name: 'Google Pay',
                            sub: 'Recommended',
                            href: `tez://upi/pay?${upiParams}`,
                            fallback: genericUpiUrl,
                            badgeClass: 'border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20',
                            logo: (
                              <div className="w-8 h-8 rounded-xl bg-white flex items-center justify-center shadow-sm shrink-0">
                                <svg viewBox="0 0 24 24" className="w-5 h-5">
                                  <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z" />
                                  <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-3l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.2 0-5.9-2.1-6.8-5H1.2v3.1C3.2 21.3 7.3 24 12 24z" />
                                  <path fill="#FBBC05" d="M5.2 14.2c-.2-.7-.4-1.4-.4-2.2s.1-1.5.4-2.2V6.7H1.2C.4 8.3 0 10.1 0 12s.4 3.7 1.2 5.3l4-3.1z" />
                                  <path fill="#EA4335" d="M12 4.8c1.8 0 3.4.6 4.6 1.8l3.5-3.5C18 1.1 15.2 0 12 0 7.3 0 3.2 2.7 1.2 6.7l4 3.1c.9-2.9 3.6-5 6.8-5z" />
                                </svg>
                              </div>
                            ),
                          },
                          {
                            name: 'PhonePe',
                            sub: 'Fastest UPI',
                            href: `phonepe://pay?${upiParams}`,
                            fallback: genericUpiUrl,
                            badgeClass: 'border-purple-500/35 bg-purple-500/10 hover:bg-purple-500/20',
                            logo: (
                              <div className="w-8 h-8 rounded-xl bg-[#5f259f] flex items-center justify-center shadow-sm shrink-0">
                                <span className="text-white font-black text-sm leading-none">Pe</span>
                              </div>
                            ),
                          },
                          {
                            name: 'Paytm',
                            sub: 'Popular',
                            href: `paytmmp://pay?${upiParams}`,
                            fallback: genericUpiUrl,
                            badgeClass: 'border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20',
                            logo: (
                              <div className="w-8 h-8 rounded-xl bg-[#00BAF2] flex items-center justify-center shadow-sm shrink-0">
                                <span className="text-[#002970] font-black text-[10px] tracking-tighter">Paytm</span>
                              </div>
                            ),
                          },
                          {
                            name: 'BHIM UPI',
                            sub: 'NPCI Official',
                            href: genericUpiUrl,
                            fallback: genericUpiUrl,
                            badgeClass: 'border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20',
                            logo: (
                              <div className="w-8 h-8 rounded-xl bg-white flex items-center justify-center shadow-sm shrink-0">
                                <svg viewBox="0 0 24 24" className="w-5 h-5">
                                  <polygon points="7,3 14,12 7,21" fill="#F47920" />
                                  <polygon points="12,3 19,12 12,21" fill="#008C45" />
                                </svg>
                              </div>
                            ),
                          },
                          {
                            name: 'Amazon Pay',
                            sub: 'UPI Wallet',
                            href: genericUpiUrl,
                            fallback: genericUpiUrl,
                            badgeClass: 'border-orange-500/35 bg-orange-500/10 hover:bg-orange-500/20',
                            logo: (
                              <div className="w-8 h-8 rounded-xl bg-[#232F3E] flex items-center justify-center shadow-sm shrink-0">
                                <span className="text-[#FF9900] font-black text-xs">aPay</span>
                              </div>
                            ),
                          },
                          {
                            name: 'Other UPI Apps',
                            sub: 'CRED • YONO • All',
                            href: genericUpiUrl,
                            fallback: genericUpiUrl,
                            badgeClass: isLight
                              ? 'border-slate-300 bg-white hover:bg-slate-100'
                              : 'border-[#293246] bg-[#182030] hover:bg-[#1f293d]',
                            logo: (
                              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 flex items-center justify-center shadow-sm shrink-0 text-slate-950">
                                <QrCode className="w-4 h-4" />
                              </div>
                            ),
                          },
                        ];

                        return (
                          <>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                              {upiApps.map((app) => (
                                <a
                                  key={app.name}
                                  href={app.href}
                                  onClick={(e) => {
                                    // On desktop browsers without custom URI handlers, also copy UPI ID for convenience
                                    if (!/Android|iPhone|iPad/i.test(navigator.userAgent)) {
                                      e.preventDefault();
                                      handleCopyUpi();
                                    }
                                  }}
                                  className={`p-2.5 rounded-xl border transition flex items-center space-x-2.5 text-left ${app.badgeClass}`}
                                >
                                  {app.logo}
                                  <div className="min-w-0 flex-1">
                                    <div className={`text-xs font-black truncate ${isLight ? 'text-slate-900' : 'text-white'}`}>
                                      {app.name}
                                    </div>
                                    <div className="text-[10px] font-semibold text-gray-400 truncate">
                                      {app.sub}
                                    </div>
                                  </div>
                                </a>
                              ))}
                            </div>

                            <a
                              href={genericUpiUrl}
                              className="w-full py-2.5 px-4 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-400 font-black text-xs flex items-center justify-center space-x-2 transition"
                            >
                              <Smartphone className="w-4 h-4" />
                              <span>Pay {curr.symbol}{numericDeposit.toLocaleString()} via Installed UPI App →</span>
                            </a>
                          </>
                        );
                      })()}
                    </div>
                  </div>
                )}

                {/* Step 3B: Dynamic Bank Account Transfer View */}
                {depositRail === 'BANK' && (
                  <div className={`p-4 sm:p-5 rounded-2xl border space-y-4 animate-in fade-in duration-150 ${
                    isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#10141f] border-[#293246]'
                  }`}>
                    <div className="flex items-center justify-between">
                      <span className={`text-xs font-black uppercase tracking-wider flex items-center space-x-1.5 ${
                        isLight ? 'text-slate-800' : 'text-gray-200'
                      }`}>
                        <Building2 className="w-4 h-4 text-sky-400" />
                        <span>3. Official FX Trade Bank Account Details</span>
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyAllBankDetails}
                        className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-400 hover:bg-sky-500/25 transition flex items-center space-x-1"
                      >
                        {copiedAllBank ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedAllBank ? 'Copied Full Details!' : 'Copy All Details'}</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      {/* Bank Name */}
                      <div className={`p-3 rounded-xl border ${isLight ? 'bg-white border-slate-200' : 'bg-[#182030] border-[#293246]'}`}>
                        <span className={`text-[10px] font-semibold uppercase block ${isLight ? 'text-slate-400' : 'text-gray-400'}`}>
                          Bank Name
                        </span>
                        <span className={`font-black text-sm block mt-0.5 ${isLight ? 'text-slate-900' : 'text-white'}`}>
                          {paymentSettings.bankName}
                        </span>
                      </div>

                      {/* Account Holder */}
                      <div className={`p-3 rounded-xl border ${isLight ? 'bg-white border-slate-200' : 'bg-[#182030] border-[#293246]'}`}>
                        <span className={`text-[10px] font-semibold uppercase block ${isLight ? 'text-slate-400' : 'text-gray-400'}`}>
                          Beneficiary / Account Holder
                        </span>
                        <span className={`font-bold text-xs block mt-0.5 truncate ${isLight ? 'text-slate-900' : 'text-white'}`} title={paymentSettings.accountHolderName}>
                          {paymentSettings.accountHolderName}
                        </span>
                      </div>

                      {/* Account Number with 1-Click Copy */}
                      <div className={`p-3 rounded-xl border ${isLight ? 'bg-white border-slate-200' : 'bg-[#182030] border-[#293246]'}`}>
                        <div className="flex items-center justify-between mb-0.5">
                          <span className={`text-[10px] font-semibold uppercase ${isLight ? 'text-slate-400' : 'text-gray-400'}`}>
                            Account Number
                          </span>
                          <button
                            type="button"
                            onClick={handleCopyBankAcc}
                            className={`p-1 rounded hover:bg-black/10 transition ${copiedBankAcc ? 'text-emerald-400' : 'text-sky-400'}`}
                            title="Copy Account Number"
                          >
                            {copiedBankAcc ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                        <span className="font-mono font-black text-base tracking-wider text-emerald-400 block select-all">
                          {paymentSettings.accountNumber}
                        </span>
                      </div>

                      {/* IFSC Code with 1-Click Copy */}
                      <div className={`p-3 rounded-xl border ${isLight ? 'bg-white border-slate-200' : 'bg-[#182030] border-[#293246]'}`}>
                        <div className="flex items-center justify-between mb-0.5">
                          <span className={`text-[10px] font-semibold uppercase ${isLight ? 'text-slate-400' : 'text-gray-400'}`}>
                            IFSC Code
                          </span>
                          <button
                            type="button"
                            onClick={handleCopyIfsc}
                            className={`p-1 rounded hover:bg-black/10 transition ${copiedIfsc ? 'text-emerald-400' : 'text-sky-400'}`}
                            title="Copy IFSC Code"
                          >
                            {copiedIfsc ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                        <span className="font-mono font-black text-base tracking-wider text-sky-400 block select-all">
                          {paymentSettings.ifscCode}
                        </span>
                      </div>

                      {/* Account Type */}
                      <div className={`p-2.5 rounded-xl border ${isLight ? 'bg-white border-slate-200' : 'bg-[#182030] border-[#293246]'}`}>
                        <span className={`text-[10px] font-semibold uppercase block ${isLight ? 'text-slate-400' : 'text-gray-400'}`}>
                          Account Type
                        </span>
                        <span className={`font-semibold text-xs block mt-0.5 ${isLight ? 'text-slate-700' : 'text-gray-200'}`}>
                          {paymentSettings.accountType || 'Current Account'}
                        </span>
                      </div>

                      {/* Branch Name */}
                      <div className={`p-2.5 rounded-xl border ${isLight ? 'bg-white border-slate-200' : 'bg-[#182030] border-[#293246]'}`}>
                        <span className={`text-[10px] font-semibold uppercase block ${isLight ? 'text-slate-400' : 'text-gray-400'}`}>
                          Branch Location
                        </span>
                        <span className={`font-semibold text-xs block mt-0.5 truncate ${isLight ? 'text-slate-700' : 'text-gray-200'}`}>
                          {paymentSettings.branchName || 'Corporate Banking'}
                        </span>
                      </div>
                    </div>

                    {paymentSettings.instructions && (
                      <div className={`p-3 rounded-xl border flex items-start space-x-2 text-[11px] leading-relaxed ${
                        isLight ? 'bg-sky-50 border-sky-200 text-sky-900' : 'bg-sky-500/10 border-sky-500/20 text-sky-300'
                      }`}>
                        <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-400" />
                        <span>{paymentSettings.instructions}</span>
                      </div>
                    )}

                    {/* Recommended Bank Transfer Modes & Apps */}
                    <div className="pt-2 border-t border-white/10 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className={`text-[11px] font-bold uppercase tracking-wider ${isLight ? 'text-slate-600' : 'text-gray-300'}`}>
                          Recommended Banking Apps &amp; Modes
                        </span>
                        <span className="text-[10px] font-bold text-sky-400">IMPS Recommended (24×7)</span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                        {['HDFC Mobile', 'ICICI iMobile', 'SBI YONO', 'Axis Mobile'].map((bankApp) => (
                          <div
                            key={bankApp}
                            className={`p-2 rounded-xl border text-[11px] font-bold ${
                              isLight ? 'bg-white border-slate-200 text-slate-700' : 'bg-[#182030] border-[#293246] text-gray-200'
                            }`}
                          >
                            {bankApp}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Step 3C: High-Value Crypto Deposit (> ₹1,00,000 via Support Team) */}
                {depositRail === 'CRYPTO' && (
                  <div className={`p-4 sm:p-5 rounded-2xl border space-y-3.5 animate-in fade-in duration-150 ${
                    isLight ? 'bg-amber-50 border-amber-200' : 'bg-[#10141f] border-amber-500/30'
                  }`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black uppercase tracking-wider text-amber-400 flex items-center space-x-1.5">
                        <Sparkles className="w-4 h-4" />
                        <span>VIP Crypto Desk (Above ₹1,00,000)</span>
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                        Support Team Only
                      </span>
                    </div>

                    <p className={`text-[11px] leading-relaxed ${isLight ? 'text-slate-700' : 'text-gray-300'}`}>
                      Crypto deposits (USDT TRC20 / BEP20) are exclusively open for high-value transfers above <strong>₹1,00,000 (1 Lakh)</strong> and must be initiated with our Support Team via main conversion.
                    </p>

                    {!isCryptoDepositUnlocked ? (
                      <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center space-x-2">
                          <Lock className="w-4 h-4 shrink-0 text-rose-400" />
                          <span>Enter an amount above ₹1,00,000 to unlock Crypto Deposit.</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const target = account.currency === 'INR' ? '105000' : Math.ceil((105000 / 95) * curr.rateAgainstUSD).toString();
                            setDepositAmountInput(target);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] shrink-0 transition"
                        >
                          Set ₹1,05,000
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="flex gap-2">
                          {(['USDT (TRC20)', 'USDT (BEP20)'] as const).map((net) => (
                            <button
                              key={net}
                              type="button"
                              onClick={() => setCryptoNetwork(net)}
                              className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold border transition ${
                                cryptoNetwork === net
                                  ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                                  : isLight ? 'bg-white border-slate-200 text-slate-700' : 'bg-[#182030] border-[#293246] text-gray-400'
                              }`}
                            >
                              {net}
                            </button>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            const msg = `Hello FX Trade Support Team,\n\nI would like to request a Crypto Deposit (> ₹1,00,000).\nTrader Name: ${account.name}\nTrader ID: ${account.id}\nAmount: ${curr.symbol}${numericDeposit.toLocaleString()} (${curr.code})\nNetwork: ${cryptoNetwork}\n\nPlease share the official settlement wallet address for this transfer.`;
                            window.open(`https://wa.me/919180169771?text=${encodeURIComponent(msg)}`, '_blank');
                          }}
                          className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs flex items-center justify-center space-x-2 shadow-lg shadow-amber-500/20 transition"
                        >
                          <MessageCircle className="w-4 h-4" />
                          <span>Ask Support Team for Crypto Deposit Address</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Step 4: Enter UTR Number & Attach Screenshot Proof */}
                <div className={`p-4 sm:p-5 rounded-2xl border space-y-3 ${
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#10141f] border-[#293246]'
                }`}>
                  <span className={`text-xs font-black uppercase tracking-wider block ${
                    isLight ? 'text-slate-800' : 'text-gray-200'
                  }`}>
                    4. Attach Transfer Screenshot & Enter UTR Reference
                  </span>

                  <div>
                    <label className={`text-[11px] font-semibold block mb-1 ${isLight ? 'text-slate-600' : 'text-gray-400'}`}>
                      Transaction UTR / Reference Number (12 Digits) *
                    </label>
                    <input
                      type="text"
                      value={utrNumber}
                      onChange={(e) => setUtrNumber(e.target.value.replace(/[^a-zA-Z0-9]/g, ''))}
                      placeholder="Enter 12-digit UPI / Bank UTR Reference (e.g. 431092819281)"
                      maxLength={22}
                      className={`w-full border rounded-xl px-3.5 py-2.5 text-xs font-mono font-bold focus:outline-none ${
                        isLight 
                          ? 'bg-white border-slate-300 text-slate-900 placeholder-slate-400' 
                          : 'bg-[#182030] border-[#293246] text-white placeholder-gray-500'
                      }`}
                    />
                  </div>

                  <div>
                    <label className={`text-[11px] font-semibold block mb-1 ${isLight ? 'text-slate-600' : 'text-gray-400'}`}>
                      Attach Payment Screenshot Image (Optional)
                    </label>
                    <div className="flex items-center space-x-3">
                      <label className={`flex-1 flex items-center justify-center space-x-2 border-2 border-dashed rounded-xl py-3 px-4 cursor-pointer transition ${
                        proofImage 
                          ? 'border-emerald-500 bg-emerald-500/10 text-emerald-500' 
                          : isLight 
                            ? 'border-slate-300 hover:border-slate-400 bg-white text-slate-600' 
                            : 'border-[#293246] hover:border-gray-500 bg-[#182030] text-gray-300'
                      }`}>
                        <Upload className="w-4 h-4" />
                        <span className="text-xs font-bold truncate">
                          {proofFileName ? proofFileName : 'Click to Upload Screenshot'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleImageUpload}
                          className="hidden"
                        />
                      </label>
                      {proofImage && (
                        <div className="w-12 h-12 rounded-xl overflow-hidden border border-emerald-500 shrink-0">
                          <img src={proofImage} alt="Proof" className="w-full h-full object-cover" />
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Informational note */}
                <div className="pt-1">
                  <p className={`text-[10px] text-center font-medium ${isLight ? 'text-slate-500' : 'text-gray-400'}`}>
                    ⚡ Once an Admin or Desk Manager approves your payment, funds immediately reflect in your live trading balance.
                  </p>
                </div>
                  </div>
                )}
              </div>
            )
          )}

          {/* ================= WITHDRAW TAB ================= */}
          {activeTab === 'WITHDRAW' && (
            withdrawSuccessData ? (
              /* Success Pop-up: Within 24 working hours */
              <div className="py-6 sm:py-8 flex flex-col items-center text-center space-y-4 animate-in zoom-in-95">
                <div className="w-16 h-16 rounded-full bg-emerald-500/20 border-2 border-emerald-500 flex items-center justify-center text-emerald-400 animate-bounce">
                  <CheckCircle2 className="w-10 h-10" />
                </div>

                <div className="space-y-1">
                  <h3 className={`text-xl font-black ${isLight ? 'text-slate-900' : 'text-white'}`}>
                    Waiting for Confirmation
                  </h3>
                  <div className="inline-block bg-amber-500/15 border border-amber-500/30 text-amber-500 font-extrabold text-xs px-3 py-1 rounded-full uppercase tracking-wide">
                    ⏳ Waiting for Confirmation
                  </div>
                </div>

                <div className={`w-full max-w-md p-4 rounded-2xl border text-left text-xs space-y-2.5 ${
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#10141f] border-[#293246]'
                }`}>
                  <div className="flex justify-between">
                    <span className={isLight ? 'text-slate-500' : 'text-gray-400'}>Payout Reference:</span>
                    <span className="font-mono font-bold text-emerald-500">{withdrawSuccessData.reference}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className={isLight ? 'text-slate-500' : 'text-gray-400'}>Amount Deducted:</span>
                    <span className="font-extrabold">{formatCurrency(numericWithdraw, account.currency)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className={isLight ? 'text-slate-500' : 'text-gray-400'}>Payout Destination:</span>
                    <span className="font-mono font-semibold">{withdrawType === 'UPI' ? withdrawUpiId : bankAccountNumber}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className={isLight ? 'text-slate-500' : 'text-gray-400'}>Payout Status:</span>
                    <span className="text-amber-500 font-black">WAITING FOR CONFIRMATION</span>
                  </div>
                </div>

                <p className={`text-xs max-w-md leading-relaxed ${isLight ? 'text-slate-600' : 'text-gray-400'}`}>
                  Your withdrawal request is currently <strong>Waiting for Confirmation</strong> by Customer Care. Within 24 working hours, funds will be released to your registered account.
                </p>

                <button
                  type="button"
                  onClick={() => {
                    const msg = `Hello FX Trade Customer Care,\n\nI have requested a payout and request instant approval:\nTrader Name: ${account.name}\nTrader ID: ${account.id}\nWithdrawal Amount: ${curr.symbol}${numericWithdraw.toLocaleString()}\nReference ID: ${withdrawSuccessData?.reference || 'N/A'}\nDestination: ${withdrawType === 'UPI' ? withdrawUpiId : bankAccountNumber}\n\nPlease verify and release my payout.`;
                    window.open(`https://wa.me/919180169771?text=${encodeURIComponent(msg)}`, '_blank');
                  }}
                  className="w-full max-w-md py-3.5 px-4 rounded-2xl bg-[#25D366] hover:bg-[#20ba5a] text-slate-950 font-black text-xs flex items-center justify-center space-x-2 shadow-lg shadow-emerald-500/10 transition active:scale-98"
                >
                  <MessageCircle className="w-4 h-4 fill-current" />
                  <span>WhatsApp for Instant Payout Approval</span>
                </button>

                <div className="w-full max-w-md flex flex-col sm:flex-row gap-2.5">
                  <button
                    onClick={() => {
                      fetchUserTransactions();
                      setActiveTab('HISTORY');
                      setWithdrawSuccessData(null);
                    }}
                    className="flex-1 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-400 font-bold py-3 px-4 rounded-2xl text-xs transition"
                  >
                    View Status in History →
                  </button>
                  <button
                    onClick={onClose}
                    className="flex-1 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black py-3 px-4 rounded-2xl shadow-xl shadow-emerald-500/20 transition transform active:scale-95 text-xs"
                  >
                    Return to Floor
                  </button>
                </div>
              </div>
            ) : (
              /* Withdraw Form */
              <div className="space-y-3 sm:space-y-3.5">
                {withdrawError && (
                  <div className="bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs p-3 rounded-xl flex items-center space-x-2 animate-in fade-in">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{withdrawError}</span>
                  </div>
                )}

                {/* Available Live Real Balance Display */}
                <div className={`p-3 rounded-xl border flex items-center justify-between ${
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#10141f] border-[#293246]'
                }`}>
                  <div>
                    <span className={`text-[11px] block ${isLight ? 'text-slate-500' : 'text-gray-400'}`}>
                      Available Live Real Balance
                    </span>
                    <span className={`text-xl font-black mono-num ${isLight ? 'text-slate-900' : 'text-white'}`}>
                      {curr.symbol}{realBalanceLocal.toLocaleString()}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-black px-2 py-0.5 rounded-lg">
                      Real Money Payout
                    </span>
                  </div>
                </div>

                {/* Aadhaar KYC Required Warning if Unverified */}
                {!account.isKycVerified && (
                  <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center space-x-2">
                        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                        <span className="text-xs font-black text-white">Aadhaar KYC Required</span>
                      </div>
                      {onOpenKycModal && (
                        <button
                          type="button"
                          onClick={onOpenKycModal}
                          className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-lg text-[10px] transition shrink-0"
                        >
                          Verify Now
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-amber-200/90 leading-snug">
                      Institutional regulations require Aadhaar KYC before payouts are released.
                    </p>
                  </div>
                )}

                {/* 1x Deposit Turnover & 3x Bonus Wagering Progress */}
                {(reqDepositTurnover > 0 || lockedBonus > 0) && (
                  <div className={`p-3 rounded-xl border space-y-2 ${
                    isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#10141f] border-[#293246]'
                  }`}>
                    {reqDepositTurnover > 0 && (
                      <div>
                        <div className="flex justify-between text-[11px] font-bold mb-1">
                          <span className={isLight ? 'text-slate-600' : 'text-gray-300'}>Deposit Turnover (1x Rule)</span>
                          <span className={depositTurnoverRemaining === 0 ? 'text-emerald-400' : 'text-amber-400'}>
                            {formatCurrency(Math.min(doneDepositTurnover, reqDepositTurnover), account.currency)} / {formatCurrency(reqDepositTurnover, account.currency)}
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-700/40 overflow-hidden">
                          <div
                            className={`h-full transition-all ${depositTurnoverRemaining === 0 ? 'bg-emerald-500' : 'bg-amber-500'}`}
                            style={{ width: `${Math.min(100, Math.round((doneDepositTurnover / reqDepositTurnover) * 100))}%` }}
                          />
                        </div>
                      </div>
                    )}
                    {lockedBonus > 0 && (
                      <div>
                        <div className="flex justify-between text-[11px] font-bold mb-1">
                          <span className={isLight ? 'text-slate-600' : 'text-gray-300'}>
                            Bonus Wagering (3x Rule • Locked: {formatCurrency(lockedBonus, account.currency)})
                          </span>
                          <span className={!isBonusLocked ? 'text-emerald-400' : 'text-sky-400'}>
                            {formatCurrency(Math.min(doneBonusTurnover, reqBonusTurnover), account.currency)} / {formatCurrency(reqBonusTurnover, account.currency)}
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-700/40 overflow-hidden">
                          <div
                            className={`h-full transition-all ${!isBonusLocked ? 'bg-emerald-500' : 'bg-sky-500'}`}
                            style={{ width: `${reqBonusTurnover > 0 ? Math.min(100, Math.round((doneBonusTurnover / reqBonusTurnover) * 100)) : 100}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Withdrawal Amount */}
                <div>
                  <label className={`text-[11px] font-bold block mb-1 ${isLight ? 'text-slate-700' : 'text-gray-300'}`}>
                    Withdrawal Amount ({curr.code})
                  </label>
                  <div className={`flex items-center border rounded-xl px-3 py-2 ${
                    isLight ? 'bg-slate-50 border-slate-300' : 'bg-[#10141f] border-[#293246]'
                  }`}>
                    <span className={`text-lg font-black mr-2 ${isLight ? 'text-slate-600' : 'text-gray-400'}`}>
                      {curr.symbol}
                    </span>
                    <input
                      type="text"
                      value={withdrawAmountInput}
                      onChange={(e) => {
                        const val = e.target.value.replace(/[^0-9.]/g, '');
                        setWithdrawAmountInput(val);
                      }}
                      className={`w-full bg-transparent text-lg font-black mono-num focus:outline-none ${
                        isLight ? 'text-slate-900' : 'text-white'
                      }`}
                    />
                  </div>
                </div>

                {/* Payout Destination Selector: UPI or Bank Transfer */}
                <div>
                  <label className={`text-[11px] font-bold block mb-1 ${isLight ? 'text-slate-700' : 'text-gray-300'}`}>
                    Select Payout Channel
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setWithdrawType('UPI')}
                      className={`p-2.5 rounded-xl border text-left flex items-center space-x-2.5 transition ${
                        withdrawType === 'UPI'
                          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-400 font-bold'
                          : isLight ? 'border-slate-200 bg-slate-100 text-slate-700' : 'border-[#293246] bg-[#10141f] text-gray-400'
                      }`}
                    >
                      <Smartphone className="w-4 h-4 text-emerald-500 shrink-0" />
                      <div>
                        <div className="text-xs font-black">UPI Payout</div>
                        <div className="text-[10px] text-gray-400">Min ₹2,500</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setWithdrawType('BANK')}
                      className={`p-2.5 rounded-xl border text-left flex items-center space-x-2.5 transition ${
                        withdrawType === 'BANK'
                          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-400 font-bold'
                          : isLight ? 'border-slate-200 bg-slate-100 text-slate-700' : 'border-[#293246] bg-[#10141f] text-gray-400'
                      }`}
                    >
                      <Building2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      <div>
                        <div className="text-xs font-black">Bank Transfer</div>
                        <div className="text-[10px] text-gray-400">IMPS / NEFT</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setWithdrawType('CRYPTO')}
                      className={`p-2.5 rounded-xl border text-left flex items-center space-x-2.5 transition ${
                        withdrawType === 'CRYPTO'
                          ? 'border-amber-500 bg-amber-500/15 text-amber-400 font-bold'
                          : isLight ? 'border-slate-200 bg-slate-100 text-slate-700' : 'border-[#293246] bg-[#10141f] text-gray-400'
                      }`}
                    >
                      {isCryptoWithdrawUnlocked ? <Sparkles className="w-4 h-4 text-amber-400 shrink-0" /> : <Lock className="w-4 h-4 text-amber-400 shrink-0" />}
                      <div>
                        <div className="text-xs font-black flex items-center space-x-1">
                          <span>Crypto</span>
                          <span className="text-[9px] px-1 py-0.5 rounded bg-amber-500/20 text-amber-300">&gt; ₹1L</span>
                        </div>
                        <div className="text-[10px] text-gray-400">Support Desk</div>
                      </div>
                    </button>
                  </div>
                </div>

                {/* Single Sleek Beneficiary Name Rule Notice */}
                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-[11px] text-amber-200/90 leading-snug">
                    <span className="font-bold text-amber-300">Name Match Rule: </span>
                    Payout is strictly credited to your verified Aadhaar name (<span className="text-white font-bold underline">{account.kycData?.fullName || account.name}</span>). Any bank name mismatch will cause immediate decline.
                  </div>
                </div>

                {/* Bank Details Lock Notice */}
                {isBankDetailsLocked && (
                  <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs flex items-center justify-between gap-2">
                    <div className="flex items-center space-x-1.5 text-[11px]">
                      <Lock className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                      <span>Bank details locked. Contact support to update.</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const msg = `Hello FX Trade Customer Care,\n\nI need to update my verified bank/UPI payout details.\nTrader: ${account.name} (${account.id})\n\nPlease assist me.`;
                        window.open(`https://wa.me/919180169771?text=${encodeURIComponent(msg)}`, '_blank');
                      }}
                      className="shrink-0 px-2 py-1 rounded-lg bg-[#25D366] text-black font-black text-[10px] flex items-center space-x-1 shadow hover:bg-[#20ba5a] transition"
                    >
                      <MessageCircle className="w-3 h-3 fill-current" />
                      <span>Care</span>
                    </button>
                  </div>
                )}

                {/* Account Details Input */}
                {withdrawType === 'UPI' ? (
                  <div>
                    <label className={`text-[11px] font-semibold block mb-1 ${isLight ? 'text-slate-600' : 'text-gray-400'}`}>
                      Your UPI ID (VPA) *
                    </label>
                    <input
                      type="text"
                      value={withdrawUpiId}
                      onChange={(e) => setWithdrawUpiId(e.target.value)}
                      placeholder="e.g. yourname@okhdfcbank" disabled={isBankDetailsLocked}
                      className={`w-full border rounded-xl px-3 py-2 text-xs font-mono font-bold focus:outline-none ${
                        isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-[#10141f] border-[#293246] text-white'
                      }`}
                    />
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div>
                      <label className={`text-[11px] font-semibold block mb-1 ${isLight ? 'text-slate-600' : 'text-gray-400'}`}>
                        Account Holder Name *
                      </label>
                      <input
                        type="text"
                        value={bankHolderName}
                        onChange={(e) => setBankHolderName(e.target.value)}
                        placeholder="As registered in your bank" disabled={isBankDetailsLocked}
                        className={`w-full border rounded-xl px-3 py-2 text-xs font-bold focus:outline-none ${
                          isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-[#10141f] border-[#293246] text-white'
                        }`}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className={`text-[11px] font-semibold block mb-1 ${isLight ? 'text-slate-600' : 'text-gray-400'}`}>
                          Bank Account Number *
                        </label>
                        <input
                          type="text"
                          value={bankAccountNumber}
                          onChange={(e) => setBankAccountNumber(e.target.value)}
                          placeholder="Account Number" disabled={isBankDetailsLocked}
                          className={`w-full border rounded-xl px-3 py-2 text-xs font-mono font-bold focus:outline-none ${
                            isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-[#10141f] border-[#293246] text-white'
                          }`}
                        />
                      </div>
                      <div>
                        <label className={`text-[11px] font-semibold block mb-1 ${isLight ? 'text-slate-700' : 'text-gray-300'}`}>
                          Bank IFSC Code *
                        </label>
                        <input
                          type="text"
                          value={bankIfsc}
                          onChange={(e) => setBankIfsc(e.target.value.toUpperCase())}
                          placeholder="e.g. HDFC0001234" disabled={isBankDetailsLocked}
                          className={`w-full border rounded-xl px-3 py-2 text-xs font-mono font-bold uppercase focus:outline-none ${
                            isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-[#10141f] border-[#293246] text-white'
                          }`}
                        />
                      </div>
                    </div>

                    <div>
                      <label className={`text-[11px] font-semibold block mb-1 ${isLight ? 'text-slate-600' : 'text-gray-400'}`}>
                        Bank Name (Optional)
                      </label>
                      <input
                        type="text"
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        placeholder="e.g. HDFC Bank, SBI, ICICI" disabled={isBankDetailsLocked}
                        className={`w-full border rounded-xl px-3 py-2 text-xs font-bold focus:outline-none ${
                          isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-[#10141f] border-[#293246] text-white'
                        }`}
                      />
                    </div>
                  </div>
                )}

                {withdrawType === 'CRYPTO' && (
                  <div className={`p-3.5 rounded-xl border space-y-3 ${
                    isLight ? 'bg-amber-50 border-amber-200' : 'bg-[#10141f] border-amber-500/30'
                  }`}>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-amber-400">Crypto Withdrawal (&gt; ₹1,00,000)</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300">Support Team</span>
                    </div>
                    {!isCryptoWithdrawUnlocked ? (
                      <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl p-2.5 flex items-center space-x-2">
                        <Lock className="w-4 h-4 shrink-0 text-rose-400" />
                        <span>Crypto withdrawal is only open for amounts above ₹1,00,000 (1 Lakh) via Support Team.</span>
                      </div>
                    ) : (
                      <>
                        <div className="flex gap-2">
                          {(['USDT (TRC20)', 'USDT (BEP20)'] as const).map((net) => (
                            <button
                              key={net}
                              type="button"
                              onClick={() => setCryptoNetwork(net)}
                              className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-bold border transition ${
                                cryptoNetwork === net
                                  ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                                  : isLight ? 'bg-white border-slate-200 text-slate-700' : 'bg-[#182030] border-[#293246] text-gray-400'
                              }`}
                            >
                              {net}
                            </button>
                          ))}
                        </div>
                        <div>
                          <label className={`text-[11px] font-semibold block mb-1 ${isLight ? 'text-slate-700' : 'text-gray-300'}`}>
                            Your {cryptoNetwork} Wallet Address *
                          </label>
                          <input
                            type="text"
                            value={withdrawCryptoAddress}
                            onChange={(e) => setWithdrawCryptoAddress(e.target.value)}
                            placeholder="Paste your TRC20 / BEP20 wallet address"
                            className={`w-full border rounded-xl px-3 py-2 text-xs font-mono font-bold focus:outline-none ${
                              isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-[#182030] border-[#293246] text-white'
                            }`}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const msg = `Hello FX Trade Support Team,\n\nI am requesting a Crypto Withdrawal (> ₹1,00,000).\nTrader Name: ${account.name}\nTrader ID: ${account.id}\nAmount: ${curr.symbol}${numericWithdraw.toLocaleString()} (${curr.code})\nNetwork: ${cryptoNetwork}\nWallet: ${withdrawCryptoAddress || 'Will share'}\n\nPlease process my request.`;
                            window.open(`https://wa.me/919180169771?text=${encodeURIComponent(msg)}`, '_blank');
                          }}
                          className="w-full py-2 px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 font-bold text-xs flex items-center justify-center space-x-1.5 transition"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>Coordinate Crypto Withdrawal with Support Team</span>
                        </button>
                      </>
                    )}
                  </div>
                )}

                {/* Balance warning if insufficient */}
                {account.realBalance < numericWithdraw && (
                  <div className="text-[11px] text-center text-amber-500 font-bold bg-amber-500/10 py-1.5 px-3 rounded-xl border border-amber-500/20">
                    ⚠️ Insufficient Real Balance ({formatCurrency(account.realBalance, account.currency)} available).
                  </div>
                )}

                <div className="pt-0.5">
                  <p className={`text-[10px] text-center ${isLight ? 'text-slate-500' : 'text-gray-400'}`}>
                    ⏱️ Processed within 24 working hours. Real balance is deducted immediately upon submission.
                  </p>
                </div>
              </div>
            )
          )}
        </div>

        {/* ================= STICKY MODAL BOTTOM ACTION FOOTER ================= */}
        {!depositSuccessData && !withdrawSuccessData && (
          <div className={`p-3.5 sm:p-4 border-t flex-shrink-0 ${
            isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#10141f] border-[#293246]'
          }`}>
            {activeTab === 'DEPOSIT' ? (
              depositStep === 'DETAILS' ? (
                <div className="space-y-2">
                  <div className="flex justify-between items-center text-xs px-1">
                    <span className={isLight ? 'text-slate-500' : 'text-gray-400'}>
                      Total to Credit {appliedPromo ? `(+Bonus ${appliedPromo})` : ''}:
                    </span>
                    <span className="text-base font-black text-emerald-500 mono-num">
                      {curr.symbol}{totalCreditedLocal.toLocaleString()}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={numericDeposit <= 0}
                    onClick={handleProceedToGateway}
                    className="w-full bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-50 text-slate-950 font-black py-3 sm:py-3.5 px-6 rounded-2xl shadow-xl shadow-emerald-500/20 transition transform active:scale-[0.99] flex items-center justify-center space-x-2 text-xs sm:text-sm"
                  >
                    <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5" />
                    <span>Proceed to Payment Gateway ({depositRail}) →</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex justify-between items-center text-xs px-1">
                    <span className={isLight ? 'text-slate-500' : 'text-gray-400'}>
                      Total to Credit {appliedPromo ? `(+Bonus ${appliedPromo})` : ''}:
                    </span>
                    <span className="text-base font-black text-emerald-500 mono-num">
                      {curr.symbol}{totalCreditedLocal.toLocaleString()}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={isSubmittingDeposit || numericDeposit <= 0 || gatewayTimerSec === 0}
                    onClick={handleSubmitDepositProof}
                    className="w-full bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-50 text-slate-950 font-black py-3 sm:py-3.5 px-6 rounded-2xl shadow-xl shadow-emerald-500/20 transition transform active:scale-[0.99] flex items-center justify-center space-x-2 text-xs sm:text-sm"
                  >
                    <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5" />
                    <span>
                      {gatewayTimerSec === 0
                        ? 'Gateway Session Expired — Click Refresh Above'
                        : isSubmittingDeposit
                        ? 'Submitting Deposit Proof...'
                        : `Confirm & Submit Payment Proof (${curr.symbol}${numericDeposit.toLocaleString()})`}
                    </span>
                  </button>
                </div>
              )
            ) : (
              <div className="space-y-2">
                <div className="flex justify-between items-center text-xs px-1">
                  <span className={isLight ? 'text-slate-500' : 'text-gray-400'}>Net Payout Amount:</span>
                  <span className="text-base font-black text-emerald-500 mono-num">
                    {curr.symbol}{numericWithdraw.toLocaleString()}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={!account.isKycVerified || isSubmittingWithdraw || numericWithdraw <= 0 || account.realBalance < numericWithdraw}
                  onClick={handleSubmitWithdrawal}
                  className="w-full bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-black py-3 sm:py-3.5 px-6 rounded-2xl shadow-xl shadow-emerald-500/20 transition transform active:scale-[0.99] flex items-center justify-center space-x-2 text-xs sm:text-sm"
                >
                  <ArrowUpCircle className="w-4 h-4 sm:w-5 sm:h-5" />
                  <span>
                    {!account.isKycVerified
                      ? 'Aadhaar Verification Required to Withdraw'
                      : isSubmittingWithdraw
                      ? 'Submitting Request...'
                      : `Request Payout of ${curr.symbol}${numericWithdraw.toLocaleString()}`}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* ================= TRANSACTIONS HISTORY TAB ================= */}
        {activeTab === 'HISTORY' && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 animate-in fade-in duration-150">
            <div className="flex items-center justify-between">
              <div>
                <h3 className={`text-sm font-black ${isLight ? 'text-slate-900' : 'text-white'}`}>
                  Deposit & Payout History
                </h3>
                <p className={`text-xs ${isLight ? 'text-slate-500' : 'text-gray-400'}`}>
                  Permanent live verification log for account #{account.id}
                </p>
              </div>
              <button
                onClick={fetchUserTransactions}
                disabled={isLoadingTxns}
                className={`p-2 rounded-xl border flex items-center space-x-1.5 text-xs font-bold transition ${
                  isLight ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100' : 'bg-[#1a2130] border-[#293246] text-gray-300 hover:text-white'
                }`}
                title="Refresh status"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingTxns ? 'animate-spin text-emerald-400' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            {isLoadingTxns ? (
              <div className="py-12 flex flex-col items-center justify-center space-y-2 text-gray-400">
                <RefreshCw className="w-6 h-6 animate-spin text-emerald-400" />
                <span className="text-xs">Fetching transactions from vault...</span>
              </div>
            ) : (!userTransactions || userTransactions.length === 0) ? (
              <div className={`p-8 rounded-2xl border text-center space-y-2 ${
                isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#10141f] border-[#293246]'
              }`}>
                <History className="w-8 h-8 text-gray-500 mx-auto" />
                <p className="text-xs text-gray-400">No deposit or payout requests found yet.</p>
                <button
                  onClick={() => setActiveTab('DEPOSIT')}
                  className="mt-2 text-xs font-bold text-emerald-400 hover:underline"
                >
                  Make your first deposit →
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {(userTransactions || []).map((tx) => {
                  const isDep = tx.type === 'DEPOSIT';
                  const isPending = tx.status === 'PENDING';
                  const isApproved = tx.status === 'APPROVED';

                  return (
                    <div
                      key={tx.id}
                      className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                        isPending
                          ? 'border-amber-500/40 bg-amber-500/5'
                          : isApproved
                          ? 'border-emerald-500/30 bg-emerald-500/5'
                          : isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#10141f] border-[#293246]'
                      }`}
                    >
                      <div className="flex items-start space-x-3">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          isDep
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-sky-500/15 text-sky-400'
                        }`}>
                          {isDep ? <ArrowDownCircle className="w-5 h-5" /> : <ArrowUpCircle className="w-5 h-5" />}
                        </div>

                        <div className="space-y-0.5">
                          <div className="flex items-center space-x-2">
                            <span className={`text-xs font-black ${isLight ? 'text-slate-900' : 'text-white'}`}>
                              {isDep ? 'Deposit' : 'Withdrawal'}
                            </span>
                            <span className={`text-[10px] font-black px-2 py-0.5 rounded-full uppercase ${
                              isPending
                                ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30 animate-pulse'
                                : isApproved
                                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                            }`}>
                              {isPending ? '⏳ Waiting for Confirmation' : isApproved ? '✅ Approved & Credited' : '❌ Rejected'}
                            </span>
                          </div>

                          <div className="text-[11px] text-gray-400 flex flex-wrap items-center gap-x-2">
                            <span>Ref: <strong className="font-mono text-gray-300">{tx.reference || tx.id}</strong></span>
                            {tx.utrNumber && <span>• UTR: <strong className="font-mono text-gray-300">{tx.utrNumber}</strong></span>}
                            <span>• {new Date(tx.timestamp || Date.now()).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                          </div>

                          {tx.method && (
                            <div className="text-[10px] text-gray-500">
                              Via: {tx.method}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className={`text-base font-black mono-num ${
                          isDep ? 'text-emerald-400' : 'text-sky-400'
                        }`}>
                          {isDep ? '+' : '-'}{curr.symbol}{tx.amount?.toLocaleString()} {tx.currency || account.currency}
                        </div>
                        {tx.amountUSD && (
                          <div className="text-[10px] text-gray-400 mono-num">
                            ≈ ${tx.amountUSD?.toFixed(2)} USD
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
