import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { checkDbConnection, ensureDatabase } from './db.js';
import initializeSchema from './schema.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';

import healthRoutes from './routes/health.js';
import teamRoutes from './routes/teams.js';
import qrRoutes from './routes/qrs.js';
import questionRoutes from './routes/questions.js';
import scanRoutes from './routes/scan.js';
import answerRoutes from './routes/answers.js';
import leaderboardRoutes from './routes/leaderboard.js';
import resetRoutes from './routes/reset.js';
import scanActivityRoutes from './routes/scanActivity.js';
import eventsRoutes from './routes/events.js';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 4000;

const corsOrigin = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: corsOrigin.length ? corsOrigin : true,
    credentials: true,
  })
);
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

// API routes
app.use('/api', healthRoutes);
app.use('/api/teams', teamRoutes);
app.use('/api/qrs', qrRoutes);
app.use('/api/questions', questionRoutes);
app.use('/api/scan', scanRoutes);
app.use('/api/answers', answerRoutes);
app.use('/api/leaderboard', leaderboardRoutes);
app.use('/api/qrs/reset', resetRoutes);
app.use('/api/scan-activity', scanActivityRoutes);
app.use('/api/events', eventsRoutes);

app.use(notFound);
app.use(errorHandler);

async function start() {
  try {
    await ensureDatabase();
    // eslint-disable-next-line no-console
    console.log(`[db] Database \`${process.env.DB_NAME || 'campus_hunt'}\` is ready.`);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[db] Database setup failed:', err.message);
    process.exit(1);
  }

  try {
    await checkDbConnection();
    // eslint-disable-next-line no-console
    console.log('[db] MySQL connection established.');
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[db] MySQL connection failed:', err.message);
    process.exit(1);
  }

  try {
    await initializeSchema();
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[schema] Schema initialization failed:', err.message);
    process.exit(1);
  }

  if (process.env.NODE_ENV !== 'test') {
    app.listen(PORT, () => {
      // eslint-disable-next-line no-console
      console.log(`[server] Campus Hunt API listening on http://localhost:${PORT}`);
      // eslint-disable-next-line no-console
      console.log(`[server] Environment: ${process.env.NODE_ENV || 'development'}`);
    });
  }
}

if (process.env.NODE_ENV !== 'test') {
  start();
}

export default app;
export { app };
