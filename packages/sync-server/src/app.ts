import fs, { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { APIError } from '@anthropic-ai/sdk';
import cors from 'cors';
import createDebug from 'debug';
import express from 'express';
import rateLimit from 'express-rate-limit';

import * as accountApp from './app-account';
import * as syncApp from './app-sync';
import { createDriveBackup, describeError } from './backup/drive-backup';
import { createDriveRestore, RestoreError } from './backup/drive-restore';
import { config } from './load-config';
import {
  createPayeeIdentifier,
  IdentifyPayeeError,
} from './payees/identify-payee';
import { validateSession } from './util/validate-user';

const debugSensitive = createDebug('actual-sensitive:server');

const app = express();

process.on('unhandledRejection', reason => {
  console.log('Unhandled rejection');
  debugSensitive('Unhandled rejection: %O', reason);
});

app.disable('x-powered-by');
app.use(cors());
app.set('trust proxy', config.get('trustedProxies'));
if (process.env.NODE_ENV !== 'development') {
  app.use(
    rateLimit({
      windowMs: 60 * 1000,
      max: 500,
      legacyHeaders: false,
      standardHeaders: true,
    }),
  );
}

app.use(express.json({ limit: `${config.get('upload.fileSizeLimitMB')}mb` }));

app.use(
  express.raw({
    type: 'application/actual-sync',
    limit: `${config.get('upload.fileSizeSyncLimitMB')}mb`,
  }),
);

app.use(
  express.raw({
    type: 'application/encrypted-file',
    limit: `${config.get('upload.syncEncryptedFileSizeLimitMB')}mb`,
  }),
);

app.use('/sync', syncApp.handlers);
app.use('/account', accountApp.handlers);

app.get('/mode', (req, res) => {
  res.send(config.get('mode'));
});

app.get('/info', (_req, res) => {
  function findPackageJson(startDir: string) {
    // find the nearest package.json file while traversing up the directory tree
    let currentPath = startDir;
    let directoriesSearched = 0;
    const pathRoot = resolve(currentPath, '/');
    try {
      while (currentPath !== pathRoot && directoriesSearched < 5) {
        const packageJsonPath = resolve(currentPath, 'package.json');
        if (fs.existsSync(packageJsonPath)) {
          const packageJson = JSON.parse(
            readFileSync(packageJsonPath, 'utf-8'),
          );

          if (packageJson.name === '@actual-app/sync-server') {
            return packageJson;
          }
        }

        currentPath = resolve(join(currentPath, '..')); // Move up one directory
        directoriesSearched++;
      }
    } catch (error) {
      console.error('Error while searching for package.json:', error);
    }

    return null;
  }

  const dirname = resolve(fileURLToPath(import.meta.url), '../');
  const packageJson = findPackageJson(dirname);

  res.status(200).json({
    build: {
      name: packageJson?.name,
      description: packageJson?.description,
      version: packageJson?.version,
    },
  });
});

const driveBackup = createDriveBackup({ dataDir: config.get('dataDir') });

app.get('/backup/status', async (req, res) => {
  const session = validateSession(req, res);
  if (!session) {
    return;
  }
  // Give a catch-up check (after a suspend, say) a moment to finish, so the
  // status reflects it rather than the backlog it is clearing.
  const inFlight = driveBackup.checkIfOverdue();
  if (inFlight) {
    await Promise.race([
      inFlight,
      new Promise(resolve => setTimeout(resolve, 5000)),
    ]);
  }
  res.send({ status: 'ok', data: driveBackup.getStatus() });
});

const driveRestore = createDriveRestore();

// Runs a restore step for a signed-in user, reporting failures in a form the
// client's post/get helpers surface as the error message.
async function restoreStep(
  req: express.Request,
  res: express.Response,
  step: () => Promise<unknown>,
) {
  const session = validateSession(req, res);
  if (!session) {
    return;
  }
  try {
    res.send({ status: 'ok', data: await step() });
  } catch (error) {
    console.log(`[drive-restore] failed: ${describeError(error)}`);
    // Not 500: the client's post helper drops the reason for a 500, and
    // most failures here are Drive or the backup itself, not this server.
    res.status(error instanceof RestoreError ? 400 : 502).send({
      status: 'error',
      reason: describeError(error),
    });
  }
}

app.post('/backup/list', (req, res) =>
  restoreStep(req, res, () => driveRestore.listBackups()),
);

app.post('/backup/budgets', (req, res) =>
  restoreStep(req, res, () =>
    driveRestore.listBudgets(String(req.body?.backup)),
  ),
);

app.post('/backup/restore', (req, res) =>
  restoreStep(req, res, () =>
    driveRestore.restoreBudget(
      String(req.body?.backup),
      String(req.body?.fileId),
    ),
  ),
);

const payeeIdentifier = createPayeeIdentifier();

app.post('/payees/identify', async (req, res) => {
  const session = validateSession(req, res);
  if (!session) {
    return;
  }
  try {
    const candidates = await payeeIdentifier.identify(
      String(req.body?.importedPayee ?? ''),
    );
    res.send({ status: 'ok', data: candidates });
  } catch (error) {
    if (error instanceof IdentifyPayeeError) {
      res.status(400).send({ status: 'error', reason: error.message });
      return;
    }
    console.log('[identify-payee] failed:', error);
    // Not 500: the client's post helper drops the reason for a 500.
    res.status(502).send({
      status: 'error',
      reason:
        error instanceof APIError && error.status
          ? `Claude returned an error (${error.status}): ${error.message}`
          : 'Could not reach Claude to identify the payee.',
    });
  }
});

app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'UP' });
});

app.get('/metrics', (_req, res) => {
  res.status(200).json({
    mem: process.memoryUsage(),
    uptime: process.uptime(),
  });
});

// The web frontend.
// Dev mode proxies to Vite, which injects inline preamble scripts and uses
// a websocket for HMR. Loosen script-src and connect-src accordingly.
// Production only needs `'wasm-unsafe-eval'`, for compiling the SQLite WASM.
const isDev = process.env.NODE_ENV === 'development';
const scriptSrc = isDev
  ? "'self' 'unsafe-inline' 'unsafe-eval' blob:"
  : "'self' 'wasm-unsafe-eval' blob:";
const connectSrc = isDev ? "'self' ws: wss: http: https:" : 'http: https:';
const csp = [
  "default-src 'self' blob:",
  "img-src 'self' blob: data:",
  `script-src ${scriptSrc}`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  `connect-src ${connectSrc}`,
].join('; ');

app.use((req, res, next) => {
  res.set('Content-Security-Policy', csp);
  next();
});
if (isDev) {
  console.log(
    'Running in development mode - Proxying frontend routes to React Dev Server',
  );

  // Imported within Dev block to allow dev dependency in package.json (reduces package size in production)
  const httpProxyMiddleware = await import('http-proxy-middleware');

  app.use(
    httpProxyMiddleware.createProxyMiddleware({
      target: 'http://localhost:3001',
      changeOrigin: true,
      ws: true,
    }),
  );
} else {
  console.log('Running in production mode - Serving static React app');

  app.use(express.static(config.get('webRoot'), { index: false }));
  app.get('/{*splat}', (req, res) =>
    res.sendFile('index.html', { root: config.get('webRoot') }),
  );
}

function parseHTTPSConfig(value: string) {
  if (value.startsWith('-----BEGIN')) {
    return value;
  }
  return fs.readFileSync(value);
}

function sendServerStartedMessage() {
  console.log(
    'Listening on ' + config.get('hostname') + ':' + config.get('port') + '...',
  );
}

export async function run() {
  driveBackup.start();
  const portVal = config.get('port');
  const port = typeof portVal === 'string' ? parseInt(portVal) : portVal;
  const hostname = config.get('hostname');
  if (config.get('https.key') && config.get('https.cert')) {
    const https = await import('node:https');
    const httpsOptions = {
      ...config.get('https'),
      key: parseHTTPSConfig(config.get('https.key')),
      cert: parseHTTPSConfig(config.get('https.cert')),
    };
    https.createServer(httpsOptions, app).listen(port, hostname, () => {
      sendServerStartedMessage();
    });
  } else {
    app.listen(port, hostname, () => {
      sendServerStartedMessage();
    });
  }
}
