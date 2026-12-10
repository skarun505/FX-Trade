import http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { MarketEngine } from '../market/MarketEngine.js';
import { SettlementEngine } from '../engine/SettlementEngine.js';
import { AdminManager } from '../admin/AdminManager.js';
import { securityFirewall } from '../security/SecurityFirewall.js';
import { traderAccountSessions, activeStaffSessions } from '../services/sessionStore.js';
import { WSClientAction, WSServerAction } from '../types.js';

export interface ClientSession {
  ws: WebSocket;
  subscribedAsset: string;
  timeframe: number;
  userId?: string;
  role?: string;
  sessionToken?: string;
}

export const clients = new Map<WebSocket, ClientSession>();

export function broadcast(action: WSServerAction) {
  const serialized = JSON.stringify(action);
  for (const session of clients.values()) {
    if (session.ws.readyState === WebSocket.OPEN) {
      session.ws.send(serialized);
    }
  }
}

export function sendToClient(ws: WebSocket, action: WSServerAction) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(action));
  }
}

export function sendToUser(userId: string, action: WSServerAction) {
  const serialized = JSON.stringify(action);
  for (const session of clients.values()) {
    if (session.userId === userId && session.ws.readyState === WebSocket.OPEN) {
      session.ws.send(serialized);
    }
  }
}

export function sendToStaff(action: WSServerAction) {
  const serialized = JSON.stringify(action);
  for (const session of clients.values()) {
    const isStaffRole = session.role === 'ADMIN' || session.role === 'MANAGER';
    const isLegacyStaffId = session.userId === 'usr_admin_001' || session.userId === 'usr_manager_ops_01';
    if (session.userId && (isStaffRole || isLegacyStaffId) && session.ws.readyState === WebSocket.OPEN) {
      session.ws.send(serialized);
    }
  }
}

export function attachWebSocketHub(
  wss: WebSocketServer,
  deps: {
    marketEngine: MarketEngine;
    settlementEngine: SettlementEngine;
    adminManager: AdminManager;
  }
) {
  const { marketEngine, settlementEngine, adminManager } = deps;

  // Market Engine Event Listeners
  marketEngine.on('tick', (tick) => {
    const message: WSServerAction = { type: 'TICK', tick };
    const serialized = JSON.stringify(message);

    for (const session of clients.values()) {
      if (session.subscribedAsset === tick.assetId && session.ws.readyState === WebSocket.OPEN) {
        session.ws.send(serialized);
      }
    }
  });

  marketEngine.on('candle_update', ({ assetId, candle }) => {
    for (const session of clients.values()) {
      if (session.subscribedAsset === assetId && session.ws.readyState === WebSocket.OPEN) {
        const tf = session.timeframe || 60;
        const activeCandle = marketEngine.getCurrentCandle(assetId, tf) || candle;
        session.ws.send(
          JSON.stringify({
            type: 'CANDLE_UPDATE',
            assetId,
            candle: activeCandle,
            timeframe: tf,
          })
        );
      }
    }
  });

  marketEngine.on('sentiment_update', (sentiment) => {
    const message: WSServerAction = { type: 'SENTIMENT_UPDATE', sentiment };
    const serialized = JSON.stringify(message);

    for (const session of clients.values()) {
      if (session.subscribedAsset === sentiment.assetId && session.ws.readyState === WebSocket.OPEN) {
        session.ws.send(serialized);
      }
    }
  });

  marketEngine.on('payout_updated', () => {
    const assets = marketEngine.getAssets();
    broadcast({ type: 'ASSETS_UPDATE', assets });
  });

  marketEngine.on('payouts_epoch_updated', (assets) => {
    broadcast({ type: 'ASSETS_UPDATE', assets });
  });

  // Settlement Event Listeners
  settlementEngine.on('trade_settled', ({ trade, newBalance, userId }) => {
    const targetId = userId || trade.userId;
    if (targetId) {
      sendToUser(targetId, { type: 'TRADE_SETTLED', trade, newBalance });
    }
    if (targetId !== 'usr_quotex_vip_99') {
      sendToStaff({ type: 'TRADE_SETTLED', trade, newBalance });
    }
  });

  settlementEngine.on('trade_deleted', ({ tradeId, userId }) => {
    if (userId) {
      sendToUser(userId, { type: 'TRADE_DELETED', tradeId, userId });
    }
    if (userId !== 'usr_quotex_vip_99') {
      sendToStaff({ type: 'TRADE_DELETED', tradeId, userId });
    }
  });

  settlementEngine.on('user_history_cleared', ({ userId }) => {
    if (userId) {
      sendToUser(userId, { type: 'USER_HISTORY_CLEARED', userId });
    }
    if (userId !== 'usr_quotex_vip_99') {
      sendToStaff({ type: 'USER_HISTORY_CLEARED', userId });
    }
  });

  settlementEngine.on('balance_updated', (data) => {
    if (data.userId) {
      const user = adminManager.getUser(data.userId);
      sendToUser(data.userId, {
        type: 'BALANCE_UPDATE',
        userId: data.userId,
        demoBalance: data.demoBalance,
        realBalance: data.realBalance,
        activeAccountType: data.activeAccountType,
        currency: data.currency,
        requiredDepositTurnover: user?.requiredDepositTurnover,
        completedDepositTurnover: user?.completedDepositTurnover,
        lockedBonusBalance: user?.lockedBonusBalance,
        requiredBonusTurnover: user?.requiredBonusTurnover,
        completedBonusTurnover: user?.completedBonusTurnover,
      });
    }
  });

  adminManager.on('user_updated', (user) => {
    if (user?.id) {
      sendToUser(user.id, {
        type: 'BALANCE_UPDATE',
        userId: user.id,
        demoBalance: user.demoBalance,
        realBalance: user.realBalance,
        activeAccountType: user.activeAccountType,
        currency: user.currency,
        vipLevel: user.vipLevel,
        isKycVerified: user.isKycVerified,
        kycStatus: user.kycStatus,
        requiredDepositTurnover: user.requiredDepositTurnover,
        completedDepositTurnover: user.completedDepositTurnover,
        lockedBonusBalance: user.lockedBonusBalance,
        requiredBonusTurnover: user.requiredBonusTurnover,
        completedBonusTurnover: user.completedBonusTurnover,
      });
    }
  });

  settlementEngine.on('leaderboard_updated', (leaderboard) => {
    broadcast({ type: 'LEADERBOARD_UPDATE', leaderboard });
  });

  // WebSocket Connection Handler
  wss.on('connection', (ws: WebSocket, req: http.IncomingMessage) => {
    const defaultAsset = 'EURUSD_OTC';
    let queryUserId: string | undefined;
    let queryToken: string | undefined;

    try {
      const url = new URL(req.url || '', `http://${req.headers.host || 'localhost'}`);
      queryUserId = url.searchParams.get('userId') || undefined;
      queryToken = url.searchParams.get('token') || undefined;
    } catch {
      // Ignore malformed request URL
    }

    const resolveVerifiedUser = (token?: string, claimedUserId?: string): string | undefined => {
      if (!token) return undefined;
      for (const s of activeStaffSessions.values()) {
        if (s.token === token) return claimedUserId || s.userId;
      }
      for (const [uid, sessMap] of traderAccountSessions.entries()) {
        if (sessMap.has(token)) {
          return !claimedUserId || claimedUserId === uid ? uid : undefined;
        }
      }
      const verified = securityFirewall.verifySessionToken(token);
      if (verified) {
        if (verified.role === 'ADMIN' || verified.role === 'MANAGER') {
          return claimedUserId || verified.userId;
        }
        return !claimedUserId || claimedUserId === verified.userId ? verified.userId : undefined;
      }
      return undefined;
    };

    const verifiedInitialUserId = resolveVerifiedUser(queryToken, queryUserId);
    const session: ClientSession = {
      ws,
      subscribedAsset: defaultAsset,
      timeframe: 60,
      userId: verifiedInitialUserId,
      sessionToken: queryToken,
    };
    clients.set(ws, session);

    const authUserId = session.userId && adminManager.getUser(session.userId) ? session.userId : undefined;
    const userAccount = authUserId ? adminManager.getUser(authUserId)! : undefined;
    if (userAccount?.role) {
      session.role = userAccount.role;
    }

    const assets = marketEngine.getAssets();
    const activeTrades = authUserId ? settlementEngine.getActiveTrades(undefined, authUserId) : [];
    const tradeHistory = authUserId ? settlementEngine.getTradeHistory(undefined, authUserId) : [];
    const leaderboard = settlementEngine.getLeaderboard();

    if (userAccount) {
      sendToClient(ws, {
        type: 'INIT_STATE',
        account: userAccount,
        assets,
        activeTrades,
        tradeHistory,
        leaderboard,
      });
    } else {
      sendToClient(ws, {
        type: 'INIT_STATE',
        account: {
          id: '',
          name: 'Guest Trader',
          email: '',
          demoBalance: 700000,
          realBalance: 0,
          activeAccountType: 'DEMO',
          currency: 'INR',
          vipLevel: 'STANDARD',
          isKycVerified: false,
          status: 'ACTIVE',
          totalTrades: 0,
          totalDepositedUSD: 0,
        },
        assets,
        activeTrades: [],
        tradeHistory: [],
        leaderboard,
      });
    }

    const history = marketEngine.getCandles(defaultAsset, session.timeframe);
    sendToClient(ws, {
      type: 'CANDLES_HISTORY',
      assetId: defaultAsset,
      candles: history,
      timeframe: session.timeframe,
    });

    const initialSentiment = marketEngine.getSentiment(defaultAsset);
    if (initialSentiment) {
      sendToClient(ws, { type: 'SENTIMENT_UPDATE', sentiment: initialSentiment });
    }

    ws.on('message', (raw: string) => {
      try {
        const action = JSON.parse(raw.toString()) as WSClientAction;

        switch (action.type) {
          case 'CLIENT_AUTH': {
            if (action.token) session.sessionToken = action.token;
            const verifiedUid = resolveVerifiedUser(session.sessionToken, action.userId);
            if (verifiedUid) {
              session.userId = verifiedUid;
              const user = adminManager.getUser(verifiedUid);
              if (user) {
                session.role = user.role;
                const { activeTrades, tradeHistory } = settlementEngine.getTradesForUser(verifiedUid);
                sendToClient(ws, {
                  type: 'INIT_STATE',
                  account: user,
                  assets: marketEngine.getAssets(),
                  activeTrades,
                  tradeHistory,
                  leaderboard: settlementEngine.getLeaderboard(),
                });
              }
            }
            break;
          }
          case 'SUBSCRIBE_ASSET': {
            session.subscribedAsset = action.assetId;
            if (action.timeframe) session.timeframe = action.timeframe;
            const candles = marketEngine.getCandles(action.assetId, session.timeframe);
            sendToClient(ws, {
              type: 'CANDLES_HISTORY',
              assetId: action.assetId,
              candles,
              timeframe: session.timeframe,
            });

            const targetAsset = marketEngine.getAsset(action.assetId);
            if (targetAsset) {
              sendToClient(ws, {
                type: 'TICK',
                tick: {
                  assetId: targetAsset.id,
                  price: targetAsset.currentPrice,
                  time: Math.floor(Date.now() / 1000),
                },
              });
            }

            const currentSentiment = marketEngine.getSentiment(action.assetId);
            if (currentSentiment) {
              sendToClient(ws, { type: 'SENTIMENT_UPDATE', sentiment: currentSentiment });
            }
            break;
          }

          case 'SET_TIMEFRAME': {
            session.timeframe = action.timeframe || 5;
            const targetAsset = action.assetId || session.subscribedAsset;
            const candles = marketEngine.getCandles(targetAsset, session.timeframe);
            sendToClient(ws, {
              type: 'CANDLES_HISTORY',
              assetId: targetAsset,
              candles,
              timeframe: session.timeframe,
            });
            break;
          }

          case 'PLACE_TRADE': {
            const validated = securityFirewall.validateTradeAmount(action.amount);
            if (!validated.valid) {
              sendToClient(ws, { type: 'ERROR', message: validated.error || 'Invalid trade amount' });
              break;
            }

            const targetUserId = resolveVerifiedUser(session.sessionToken, (action as any).userId || session.userId);
            if (!targetUserId) {
              sendToClient(ws, { type: 'ERROR', message: 'Authentication required. Please sign in to trade.' });
              break;
            }
            session.userId = targetUserId;

            const result = settlementEngine.placeTrade({
              userId: targetUserId,
              assetId: action.assetId,
              direction: action.direction,
              amount: validated.amount,
              duration: Math.max(5, Math.min(3600, Number(action.duration) || 30)),
            });

            if ('error' in result) {
              sendToClient(ws, { type: 'ERROR', message: result.error });
            } else {
              sendToUser(targetUserId, {
                type: 'TRADE_OPENED',
                trade: result.trade,
                newBalance: result.newBalance,
              });
              if (targetUserId !== 'usr_quotex_vip_99') {
                sendToStaff({
                  type: 'TRADE_OPENED',
                  trade: result.trade,
                  newBalance: result.newBalance,
                });
              }
            }
            break;
          }

          case 'SWITCH_ACCOUNT': {
            const targetUserId = (action as any).userId || session.userId;
            if (targetUserId) {
              session.userId = targetUserId;
              const updated = settlementEngine.switchAccountType(action.accountType, targetUserId);
              sendToUser(targetUserId, {
                type: 'BALANCE_UPDATE',
                userId: targetUserId,
                demoBalance: updated.demoBalance,
                realBalance: updated.realBalance,
                activeAccountType: updated.activeAccountType,
                currency: updated.currency,
              });
            }
            break;
          }

          case 'SWITCH_CURRENCY': {
            const targetUserId = (action as any).userId || session.userId;
            if (targetUserId) {
              session.userId = targetUserId;
              const updated = settlementEngine.switchCurrency(action.currency, targetUserId);
              sendToUser(targetUserId, {
                type: 'BALANCE_UPDATE',
                userId: targetUserId,
                demoBalance: updated.demoBalance,
                realBalance: updated.realBalance,
                activeAccountType: updated.activeAccountType,
                currency: updated.currency,
              });
            }
            break;
          }

          case 'RESET_DEMO_BALANCE': {
            const targetUserId = (action as any).userId || session.userId;
            if (targetUserId) {
              session.userId = targetUserId;
              const updated = settlementEngine.resetDemoBalance(targetUserId);
              sendToUser(targetUserId, {
                type: 'BALANCE_UPDATE',
                userId: targetUserId,
                demoBalance: updated.demoBalance,
                realBalance: updated.realBalance,
                activeAccountType: updated.activeAccountType,
                currency: updated.currency,
              });
            }
            break;
          }

          case 'DEPOSIT_FUNDS': {
            const targetUserId = (action as any).userId || session.userId;
            if (targetUserId) session.userId = targetUserId;
            const res = settlementEngine.depositFunds(action.amount, action.promoCode, targetUserId);
            const acc = settlementEngine.getAccount(targetUserId);
            sendToClient(ws, {
              type: 'TRANSACTION_SUCCESS',
              message: res.message,
              demoBalance: acc.demoBalance,
              realBalance: acc.realBalance,
            });
            break;
          }

          case 'WITHDRAW_FUNDS': {
            const targetUserId = (action as any).userId || session.userId;
            if (targetUserId) session.userId = targetUserId;
            const res = settlementEngine.withdrawFunds(action.amount, action.address, targetUserId);
            const acc = settlementEngine.getAccount(targetUserId);
            if (res.success) {
              sendToClient(ws, {
                type: 'TRANSACTION_SUCCESS',
                message: res.message,
                demoBalance: acc.demoBalance,
                realBalance: acc.realBalance,
              });
            } else {
              sendToClient(ws, { type: 'ERROR', message: res.message });
            }
            break;
          }

          case 'SYNC_USER': {
            if (action.userId) {
              session.userId = action.userId;
              const user = adminManager.getUser(action.userId);
              if (user) {
                session.role = user.role;
                const { activeTrades, tradeHistory } = settlementEngine.getTradesForUser(action.userId);
                sendToClient(ws, {
                  type: 'INIT_STATE',
                  account: user,
                  assets: marketEngine.getAssets(),
                  activeTrades,
                  tradeHistory,
                  leaderboard: settlementEngine.getLeaderboard(),
                });
              }
            }
            break;
          }
        }
      } catch (err: any) {
        console.error('Failed to parse WS message:', err);
      }
    });

    ws.on('close', () => {
      clients.delete(ws);
    });
  });
}
