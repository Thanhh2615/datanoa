export type DriverCapabilityTone = 'info' | 'warn' | 'neutral'

export interface DriverCapabilityNotice {
  readonly tone: DriverCapabilityTone
  readonly titleKey:
    | 'shared.driverCap.noManualTxTitle'
    | 'shared.driverCap.partialEditTitle'
    | 'shared.driverCap.mongoTitle'
    | 'shared.driverCap.redisTitle'
    | 'shared.driverCap.byodConsoleOnlyTitle'
    | 'shared.driverCap.byodReadOnlyTitle'
    | 'shared.driverCap.byodCustomTitle'
  readonly detailKey:
    | 'shared.driverCap.noManualTxDetail'
    | 'shared.driverCap.clickhouseDetail'
    | 'shared.driverCap.mongoDetail'
    | 'shared.driverCap.redisDetail'
    | 'shared.driverCap.byodConsoleOnlyDetail'
    | 'shared.driverCap.byodReadOnlyDetail'
    | 'shared.driverCap.byodCustomDetail'
  readonly detailParams?: Readonly<{ queryLang: string }>
}

export interface SchemaReadOnlyNotice {
  readonly tone: DriverCapabilityTone
  readonly titleKey:
    | 'shared.schemaReadOnly.connReadOnlyTitle'
    | 'shared.schemaReadOnly.materializedViewTitle'
    | 'shared.schemaReadOnly.viewTitle'
    | 'shared.schemaReadOnly.mongodbTitle'
    | 'shared.schemaReadOnly.redisTitle'
    | 'shared.schemaReadOnly.elasticsearchTitle'
    | 'shared.schemaReadOnly.neo4jTitle'
    | 'shared.schemaReadOnly.byodConsoleTitle'
    | 'shared.schemaReadOnly.byodCustomTitle'
  readonly detailKey:
    | 'shared.schemaReadOnly.connReadOnlyDetail'
    | 'shared.schemaReadOnly.materializedViewDetail'
    | 'shared.schemaReadOnly.viewDetail'
    | 'shared.schemaReadOnly.mongodbDetail'
    | 'shared.schemaReadOnly.redisDetail'
    | 'shared.schemaReadOnly.elasticsearchDetail'
    | 'shared.schemaReadOnly.neo4jDetail'
    | 'shared.schemaReadOnly.byodConsoleDetail'
    | 'shared.schemaReadOnly.byodCustomDetail'
  readonly titleParams?: Readonly<{ engine: string }>
  readonly detailParams?: Readonly<{ queryLang: string }>
}

export interface DriverCapabilities {
  readonly supportsGridEdit: boolean
  readonly supportsStructureEdit: boolean
  readonly supportsCreateObject: boolean
  readonly supportsImport: boolean
  readonly supportsExportSchemaDdl: boolean
  readonly supportsTruncate: boolean
  readonly supportsDrop: boolean
  readonly supportsWriteConsole: boolean
  readonly supportsExplain: boolean
  readonly supportsFormatSql: boolean
  readonly supportsSqlWriteExport: boolean
  readonly supportsSqlLiteralCopy: boolean
  readonly supportsTransactions: boolean
  readonly omitSchemaPrefix: boolean
  readonly isReadOnlyEngine: boolean
  readonly canEditGrid: boolean
  readonly canEditStructure: boolean
  readonly canCreateObject: boolean
  readonly canImport: boolean
  readonly canExportSchemaDdl: boolean
  readonly canTruncate: boolean
  readonly canDrop: boolean
  readonly canGenerateWriteQuery: boolean
  readonly canExplain: boolean
  readonly canFormatSql: boolean
  readonly canUseTransactions: boolean
}

export interface DriverCapabilitiesOptions {
  readOnly?: boolean
  objectKind?: string
}

export declare const FULL_EDIT_DRIVERS: ReadonlySet<string>
export declare const STRUCTURE_EDITABLE_DRIVERS: ReadonlySet<string>
export declare const BYOD_DRIVERS: ReadonlySet<string>

export declare function getDriverCapabilities(
  driver: unknown,
  opts?: DriverCapabilitiesOptions
): DriverCapabilities
export declare function getDriverCapabilityNotice(driver: unknown): DriverCapabilityNotice | null
export declare function isStructureEditableDriver(driver: unknown): boolean
export declare function getSchemaReadOnlyNotice(options?: {
  driver?: unknown
  kind?: unknown
  readOnly?: unknown
}): SchemaReadOnlyNotice | null
