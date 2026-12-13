import { EventEmitter } from 'events';
import { Candle } from '../types.js';

export const YAHOO_SYMBOL_MAP: Record<string, string> = {
  EURUSD_OTC: 'EURUSD=X',
  GBPUSD_OTC: 'GBPUSD=X',
  USDJPY_OTC: 'USDJPY=X',
  AUDUSD_OTC: 'AUDUSD=X',
  USDCAD_OTC: 'USDCAD=X',
  USDCHF_OTC: 'USDCHF=X',
  EURJPY_OTC: 'EURJPY=X',
  GBPJPY_OTC: 'GBPJPY=X',
  NZDUSD_OTC: 'NZDUSD=X',
  GOLD_OTC: 'GC=F',
  SILVER_OTC: 'SI=F',
  BRENT_OTC: 'BZ=F',
  US30_OTC: '^DJI',
  SPX500_OTC: '^GSPC',
  NAS100_OTC: '^IXIC',
};

const BINANCE_INTERVAL_MAP: Record<number, string> = {
  60: '1m',
  300: '5m',
  900: '15m',
  3600: '1h',
  14400: '4h',
  86400: '1d',
};

const YAHOO_INTERVAL_MAP: Record<number, { interval: string; range: string }> = {
  60: { interval: '1m', range: '1d' },
  300: { interval: '5m', range: '5d' },
  900: { interval: '15m', range: '5d' },
  3600: { interval: '1h', range: '1mo' },
  14400: { interval: '1h', range: '3mo' },
  86400: { interval: '1d', range: '6mo' },
};

export async function fetchBinanceHistoricalCandles(
  symbol: string,
  tfSeconds: number,
  limit: number = 120
): Promise<Candle[] | null> {
  const interval = BINANCE_INTERVAL_MAP[tfSeconds];
  if (!interval) return null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(
      `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${interval}&limit=${limit}`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const rows: any[] = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) return null;

    return rows.map((r) => ({
      time: Math.floor(Number(r[0]) / 1000),
      open: parseFloat(r[1]),
      high: parseFloat(r[2]),
      low: parseFloat(r[3]),
      close: parseFloat(r[4]),
      volume: parseFloat(r[5]) || 0,
    }));
  } catch {
    return null;
  }
}

export async function fetchYahooHistoricalCandles(
  assetId: string,
  tfSeconds: number
): Promise<{ candles: Candle[]; livePrice?: number; volume24h?: number; change24h?: number } | null> {
  const ySymbol = YAHOO_SYMBOL_MAP[assetId];
  const cfg = YAHOO_INTERVAL_MAP[tfSeconds];
  if (!ySymbol || !cfg) return null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ySymbol)}?interval=${cfg.interval}&range=${cfg.range}`,
      {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: controller.signal,
      }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const json: any = await res.json();
    const result = json?.chart?.result?.[0];
    if (!result) return null;

    const timestamps: number[] = result.timestamp || [];
    const quote = result.indicators?.quote?.[0];
    if (!quote || timestamps.length === 0) return null;

    const candles: Candle[] = [];
    for (let i = 0; i < timestamps.length; i++) {
      const o = quote.open?.[i];
      const h = quote.high?.[i];
      const l = quote.low?.[i];
      const c = quote.close?.[i];
      const v = quote.volume?.[i] ?? 0;
      if (o == null || h == null || l == null || c == null) continue;

      const close = Number(c);
      let open = Number(o);
      let high = Number(h);
      let low = Number(l);

      // Yahoo Finance 1m/5m FX bars often return O===H===L===C (flat dashes).
      // Chain open from previous candle's close while preserving exact market close.
      const isFlatYahooBar = open === close && high === close && low === close;
      if (isFlatYahooBar && candles.length > 0) {
        const prevClose = candles[candles.length - 1].close;
        open = prevClose;
        const bodySpread = Math.abs(close - open);
        const microWick = Math.max(bodySpread * 0.35, close * 0.00008);
        high = Math.max(open, close) + microWick * 0.5;
        low = Math.min(open, close) - microWick * 0.5;
      } else {
        high = Math.max(open, close, high);
        low = Math.min(open, close, low);
      }

      candles.push({
        time: timestamps[i],
        open,
        high,
        low,
        close,
        volume: Number(v) || 0,
      });
    }

    const meta = result.meta || {};
    const livePrice = typeof meta.regularMarketPrice === 'number' ? meta.regularMarketPrice : undefined;
    const prevClose = typeof meta.chartPreviousClose === 'number' ? meta.chartPreviousClose : undefined;
    const change24h =
      livePrice && prevClose && prevClose > 0
        ? Number((((livePrice - prevClose) / prevClose) * 100).toFixed(2))
        : undefined;

    return {
      candles: candles.slice(-150),
      livePrice,
      volume24h: typeof meta.regularMarketVolume === 'number' ? meta.regularMarketVolume : undefined,
      change24h,
    };
  } catch {
    return null;
  }
}

export class LiveMarketFeed extends EventEmitter {
  private pollTimer: NodeJS.Timeout | null = null;
  private isRunning = false;
  private cryptoSymbols = [
    'BTCUSDT',
    'ETHUSDT',
    'SOLUSDT',
    'BNBUSDT',
    'DOGEUSDT',
    'XRPUSDT',
    'ADAUSDT',
    'AVAXUSDT',
  ];

  public start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.pollAllQuotes();
    this.pollTimer = setInterval(() => {
      this.pollAllQuotes();
    }, 2000);
    this.pollTimer.unref();
  }

  public stop() {
    this.isRunning = false;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private async pollBinanceRestQuotes() {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      const res = await fetch(
        `https://api.binance.com/api/v3/ticker/price?symbols=${encodeURIComponent(JSON.stringify(this.cryptoSymbols))}`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (!res.ok) return;
      const rows: any[] = await res.json();
      if (!Array.isArray(rows)) return;
      const now = Math.floor(Date.now() / 1000);
      for (const row of rows) {
        const price = parseFloat(row.price);
        if (row.symbol && Number.isFinite(price) && price > 0) {
          this.emit('crypto_fallback_price', {
            assetId: row.symbol,
            price,
            time: now,
          });
        }
      }
    } catch {
      // ignore transient network errors
    }
  }

  private async pollAllQuotes() {
    const entries = Object.entries(YAHOO_SYMBOL_MAP);
    await Promise.allSettled([
      this.pollBinanceRestQuotes(),
      ...entries.map(async ([assetId, ySymbol]) => {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 5000);
          const res = await fetch(
            `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ySymbol)}?interval=1m&range=1d`,
            {
              headers: { 'User-Agent': 'Mozilla/5.0' },
              signal: controller.signal,
            }
          );
          clearTimeout(timer);
          if (!res.ok) return;
          const json: any = await res.json();
          const meta = json?.chart?.result?.[0]?.meta;
          const quote = json?.chart?.result?.[0]?.indicators?.quote?.[0];
          const price = meta?.regularMarketPrice;
          if (typeof price === 'number' && price > 0) {
            const vols: any[] = quote?.volume || [];
            const lastVol = vols.length > 0 ? Number(vols[vols.length - 1]) || 0 : 0;
            this.emit('price', {
              assetId,
              price,
              volume: lastVol,
              time: Math.floor(Date.now() / 1000),
              marketTime: typeof meta?.regularMarketTime === 'number' ? meta.regularMarketTime : undefined,
            });
          }
        } catch {
          // ignore transient network errors
        }
      }),
    ]);
  }
}
