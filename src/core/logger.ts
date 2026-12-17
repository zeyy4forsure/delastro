export interface Logger {
  info(message: string, ...meta: unknown[]): void;
  warn(message: string, ...meta: unknown[]): void;
  error(message: string, ...meta: unknown[]): void;
  debug(message: string, ...meta: unknown[]): void;
  child(subScope: string): Logger;
}

function formatPrefix(level: string, scope: string): string {
  const timestamp = new Date().toISOString();
  return `[${timestamp}] [${level}] [${scope}]`;
}

export function createLogger(scope: string, enableDebug = false): Logger {
  return {
    info(message, ...meta) {
      console.log(formatPrefix("INFO", scope), message, ...meta);
    },
    warn(message, ...meta) {
      console.warn(formatPrefix("WARN", scope), message, ...meta);
    },
    error(message, ...meta) {
      console.error(formatPrefix("ERROR", scope), message, ...meta);
    },
    debug(message, ...meta) {
      if (enableDebug) {
        console.debug(formatPrefix("DEBUG", scope), message, ...meta);
      }
    },
    child(subScope) {
      return createLogger(`${scope}:${subScope}`, enableDebug);
    },
  };
}
