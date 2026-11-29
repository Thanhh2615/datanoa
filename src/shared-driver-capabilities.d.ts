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

export declare const FULL_EDIT_DRIVERS: ReadonlySet<string>

export declare function getDriverCapabilityNotice(driver: unknown): DriverCapabilityNotice | null
