// src/panel/panel-feedback-palette.js
// Side Panel Feedback / Issue Report Modal, Keyboard Shortcuts Modal, and Command Palette (Ctrl+K)

import {
  DATANOA_VERSION,
  ENGINE_BY_ID,
  sanitizeFeedbackError,
  buildPanelFeedbackMarkdown,
  buildGithubIssueUrl,
} from './panel-core.js'
import { $ } from './panel-utils.js'
import { t } from '../shared-i18n.js'

function normalizeSearchFold(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u0110\u0111]/g, 'd')
    .toLowerCase()
}

export function createPanelFeedbackAndPaletteController(ctx) {
  const {
    state,
    getActiveConn,
    closeContextMenu,
    closeDataColsPopover,
    closePanelComboPopover,
    resetConnectionForm,
    setFormDriver,
    getNewConnectionDriver,
    setFormOpen,
    openFullStudio,
    switchTab,
    formatSqlInEditor,
    openSqlFindReplace,
    openSavedQueriesModal,
    openCreateTableModal,
    refreshConnections,
    copyText,
    showBanner,
    onThemeToggled,
    openLanguagePicker,
    openLogsModal,
    openMcpModal,
  } = ctx

  let feedbackKind = 'bug'
  let cmdPaletteActiveIdx = 0
  let filteredPaletteCommands = []

  function detectPanelOrcaApiVersion() {
    const api = window.orca?.api
    if (api && typeof api.major === 'number') {
      return typeof api.minor === 'number' ? `v${api.major}.${api.minor}` : `v${api.major}`
    }
    return 'v1'
  }

  function detectPanelPlatform() {
    const nav = typeof navigator !== 'undefined' ? navigator : null
    const label = nav?.userAgentData?.platform || nav?.platform || ''
    return String(label).trim() || 'unknown'
  }

  function getPanelFeedbackPayload() {
    const conn = getActiveConn()
    return {
      kind: feedbackKind,
      title: $('feedbackTitleInput')?.value || '',
      description: $('feedbackDescInput')?.value || '',
      driver: conn?.driver || '',
      tab: state.tab || 'explorer',
      readOnly: Boolean(conn?.readOnly),
      orcaApi: detectPanelOrcaApiVersion(),
      platform: detectPanelPlatform(),
      lastError: state.lastError || '',
      version: DATANOA_VERSION,
    }
  }

  function renderFeedbackDiagnostics() {
    const grid = $('feedbackDiagGrid')
    if (!grid) return
    const payload = getPanelFeedbackPayload()
    const eng = payload.driver ? ENGINE_BY_ID[payload.driver] : null
    const engineText = eng ? `${eng.label} (${eng.id})` : t('common.none')
    const safeErr = sanitizeFeedbackError(payload.lastError)
    const items = [
      [t('panel.feedback.diagPlugin'), `Datanoa v${DATANOA_VERSION}`],
      [t('panel.feedback.diagApi'), payload.orcaApi],
      [t('panel.feedback.diagSurface'), t('panel.feedback.diagSurfaceVal')],
      [t('panel.feedback.diagEngine'), engineText],
      [t('panel.feedback.diagTab'), payload.tab],
      [t('panel.feedback.diagReadOnly'), payload.readOnly ? t('common.yes') : t('common.no')],
      [t('panel.feedback.diagPlatform'), payload.platform],
    ]
    if (feedbackKind === 'bug' && safeErr) {
      items.push([
        t('panel.feedback.diagLastError'),
        safeErr.length > 44 ? `${safeErr.slice(0, 41)}...` : safeErr,
      ])
    }
    grid.textContent = ''
    for (const [k, v] of items) {
      const cell = document.createElement('div')
      cell.style.overflow = 'hidden'
      cell.style.textOverflow = 'ellipsis'
      cell.style.whiteSpace = 'nowrap'
      const strong = document.createElement('strong')
      strong.style.color = 'var(--t1)'
      strong.textContent = `${k}: `
      const span = document.createElement('span')
      span.textContent = v
      cell.append(strong, span)
      grid.appendChild(cell)
    }
  }

  function setFeedbackKind(nextKind) {
    feedbackKind = nextKind === 'feature' ? 'feature' : 'bug'
    $('feedbackKindBugBtn')?.classList.toggle('active', feedbackKind === 'bug')
    $('feedbackKindFeatureBtn')?.classList.toggle('active', feedbackKind === 'feature')
    if ($('feedbackDescLabel')) {
      $('feedbackDescLabel').textContent =
        feedbackKind === 'feature'
          ? t('panel.feedback.descFeatureLabel')
          : t('panel.feedback.descBugLabel')
    }
    if ($('feedbackTitleInput')) {
      $('feedbackTitleInput').placeholder =
        feedbackKind === 'feature'
          ? t('panel.feedback.titleFeaturePlaceholder')
          : t('panel.feedback.titleBugPlaceholder')
    }
    renderFeedbackDiagnostics()
  }

  function openFeedbackModal(initialKind = 'bug') {
    closeContextMenu()
    closeDataColsPopover()
    closePanelComboPopover()
    setFeedbackKind(initialKind)
    const modal = $('feedbackModal')
    if (!modal) return
    modal.hidden = false
    $('feedbackTitleInput')?.focus()
  }

  function closeFeedbackModal() {
    const modal = $('feedbackModal')
    if (modal) modal.hidden = true
  }

  function openShortcutsModal() {
    closeContextMenu()
    closeDataColsPopover()
    const modal = $('shortcutsModal')
    if (modal) modal.hidden = false
  }

  function closeShortcutsModal() {
    const modal = $('shortcutsModal')
    if (modal) modal.hidden = true
  }

  function getPanelPaletteCommands() {
    return [
      {
        label: t('panel.palette.cmd.reportBug'),
        kbd: 'GitHub',
        keywords: `${t('panel.palette.cmd.reportBugKeywords')} feedback bug issue report feature request github support`, // i18n-ignore: Bilingual English fallback aliases for cross-locale Command Palette matching
        run: () => openFeedbackModal('bug'),
      },
      {
        label: t('panel.palette.cmd.requestFeature'),
        kbd: 'GitHub',
        keywords: `${t('panel.palette.cmd.requestFeatureKeywords')} feature request enhancement suggestion feedback github`, // i18n-ignore: Bilingual English fallback aliases for cross-locale Command Palette matching
        run: () => openFeedbackModal('feature'),
      },
      {
        label: t('panel.palette.cmd.newConnection'),
        kbd: `+ ${t('panel.header.connect')}`,
        keywords: `${t('panel.palette.cmd.newConnectionKeywords')} connect new database server sqlite postgres mysql mariadb cockroach clickhouse redis libsql`, // i18n-ignore: Bilingual English fallback aliases for cross-locale Command Palette matching
        run: () => {
          resetConnectionForm()
          setFormDriver?.(getNewConnectionDriver?.() || 'sqlite', true)
          setFormOpen(true)
        },
      },
      {
        label: t('panel.palette.cmd.openStudio'),
        kbd: t('panel.header.studio'),
        keywords: `${t('panel.palette.cmd.openStudioKeywords')} studio fullscreen editor tab open`, // i18n-ignore: Bilingual English fallback aliases for cross-locale Command Palette matching
        run: () => void openFullStudio(),
      },
      {
        label: t('panel.palette.cmd.tabExplorer'),
        kbd: t('panel.tabs.explorer'),
        keywords: `${t('panel.palette.cmd.tabExplorerKeywords')} explorer tree schema tables connections`, // i18n-ignore: Bilingual English fallback aliases for cross-locale Command Palette matching
        run: () => switchTab('explorer'),
      },
      {
        label: t('panel.palette.cmd.tabData'),
        kbd: t('panel.tabs.data'),
        keywords: `${t('panel.palette.cmd.tabDataKeywords')} data grid browse rows table`, // i18n-ignore: Bilingual English fallback aliases for cross-locale Command Palette matching
        run: () => switchTab('data'),
      },
      {
        label: t('panel.palette.cmd.tabSql'),
        kbd: t('panel.tabs.sql'),
        keywords: `${t('panel.palette.cmd.tabSqlKeywords')} sql query console editor execute`, // i18n-ignore: Bilingual English fallback aliases for cross-locale Command Palette matching
        run: () => switchTab('sql'),
      },
      {
        label: t('panel.palette.cmd.tabSchema'),
        kbd: t('panel.tabs.schema'),
        keywords: `${t('panel.palette.cmd.tabSchemaKeywords')} schema structure columns indexes foreign keys ddl`, // i18n-ignore: Bilingual English fallback aliases for cross-locale Command Palette matching
        run: () => switchTab('structure'),
      },
      {
        label: t('panel.palette.cmd.formatSql'),
        kbd: 'Shift+Alt+F',
        keywords: `${t('panel.palette.cmd.formatSqlKeywords')} format prettify sql query indent`, // i18n-ignore: Bilingual English fallback aliases for cross-locale Command Palette matching
        run: () => {
          switchTab('sql')
          formatSqlInEditor()
        },
      },
      ...(typeof openSqlFindReplace === 'function'
        ? [
            {
              label: t('panel.palette.cmd.findSql'),
              kbd: 'Ctrl+F',
              keywords: `${t('panel.palette.cmd.findSqlKeywords')} find search replace sql editor query`, // i18n-ignore: Bilingual English fallback aliases for cross-locale Command Palette matching
              run: () => {
                switchTab('sql')
                openSqlFindReplace()
              },
            },
          ]
        : []),
      ...(typeof openSavedQueriesModal === 'function'
        ? [
            {
              label: t('panel.palette.cmd.savedQueries'),
              kbd: t('panel.sql.savedBtn'),
              keywords: `${t('panel.palette.cmd.savedQueriesKeywords')} saved queries snippets library favorites sql`, // i18n-ignore: Bilingual English fallback aliases for cross-locale Command Palette matching
              run: () => {
                switchTab('sql')
                openSavedQueriesModal()
              },
            },
          ]
        : []),
      {
        label: t('panel.palette.cmd.createTable'),
        kbd: '+ Table', // i18n-ignore: Keyboard/action keycap badge
        keywords: `${t('panel.palette.cmd.createTableKeywords')} create new table ddl schema`, // i18n-ignore: Bilingual English fallback aliases for cross-locale Command Palette matching
        run: () => openCreateTableModal(),
      },
      {
        label: t('panel.palette.cmd.refreshAll'),
        kbd: t('common.refresh'),
        keywords: `${t('panel.palette.cmd.refreshAllKeywords')} refresh reload connections schema`, // i18n-ignore: Bilingual English fallback aliases for cross-locale Command Palette matching
        run: () => void refreshConnections(),
      },
      {
        label: t('panel.palette.cmd.shortcuts'),
        kbd: 'Ctrl+/',
        keywords: `${t('panel.palette.cmd.shortcutsKeywords')} keyboard shortcuts help cheatsheet`, // i18n-ignore: Bilingual English fallback aliases for cross-locale Command Palette matching
        run: () => openShortcutsModal(),
      },
      ...(typeof openLogsModal === 'function'
        ? [
            {
              label: t('panel.palette.cmd.logs'),
              kbd: '',
              keywords: `${t('panel.palette.cmd.logsKeywords')} logs console debug diagnostics worker error`, // i18n-ignore: Bilingual English fallback aliases for cross-locale Command Palette matching
              run: () => openLogsModal(),
            },
          ]
        : []),
      ...(typeof openMcpModal === 'function'
        ? [
            {
              label: t('panel.palette.cmd.mcp'),
              kbd: 'MCP', // i18n-ignore: Protocol acronym badge
              keywords: `${t('panel.palette.cmd.mcpKeywords')} mcp local server agent tools token clients`, // i18n-ignore: Bilingual English fallback aliases for cross-locale Command Palette matching
              run: () => openMcpModal(),
            },
          ]
        : []),
      {
        label: t('panel.palette.cmd.toggleTheme'),
        kbd: 'Theme', // i18n-ignore: Command badge token
        keywords: `${t('panel.palette.cmd.toggleThemeKeywords')} toggle theme light dark appearance mode color scheme`, // i18n-ignore: Bilingual English fallback aliases for cross-locale Command Palette matching
        run: () => {
          const isLight = !document.documentElement.classList.contains('light')
          document.documentElement.classList.toggle('light', isLight)
          document.documentElement.classList.toggle('dark', !isLight)
          document.documentElement.dataset.themeOverride = isLight ? 'light' : 'dark'
          document.body?.classList.toggle('light', isLight)
          document.body?.classList.toggle('dark', !isLight)
          if (typeof onThemeToggled === 'function') {
            onThemeToggled(isLight)
          }
        },
      },
      {
        label: t('common.language.switchCommand'),
        kbd: '',
        keywords: `${t('common.language.switchKeywords')} switch ui language locale translate i18n`, // i18n-ignore: Bilingual English fallback aliases for cross-locale Command Palette matching
        run: () => {
          if (typeof openLanguagePicker === 'function') {
            openLanguagePicker()
          }
        },
      },
    ]
  }

  function renderCmdPaletteList() {
    const listEl = $('cmdPaletteList')
    if (!listEl) return
    const q = normalizeSearchFold(String($('cmdPaletteInput')?.value || '').trim())
    const all = getPanelPaletteCommands()
    filteredPaletteCommands = q
      ? all.filter(
          (c) =>
            normalizeSearchFold(c.label).includes(q) ||
            normalizeSearchFold(c.keywords).includes(q)
        )
      : all
    if (cmdPaletteActiveIdx >= filteredPaletteCommands.length) {
      cmdPaletteActiveIdx = Math.max(0, filteredPaletteCommands.length - 1)
    }
    listEl.textContent = ''
    if (filteredPaletteCommands.length === 0) {
      const empty = document.createElement('div')
      empty.style.padding = '10px 8px'
      empty.style.fontSize = '11.5px'
      empty.style.color = 'var(--t3)'
      empty.textContent = t('panel.palette.noMatches')
      listEl.appendChild(empty)
      return
    }
    filteredPaletteCommands.forEach((cmd, idx) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `cmd-palette-item${idx === cmdPaletteActiveIdx ? ' active' : ''}`
      const lbl = document.createElement('span')
      lbl.textContent = cmd.label
      btn.appendChild(lbl)
      if (cmd.kbd) {
        const kbd = document.createElement('kbd')
        kbd.className = 'cmd-palette-kbd'
        kbd.textContent = cmd.kbd
        btn.appendChild(kbd)
      }
      btn.addEventListener('click', () => {
        closeCmdPaletteModal()
        cmd.run()
      })
      listEl.appendChild(btn)
    })
  }

  function openCmdPaletteModal() {
    closeContextMenu()
    closeDataColsPopover()
    closePanelComboPopover()
    const modal = $('cmdPaletteModal')
    if (!modal) return
    cmdPaletteActiveIdx = 0
    if ($('cmdPaletteInput')) $('cmdPaletteInput').value = ''
    renderCmdPaletteList()
    modal.hidden = false
    $('cmdPaletteInput')?.focus()
  }

  function closeCmdPaletteModal() {
    const modal = $('cmdPaletteModal')
    if (modal) modal.hidden = true
  }

  function bindEvents() {
    $('feedbackBtn')?.addEventListener('click', () => openFeedbackModal('bug'))
    $('feedbackKindBugBtn')?.addEventListener('click', () => setFeedbackKind('bug'))
    $('feedbackKindFeatureBtn')?.addEventListener('click', () => setFeedbackKind('feature'))
    $('feedbackCancelBtn')?.addEventListener('click', closeFeedbackModal)
    $('feedbackModal')?.addEventListener('click', (e) => {
      if (e.target === $('feedbackModal')) closeFeedbackModal()
    })
    $('feedbackCopyBtn')?.addEventListener('click', (e) => {
      const md = buildPanelFeedbackMarkdown(getPanelFeedbackPayload())
      void copyText(md, t('panel.feedback.copiedMsg'), e.currentTarget)
    })
    $('feedbackOpenGithubBtn')?.addEventListener('click', async (e) => {
      const payload = getPanelFeedbackPayload()
      const markdownBody = buildPanelFeedbackMarkdown(payload)
      const url = buildGithubIssueUrl({
        kind: payload.kind,
        title: payload.title,
        markdownBody,
      })
      const btn = e.currentTarget
      try {
        if (window.orca?.shell?.openExternal) {
          const res = await window.orca.shell.openExternal(url)
          if (res && res.opened) {
            closeFeedbackModal()
            showBanner(t('panel.feedback.openedMsg'), 'success')
            return
          }
          if (res && res.reason === 'cancelled') {
            return
          }
        }
        const win =
          typeof window.open === 'function'
            ? window.open(url, '_blank', 'noopener,noreferrer')
            : null
        if (win) {
          closeFeedbackModal()
          showBanner(t('panel.feedback.openedMsg'), 'success')
          return
        }
      } catch {}
      await copyText(
        markdownBody,
        t('panel.feedback.copiedFallbackMsg'),
        btn
      )
    })

    $('shortcutsBtn')?.addEventListener('click', openShortcutsModal)
    $('shortcutsCloseBtn')?.addEventListener('click', closeShortcutsModal)
    $('shortcutsModal')?.addEventListener('click', (e) => {
      if (e.target === $('shortcutsModal')) closeShortcutsModal()
    })

    $('cmdPaletteModal')?.addEventListener('click', (e) => {
      if (e.target === $('cmdPaletteModal')) closeCmdPaletteModal()
    })
    $('cmdPaletteInput')?.addEventListener('input', () => {
      cmdPaletteActiveIdx = 0
      renderCmdPaletteList()
    })
    $('cmdPaletteInput')?.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        if (filteredPaletteCommands.length > 0) {
          cmdPaletteActiveIdx = (cmdPaletteActiveIdx + 1) % filteredPaletteCommands.length
          renderCmdPaletteList()
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        if (filteredPaletteCommands.length > 0) {
          cmdPaletteActiveIdx =
            (cmdPaletteActiveIdx - 1 + filteredPaletteCommands.length) %
            filteredPaletteCommands.length
          renderCmdPaletteList()
        }
      } else if (e.key === 'Enter') {
        e.preventDefault()
        const target = filteredPaletteCommands[cmdPaletteActiveIdx]
        if (target) {
          closeCmdPaletteModal()
          target.run()
        }
      }
    })
  }

  function refreshLocale() {
    if ($('feedbackModal') && !$('feedbackModal').hidden) {
      setFeedbackKind(feedbackKind)
      renderFeedbackDiagnostics()
    }
    if ($('cmdPaletteModal') && !$('cmdPaletteModal').hidden) {
      renderCmdPaletteList()
    }
  }

  return {
    openFeedbackModal,
    closeFeedbackModal,
    openShortcutsModal,
    closeShortcutsModal,
    openCmdPaletteModal,
    closeCmdPaletteModal,
    bindEvents,
    refreshLocale,
  }
}
