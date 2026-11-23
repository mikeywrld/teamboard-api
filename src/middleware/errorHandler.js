export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function createError(status, code, message) {
  return new ApiError(status, code, message);
}

export function notFoundHandler(_req, res) {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: 'Route not found'
    }
  });
}

export function errorHandler(err, _req, res, _next) {
  const status = err.status || 500;
  if (status >= 500 && process.env.NODE_ENV !== 'production') {
    console.error('[API 500]', err);
  }
  const code =
    err.code ||
    (status === 400
      ? 'INVALID_JSON'
      : status === 413
        ? 'PAYLOAD_TOO_LARGE'
        : 'INTERNAL_ERROR');
  const message = status >= 500 ? 'Internal server error' : err.message;
  res.status(status).json({
    error: {
      code,
      message
    }
  });
}
