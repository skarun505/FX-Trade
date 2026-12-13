import { EventEmitter } from 'events';
import fs from 'fs';
import path from 'path';
import { Asset, Candle, Tick, Sentiment } from '../types.js';
import { BinanceFeed } from './BinanceFeed.js';
import {
  LiveMarketFeed,
  YAHOO_SYMBOL_MAP,
  fetchBinanceHistoricalCandles,
  fetchYahooHistoricalCandles,
} from './LiveMarketFeed.js';
import { SupabaseDb } from '../db/supabase.js';

export const SUPPORTED_TIMEFRAMES = [5, 15, 30, 60, 300, 900, 3600, 14400, 86400];

interface AssetState {
  asset: Asset;
  candles: Candle[];
  currentCandle: Candle;
  timeframeCandles: Map<number, Candle[]>;
  timeframeCurrentCandle: Map<number, Candle>;
  volatility: number;
  sentiment: Sentiment;
  lastRealTickAt?: number;
  lastRealPrice?: number;
  hasRebasedSubMinute?: boolean;
  isMarketClosed?: boolean;
  hasSeededClosedMarket?: boolean;
  feedSource?: 'BINANCE_WS' | 'BINANCE_REST' | 'YAHOO_QUOTE' | 'SIMULATED';
}

function createSeededRandom(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function getAssetSeed(assetId: string, timeframe: number): number {
  let hash = 0;
  for (let i = 0; i < assetId.length; i++) {
    hash = (hash << 5) - hash + assetId.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash * 31 + timeframe);
}

export class MarketEngine extends EventEmitter {
  private assets: Map<string, AssetState> = new Map();
  private intervalTimer: NodeJS.Timeout | null = null;
  private sentimentTimer: NodeJS.Timeout | null = null;
  private readonly candleIntervalSeconds = 5;
  private binanceFeed: BinanceFeed;
  private liveMarketFeed: LiveMarketFeed;
  private fixed99ReturnMode: boolean = true;
  private customPayouts: Map<string, number> = new Map();

  private getDataDir(): string {
    const cwd = process.cwd();
    const candidate = path.resolve(cwd, 'backend', 'data');
    if (fs.existsSync(path.resolve(cwd, 'backend'))) {
      if (!fs.existsSync(candidate)) {
        try { fs.mkdirSync(candidate, { recursive: true }); } catch {}
      }
      return candidate;
    }
    const directData = path.resolve(cwd, 'data');
    if (!fs.existsSync(directData)) {
      try { fs.mkdirSync(directData, { recursive: true }); } catch {}
    }
    return directData;
  }

  public saveLocalPayouts() {
    try {
      const dir = this.getDataDir();
      const pPath = path.resolve(dir, 'payout_settings.json');
      const obj = {
        fixed99: this.fixed99ReturnMode,
        customPayouts: Object.fromEntries(this.customPayouts.entries()),
      };
      fs.writeFileSync(pPath, JSON.stringify(obj, null, 2), 'utf8');
    } catch (e: any) {
      console.error('[MarketEngine] Failed to save payout_settings.json:', e.message);
    }
  }

  public loadLocalPayouts() {
    try {
      const dir = this.getDataDir();
      const pPath = path.resolve(dir, 'payout_settings.json');
      if (fs.existsSync(pPath)) {
        const raw = fs.readFileSync(pPath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed) {
          if (typeof parsed.fixed99 === 'boolean') {
            this.fixed99ReturnMode = parsed.fixed99;
          }
          if (parsed.customPayouts && typeof parsed.customPayouts === 'object') {
            for (const [k, v] of Object.entries(parsed.customPayouts)) {
              if (typeof v === 'number') this.customPayouts.set(k, v);
            }
          }
        }
      }
    } catch (e: any) {
      console.warn('[MarketEngine] Error loading local payout settings:', e.message);
    }
  }

  private async initSupabasePayouts() {
    try {
      const sbPayouts = await SupabaseDb.loadPayoutSettings();
      if (sbPayouts) {
        if (typeof sbPayouts.fixed99 === 'boolean') {
          this.fixed99ReturnMode = sbPayouts.fixed99;
        }
        if (sbPayouts.customPayouts && typeof sbPayouts.customPayouts === 'object') {
          for (const [k, v] of Object.entries(sbPayouts.customPayouts)) {
            if (typeof v === 'number') this.customPayouts.set(k, v);
          }
        }
      }
      this.applyActivePayouts();
      this.saveLocalPayouts();
      console.log(`[MarketEngine] Synced payout settings from Supabase (Fixed 99% Return: ${this.fixed99ReturnMode})`);
    } catch (e: any) {
      console.warn('[MarketEngine] Supabase payouts sync warning:', e.message);
    }
  }

  public applyActivePayouts() {
    for (const state of this.assets.values()) {
      if (this.fixed99ReturnMode) {
        state.asset.payout = 99;
      } else {
        const custom = this.customPayouts.get(state.asset.id);
        if (typeof custom === 'number') {
          state.asset.payout = custom;
        } else {
          state.asset.payout = 99;
        }
      }
    }
  }

  constructor() {
    super();
    this.binanceFeed = new BinanceFeed();
    this.liveMarketFeed = new LiveMarketFeed();
    this.initializeAssets();
    this.setupBinanceIntegration();
    this.setupLiveMarketIntegration();
    this.loadLocalPayouts();
    this.applyActivePayouts();
    this.initSupabasePayouts();
  }

  private initializeAssets() {
    const assetConfigs: Array<{
      id: string;
      name: string;
      category: 'crypto' | 'forex' | 'commodities' | 'indices';
      payout: number;
      basePrice: number;
      decimalPlaces: number;
      volatility: number;
      isRealFeed?: boolean;
    }> = [
      // 1st: Forex Currency Pairs - Fixed 99% Return
      { id: 'EURUSD_OTC', name: 'EUR/USD (OTC)', category: 'forex', payout: 99, basePrice: 1.08860, decimalPlaces: 5, volatility: 0.00015, isRealFeed: true },
      { id: 'GBPUSD_OTC', name: 'GBP/USD (OTC)', category: 'forex', payout: 99, basePrice: 1.30390, decimalPlaces: 5, volatility: 0.00018, isRealFeed: true },
      { id: 'USDJPY_OTC', name: 'USD/JPY (OTC)', category: 'forex', payout: 99, basePrice: 160.944, decimalPlaces: 3, volatility: 0.035, isRealFeed: true },
      { id: 'AUDUSD_OTC', name: 'AUD/USD (OTC)', category: 'forex', payout: 99, basePrice: 0.65800, decimalPlaces: 5, volatility: 0.00014, isRealFeed: true },
      { id: 'USDCAD_OTC', name: 'USD/CAD (OTC)', category: 'forex', payout: 99, basePrice: 1.39200, decimalPlaces: 5, volatility: 0.00016, isRealFeed: true },
      { id: 'USDCHF_OTC', name: 'USD/CHF (OTC)', category: 'forex', payout: 99, basePrice: 0.86700, decimalPlaces: 5, volatility: 0.00013, isRealFeed: true },
      { id: 'EURJPY_OTC', name: 'EUR/JPY (OTC)', category: 'forex', payout: 99, basePrice: 166.450, decimalPlaces: 3, volatility: 0.038, isRealFeed: true },
      { id: 'GBPJPY_OTC', name: 'GBP/JPY (OTC)', category: 'forex', payout: 99, basePrice: 198.900, decimalPlaces: 3, volatility: 0.045, isRealFeed: true },
      { id: 'NZDUSD_OTC', name: 'NZD/USD (OTC)', category: 'forex', payout: 99, basePrice: 0.59600, decimalPlaces: 5, volatility: 0.00015, isRealFeed: true },

      // 2nd: Commodities - Fixed 99% Return
      { id: 'GOLD_OTC', name: 'Gold XAU/USD (OTC)', category: 'commodities', payout: 99, basePrice: 3804.80, decimalPlaces: 2, volatility: 0.65, isRealFeed: true },
      { id: 'SILVER_OTC', name: 'Silver XAG/USD (OTC)', category: 'commodities', payout: 99, basePrice: 33.65, decimalPlaces: 2, volatility: 0.03, isRealFeed: true },
      { id: 'BRENT_OTC', name: 'Crude Oil Brent (OTC)', category: 'commodities', payout: 99, basePrice: 87.97, decimalPlaces: 2, volatility: 0.06, isRealFeed: true },

      // 3rd: Major Crypto (Live Binance Stream) - Fixed 99% Return
      { id: 'BTCUSDT', name: 'Bitcoin (BTC/USDT)', category: 'crypto', payout: 99, basePrice: 48800.00, decimalPlaces: 2, volatility: 22.0, isRealFeed: true },
      { id: 'ETHUSDT', name: 'Ethereum (ETH/USDT)', category: 'crypto', payout: 99, basePrice: 2545.00, decimalPlaces: 2, volatility: 1.4, isRealFeed: true },
      { id: 'SOLUSDT', name: 'Solana (SOL/USDT)', category: 'crypto', payout: 99, basePrice: 179.20, decimalPlaces: 2, volatility: 0.28, isRealFeed: true },
      { id: 'BNBUSDT', name: 'BNB (BNB/USDT)', category: 'crypto', payout: 99, basePrice: 585.50, decimalPlaces: 2, volatility: 0.45, isRealFeed: true },
      { id: 'DOGEUSDT', name: 'Dogecoin (DOGE/USDT)', category: 'crypto', payout: 99, basePrice: 0.1652, decimalPlaces: 4, volatility: 0.0008, isRealFeed: true },
      { id: 'XRPUSDT', name: 'Ripple (XRP/USDT)', category: 'crypto', payout: 99, basePrice: 0.5280, decimalPlaces: 4, volatility: 0.0015, isRealFeed: true },
      { id: 'ADAUSDT', name: 'Cardano (ADA/USDT)', category: 'crypto', payout: 99, basePrice: 0.3540, decimalPlaces: 4, volatility: 0.0012, isRealFeed: true },
      { id: 'AVAXUSDT', name: 'Avalanche (AVAX/USDT)', category: 'crypto', payout: 99, basePrice: 26.80, decimalPlaces: 2, volatility: 0.08, isRealFeed: true },

      // 4th: Stock Market Indices - Fixed 99% Return
      { id: 'US30_OTC', name: 'Wall Street 30 / Dow (OTC)', category: 'indices', payout: 99, basePrice: 50735.17, decimalPlaces: 2, volatility: 8.5, isRealFeed: true },
      { id: 'SPX500_OTC', name: 'US 500 / S&P 500 (OTC)', category: 'indices', payout: 99, basePrice: 7258.07, decimalPlaces: 2, volatility: 1.2, isRealFeed: true },
      { id: 'NAS100_OTC', name: 'US Tech 100 / NASDAQ (OTC)', category: 'indices', payout: 99, basePrice: 24063.38, decimalPlaces: 2, volatility: 4.8, isRealFeed: true },
    ];

    const nowSeconds = Math.floor(Date.now() / 1000);

    for (const config of assetConfigs) {
      const timeframeCandles = new Map<number, Candle[]>();
      const timeframeCurrentCandle = new Map<number, Candle>();

      // Generate realistic deterministic candle histories for all supported timeframes
      for (const tf of SUPPORTED_TIMEFRAMES) {
        const intervalTime = nowSeconds - (nowSeconds % tf);
        const rng = createSeededRandom(getAssetSeed(config.id, tf));
        const volScale = Math.min(5, Math.sqrt(tf / 5));
        const vol = config.volatility * volScale;
        const dec = config.decimalPlaces;
        const count = 120;

        const candles: Candle[] = [];
        let runningPrice = config.basePrice;
        const historyStart = intervalTime - (count * tf);

        for (let i = 0; i < count; i++) {
          const cTime = historyStart + (i * tf);
          const delta = (rng() - 0.495) * vol * 2;
          const open = Number(runningPrice.toFixed(dec));
          const close = Number(Math.max(0.0001, runningPrice + delta).toFixed(dec));
          const wickRange = vol * 0.8;
          const high = Number(Math.max(open, close, Math.max(open, close) + rng() * wickRange).toFixed(dec));
          const low = Number(Math.max(0.0001, Math.min(open, close) - rng() * wickRange).toFixed(dec));

          candles.push({ time: cTime, open, high, low, close, volume: Math.round(rng() * 500 + 50) });
          runningPrice = close;
        }

        const lastCandle = candles[candles.length - 1];
        const currentCandle: Candle = {
          time: intervalTime,
          open: lastCandle.close,
          high: lastCandle.close,
          low: lastCandle.close,
          close: lastCandle.close,
          volume: 0,
        };

        timeframeCandles.set(tf, candles);
        timeframeCurrentCandle.set(tf, currentCandle);
      }

      const baseCandles = timeframeCandles.get(5) || [];
      const baseCurrent = timeframeCurrentCandle.get(5)!;

      const asset: Asset = {
        id: config.id,
        name: config.name,
        category: config.category,
        payout: config.payout,
        currentPrice: baseCurrent.close,
        decimalPlaces: config.decimalPlaces,
        change24h: +(Math.random() * 3 - 1.2).toFixed(2),
        isRealFeed: config.isRealFeed,
      };

      const bull = Math.floor(52 + Math.random() * 25);
      const sentiment: Sentiment = {
        assetId: config.id,
        bullPercent: bull,
        bearPercent: 100 - bull,
      };

      this.assets.set(config.id, {
        asset,
        candles: baseCandles,
        currentCandle: baseCurrent,
        timeframeCandles,
        timeframeCurrentCandle,
        volatility: config.volatility,
        sentiment,
      });
    }
  }

  private applyTick(state: AssetState, price: number, nowSeconds: number, volumeTick: number = 0) {
    state.asset.currentPrice = price;

    for (const tf of SUPPORTED_TIMEFRAMES) {
      const currentIntervalTime = nowSeconds - (nowSeconds % tf);
      const curr = state.timeframeCurrentCandle.get(tf);
      const history = state.timeframeCandles.get(tf);
      if (!curr || !history) continue;

      if (currentIntervalTime > curr.time) {
        history.push({ ...curr });
        if (history.length > 300) history.shift();

        const openPrice = curr.close;
        state.timeframeCurrentCandle.set(tf, {
          time: currentIntervalTime,
          open: openPrice,
          high: Math.max(openPrice, price),
          low: Math.min(openPrice, price),
          close: price,
          volume: volumeTick,
        });
      } else {
        curr.close = price;
        if (price > curr.high) curr.high = price;
        if (price < curr.low) curr.low = price;
        curr.volume = Number(((curr.volume || 0) + volumeTick).toFixed(2));
      }
    }

    // Keep primary 5s references in sync
    const base5s = state.timeframeCurrentCandle.get(5);
    if (base5s) {
      state.currentCandle = base5s;
      state.candles = state.timeframeCandles.get(5) || [];
    }
  }

  private rebaseSubMinuteCandles(state: AssetState, exactPrice: number) {
    if (state.hasRebasedSubMinute || exactPrice <= 0) return;
    state.hasRebasedSubMinute = true;
    const dec = state.asset.decimalPlaces;

    for (const tf of [5, 15, 30]) {
      const history = state.timeframeCandles.get(tf);
      const curr = state.timeframeCurrentCandle.get(tf);
      const refClose = curr?.close || history?.[history.length - 1]?.close;
      if (!refClose || refClose <= 0) continue;

      const ratio = exactPrice / refClose;
      if (history) {
        for (const c of history) {
          c.open = Number((c.open * ratio).toFixed(dec));
          c.high = Number((c.high * ratio).toFixed(dec));
          c.low = Number((c.low * ratio).toFixed(dec));
          c.close = Number((c.close * ratio).toFixed(dec));
        }
      }
      if (curr) {
        curr.open = Number((curr.open * ratio).toFixed(dec));
        curr.high = Number((curr.high * ratio).toFixed(dec));
        curr.low = Number((curr.low * ratio).toFixed(dec));
        curr.close = exactPrice;
      }
    }

    const base5s = state.timeframeCurrentCandle.get(5);
    if (base5s) {
      state.currentCandle = base5s;
      state.candles = state.timeframeCandles.get(5) || [];
    }
  }

  private setupBinanceIntegration() {
    this.binanceFeed.on('price', (data: { assetId: string; price: number; open: number; high: number; low: number; volume?: number; time: number }) => {
      const state = this.assets.get(data.assetId);
      if (!state) return;

      const dec = state.asset.decimalPlaces;
      const formattedPrice = Number(data.price.toFixed(dec));
      state.asset.isRealFeed = true;
      state.lastRealTickAt = Date.now();
      state.lastRealPrice = formattedPrice;
      state.feedSource = 'BINANCE_WS';
      this.rebaseSubMinuteCandles(state, formattedPrice);

      const nowSeconds = Math.floor(Date.now() / 1000);
      this.applyTick(state, formattedPrice, nowSeconds, data.volume || 0);

      this.emit('tick', {
        assetId: state.asset.id,
        price: formattedPrice,
        time: nowSeconds,
      });
      this.emit('candle_update', { assetId: state.asset.id, candle: { ...state.currentCandle } });
    });
  }

  private setupLiveMarketIntegration() {
    this.liveMarketFeed.on('price', (data: { assetId: string; price: number; volume?: number; time: number; marketTime?: number }) => {
      const state = this.assets.get(data.assetId);
      if (!state) return;

      const dec = state.asset.decimalPlaces;
      const formattedPrice = Number(data.price.toFixed(dec));
      const nowSec = Math.floor(Date.now() / 1000);
      const isClosed = data.marketTime ? nowSec - data.marketTime > 600 : false;
      state.isMarketClosed = isClosed;
      state.asset.isRealFeed = true;
      state.lastRealTickAt = Date.now();
      state.lastRealPrice = formattedPrice;
      state.feedSource = 'YAHOO_QUOTE';

      if (isClosed) {
        // On weekends/holidays when the exchange is closed, seed Friday's close once
        // and let OTC tick volatility drive live candlesticks around that anchor.
        if (!state.hasSeededClosedMarket) {
          state.hasSeededClosedMarket = true;
          this.rebaseSubMinuteCandles(state, formattedPrice);
          this.applyTick(state, formattedPrice, nowSec, data.volume || 0);
        }
        return;
      }

      state.hasSeededClosedMarket = false;
      this.rebaseSubMinuteCandles(state, formattedPrice);
      this.applyTick(state, formattedPrice, nowSec, data.volume || 0);

      this.emit('tick', {
        assetId: state.asset.id,
        price: formattedPrice,
        time: nowSec,
      });
      this.emit('candle_update', { assetId: state.asset.id, candle: { ...state.currentCandle } });
    });

    this.liveMarketFeed.on('crypto_fallback_price', (data: { assetId: string; price: number; time: number }) => {
      const state = this.assets.get(data.assetId);
      if (!state) return;
      // Only apply REST fallback when Binance WebSocket has not delivered a tick in the last 3s
      if (this.binanceFeed.getConnected() && state.lastRealTickAt && Date.now() - state.lastRealTickAt < 3000) {
        return;
      }

      const dec = state.asset.decimalPlaces;
      const formattedPrice = Number(data.price.toFixed(dec));
      state.asset.isRealFeed = true;
      state.lastRealTickAt = Date.now();
      state.lastRealPrice = formattedPrice;
      state.feedSource = 'BINANCE_REST';
      this.rebaseSubMinuteCandles(state, formattedPrice);

      const nowSeconds = Math.floor(Date.now() / 1000);
      this.applyTick(state, formattedPrice, nowSeconds);

      this.emit('tick', {
        assetId: state.asset.id,
        price: formattedPrice,
        time: nowSeconds,
      });
      this.emit('candle_update', { assetId: state.asset.id, candle: { ...state.currentCandle } });
    });
  }

  private async hydrateHistoricalMarketData() {
    // Allow initial live quote polling to settle first so Yahoo isn't rate-limited on boot
    await new Promise((r) => setTimeout(r, 1200));
    const tfToFetch = [60, 300, 900, 3600, 14400, 86400];
    const entries = Array.from(this.assets.entries());
    const batchSize = 4;

    for (let i = 0; i < entries.length; i += batchSize) {
      const batch = entries.slice(i, i + batchSize);
      await Promise.allSettled(
        batch.map(async ([assetId, state]) => {
          const isCrypto = state.asset.category === 'crypto';
          const hasYahoo = Boolean(YAHOO_SYMBOL_MAP[assetId]);
          if (!isCrypto && !hasYahoo) return;

          await Promise.allSettled(
            tfToFetch.map(async (tf) => {
              try {
                if (isCrypto) {
                  const candles = await fetchBinanceHistoricalCandles(assetId, tf, 120);
                  if (candles && candles.length > 1) {
                    const last = candles[candles.length - 1];
                    state.timeframeCandles.set(tf, candles.slice(0, -1));
                    state.timeframeCurrentCandle.set(tf, last);
                    const anchor = Number(last.close.toFixed(state.asset.decimalPlaces));
                    if (!state.lastRealTickAt) {
                      state.asset.currentPrice = anchor;
                      state.lastRealPrice = anchor;
                      this.rebaseSubMinuteCandles(state, anchor);
                    }
                    state.asset.isRealFeed = true;
                  }
                } else if (hasYahoo) {
                  const res = await fetchYahooHistoricalCandles(assetId, tf);
                  if (res && res.candles.length > 1) {
                    const last = res.candles[res.candles.length - 1];
                    state.timeframeCandles.set(tf, res.candles.slice(0, -1));
                    state.timeframeCurrentCandle.set(tf, last);
                    const anchor = res.livePrice
                      ? Number(res.livePrice.toFixed(state.asset.decimalPlaces))
                      : Number(last.close.toFixed(state.asset.decimalPlaces));
                    if (!state.lastRealTickAt) {
                      state.asset.currentPrice = anchor;
                      state.lastRealPrice = anchor;
                      this.rebaseSubMinuteCandles(state, anchor);
                    }
                    if (res.change24h !== undefined) {
                      state.asset.change24h = res.change24h;
                    }
                    state.asset.isRealFeed = true;
                  }
                }
              } catch {
                // keep deterministic fallback if remote API is unreachable
              }
            })
          );
        })
      );
    }
    console.log('✅ MarketEngine hydrated real historical OHLC & volume candles (1m–1D).');
  }

  private fourHourTimer?: NodeJS.Timeout;
  private current4HourEpoch = -1;

  public update4HourPayouts(force = false) {
    if (this.fixed99ReturnMode) {
      // 99% Fixed Return mode: All assets stay locked at 99%!
      for (const state of this.assets.values()) {
        state.asset.payout = 99;
      }
      return;
    }

    const epoch4Hour = Math.floor(Date.now() / (4 * 3600 * 1000));
    if (!force && epoch4Hour === this.current4HourEpoch) return;

    this.current4HourEpoch = epoch4Hour;
    for (const state of this.assets.values()) {
      const custom = this.customPayouts.get(state.asset.id);
      if (typeof custom === 'number') {
        state.asset.payout = custom;
        continue;
      }
      // Deterministic 4-hour fluctuation strictly between 50% and 70%
      const seed = getAssetSeed(state.asset.id + '_4h_payout', epoch4Hour);
      const rng = createSeededRandom(seed);
      const newPayout = Math.floor(rng() * 21) + 50; // 50 to 70
      state.asset.payout = newPayout;
    }
    this.emit('payouts_epoch_updated', this.getAssets());
  }

  public start() {
    this.binanceFeed.start();
    this.liveMarketFeed.start();
    this.hydrateHistoricalMarketData().catch(() => {});
    this.update4HourPayouts(true);

    if (!this.intervalTimer) {
      this.intervalTimer = setInterval(() => {
        this.generateTicks();
      }, 500);
    }

    if (!this.sentimentTimer) {
      this.sentimentTimer = setInterval(() => {
        this.updateSentiments();
      }, 2500);
    }

    if (!this.fourHourTimer) {
      this.fourHourTimer = setInterval(() => {
        this.update4HourPayouts();
      }, 60 * 1000);
    }
  }

  private updateSentiments() {
    for (const state of this.assets.values()) {
      const shift = Math.floor(Math.random() * 5) - 2;
      let newBull = Math.max(35, Math.min(85, state.sentiment.bullPercent + shift));
      state.sentiment.bullPercent = newBull;
      state.sentiment.bearPercent = 100 - newBull;
      this.emit('sentiment_update', state.sentiment);
    }
  }

  public stop() {
    this.liveMarketFeed.stop();
    if (this.intervalTimer) {
      clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
    if (this.sentimentTimer) {
      clearInterval(this.sentimentTimer);
      this.sentimentTimer = null;
    }
  }

  private generateTicks() {
    const nowSeconds = Math.floor(Date.now() / 1000);

    for (const state of this.assets.values()) {
      const { asset, volatility } = state;
      const dec = asset.decimalPlaces;
      const hasFreshBinance = asset.category === 'crypto' && this.binanceFeed.getConnected() && state.lastRealTickAt && Date.now() - state.lastRealTickAt < 3000;
      if (hasFreshBinance) {
        continue;
      }

      const anchor = state.lastRealPrice;
      let newPrice: number;
      if (state.isMarketClosed && anchor !== undefined) {
        // Weekend / holiday OTC mode: smooth realistic volatility anchored near last exchange close
        const pull = (anchor - asset.currentPrice) * 0.08;
        const delta = (Math.random() - 0.495) * volatility * 0.9;
        const raw = asset.currentPrice + pull + delta;
        const minBound = anchor * 0.994;
        const maxBound = anchor * 1.006;
        newPrice = Number(Math.max(0.0001, Math.min(maxBound, Math.max(minBound, raw))).toFixed(dec));
      } else if (anchor !== undefined && state.asset.isRealFeed) {
        // Live market hours: keep platform price locked 1:1 with the live market feed
        newPrice = anchor;
      } else {
        const delta = (Math.random() - 0.498) * volatility * 0.7;
        newPrice = Number(Math.max(0.0001, asset.currentPrice + delta).toFixed(dec));
      }

      this.applyTick(state, newPrice, nowSeconds);

      const tick: Tick = {
        assetId: asset.id,
        price: newPrice,
        time: nowSeconds,
      };

      this.emit('tick', tick);
      this.emit('candle_update', { assetId: asset.id, candle: { ...state.currentCandle } });
    }
  }

  public getAssets(): Asset[] {
    return Array.from(this.assets.values()).map(s => ({ ...s.asset }));
  }

  public getAssetFeedSource(assetId: string): string {
    return this.assets.get(assetId)?.feedSource || 'SIMULATED';
  }

  public getFeedHealth() {
    const now = Date.now();
    let realFeedAssets = 0;
    let staleAssets = 0;
    const sources: Record<string, number> = {};

    for (const state of this.assets.values()) {
      const src = state.feedSource || 'SIMULATED';
      sources[src] = (sources[src] || 0) + 1;
      if (state.asset.isRealFeed && state.lastRealTickAt) {
        realFeedAssets++;
        if (now - state.lastRealTickAt > 15000) staleAssets++;
      } else {
        staleAssets++;
      }
    }

    return {
      totalAssets: this.assets.size,
      realFeedAssets,
      staleAssets,
      binanceWsConnected: this.binanceFeed.getConnected(),
      sources,
    };
  }

  public getAsset(id: string): Asset | undefined {
    return this.assets.get(id)?.asset;
  }

  public getCandles(assetId: string, timeframeSeconds: number = 5): Candle[] {
    const state = this.assets.get(assetId);
    if (!state) return [];

    let tf = timeframeSeconds;
    if (!state.timeframeCandles.has(tf)) {
      tf = SUPPORTED_TIMEFRAMES.reduce((prev, curr) =>
        Math.abs(curr - timeframeSeconds) < Math.abs(prev - timeframeSeconds) ? curr : prev
      );
    }

    const history = state.timeframeCandles.get(tf) || [];
    const curr = state.timeframeCurrentCandle.get(tf);

    return curr ? [...history, { ...curr }] : [...history];
  }

  public getCurrentCandle(assetId: string, timeframeSeconds: number = 5): Candle | undefined {
    const state = this.assets.get(assetId);
    if (!state) return undefined;

    let tf = timeframeSeconds;
    if (!state.timeframeCurrentCandle.has(tf)) {
      tf = SUPPORTED_TIMEFRAMES.reduce((prev, curr) =>
        Math.abs(curr - timeframeSeconds) < Math.abs(prev - timeframeSeconds) ? curr : prev
      );
    }

    const curr = state.timeframeCurrentCandle.get(tf);
    return curr ? { ...curr } : undefined;
  }

  public getSentiment(assetId: string): Sentiment | undefined {
    return this.assets.get(assetId)?.sentiment;
  }

  public setAssetPayout(assetId: string, payout: number): boolean {
    const state = this.assets.get(assetId);
    if (!state) return false;
    const cleanPayout = Math.max(10, Math.min(99, Math.round(payout)));
    state.asset.payout = cleanPayout;
    this.customPayouts.set(assetId, cleanPayout);
    this.saveLocalPayouts();
    SupabaseDb.savePayoutSettings({
      fixed99: this.fixed99ReturnMode,
      customPayouts: Object.fromEntries(this.customPayouts.entries()),
    }).catch(() => {});
    this.emit('payout_updated', { assetId, payout: state.asset.payout });
    return true;
  }

  public setAllAssetsPayout(payout: number): void {
    const cleanPayout = Math.max(10, Math.min(99, Math.round(payout)));
    this.fixed99ReturnMode = (cleanPayout === 99);
    for (const state of this.assets.values()) {
      state.asset.payout = cleanPayout;
      this.customPayouts.set(state.asset.id, cleanPayout);
    }
    this.saveLocalPayouts();
    SupabaseDb.savePayoutSettings({
      fixed99: this.fixed99ReturnMode,
      customPayouts: Object.fromEntries(this.customPayouts.entries()),
    }).catch(() => {});
    this.emit('payouts_epoch_updated', this.getAssets());
  }

  public isFixed99Return(): boolean {
    return this.fixed99ReturnMode;
  }

  public setFixed99Return(enabled: boolean): void {
    this.fixed99ReturnMode = enabled;
    if (enabled) {
      for (const state of this.assets.values()) {
        state.asset.payout = 99;
      }
    } else {
      this.applyActivePayouts();
    }
    this.saveLocalPayouts();
    SupabaseDb.savePayoutSettings({
      fixed99: this.fixed99ReturnMode,
      customPayouts: Object.fromEntries(this.customPayouts.entries()),
    }).catch(() => {});
    this.emit('payouts_epoch_updated', this.getAssets());
  }

  public setExactAssetPrice(assetId: string, exactPrice: number): number {
    const state = this.assets.get(assetId);
    if (!state) return exactPrice;

    const dec = state.asset.decimalPlaces;
    const formattedPrice = Number(exactPrice.toFixed(dec));
    const nowSeconds = Math.floor(Date.now() / 1000);

    this.applyTick(state, formattedPrice, nowSeconds);

    const tick: Tick = {
      assetId: state.asset.id,
      price: formattedPrice,
      time: nowSeconds,
    };

    this.emit('tick', tick);
    this.emit('candle_update', { assetId: state.asset.id, candle: { ...state.currentCandle } });
    return formattedPrice;
  }
}
