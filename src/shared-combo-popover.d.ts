export interface ComboPopoverClasses {
  wrap: string
  input: string
  toggle: string
  popover: string
  head: string
  search: string
  list: string
  item: string
  itemCurrent?: string
  itemActive: string
  empty: string
}

export interface ComboPopoverAdapter {
  classes: ComboPopoverClasses
  toggleTitle: () => string
  searchPlaceholder?: () => string
  searchAriaLabel?: () => string
  emptyText?: (query: string) => string
  searchThreshold?: number
  maxHeight?: number
  minWidth?: number
  vwFallback?: number
  vhFallback?: number
  closeOnScroll?: boolean
  closeOnResize?: boolean
}

export interface ComboInputOptions {
  value: string
  items: readonly string[]
  placeholder?: string
  className?: string
  disabled?: boolean
  fallbackItems?: readonly string[]
  onChange: (nextVal: string) => void
}

export interface ComboPopoverController {
  createInput: (options: ComboInputOptions) => { wrap: HTMLDivElement; input: HTMLInputElement }
  isOpen: () => boolean
  close: () => void
}

export declare function createComboPopoverController(
  adapter: ComboPopoverAdapter
): ComboPopoverController
