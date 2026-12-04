import type { DatanoaPluginRequests } from './protocol.js'

type CredentialStatus = DatanoaPluginRequests['connection.credentialStatus']['output']['status']

export function getCredentialStatusMessage(status: CredentialStatus | undefined): string | undefined
export function localizeConnectionCredentialError(message: unknown): string | undefined
