export const requestErrors = {
  BAD_REQUEST: { status: 400 },
  UNAUTHORIZED: { status: 401 },
  FORBIDDEN: { status: 403 },
  INTERNAL_SERVER_ERROR: { status: 500 },
} as const;

export const writeErrors = {
  PAYLOAD_TOO_LARGE: { status: 413 },
  PUSH_FAILED: { status: 503 },
} as const;

export const notFound = { NOT_FOUND: { status: 404 } } as const;
