import { ERROR_CODES, ErrorCode } from '../config/constants';

export class ApiError extends Error {
  statusCode: number;
  code: ErrorCode;
  details?: Array<{ field?: string; issue: string }>;

  constructor(
    statusCode: number,
    code: ErrorCode,
    message: string,
    details?: Array<{ field?: string; issue: string }>,
  ) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }

  static badRequest(message: string, details?: ApiError['details']) {
    return new ApiError(400, ERROR_CODES.VALIDATION_FAILED, message, details);
  }

  static unauthorized(code: ErrorCode = ERROR_CODES.AUTH_REQUIRED, message = 'Authentication required') {
    return new ApiError(401, code, message);
  }

  static forbidden(message = 'Not allowed for your role') {
    return new ApiError(403, ERROR_CODES.FORBIDDEN, message);
  }

  static notFound(message = 'Resource not found') {
    return new ApiError(404, ERROR_CODES.NOT_FOUND, message);
  }

  static conflict(message: string, details?: ApiError['details']) {
    return new ApiError(409, ERROR_CODES.CONFLICT, message, details);
  }

  static internal(message = 'Unexpected server error') {
    return new ApiError(500, ERROR_CODES.INTERNAL, message);
  }

  static storageUnavailable(message = 'Cloud screenshot storage is not configured') {
    return new ApiError(503, ERROR_CODES.STORAGE_UNAVAILABLE, message);
  }
}
