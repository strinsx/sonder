export class SonderError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = new.target.name;
    this.code = code;
  }
}

export class ValidationError extends SonderError {
  constructor(message: string) {
    super("VALIDATION_ERROR", message);
  }
}

export class NotFoundError extends SonderError {
  constructor(message = "Resource not found.") {
    super("NOT_FOUND", message);
  }
}

export class ConflictError extends SonderError {
  constructor(message = "Resource already exists.") {
    super("CONFLICT", message);
  }
}

export class DayFinalizedError extends SonderError {
  constructor(message = "This Local Day is already finalized.") {
    super("DAY_FINALIZED", message);
  }
}

export class GenerationError extends SonderError {
  constructor(message = "Content generation failed.", code = "GENERATION_ERROR") {
    super(code, message);
  }
}

export class TransientGenerationError extends GenerationError {
  constructor(message = "Content generation failed temporarily.") {
    super(message, "TRANSIENT_GENERATION_ERROR");
  }
}

export class QuotaExhaustedError extends GenerationError {
  constructor(message = "Content generation quota is exhausted.") {
    super(message, "QUOTA_EXHAUSTED");
  }
}

export class RejectLimitReachedError extends SonderError {
  constructor(message = "Reject limit reached for this Local Day.") {
    super("REJECT_LIMIT_REACHED", message);
  }
}

export class OfflineError extends SonderError {
  constructor(message = "You appear to be offline.") {
    super("OFFLINE", message);
  }
}

export class AuthenticationError extends SonderError {
  constructor(message = "You need to sign in to continue.") {
    super("AUTHENTICATION_ERROR", message);
  }
}
