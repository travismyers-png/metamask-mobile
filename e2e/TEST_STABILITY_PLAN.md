# E2E Test Stability Improvement Plan

## Overview

This document outlines a comprehensive plan to improve test stability and reduce flakiness in the MetaMask Mobile E2E test suite. It is informed by an audit of recent CHANGELOG entries, the quarantine folder, and the existing test framework.

## Current State Assessment

### Quarantined Tests (30 tests)

The following tests are currently quarantined in `e2e/specs/quarantine/`:

| Category | Tests |
|----------|-------|
| Swap | swap-action-smoke, swap-action-regression, swap-segment-smoke, swap-deeplink |
| Permissions | permission-system-delete-wallet, permission-system-remove, permission-system-removing-imported-account, permission-system-update-permissions, per-dapp-selected-network |
| Send | send-eth, send-to-contact, edit-recipient-address |
| Deeplinks | deeplinks, deeplink-to-buy-flow, deeplink-to-sell-flow, deeplink-to-buy-flow-with-unsupported-network |
| Browser | browser-tests |
| Other | batch-transaction, bridge-action-smoke, add-popular-networks, asset-sort, offramp, security-alert-send-eth, solana-send-flow, start-exploring, token-details, wallet-invokeMethod, wallet-notify |
| Multichain | wallet-invokeMethod, multiple-dapps |

### Common Flakiness Patterns (from CHANGELOG audit)

1. **Timing issues**: Tests fail due to elements not being visible within timeout windows (e.g., swap quote loading)
2. **Mock server instability**: Mock server port conflicts and startup failures in CI environments
3. **State leakage**: Tests affecting each other due to shared state not being properly cleaned up
4. **Network dependencies**: Tests relying on external services that may be slow or unavailable
5. **Platform differences**: Tests behaving differently on iOS vs Android

### Recent Test-Related Fixes (from CHANGELOG)

- fix: fix flaky test on token list (#16342)
- fix: flakey import-srp e2e test (#16326)
- fix: account syncing flaky E2E tests (#14557)
- fix: remove identity E2Es test specific mock server ports (#16904)
- fix: cp-7.50.0 quarantine analytics e2e test (#16741)
- fix: regression tests (#16173)
- test: fix flakiness while browser loads test dapp (#13181)
- test: Disable flakey e2e wallet edit-recipient-address.spec (#13214)
- test: Disable flakey chain permissions e2e (#12906)

## Improvement Strategies

### 1. Retry Mechanisms (`e2e/utils/RetryHelper.ts`)

**Problem**: Transient failures cause tests to fail even though the underlying functionality works correctly.

**Solution**: Implement a configurable retry helper with:
- Configurable max retries (default: 3)
- Exponential backoff between retries
- Detailed logging of retry attempts
- Support for both action retries (tapping, typing) and assertion retries (visibility checks)

**Usage**:
```typescript
import { retryAction, retryAssertion } from '../utils/RetryHelper';

// Retry a flaky action
await retryAction(async () => {
  await element(by.id('submit-button')).tap();
}, { maxRetries: 3, description: 'Tap submit button' });

// Retry a flaky assertion
await retryAssertion(async () => {
  await expect(element(by.id('success-message'))).toBeVisible();
}, { maxRetries: 3, description: 'Verify success message' });
```

### 2. Mock Server Stability (`e2e/api-mocking/mock-server.ts`)

**Problem**: Mock server startup can fail due to port conflicts, and unhandled errors can crash the server mid-test.

**Solution**:
- Add retry logic for mock server startup with port fallback
- Implement graceful shutdown with timeout
- Add request timeout handling to prevent hanging requests
- Track and report server health metrics

### 3. Test Isolation (`e2e/utils/TestIsolation.ts`)

**Problem**: Tests can leave behind state that affects subsequent tests.

**Solution**: Implement a test isolation utility that:
- Provides consistent pre-test cleanup
- Tracks and cleans up all resources created during a test
- Validates clean state after each test
- Provides hooks for custom cleanup logic

### 4. Flaky Test Detection (`.github/workflows/flaky-test-detector.yml`)

**Problem**: Flaky tests are often only discovered when they block CI, making it hard to proactively address them.

**Solution**: Implement a CI workflow that:
- Runs the test suite multiple times to detect intermittent failures
- Reports tests that pass inconsistently
- Generates a flaky test report as a CI artifact
- Can be triggered manually or on a schedule

## Implementation Priority

1. **High**: Retry mechanisms (immediate impact on test stability)
2. **High**: Mock server stability (addresses root cause of many failures)
3. **Medium**: Test isolation (prevents cascading failures)
4. **Medium**: Flaky test detection (proactive identification)

## Success Metrics

- Reduction in quarantined test count
- Decrease in CI pipeline failure rate due to flaky tests
- Improved mean time to detect flaky tests
- Reduced developer time spent investigating test failures
