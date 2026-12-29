export const SESSION_COOKIE = "session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

export const MAX_PASSCODE_LENGTH = 200;
export const MAX_LABEL_LENGTH = 100;
/** Several times longer than the supplied recipes, but short enough to keep each run cheap. */
export const MAX_RECIPE_LENGTH = 5_000;

/** Every error the API can return. Messages are shown to visitors. */
export const API_ERRORS = {
  invalid_request: { status: 400, message: "The request is not valid" },
  wrong_passcode: { status: 401, message: "That passcode is not right" },
  no_session: { status: 401, message: "Enter the passcode first" },
  run_not_found: { status: 404, message: "Run not found" },
  internal_error: { status: 500, message: "Something went wrong" },
} as const;
