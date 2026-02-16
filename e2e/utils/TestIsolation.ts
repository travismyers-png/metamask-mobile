import { createLogger } from '../framework/logger';

const logger = createLogger({
  name: 'TestIsolation',
});

type CleanupFn = () => Promise<void>;

interface IsolationState {
  cleanupFns: CleanupFn[];
  testName: string;
  startTime: number;
}

let currentState: IsolationState | null = null;

/**
 * Begins an isolated test context.
 *
 * Call this at the start of each test to initialize isolation tracking.
 * All cleanup functions registered during the test will be executed
 * when `endIsolatedTest` is called.
 *
 * @param testName - The name of the test for logging purposes
 *
 * @example
 * ```typescript
 * beforeEach(async () => {
 *   await beginIsolatedTest('my test name');
 * });
 * ```
 */
export async function beginIsolatedTest(testName: string): Promise<void> {
  if (currentState) {
    logger.warn(
      `Previous test "${currentState.testName}" was not properly cleaned up. Running cleanup now.`,
    );
    await endIsolatedTest();
  }

  currentState = {
    cleanupFns: [],
    testName,
    startTime: Date.now(),
  };

  logger.debug(`Test isolation started for: ${testName}`);
}

/**
 * Registers a cleanup function to be called when the test ends.
 *
 * Cleanup functions are executed in reverse registration order (LIFO)
 * to properly unwind resources.
 *
 * @param fn - The async cleanup function
 * @param description - Optional description for logging
 *
 * @example
 * ```typescript
 * const server = await startServer();
 * registerCleanup(async () => {
 *   await server.stop();
 * }, 'Stop test server');
 * ```
 */
export function registerCleanup(fn: CleanupFn, description?: string): void {
  if (!currentState) {
    logger.warn(
      'registerCleanup called outside of isolated test context. Cleanup will not be tracked.',
    );
    return;
  }

  const wrappedFn = async () => {
    try {
      await fn();
      if (description) {
        logger.debug(`Cleanup completed: ${description}`);
      }
    } catch (error) {
      logger.error(
        `Cleanup failed${description ? ` (${description})` : ''}: ${error}`,
      );
    }
  };

  currentState.cleanupFns.push(wrappedFn);
}

/**
 * Ends the isolated test context and runs all registered cleanup functions.
 *
 * Cleanup functions are executed in reverse order (LIFO). Errors in
 * individual cleanup functions are caught and logged but do not prevent
 * other cleanup functions from running.
 *
 * @example
 * ```typescript
 * afterEach(async () => {
 *   await endIsolatedTest();
 * });
 * ```
 */
export async function endIsolatedTest(): Promise<void> {
  if (!currentState) {
    logger.debug('No active test isolation context to clean up');
    return;
  }

  const { cleanupFns, testName, startTime } = currentState;
  const duration = Date.now() - startTime;

  logger.debug(
    `Ending test isolation for: ${testName} (${cleanupFns.length} cleanup tasks, ran for ${duration}ms)`,
  );

  const reversedCleanups = [...cleanupFns].reverse();
  for (const cleanup of reversedCleanups) {
    await cleanup();
  }

  currentState = null;
  logger.debug(`Test isolation completed for: ${testName}`);
}

/**
 * Validates that the test environment is in a clean state.
 *
 * This function checks for common state leakage issues and logs
 * warnings if any are detected. Call this at the start of tests
 * that are sensitive to leftover state.
 *
 * @returns true if the environment appears clean
 *
 * @example
 * ```typescript
 * beforeEach(async () => {
 *   const isClean = await validateCleanState();
 *   if (!isClean) {
 *     logger.warn('Test environment may have leftover state');
 *   }
 * });
 * ```
 */
export async function validateCleanState(): Promise<boolean> {
  let isClean = true;

  if (currentState) {
    logger.warn(
      `Stale test isolation context found from: ${currentState.testName}`,
    );
    isClean = false;
  }

  return isClean;
}

/**
 * Creates a test isolation wrapper for use with Jest describe/it blocks.
 *
 * This provides a convenient way to wrap test suites with automatic
 * isolation setup and teardown.
 *
 * @param suiteName - Name of the test suite
 * @param setupFn - Optional additional setup to run after isolation begins
 * @param teardownFn - Optional additional teardown to run before isolation ends
 * @returns An object with beforeEach and afterEach hooks
 *
 * @example
 * ```typescript
 * describe('My Test Suite', () => {
 *   const isolation = createTestIsolation('My Test Suite');
 *
 *   beforeEach(isolation.beforeEach);
 *   afterEach(isolation.afterEach);
 *
 *   it('should work', async () => {
 *     // test code
 *   });
 * });
 * ```
 */
export function createTestIsolation(
  suiteName: string,
  setupFn?: () => Promise<void>,
  teardownFn?: () => Promise<void>,
) {
  return {
    beforeEach: async () => {
      await beginIsolatedTest(suiteName);
      if (setupFn) {
        await setupFn();
      }
    },
    afterEach: async () => {
      if (teardownFn) {
        await teardownFn();
      }
      await endIsolatedTest();
    },
  };
}
