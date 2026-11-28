export interface Logger {
  log(message: string, ...args: unknown[]): void;
  warn(message: string, ...args: unknown[]): void;
  error(message: string, ...args: unknown[]): void;
  debug(message: string, ...args: unknown[]): void;
}

/**
 * Small logger that works both locally and in Azure Functions.
 * Azure Functions captures console output in Application Insights.
 */
export function createLogger(scope: string): Logger {
  const prefix = `[${scope}]`;
  return {
    log: (message, ...args) => console.log(prefix, message, ...args),
    warn: (message, ...args) => console.warn(prefix, message, ...args),
    error: (message, ...args) => console.error(prefix, message, ...args),
    debug: (message, ...args) => console.debug(prefix, message, ...args),
  };
}
