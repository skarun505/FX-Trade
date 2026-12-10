import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { securityFirewall } from '../security/SecurityFirewall.js';
import { MarketEngine } from '../market/MarketEngine.js';
import { AdminManager } from '../admin/AdminManager.js';
import { SettlementEngine } from '../engine/SettlementEngine.js';
import { SupportManager } from '../services/SupportManager.js';

describe('SecurityFirewall', () => {
  it('sanitizeString strips HTML tags, javascript: URIs, and control chars', () => {
    assert.equal(
      securityFirewall.sanitizeString('  <script>alert(1)</script>Hello  '),
      'alert(1)Hello'
    );
    assert.equal(
      securityFirewall.sanitizeString('javascript:alert(1)'),
      'alert(1)'
    );
    assert.equal(securityFirewall.sanitizeString('abc\x00def'), 'abcdef');
    assert.equal(securityFirewall.sanitizeString(123 as any), '');
  });

  it('validateTradeAmount rejects invalid, non-positive, and over-limit amounts', () => {
    assert.equal(securityFirewall.validateTradeAmount('abc').valid, false);
    assert.equal(securityFirewall.validateTradeAmount(Infinity).valid, false);
    assert.equal(securityFirewall.validateTradeAmount(0).valid, false);
    assert.equal(securityFirewall.validateTradeAmount(-50).valid, false);
    assert.equal(securityFirewall.validateTradeAmount(10000001).valid, false);
  });

  it('validateTradeAmount rounds valid amounts to 2 decimal places', () => {
    const res = securityFirewall.validateTradeAmount(123.456);
    assert.equal(res.valid, true);
    assert.equal(res.amount, 123.46);
  });

  it('issues and verifies HMAC session tokens and rejects forged tokens', () => {
    const token = securityFirewall.issueSessionToken('usr_123', 'TRADER');
    assert.ok(token.startsWith('fxt_'));
    const verified = securityFirewall.verifySessionToken(token);
    assert.equal(verified?.userId, 'usr_123');
    assert.equal(verified?.role, 'TRADER');
    assert.equal(securityFirewall.verifySessionToken(`${token}tampered`), null);
    assert.equal(securityFirewall.verifySessionToken('jwt_session_fake_123'), null);
  });

  it('hashes and verifies scrypt passwords', () => {
    const hashed = securityFirewall.hashPassword('StrongPass@2026');
    assert.ok(hashed.startsWith('scrypt:'));
    assert.equal(securityFirewall.verifyPassword('StrongPass@2026', hashed), true);
    assert.equal(securityFirewall.verifyPassword('WrongPass', hashed), false);
  });

  it('validates image uploads and rejects SVG/script payloads', () => {
    assert.equal(securityFirewall.validateBase64Image('data:image/png;base64,iVBORw0KGgo=').valid, true);
    assert.equal(securityFirewall.validateBase64Image('data:image/svg+xml;base64,PHN2Zz4=').valid, false);
    assert.equal(securityFirewall.validateBase64Image('javascript:alert(1)').valid, false);
  });

  it('blocks unauthenticated requests to requireAdmin even when an admin session is active', () => {
    const staffSessions = new Map<string, any>();
    staffSessions.set('usr_admin_001', { token: 't_admin', userId: 'usr_admin_001', role: 'ADMIN' });
    const mw = securityFirewall.requireAdmin(staffSessions);

    let statusCode = 200;
    let nextCalled = false;
    const mockReq: any = { headers: {}, originalUrl: '/api/admin/overview', ip: '127.0.0.1' };
    const mockRes: any = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json() {
        return this;
      },
    };
    mw(mockReq, mockRes, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, false);
    assert.equal(statusCode, 401);
  });
});

describe('SettlementEngine', () => {
  it('rejects trade placement for unknown user, non-positive amount, or invalid asset', () => {
    const marketEngine = new MarketEngine();
    const adminManager = new AdminManager();
    const settlementEngine = new SettlementEngine(marketEngine, adminManager);

    const missingUser = settlementEngine.placeTrade({
      userId: 'non_existent_user',
      assetId: 'EURUSD_OTC',
      direction: 'UP',
      amount: 100,
      duration: 30,
    });
    assert.ok('error' in missingUser);

    const users = adminManager.getAllAccounts();
    assert.ok(users.length > 0, 'Expected at least one seeded user');
    const trader = users.find((u) => u.role === 'TRADER') || users[0];

    const zeroAmount = settlementEngine.placeTrade({
      userId: trader.id,
      assetId: 'EURUSD_OTC',
      direction: 'UP',
      amount: 0,
      duration: 30,
    });
    assert.ok('error' in zeroAmount);

    const badAsset = settlementEngine.placeTrade({
      userId: trader.id,
      assetId: 'INVALID_ASSET_XYZ',
      direction: 'UP',
      amount: 10,
      duration: 30,
    });
    assert.ok('error' in badAsset);
  });

  it('places a valid demo trade, deducts balance, and supports deleteTrade', () => {
    const marketEngine = new MarketEngine();
    const adminManager = new AdminManager();
    const settlementEngine = new SettlementEngine(marketEngine, adminManager);

    const trader =
      adminManager.getAllAccounts().find((u) => u.role === 'TRADER' && u.demoBalance >= 100) ||
      adminManager.getAllAccounts()[0];
    trader.activeAccountType = 'DEMO';
    const initialDemo = trader.demoBalance;

    const placed = settlementEngine.placeTrade({
      userId: trader.id,
      assetId: 'EURUSD_OTC',
      direction: 'UP',
      amount: 50,
      duration: 60,
    });

    assert.ok('trade' in placed, `Expected trade to succeed, got: ${JSON.stringify(placed)}`);
    assert.equal(placed.trade.status, 'OPEN');
    assert.equal(placed.newBalance, Number((initialDemo - 50).toFixed(2)));
    assert.equal(settlementEngine.deleteTrade(placed.trade.id), true);
  });

  it('rejects withdrawal when amount exceeds real balance', () => {
    const marketEngine = new MarketEngine();
    const adminManager = new AdminManager();
    const settlementEngine = new SettlementEngine(marketEngine, adminManager);

    const trader = adminManager.getAllAccounts().find((u) => u.role === 'TRADER') || adminManager.getAllAccounts()[0];
    const res = settlementEngine.withdrawFunds(trader.realBalance + 5000, 'UPI:test@okaxis', trader.id);
    assert.equal(res.success, false);
  });

  it('tracks 1x deposit turnover and unlocks 3x bonus after sufficient real trades', () => {
    const adminManager = new AdminManager();
    const trader = adminManager.getAllAccounts().find((u) => u.role === 'TRADER') || adminManager.getAllAccounts()[0];
    trader.requiredDepositTurnover = 1000;
    trader.completedDepositTurnover = 0;
    trader.lockedBonusBalance = 500;
    trader.requiredBonusTurnover = 1500;
    trader.completedBonusTurnover = 0;

    adminManager.recordRealTradeTurnover(trader.id, 1000);
    assert.equal(trader.completedDepositTurnover, 1000);
    assert.equal(trader.lockedBonusBalance, 500);

    adminManager.recordRealTradeTurnover(trader.id, 500);
    assert.equal(trader.completedBonusTurnover, 1500);
    assert.equal(trader.lockedBonusBalance, 0);
  });

  it('excludes sandbox demo account usr_quotex_vip_99 from admin/manager getUsers()', () => {
    const adminManager = new AdminManager();
    const visibleUsers = adminManager.getUsers();
    assert.equal(visibleUsers.some((u) => u.id === 'usr_quotex_vip_99'), false);
  });
});

describe('SupportManager', () => {
  it('creates a ticket, preserves message history across manager replies & resolution, and reopens on trader follow-up', () => {
    const sm = new SupportManager();
    const created = sm.createTicket({
      userId: 'usr_test_support_1',
      userName: 'Test Trader',
      userEmail: 'test@fxtrade.com',
      category: 'DEPOSIT',
      subject: 'UPI Deposit Check',
      message: 'Sent ₹1000 via UPI, please check.',
    });

    assert.ok(created.id.startsWith('FXT-TKT-'));
    assert.equal(created.status, 'OPEN');
    assert.equal(created.messages.length, 1);

    const replied = sm.addMessage({
      ticketId: created.id,
      senderId: 'usr_manager_ops_01',
      senderName: 'Raksha',
      senderRole: 'MANAGER',
      text: 'Verified and credited!',
    });
    assert.equal(replied.success, true);
    assert.equal(replied.ticket?.status, 'IN_PROGRESS');
    assert.equal(replied.ticket?.messages.length, 2);

    const resolved = sm.updateStatus({
      ticketId: created.id,
      status: 'RESOLVED',
      actorName: 'Raksha',
    });
    assert.equal(resolved.success, true);
    assert.equal(resolved.ticket?.status, 'RESOLVED');

    const history = sm.getTicketsForUser('usr_test_support_1');
    assert.ok(history.some((t) => t.id === created.id && t.messages.length === 2));

    const reopened = sm.addMessage({
      ticketId: created.id,
      senderId: 'usr_test_support_1',
      senderName: 'Test Trader',
      senderRole: 'TRADER',
      text: 'Thanks, one more question.',
    });
    assert.equal(reopened.ticket?.status, 'OPEN');
    assert.equal(reopened.ticket?.messages.length, 3);
  });
});

describe('Production Reliability & Feed Health', () => {
  it('enforces idempotency keys to prevent duplicate approvals', () => {
    const key = `test_tx_approve_${Date.now()}`;
    assert.equal(securityFirewall.claimIdempotencyKey(key, 5000), true);
    assert.equal(securityFirewall.claimIdempotencyKey(key, 5000), false);
  });

  it('reports live feed health summary across all 23 assets', () => {
    const engine = new MarketEngine();
    const health = engine.getFeedHealth();
    assert.equal(health.totalAssets, 23);
    assert.equal(typeof health.binanceWsConnected, 'boolean');
    assert.ok(health.sources);
  });
});
