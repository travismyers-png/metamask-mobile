import { createLogger } from '../framework/logger';

const logger = createLogger({
  name: 'RetryHelper',
});

interface RetryConfig {
  maxRetries?: number;
  baseDelay?: number;
  maxDelay?: number;
  backoffMultiplier?: number;
  description?: string;
}

const DEFAULT_RETRY_CONFIG: Required<RetryConfig> = {
  maxRetries: 3,
  baseDelay: 1000,
  maxDelay: 10000,
  backoffMultiplier: 2,
  description: 'operation',
};

function calculateDelay(
  attempt: number,
  baseDelay: number,
  maxDelay: number,
  backoffMultiplier: number,
): number {
  const delay = baseDelay * Math.pow(backoffMultiplier, attempt - 1);
  const jitter = delay * 0.1 * Math.random();
  return Math.min(delay + jitter, maxDelay);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Retries an async action with exponential backoff.
 *
 * Use this for actions that may fail transiently, such as tapping elements
 * that are still loading or interacting with dynamically rendered UI.
 *
 * @param action - The async function to retry
 * @param config - Retry configuration options
 * @returns The result of the action
 * @throws The last error encountered if all retries are exhausted
 *
 * @example
 * ```typescript
 * await retryAction(async () => {
 *   await element(by.id('submit-button')).tap();
 * }, { maxRetries: 3, description: 'Tap submit button' });
 * ```
 */
export async function retryAction<T>(
  action: () => Promise<T>,
  config: RetryConfig = {},
): Promise<T> {
  const resolvedConfig = { ...DEFAULT_RETRY_CONFIG, ...config };
  const { maxRetries, baseDelay, maxDelay, backoffMultiplier, description } =
    resolvedConfig;

  let lastError: Error | undefined;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const result = await action();
      if (attempt > 1) {
        logger.info(
          `${description} succeeded on attempt ${attempt}/${maxRetries}`,
        );
      }
      return result;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));

      if (attempt === maxRetries) {
        logger.error(
          `${description} failed after ${maxRetries} attempts: ${lastError.message}`,
        );
        throw lastError;
      }

      const delay = calculateDelay(
        attempt,
        baseDelay,
        maxDelay,
        backoffMultiplier,
      );
      logger.warn(
        `${description} failed on attempt ${attempt}/${maxRetries}, retrying in ${Math.round(delay)}ms: ${lastError.message}`,
      );
      await sleep(delay);
    }
  }

  throw lastError;
}

/**
 * Retries an async assertion with exponential backoff.
 *
 * Use this for assertions that may fail transiently, such as checking
 * visibility of elements that are still rendering or waiting for
 * async state updates.
 *
 * @param assertion - The async assertion function to retry
 * @param config - Retry configuration options
 * @throws The last assertion error if all retries are exhausted
 *
 * @example
 * ```typescript
 * await retryAssertion(async () => {
 *   await expect(element(by.id('success-message'))).toBeVisible();
 * }, { maxRetries: 3, description: 'Verify success message visible' });
 * ```
 */
export async function retryAssertion(
  assertion: () => Promise<void>,
  config: RetryConfig = {},
): Promise<void> {
  const resolvedConfig = {
    ...DEFAULT_RETRY_CONFIG,
    baseDelay: 500,
    ...config,
  };

  return retryAction(assertion, resolvedConfig);
}

/**
 * Wraps an entire test body with retry logic.
 *
 * Use this for tests that are known to be flaky due to environmental
 * factors outside of test control (e.g., timing issues, network latency).
 * The entire test function is re-executed on failure.
 *
 * @param testFn - The test function to retry
 * @param config - Retry configuration options
 *
 * @example
 * ```typescript
 * it('should complete swap', async () => {
 *   await retryTestBody(async () => {
 *     // Full test body here
 *     await navigateToSwap();
 *     await performSwap();
 *     await verifySwapComplete();
 *   }, { maxRetries: 2, description: 'Complete swap test' });
 * });
 * ```
 */
export async function retryTestBody(
  testFn: () => Promise<void>,
  config: RetryConfig = {},
): Promise<void> {
  const resolvedConfig = {
    ...DEFAULT_RETRY_CONFIG,
    maxRetries: 2,
    baseDelay: 2000,
    ...config,
  };

  return retryAction(testFn, resolvedConfig);
}
