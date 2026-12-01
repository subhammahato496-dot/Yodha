import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  getGatewayStatus,
  runMistakeDiagnosis,
  runMultimodalExtract,
  runProgressiveHints,
  runQuestionClassify,
  runQuestionXRay,
  runSolutionAnalysis,
  runVariationGeneration,
} from './server/ai-gateway.ts';
import {
  deleteProviderConfig,
  discoverAllEnabledProviderModels,
  discoverProviderModels,
  getCachedModelCatalogue,
  listPublicProviders,
  runExternalProviderChat,
  testProviderConnection,
  testSingleModelAvailability,
  upsertProviderConfig,
  type ProviderChatMessageInput,
} from './server/provider-hub.ts';
import { ProviderApiError } from './server/model-discovery.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '14mb' }));

  // Basic in-memory rate limiter for AI endpoints (60 req/min per IP)
  const requestCounts = new Map<string, { count: number; resetAt: number }>();
  app.use('/api/ai', (req, res, next) => {
    const key = req.ip || 'local';
    const now = Date.now();
    const bucket = requestCounts.get(key);
    if (!bucket || now > bucket.resetAt) {
      requestCounts.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    if (bucket.count >= 60) {
      res.status(429).json({ error: 'Rate limit exceeded for AI gateway. Please wait a minute.' });
      return;
    }
    bucket.count += 1;
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'q-forge' });
  });

  app.get('/api/ai/status', (_req, res) => {
    res.json(getGatewayStatus());
  });

  const handleAIError = (res: express.Response, err: unknown) => {
    const message = err instanceof Error ? err.message : 'AI Gateway request failed.';
    const status = message.includes('required') || message.includes('Unsupported') || message.includes('exceeds')
      ? 400
      : message.includes('GEMINI_API_KEY')
        ? 503
        : 502;
    res.status(status).json({ error: message });
  };

  app.post('/api/ai/xray', async (req, res) => {
    try {
      const result = await runQuestionXRay(req.body ?? {});
      res.json(result);
    } catch (err) {
      handleAIError(res, err);
    }
  });

  app.post('/api/ai/hints', async (req, res) => {
    try {
      const result = await runProgressiveHints(req.body ?? {});
      res.json(result);
    } catch (err) {
      handleAIError(res, err);
    }
  });

  app.post('/api/ai/solution', async (req, res) => {
    try {
      const result = await runSolutionAnalysis(req.body ?? {});
      res.json(result);
    } catch (err) {
      handleAIError(res, err);
    }
  });

  app.post('/api/ai/mistake-analysis', async (req, res) => {
    try {
      const result = await runMistakeDiagnosis(req.body ?? {});
      res.json(result);
    } catch (err) {
      handleAIError(res, err);
    }
  });

  app.post('/api/ai/variation', async (req, res) => {
    try {
      const result = await runVariationGeneration(req.body ?? {});
      res.json(result);
    } catch (err) {
      handleAIError(res, err);
    }
  });

  app.post('/api/ai/extract', async (req, res) => {
    try {
      const result = await runMultimodalExtract(req.body ?? {});
      res.json(result);
    } catch (err) {
      handleAIError(res, err);
    }
  });

  app.post('/api/ai/classify', async (req, res) => {
    try {
      const result = await runQuestionClassify(req.body ?? {});
      res.json(result);
    } catch (err) {
      handleAIError(res, err);
    }
  });

  // ================================================================
  // EXTERNAL AI PROVIDER CENTRE & STREAMING CHAT ROUTES (PART 2 & 3)
  // Secret API keys stay strictly on the server and are never returned.
  // ================================================================
  app.use('/api/providers', (req, res, next) => {
    const key = `prov:${req.ip || 'local'}`;
    const now = Date.now();
    const bucket = requestCounts.get(key);
    if (!bucket || now > bucket.resetAt) {
      requestCounts.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    if (bucket.count >= 60) {
      res.status(429).json({ error: 'Rate limit exceeded for AI providers. Please wait a minute.' });
      return;
    }
    bucket.count += 1;
    next();
  });

  app.get('/api/providers', (_req, res) => {
    res.json({ providers: listPublicProviders() });
  });

  app.post('/api/providers/config', (req, res) => {
    try {
      const provider = upsertProviderConfig(req.body ?? {});
      res.json({ provider, providers: listPublicProviders() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid provider configuration.' });
    }
  });

  app.delete('/api/providers/config/:id', (req, res) => {
    try {
      const out = deleteProviderConfig(req.params.id);
      res.json({ ...out, providers: listPublicProviders() });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Provider not found.' });
    }
  });

  app.post('/api/providers/test', async (req, res) => {
    try {
      const providerId = String(req.body?.providerId ?? '');
      if (!providerId) {
        res.status(400).json({ error: 'providerId is required.' });
        return;
      }
      const result = await testProviderConnection(providerId);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Connection test failed.' });
    }
  });

  app.get('/api/models/catalogue', (_req, res) => {
    res.json({
      ...getCachedModelCatalogue(),
      providers: listPublicProviders(),
    });
  });

  app.post('/api/models/discover', async (req, res) => {
    try {
      const providerId = req.body?.providerId ? String(req.body.providerId) : '';
      if (providerId) {
        const result = await discoverProviderModels(providerId);
        res.json({
          result,
          providers: listPublicProviders(),
          ...getCachedModelCatalogue(),
        });
        return;
      }
      const all = await discoverAllEnabledProviderModels();
      res.json(all);
    } catch (err) {
      if (err instanceof ProviderApiError) {
        res.status(err.structured.httpStatus ?? 400).json({
          error: err.structured.message,
          structuredError: err.structured,
        });
        return;
      }
      res.status(400).json({ error: err instanceof Error ? err.message : 'Model discovery failed.' });
    }
  });

  app.post('/api/models/test', async (req, res) => {
    try {
      const providerId = String(req.body?.providerId ?? '');
      const modelId = String(req.body?.modelId ?? '');
      if (!providerId || !modelId) {
        res.status(400).json({ error: 'providerId and modelId are required.' });
        return;
      }
      const result = await testSingleModelAvailability(providerId, modelId);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Model availability test failed.' });
    }
  });

  app.post('/api/providers/chat', async (req, res) => {
    try {
      const { providerId, model, systemPrompt, messages } = req.body ?? {};
      if (!providerId || !Array.isArray(messages) || messages.length === 0) {
        res.status(400).json({ error: 'providerId and non-empty messages array are required.' });
        return;
      }
      const result = await runExternalProviderChat({
        providerId: String(providerId),
        model: model ? String(model) : undefined,
        systemPrompt: systemPrompt ? String(systemPrompt) : undefined,
        messages: messages as ProviderChatMessageInput[],
      });
      res.json(result);
    } catch (err) {
      if (err instanceof ProviderApiError) {
        res.status(err.structured.httpStatus ?? 502).json({
          error: err.structured.message,
          structuredError: err.structured,
        });
        return;
      }
      res.status(502).json({ error: err instanceof Error ? err.message : 'External provider chat failed.' });
    }
  });

  app.post('/api/providers/chat/stream', async (req, res) => {
    const { providerId, model, systemPrompt, messages } = req.body ?? {};
    if (!providerId || !Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'providerId and non-empty messages array are required.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');

    const controller = new AbortController();
    req.on('close', () => controller.abort());

    try {
      const result = await runExternalProviderChat(
        {
          providerId: String(providerId),
          model: model ? String(model) : undefined,
          systemPrompt: systemPrompt ? String(systemPrompt) : undefined,
          messages: messages as ProviderChatMessageInput[],
          signal: controller.signal,
        },
        (delta) => {
          if (!res.writableEnded) {
            res.write(`data: ${JSON.stringify({ type: 'chunk', delta })}\n\n`);
          }
        }
      );
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify({ type: 'done', result })}\n\n`);
        res.end();
      }
    } catch (err) {
      if (!res.writableEnded) {
        const structuredError = err instanceof ProviderApiError ? err.structured : undefined;
        res.write(
          `data: ${JSON.stringify({
            type: 'error',
            error: structuredError?.message || (err instanceof Error ? err.message : 'Streaming chat failed.'),
            structuredError,
          })}\n\n`
        );
        res.end();
      }
    }
  });

  // ================================================================
  // YODHA PERSONAL SERVER CORE, SYNC, AUTONOMY & LIVE SSE COMMAND CENTRE
  // 100% local SQLite (WAL) · Zero Cloud Infrastructure
  // ================================================================
  const { personalServer } = await import('./server/personal-server.ts');

  const extractBearerToken = (req: express.Request): string | null => {
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith('Bearer ')) return null;
    return auth.slice(7).trim();
  };

  // Optional device-token check: if devices are paired, non-loopback or token-bearing requests are strictly validated.
  const verifyPairingIfProvided = (req: express.Request, res: express.Response): boolean => {
    const token = extractBearerToken(req);
    if (token) {
      const dev = personalServer.verifyDeviceToken(token);
      if (!dev) {
        res.status(401).json({ error: 'Invalid or revoked device pairing token.' });
        return false;
      }
      return true;
    }
    return true;
  };

  app.get('/api/server/telemetry', async (req, res) => {
    try {
      const forceProbe = req.query.probe === '1';
      const telemetry = await personalServer.getTelemetry(forceProbe);
      res.json({ telemetry });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Telemetry unavailable.' });
    }
  });

  app.post('/api/server/pair/code', (_req, res) => {
    res.json(personalServer.createPairingCode());
  });

  app.post('/api/server/pair/complete', (req, res) => {
    try {
      const { code, deviceName, platform } = req.body ?? {};
      const paired = personalServer.completeDevicePairing({
        code: String(code ?? ''),
        deviceName: String(deviceName ?? 'Android Device'),
        platform: String(platform ?? 'Android PWA'),
      });
      res.json(paired);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Device pairing failed.' });
    }
  });

  app.get('/api/server/devices', (_req, res) => {
    res.json({ devices: personalServer.listPairedDevices() });
  });

  app.delete('/api/server/devices/:deviceId', (req, res) => {
    if (!verifyPairingIfProvided(req, res)) return;
    const ok = personalServer.revokePairedDevice(req.params.deviceId);
    if (!ok) {
      res.status(404).json({ error: 'Paired device not found.' });
      return;
    }
    res.json({ ok: true, devices: personalServer.listPairedDevices() });
  });

  app.post('/api/server/sync/push', (req, res) => {
    if (!verifyPairingIfProvided(req, res)) return;
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const result = personalServer.pushSyncItems(items);
    res.json(result);
  });

  app.get('/api/server/sync/pull', (req, res) => {
    if (!verifyPairingIfProvided(req, res)) return;
    const since = typeof req.query.since === 'string' ? req.query.since : undefined;
    res.json(personalServer.pullSyncItems(since));
  });

  app.post('/api/server/sync/conflicts/:id/resolve', (req, res) => {
    if (!verifyPairingIfProvided(req, res)) return;
    const resolution = req.body?.resolution;
    if (resolution !== 'keep_local' && resolution !== 'keep_server' && resolution !== 'merged') {
      res.status(400).json({ error: 'resolution must be keep_local, keep_server, or merged.' });
      return;
    }
    const updated = personalServer.resolveSyncConflict(req.params.id, resolution, req.body?.mergedPayload);
    if (!updated) {
      res.status(404).json({ error: 'Conflict record not found.' });
      return;
    }
    res.json({ conflict: updated, conflicts: personalServer.listSyncConflicts() });
  });

  app.get('/api/server/jobs', (_req, res) => {
    res.json({ jobs: personalServer.listJobs() });
  });

  app.post('/api/server/jobs', (req, res) => {
    if (!verifyPairingIfProvided(req, res)) return;
    const { kind, title, priority, detail } = req.body ?? {};
    if (!kind || !title) {
      res.status(400).json({ error: 'kind and title are required.' });
      return;
    }
    const job = personalServer.enqueueJob({ kind, title, priority, detail });
    res.json({ job, jobs: personalServer.listJobs() });
  });

  app.post('/api/server/jobs/study-priority', (req, res) => {
    if (!verifyPairingIfProvided(req, res)) return;
    personalServer.setStudyPriorityMode(Boolean(req.body?.enabled));
    res.json({ studyPriorityMode: Boolean(req.body?.enabled), jobs: personalServer.listJobs() });
  });

  app.patch('/api/server/jobs/:id', (req, res) => {
    if (!verifyPairingIfProvided(req, res)) return;
    const { status, progress } = req.body ?? {};
    const updated = personalServer.updateJobStatus(req.params.id, status, progress);
    if (!updated) {
      res.status(404).json({ error: 'Job not found.' });
      return;
    }
    res.json({ job: updated, jobs: personalServer.listJobs() });
  });

  app.get('/api/server/autonomy', (_req, res) => {
    res.json({ activities: personalServer.listAutonomyActivities() });
  });

  app.post('/api/server/autonomy', (req, res) => {
    if (!verifyPairingIfProvided(req, res)) return;
    const body = req.body ?? {};
    if (!body.actionType || !body.title) {
      res.status(400).json({ error: 'actionType and title are required.' });
      return;
    }
    const record = personalServer.recordAutonomyActivity({
      actionType: body.actionType,
      title: String(body.title).slice(0, 160),
      detail: String(body.detail || '').slice(0, 800),
      permissionTier: body.permissionTier || 'require_approval',
      status: body.status || 'pending_approval',
      beforeSnapshot: body.beforeSnapshot ?? null,
      afterSnapshot: body.afterSnapshot ?? null,
      targetTable: body.targetTable,
      targetId: body.targetId,
    });
    res.json({ activity: record, activities: personalServer.listAutonomyActivities() });
  });

  app.patch('/api/server/autonomy/:id', (req, res) => {
    if (!verifyPairingIfProvided(req, res)) return;
    const status = req.body?.status;
    if (status !== 'applied' && status !== 'rolled_back' && status !== 'rejected') {
      res.status(400).json({ error: 'status must be applied, rolled_back, or rejected.' });
      return;
    }
    const updated = personalServer.transitionAutonomyStatus(req.params.id, status);
    if (!updated) {
      res.status(404).json({ error: 'Autonomy activity not found.' });
      return;
    }
    res.json({ activity: updated, activities: personalServer.listAutonomyActivities() });
  });

  app.get('/api/server/events', (req, res) => {
    const limit = Number(req.query.limit) || 80;
    res.json({ events: personalServer.getRecentEvents(limit) });
  });

  app.post('/api/server/events/log', (req, res) => {
    const { source, level, message, meta } = req.body ?? {};
    if (!source || !message) {
      res.status(400).json({ error: 'source and message are required.' });
      return;
    }
    const evt = personalServer.emitEvent(source, level || 'info', String(message), meta);
    res.json({ event: evt });
  });

  app.get('/api/server/events/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.write(`data: ${JSON.stringify({ type: 'connected', events: personalServer.getRecentEvents(30) })}\n\n`);

    const unsubscribe = personalServer.subscribeEvents((event) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify({ type: 'event', event })}\n\n`);
      }
    });

    const keepalive = setInterval(() => {
      if (!res.writableEnded) {
        res.write(`: heartbeat\n\n`);
      }
    }, 20_000);

    req.on('close', () => {
      clearInterval(keepalive);
      unsubscribe();
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const allowedHosts = ['.run.app', '.googleusercontent.com', 'localhost', '127.0.0.1'];
    if (process.env.APP_URL) {
      try {
        const appHost = new URL(process.env.APP_URL).hostname;
        if (appHost && !allowedHosts.includes(appHost)) {
          allowedHosts.push(appHost);
        }
      } catch {
        // Ignore malformed APP_URL
      }
    }

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Q-FORGE server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
