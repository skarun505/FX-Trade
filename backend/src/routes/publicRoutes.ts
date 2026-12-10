import express, { Express } from 'express';
import { MarketEngine } from '../market/MarketEngine.js';
import { SettlementEngine } from '../engine/SettlementEngine.js';
import { AdminManager } from '../admin/AdminManager.js';
import { securityFirewall } from '../security/SecurityFirewall.js';
import { traderAccountSessions, activeStaffSessions } from '../services/sessionStore.js';
import { SupabaseDb } from '../db/supabase.js';

export function registerPublicRoutes(
  app: Express,
  deps: {
    marketEngine: MarketEngine;
    settlementEngine: SettlementEngine;
    adminManager: AdminManager;
  }
) {
  const { marketEngine, settlementEngine, adminManager } = deps;

  // ================= PUBLIC USER ENDPOINTS =================
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      time: Date.now(),
      uptimeSeconds: Math.floor(process.uptime()),
      supabaseConnected: SupabaseDb.isConnected,
      feedHealth: marketEngine.getFeedHealth(),
    });
  });

  app.get('/api/assets', (_req, res) => {
    res.json(marketEngine.getAssets());
  });

  app.get('/api/candles/:assetId', (req, res) => {
    const tf = Number(req.query.timeframe) || 5;
    const candles = marketEngine.getCandles(req.params.assetId, tf);
    res.json(candles);
  });

  app.get('/api/assets/:assetId/candles', (req, res) => {
    const tf = Number(req.query.timeframe) || 5;
    const candles = marketEngine.getCandles(req.params.assetId, tf);
    res.json({ assetId: req.params.assetId, timeframe: tf, candles });
  });

  app.get('/api/leaderboard', (_req, res) => {
    res.json(settlementEngine.getLeaderboard());
  });

  app.get('/api/account', (req, res) => {
    const userId = (req.query.userId as string) || (req.headers['x-user-id'] as string) || undefined;
    res.json(settlementEngine.getAccount(userId));
  });

  const requireTrader = securityFirewall.requireTraderOrStaff(traderAccountSessions, activeStaffSessions);

  app.get('/api/user/:userId/transactions', requireTrader, (req, res) => {
    const userId = String(req.params.userId || '');
    const txns = adminManager.getTransactionsForUser(userId);
    res.json({ success: true, transactions: txns });
  });

  app.post('/api/user/daily-checkin', requireTrader, (req, res) => {
    const { userId } = req.body || {};
    if (!userId) return res.status(400).json({ error: 'userId is required' });
    const result = adminManager.claimDailyStreak(userId);
    res.json(result);
  });
}
