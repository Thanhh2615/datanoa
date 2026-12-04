// src/editor/danger-sql-modal.ts
// Dedicated modal for Phase 7A: Dangerous SQL Execution Guard (openStudioDangerSqlModal)
// Highlights unbounded mutations, drops, truncations, and enforces production confirmation gate

import type { ConnectionColorTag } from '../protocol.js'
import { t, tp, type I18nKey } from '../shared-i18n.js'
import type { StudioModalMountContext } from './studio-modals.js'
import type { DangerousSqlFinding } from './sql-safety.js'

const CONFIRM_TOKEN = 'CONFIRM' // i18n-ignore: mandatory literal confirmation word

export interface StudioDangerSqlModalContext extends StudioModalMountContext {
  connectionName: string
  colorTag?: ConnectionColorTag
  findings: DangerousSqlFinding[]
  sql: string
  onConfirm: () => void
}

function getFindingKindBadgeText(kind: DangerousSqlFinding['kind']): string {
  switch (kind) {
    case 'delete_without_where':
      return t('studio.danger.deleteWithoutWhere')
    case 'update_without_where':
      return t('studio.danger.updateWithoutWhere')
    case 'drop':
      return t('studio.danger.dropObject')
    case 'truncate':
      return t('studio.danger.truncateTable')
    case 'readonly_function_call': {
      const key = 'shared.safety.readOnlyBadgeFunction' as I18nKey
      const translated = t(key)
      return translated && translated !== key
        ? translated
        : 'READ-ONLY FUNCTION' // i18n-ignore: fallback when compiled locale omits key
    }
    case 'readonly_non_select': {
      const key = 'shared.safety.readOnlyBadgeNonSelect' as I18nKey
      const translated = t(key)
      return translated && translated !== key
        ? translated
        : 'NON-SELECT' // i18n-ignore: fallback when compiled locale omits key
    }
  }
}

export function openStudioDangerSqlModal(ctx: StudioDangerSqlModalContext): void {
  const envTag = String(ctx.colorTag || '').trim().toLowerCase()
  const isProd = envTag === 'prod' || envTag === 'production'
  const isStaging = envTag === 'staging'

  const modal = document.createElement('div')
  modal.className = 'datanoa-create-table-modal datanoa-danger-modal'
  modal.style.maxWidth = '640px'

  // Modal Head
  const head = document.createElement('div')
  head.className = 'datanoa-modal-head'

  const titleSpan = document.createElement('span')
  titleSpan.textContent = t('studio.danger.title')

  const badge = document.createElement('span')
  badge.className = 'datanoa-badge datanoa-badge-danger'
  badge.textContent = tp('studio.danger.warningsCount', ctx.findings.length)

  head.appendChild(titleSpan)
  head.appendChild(badge)
  modal.appendChild(head)

  // Modal Body
  const body = document.createElement('div')
  body.className = 'datanoa-modal-body'

  // Environment Alert Banners
  if (isProd) {
    const prodBox = document.createElement('div')
    prodBox.className = 'datanoa-modal-box error'
    prodBox.setAttribute('role', 'alert')
    prodBox.style.marginBottom = '12px'
    prodBox.style.fontWeight = 'bold'
    prodBox.textContent = t('studio.danger.prodAlert', { name: ctx.connectionName })
    body.appendChild(prodBox)
  } else if (isStaging) {
    const stgBox = document.createElement('div')
    stgBox.className = 'datanoa-modal-box warn'
    stgBox.setAttribute('role', 'alert')
    stgBox.style.marginBottom = '12px'
    stgBox.style.fontWeight = 'bold'
    stgBox.textContent = t('studio.danger.stagingAlert', { name: ctx.connectionName })
    body.appendChild(stgBox)
  }

  // Findings List
  const findingsContainer = document.createElement('div')
  findingsContainer.setAttribute('role', 'alert')
  findingsContainer.style.display = 'flex'
  findingsContainer.style.flexDirection = 'column'
  findingsContainer.style.gap = '8px'
  findingsContainer.style.marginBottom = '12px'

  for (const finding of ctx.findings) {
    const itemEl = document.createElement('div')
    itemEl.className = 'datanoa-modal-box error'
    itemEl.style.display = 'flex'
    itemEl.style.alignItems = 'flex-start'
    itemEl.style.gap = '8px'

    const badgeEl = document.createElement('span')
    badgeEl.className = 'datanoa-badge datanoa-badge-danger'
    badgeEl.style.flexShrink = '0'
    badgeEl.textContent = getFindingKindBadgeText(finding.kind)

    const msgEl = document.createElement('span')
    msgEl.style.fontSize = '12px'
    const translatedMsg = finding.messageKey
      ? t(finding.messageKey, finding.messageParams)
      : ''
    msgEl.textContent =
      translatedMsg && translatedMsg !== finding.messageKey
        ? translatedMsg
        : finding.message

    itemEl.appendChild(badgeEl)
    itemEl.appendChild(msgEl)
    findingsContainer.appendChild(itemEl)
  }
  body.appendChild(findingsContainer)

  // SQL Preview
  const previewLabel = document.createElement('div')
  previewLabel.style.fontSize = '11px'
  previewLabel.style.fontWeight = '600'
  previewLabel.style.opacity = '0.7'
  previewLabel.style.marginBottom = '4px'
  previewLabel.textContent = t('studio.danger.sqlPreviewHeading')
  body.appendChild(previewLabel)

  const previewPre = document.createElement('pre')
  previewPre.className = 'datanoa-modal-sql'
  previewPre.style.maxHeight = '140px'
  previewPre.style.overflow = 'auto'
  previewPre.style.margin = '0 0 12px 0'
  previewPre.style.whiteSpace = 'pre-wrap'
  previewPre.style.wordBreak = 'break-word'
  previewPre.textContent = ctx.sql.trim()
  body.appendChild(previewPre)

  // Confirmation Gate (Checkbox for ALL environments; CONFIRM text required on prod)
  const gateBox = document.createElement('div')
  gateBox.className = isProd ? 'datanoa-modal-box error' : 'datanoa-modal-box warn'
  gateBox.style.padding = '10px 12px'
  gateBox.style.marginBottom = '12px'

  const checkLabel = document.createElement('label')
  checkLabel.style.display = 'flex'
  checkLabel.style.alignItems = 'center'
  checkLabel.style.gap = '8px'
  checkLabel.style.fontSize = '12px'
  checkLabel.style.cursor = 'pointer'
  if (isProd) {
    checkLabel.style.marginBottom = '8px'
  }

  const confirmCheckbox = document.createElement('input')
  confirmCheckbox.type = 'checkbox'
  confirmCheckbox.className = 'datanoa-danger-confirm-check'

  const checkText = document.createElement('span')
  checkText.textContent = isProd
    ? t('studio.danger.prodAck')
    : t('studio.danger.standardAck')

  checkLabel.appendChild(confirmCheckbox)
  checkLabel.appendChild(checkText)
  gateBox.appendChild(checkLabel)

  let prodTextInput: HTMLInputElement | null = null
  if (isProd) {
    prodTextInput = document.createElement('input')
    prodTextInput.type = 'text'
    prodTextInput.id = 'datanoa-danger-confirm-input'
    prodTextInput.className = 'datanoa-filter-input datanoa-danger-confirm-input'
    prodTextInput.placeholder = t('studio.danger.confirmLabel')
    prodTextInput.setAttribute('aria-label', t('studio.danger.confirmHintPlaceholder'))
    prodTextInput.style.width = '100%'

    const inputHint = document.createElement('label')
    inputHint.htmlFor = prodTextInput.id
    inputHint.style.fontSize = '11px'
    inputHint.style.opacity = '0.8'
    inputHint.style.marginBottom = '4px'
    const hintText = t('studio.danger.confirmTypeHint', { keyword: CONFIRM_TOKEN })
    const tokenPos = hintText.indexOf(CONFIRM_TOKEN)
    if (tokenPos >= 0) {
      const before = hintText.slice(0, tokenPos)
      const after = hintText.slice(tokenPos + CONFIRM_TOKEN.length)
      if (before) {
        const preSpan = document.createElement('span')
        preSpan.textContent = before
        inputHint.appendChild(preSpan)
      }
      const confirmWord = document.createElement('strong')
      confirmWord.textContent = CONFIRM_TOKEN
      inputHint.appendChild(confirmWord)
      if (after) {
        const postSpan = document.createElement('span')
        postSpan.textContent = after
        inputHint.appendChild(postSpan)
      }
    } else {
      const preSpan = document.createElement('span')
      preSpan.textContent = hintText ? `${hintText} ` : ''
      const confirmWord = document.createElement('strong')
      confirmWord.textContent = CONFIRM_TOKEN
      inputHint.appendChild(preSpan)
      inputHint.appendChild(confirmWord)
    }
    gateBox.appendChild(inputHint)
    gateBox.appendChild(prodTextInput)
  }

  body.appendChild(gateBox)
  modal.appendChild(body)

  // Modal Actions
  const actions = document.createElement('div')
  actions.className = 'datanoa-modal-actions'

  const cancelBtn = document.createElement('button')
  cancelBtn.type = 'button'
  cancelBtn.className = 'datanoa-btn datanoa-danger-cancel-btn'
  cancelBtn.textContent = t('common.cancel')

  const executeBtn = document.createElement('button')
  executeBtn.type = 'button'
  executeBtn.className = 'datanoa-btn datanoa-btn-danger-solid datanoa-danger-execute-btn'
  executeBtn.textContent = t('studio.danger.executeAnyway')
  executeBtn.disabled = true

  actions.appendChild(cancelBtn)
  actions.appendChild(executeBtn)
  modal.appendChild(actions)

  const isGateSatisfied = (): boolean =>
    isProd
      ? confirmCheckbox.checked && (prodTextInput?.value ?? '').trim() === CONFIRM_TOKEN
      : confirmCheckbox.checked

  let settled = false
  const triggerConfirm = (): void => {
    if (settled || !isGateSatisfied()) return
    settled = true
    executeBtn.disabled = true
    ctx.closeModal()
    ctx.onConfirm()
  }

  const updateGate = (): void => {
    executeBtn.disabled = settled || !isGateSatisfied()
  }

  confirmCheckbox.addEventListener('change', updateGate)
  if (prodTextInput) {
    prodTextInput.addEventListener('input', updateGate)
    prodTextInput.addEventListener('keydown', (e: KeyboardEvent) => {
      if (!e.isComposing && e.key === 'Enter' && isGateSatisfied()) {
        e.preventDefault()
        triggerConfirm()
      }
    })
  }

  cancelBtn.addEventListener('click', () => {
    ctx.closeModal()
  })

  executeBtn.addEventListener('click', () => {
    triggerConfirm()
  })

  // Mount modal
  ctx.mountModal(modal)
  cancelBtn.focus()
}
