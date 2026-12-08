import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { securityFirewall } from '../security/SecurityFirewall.js';
import { MarketEngine } from '../market/MarketEngine.js';
import { AdminManager } from '../admin/AdminManager.js';
import { SettlementEngine } from '../engine/SettlementEngine.js';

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
