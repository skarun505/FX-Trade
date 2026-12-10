import express from 'express';
import http from 'http';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { WebSocketServer } from 'ws';
import { MarketEngine } from './market/MarketEngine.js';
import { SettlementEngine } from './engine/SettlementEngine.js';
import { AdminManager } from './admin/AdminManager.js';
import { SupportManager } from './services/SupportManager.js';
import { securityFirewall } from './security/SecurityFirewall.js';
import { SupabaseDb } from './db/supabase.js';
import { attachWebSocketHub } from './ws/wsHub.js';
import { registerPublicRoutes } from './routes/publicRoutes.js';
import { registerAuthRoutes } from './routes/authRoutes.js';
import { registerPaymentRoutes } from './routes/paymentRoutes.js';
import { registerStaffRoutes } from './routes/staffRoutes.js';
import { registerSupportRoutes } from './routes/supportRoutes.js';

const app = express();

// Trust reverse proxy headers (Render, Cloudflare, AWS) so rate limiting and client IP detection work accurately
app.set('trust proxy', 1);

// ================= LAYER 1: WAF & STRICT HTTP SECURITY HEADERS =================
app.use(securityFirewall.getHelmetMiddleware());

// Cross-Origin Resource Sharing (CORS) Configuration
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '256kb' }));
app.use(express.urlencoded({ limit: '256kb', extended: true }));

// Global Layer 7 DDoS & Scraping Rate Limiter (300 requests/minute per IP)
app.use('/api', securityFirewall.getGlobalApiLimiter());

// Initialize Supabase connection & daily keep-alive heartbeat
SupabaseDb.init();
SupabaseDb.startKeepAliveSchedule();

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const marketEngine = new MarketEngine();
const adminManager = new AdminManager();
const supportManager = new SupportManager();
const settlementEngine = new SettlementEngine(marketEngine, adminManager);

marketEngine.start();

// Register modular HTTP route groups
registerPublicRoutes(app, { marketEngine, settlementEngine, adminManager });
registerAuthRoutes(app, { adminManager });
registerPaymentRoutes(app, { adminManager });
registerStaffRoutes(app, { marketEngine, settlementEngine, adminManager });
registerSupportRoutes(app, { adminManager, supportManager });

// Attach Market, Settlement, and WebSocket event hub
attachWebSocketHub(wss, { marketEngine, settlementEngine, adminManager });

// ================= STATIC FRONTEND SERVING (For Render Single Service) =================
const frontendDistCandidates = [
  path.resolve(process.cwd(), '../frontend/dist'),
  path.resolve(process.cwd(), 'frontend/dist'),
  path.resolve(__dirname, '../../frontend/dist'),
  path.resolve(__dirname, '../frontend/dist'),
];

const foundDist = frontendDistCandidates.find((p) => fs.existsSync(p));

if (foundDist) {
  console.log(`📦 Serving compiled frontend from: ${foundDist}`);
  app.use(express.static(foundDist));

  app.get('*', (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.path.startsWith('/api')) {
      return next();
    }
    res.sendFile(path.join(foundDist, 'index.html'));
  });
}

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`Binary Trading Realtime Engine running on http://localhost:${PORT} and ws://localhost:${PORT}`);
});
