// Centralized error handler for the Express API.
// All errors thrown in routes/middleware flow here.

export function errorHandler(err, req, res, next) {
  const status = err.statusCode || 500;
  const message = err.message || 'Internal server error';

  // eslint-disable-next-line no-console
  console.error(`[${new Date().toISOString()}] ${err.stack || err.message}`);

  res.status(status).json({
    ok: false,
    code: err.code || 'SERVER_ERROR',
    message,
    ...(process.env.NODE_ENV === 'development' ? { stack: err.stack } : {}),
  });
}

export function notFound(req, res) {
  res.status(404).json({ ok: false, code: 'NOT_FOUND', message: `Route ${req.method} ${req.originalUrl} not found.` });
}
