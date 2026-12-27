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

/** The page's file on GitHub is not text the wiki can read. */
export const notUtf8 = { NOT_UTF8: { status: 422 } } as const;

export const notFound = { NOT_FOUND: { status: 404 } } as const;
