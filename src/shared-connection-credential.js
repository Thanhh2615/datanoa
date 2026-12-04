import { t } from './shared-i18n.js'

export function getCredentialStatusMessage(status) {
  if (status === 'missing') return t('shared.connectionCredential.missing')
  if (status === 'unavailable') return t('shared.connectionCredential.unavailable')
  return undefined
}

export function localizeConnectionCredentialError(message) {
  if (message === 'Stored database credential is missing') {
    return getCredentialStatusMessage('missing')
  }
  if (message === 'Stored database credential is unavailable') {
    return getCredentialStatusMessage('unavailable')
  }
  if (message === 'Connection changed while preparing the test. Retry the test.') {
    return t('shared.connectionCredential.testConflict')
  }
  return undefined
}
