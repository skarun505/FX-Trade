import express, { Express } from 'express';
import { AdminManager } from '../admin/AdminManager.js';
import { emailService } from '../services/EmailService.js';
import { securityFirewall } from '../security/SecurityFirewall.js';
import { sendToUser, sendToStaff } from '../ws/wsHub.js';

export function registerPaymentRoutes(
  app: Express,
  deps: {
    adminManager: AdminManager;
  }
) {
  const { adminManager } = deps;

  // ================= FX TRADE PAYMENT GATEWAY & PROOF ENDPOINTS =================
  app.get('/api/payment/settings', (_req, res) => {
    res.json({
      success: true,
      settings: adminManager.getPaymentSettings(),
    });
  });

  app.post('/api/payment/deposit-proof', express.json({ limit: '10mb' }), securityFirewall.getCashierRateLimiter(), (req, res) => {
    const { userId, amount, currency, amountUSD, utrNumber, proofImage, promoCode, paymentRail, bankDetails, cryptoDetails } = req.body;
    const targetUserId = userId;
    if (!targetUserId) {
      return res.status(400).json({ error: 'Trader account ID is required.' });
    }
    const user = adminManager.getUser(targetUserId);
    if (!user) {
      return res.status(404).json({ error: 'Trader account not found. Please log in again.' });
    }

    const txnCurrency: 'INR' | 'USD' = currency === 'USD' ? 'USD' : user.currency === 'USD' ? 'USD' : 'INR';
    const USD_INR_RATE = 95.0;

    const rawEntered = Number(amount) || 0;
    const rawUSD = Number(amountUSD) || 0;
    let finalAmount = rawEntered;
    let finalUSD = rawUSD;

    if (finalAmount <= 0 && finalUSD > 0) {
      finalAmount = txnCurrency === 'INR' ? Number((finalUSD * USD_INR_RATE).toFixed(2)) : finalUSD;
    }
    if (finalUSD <= 0 && finalAmount > 0) {
      finalUSD = txnCurrency === 'INR' ? Number((finalAmount / USD_INR_RATE).toFixed(2)) : finalAmount;
    }

    if (finalAmount <= 0) return res.status(400).json({ error: 'Invalid deposit amount' });

    const activeSettings = adminManager.getPaymentSettings();
    const minDepositUSD = activeSettings.minDepositUSD || 10;
    const minDepositINR = Number((minDepositUSD * USD_INR_RATE).toFixed(2));
    const finalINR = txnCurrency === 'INR' ? finalAmount : Number((finalAmount * USD_INR_RATE).toFixed(2));

    if (finalUSD < minDepositUSD - 0.01) {
      return res.status(400).json({
        error: txnCurrency === 'INR'
          ? `Minimum deposit is $${minDepositUSD} (₹${minDepositINR.toLocaleString()}).`
          : `Minimum deposit is $${minDepositUSD}.`,
      });
    }

    const isCrypto = paymentRail === 'CRYPTO';
    const isBank = paymentRail === 'BANK';
    const cryptoMinINR = activeSettings.cryptoMinINR || 100000;

    if (isCrypto && finalINR <= cryptoMinINR) {
      return res.status(400).json({
        error: `Crypto deposit is only open for amounts above ₹${cryptoMinINR.toLocaleString()} (1 Lakh) and must be coordinated with our Support Team.`,
      });
    }

    if (!utrNumber || utrNumber.trim().length < 4) {
      return res.status(400).json({
        error: isCrypto
          ? 'Please enter the Crypto TxHash or Support Request Reference.'
          : 'Please enter a valid 12-digit UPI / Bank Transaction UTR Reference number',
      });
    }

    const methodLabel = isCrypto
      ? `Crypto Deposit (${cryptoDetails?.network || 'USDT TRC20'} - Support Assisted)`
      : isBank
      ? `Bank Transfer (${activeSettings.bankName} - A/C ${activeSettings.accountNumber})`
      : `UPI Transfer (${activeSettings.upiId})`;

    const refCode = `FXT-DEP-${Math.floor(100000 + Math.random() * 900000)}`;
    const txn = adminManager.addTransaction({
      userId: user.id,
      userName: user.name,
      type: 'DEPOSIT',
      amount: finalAmount,
      amountUSD: finalUSD,
      currency: txnCurrency,
      method: methodLabel,
      paymentRail: isCrypto ? 'CRYPTO' : isBank ? 'BANK' : 'UPI',
      promoCode: promoCode || undefined,
      status: 'PENDING',
      utrNumber: utrNumber.trim(),
      proofImage: proofImage || undefined,
      cryptoDetails: isCrypto ? cryptoDetails : undefined,
      bankDetails: isBank
        ? {
            bankName: activeSettings.bankName,
            holderName: activeSettings.accountHolderName,
            accountNumber: activeSettings.accountNumber,
            ifscCode: activeSettings.ifscCode,
            accountType: activeSettings.accountType,
            branchName: activeSettings.branchName,
            ...bankDetails,
          }
        : isCrypto
        ? undefined
        : {
            upiId: activeSettings.upiId,
            holderName: activeSettings.upiName,
            ...bankDetails,
          },
    });

    if (user.email) {
      emailService
        .sendDepositSubmittedEmail(user.email, user.name, finalAmount, txnCurrency, txn.id, utrNumber.trim(), methodLabel)
        .catch((e) => console.error('[EMAIL] Failed to dispatch deposit submitted email:', e));
    }

    res.json({
      success: true,
      reference: refCode,
      transactionId: txn.id,
      message: 'Your payment proof has been submitted successfully! Waiting for payment verification by admin or manager.',
    });
  });

  app.post('/api/payment/withdraw-request', securityFirewall.getCashierRateLimiter(), (req, res) => {
    const { userId, amount, amountUSD, payoutMethod, bankDetails, cryptoDetails } = req.body;
    const targetUserId = userId;
    if (!targetUserId) {
      return res.status(400).json({ error: 'Trader account ID is required.' });
    }
    const user = adminManager.getUser(targetUserId);

    if (!user) {
      return res.status(404).json({ error: 'Trader account not found. Please log in again.' });
    }

    if (!user.isKycVerified) {
      return res.status(403).json({
        error: 'Aadhaar KYC Verification is strictly required before requesting withdrawals. Please complete your Aadhaar identity verification first.',
      });
    }

    const USD_INR_RATE = 95.0;
    const activeSettings = adminManager.getPaymentSettings();
    const minWithdrawalINR = activeSettings.minWithdrawalINR || 2500;
    const minWithdrawalUSD = Number((minWithdrawalINR / USD_INR_RATE).toFixed(2));
    const cryptoMinINR = activeSettings.cryptoMinINR || 100000;

    const enteredAmount = Number(amount) || 0;
    const enteredUSD = Number(amountUSD) || (user.currency === 'INR' ? enteredAmount / USD_INR_RATE : enteredAmount);
    const enteredINR = user.currency === 'INR' ? enteredAmount : Number((enteredAmount * USD_INR_RATE).toFixed(2));

    if (enteredAmount <= 0) return res.status(400).json({ error: 'Invalid withdrawal amount' });

    if (enteredINR < minWithdrawalINR) {
      return res.status(400).json({
        error: user.currency === 'INR'
          ? `Minimum withdrawal amount is ₹${minWithdrawalINR.toLocaleString()}.`
          : `Minimum withdrawal amount is $${minWithdrawalUSD} (₹${minWithdrawalINR.toLocaleString()}).`,
      });
    }

    if (payoutMethod === 'CRYPTO') {
      if (enteredINR <= cryptoMinINR) {
        return res.status(400).json({
          error: `Crypto withdrawal is only open for amounts above ₹${cryptoMinINR.toLocaleString()} (1 Lakh) and requires Support Team coordination.`,
        });
      }
      if (!cryptoDetails?.walletAddress || cryptoDetails.walletAddress.trim().length < 10) {
        return res.status(400).json({ error: 'Please provide a valid Crypto wallet address.' });
      }
    }

    // 1x Deposit Turnover Requirement
    const reqDepositTurnover = user.requiredDepositTurnover || 0;
    const doneDepositTurnover = user.completedDepositTurnover || 0;
    if (reqDepositTurnover > 0 && doneDepositTurnover < reqDepositTurnover) {
      const remaining = Number((reqDepositTurnover - doneDepositTurnover).toFixed(2));
      return res.status(400).json({
        error: `Deposit turnover requirement not met: please trade ${user.currency} ${remaining.toLocaleString()} more (1x deposited amount) before withdrawing.`,
      });
    }

    // 3x Bonus Wagering Requirement
    const lockedBonus = user.lockedBonusBalance || 0;
    const reqBonusTurnover = user.requiredBonusTurnover || 0;
    const doneBonusTurnover = user.completedBonusTurnover || 0;
    const isBonusLocked = lockedBonus > 0 && doneBonusTurnover < reqBonusTurnover;
    const withdrawableBalance = isBonusLocked
      ? Math.max(0, Number((user.realBalance - lockedBonus).toFixed(2)))
      : user.realBalance;

    if (enteredAmount > withdrawableBalance) {
      if (isBonusLocked && enteredAmount <= user.realBalance) {
        const remainingBonusTurnover = Number((reqBonusTurnover - doneBonusTurnover).toFixed(2));
        return res.status(400).json({
          error: `Bonus funds (${user.currency} ${lockedBonus.toLocaleString()}) require 3x wagering. Trade ${user.currency} ${remainingBonusTurnover.toLocaleString()} more to unlock bonus withdrawal.`,
        });
      }
      return res.status(400).json({
        error: `Insufficient withdrawable balance. You have ${user.currency} ${withdrawableBalance.toLocaleString()} available to withdraw.`,
      });
    }

    user.realBalance = Number((user.realBalance - enteredAmount).toFixed(2));
    adminManager.updateUser(user.id, { realBalance: user.realBalance });

    const payoutRef = `FXT-WDR-${Math.floor(100000 + Math.random() * 900000)}`;
    let methodDesc = 'Bank Transfer / UPI Payout';
    if (payoutMethod === 'CRYPTO' && cryptoDetails?.walletAddress) {
      methodDesc = `Crypto Withdrawal (${cryptoDetails.network || 'USDT TRC20'} - Support Assisted: ${cryptoDetails.walletAddress})`;
    } else if (payoutMethod === 'UPI' && bankDetails?.upiId) {
      methodDesc = `UPI Payout (${bankDetails.upiId})`;
    } else if (bankDetails?.accountNumber) {
      methodDesc = `Bank Transfer (${bankDetails.bankName || 'Bank'} A/C: ${bankDetails.accountNumber} IFSC: ${bankDetails.ifsc})`;
    }

    const txn = adminManager.addTransaction({
      userId: user.id,
      userName: user.name,
      type: 'WITHDRAWAL',
      amount: enteredAmount,
      amountUSD: enteredUSD,
      currency: user.currency,
      method: methodDesc,
      paymentRail: payoutMethod === 'CRYPTO' ? 'CRYPTO' : payoutMethod === 'UPI' ? 'UPI' : 'BANK',
      address: payoutMethod === 'CRYPTO' ? cryptoDetails?.walletAddress : bankDetails?.upiId || bankDetails?.accountNumber,
      cryptoDetails: payoutMethod === 'CRYPTO' ? cryptoDetails : undefined,
      bankDetails,
      status: 'PENDING',
    });

    sendToUser(user.id, {
      type: 'BALANCE_UPDATE',
      userId: user.id,
      demoBalance: user.demoBalance,
      realBalance: user.realBalance,
      activeAccountType: user.activeAccountType,
      currency: user.currency,
    });

    if (user.email) {
      emailService
        .sendWithdrawalRequestedEmail(user.email, user.name, txn.amount, user.currency, txn.id, txn.method)
        .catch((e) => console.error('[EMAIL] Failed to dispatch withdrawal requested email:', e));
    }

    res.json({
      success: true,
      reference: payoutRef,
      transactionId: txn.id,
      newBalance: user.realBalance,
      message: 'Withdrawal request submitted successfully! Within 24 working hours, your withdrawal will be deposited into your account once approved by our finance team.',
    });
  });

  app.post('/api/payment/novupay/webhook', (req, res) => {
    const { transactionId, userId, amountUSD, promoCode, paymentRail, status } = req.body;

    if (status !== 'APPROVED') {
      return res.status(400).json({ error: 'NovuPay transaction was not approved' });
    }

    const targetUserId = userId;
    if (!targetUserId) {
      return res.status(400).json({ error: 'Trader account ID is required.' });
    }
    const user = adminManager.getUser(targetUserId);

    if (!user) {
      return res.status(404).json({ error: 'Trader account not found' });
    }

    const amount = Number(amountUSD) || 100;
    let bonus = 0;
    let bonusText = '';

    if (promoCode && promoCode.trim().length > 0) {
      const couponRes = adminManager.validateCoupon(promoCode, amount, user.currency === 'USD' ? 'USD' : 'INR');
      if (couponRes.valid) {
        bonus = couponRes.bonus;
        bonusText = ` (+ ${user.currency} ${bonus.toFixed(2)} ${promoCode.toUpperCase()} Bonus!)`;
      }
    }

    const totalCredited = amount + bonus;
    user.realBalance = Number((user.realBalance + totalCredited).toFixed(2));
    user.requiredDepositTurnover = Number(((user.requiredDepositTurnover || 0) + amount).toFixed(2));
    if (bonus > 0) {
      user.lockedBonusBalance = Number(((user.lockedBonusBalance || 0) + bonus).toFixed(2));
      user.requiredBonusTurnover = Number(((user.requiredBonusTurnover || 0) + bonus * 3).toFixed(2));
    }
    user.totalDepositedUSD = Number((user.totalDepositedUSD + amount).toFixed(2));

    const refCode = transactionId || `NP-TXN-${Math.floor(Math.random() * 900000 + 100000)}`;
    adminManager.addTransaction({
      userId: user.id,
      userName: user.name,
      type: 'DEPOSIT',
      amount,
      currency: user.currency,
      method: `NovuPay Orchestration (${paymentRail || 'Instant APM'}) [${refCode}]`,
      promoCode,
      status: 'APPROVED',
    });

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
      message: `NovuPay Deposit of ${user.currency} ${amount.toFixed(2)}${bonusText} settled successfully! Ref: ${refCode}`,
      demoBalance: user.demoBalance,
      realBalance: user.realBalance,
    });

    res.json({
      success: true,
      status: 'SETTLED',
      reference: refCode,
      newBalance: user.realBalance,
      message: 'NovuPay webhook settled and credited to live account.',
    });
  });

  app.post('/api/payment/novupay/payout', (req, res) => {
    const { userId, amount, payoutRail, destinationAddress } = req.body;
    const targetUserId = userId;
    if (!targetUserId) return res.status(400).json({ error: 'User ID is required' });
    const user = adminManager.getUser(targetUserId);

    if (!user) return res.status(404).json({ error: 'Trader account not found' });

    const numAmount = Number(amount);
    if (numAmount <= 0) return res.status(400).json({ error: 'Invalid payout amount' });
    if (user.realBalance < numAmount) return res.status(400).json({ error: 'Insufficient live balance' });

    user.realBalance = Number((user.realBalance - numAmount).toFixed(2));

    const payoutRef = `NP-PO-${Math.floor(Math.random() * 900000 + 100000)}`;
    const txn = adminManager.addTransaction({
      userId: user.id,
      userName: user.name,
      type: 'WITHDRAWAL',
      amount: numAmount,
      currency: user.currency,
      method: `NovuPay Payouts API (${payoutRail || 'Direct APM / Crypto'}) [${payoutRef}]`,
      address: destinationAddress,
      status: 'PENDING',
    });

    sendToUser(user.id, {
      type: 'BALANCE_UPDATE',
      userId: user.id,
      demoBalance: user.demoBalance,
      realBalance: user.realBalance,
      activeAccountType: user.activeAccountType,
      currency: user.currency,
    });

    if (user.email) {
      emailService
        .sendWithdrawalRequestedEmail(user.email, user.name, txn.amount, user.currency, txn.id, txn.method)
        .catch((e) => console.error('[EMAIL] Failed to dispatch withdrawal requested email:', e));
    }

    res.json({
      success: true,
      reference: payoutRef,
      transactionId: txn.id,
      newBalance: user.realBalance,
      message: `NovuPay Payout request for ${user.currency} ${numAmount.toFixed(2)} submitted for 1-click admin release!`,
    });
  });
}
