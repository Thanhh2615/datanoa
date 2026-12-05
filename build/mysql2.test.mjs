import { expect, test } from 'vitest'
import { ConnectionConfig, mysqlPromise } from '../vendor/mysql2.js'

test('the bundled MySQL driver disables public-key retrieval and cleartext auth by default', () => {
  const config = new ConnectionConfig({})

  expect(config.allowPublicKeyRetrieval).toBe(false)
  expect(config.enableCleartextPlugin).toBe(false)
  expect(typeof mysqlPromise.createPool).toBe('function')
})
