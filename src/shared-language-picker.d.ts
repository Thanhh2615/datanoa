export type UiLanguageSetting =
  | 'auto'
  | 'en'
  | 'vi'
  | 'ja'
  | 'zh'
  | 'ko'
  | 'es'
  | 'fr'
  | 'de'
  | 'pt'

export interface UiLanguageChoice {
  readonly value: UiLanguageSetting
  readonly code: string
  readonly labelKey?: string
  readonly autonym: string | null
}

export interface OpenSharedLanguagePickerOptions {
  anchorEl: HTMLElement
  currentSetting?: string | null
  activeLocale?: string | null
  onSelect?: (nextSetting: UiLanguageSetting) => void
  onClose?: () => void
}

export interface SharedLanguagePickerHandle {
  menuEl?: HTMLDivElement
  close: (options?: { restoreFocus?: boolean }) => boolean
}

export const UI_LANGUAGE_CHOICES: readonly UiLanguageChoice[]

export function normalizeUiLanguageSetting(value: unknown): UiLanguageSetting
export function getLanguageAutonym(locale: unknown): string | null
export function formatUiLanguageButtonTitle(
  currentSetting?: unknown,
  activeLocale?: unknown
): string
export function createGlobeIconSvg(size?: number): SVGSVGElement
export function isSharedLanguagePickerOpen(): boolean
export function closeActiveSharedLanguagePicker(options?: { restoreFocus?: boolean }): boolean
export function openSharedLanguagePicker(
  options: OpenSharedLanguagePickerOptions
): SharedLanguagePickerHandle | null
