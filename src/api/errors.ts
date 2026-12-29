import { API_ERRORS } from "@/constants/api";

export type ApiErrorCode = keyof typeof API_ERRORS;
export type ApiErrorBody = { error: { code: ApiErrorCode; message: string } };

/** An error that is safe to show to the visitor. */
export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string = API_ERRORS[code].message,
  ) {
    super(message);
  }
}

/** Anything unexpected is logged here and reaches the visitor only as a generic error. */
export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;

  console.error("Unexpected API error:", error);
  return new ApiError("internal_error");
}

export const toErrorBody = ({ code, message }: ApiError): ApiErrorBody => ({ error: { code, message } });
