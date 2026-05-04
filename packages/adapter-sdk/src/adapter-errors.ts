export class AdapterError extends Error {
  constructor(message: string, public readonly code: string) {
    super(message);
    this.name = "AdapterError";
  }
}

export class AdapterValidationError extends AdapterError {
  constructor(message: string) {
    super(message, "ADAPTER_VALIDATION_ERROR");
    this.name = "AdapterValidationError";
  }
}

export class AdapterExecutionError extends AdapterError {
  constructor(message: string) {
    super(message, "ADAPTER_EXECUTION_ERROR");
    this.name = "AdapterExecutionError";
  }
}

export class AdapterCancellationError extends AdapterError {
  constructor(message: string) {
    super(message, "ADAPTER_CANCELLATION_ERROR");
    this.name = "AdapterCancellationError";
  }
}
