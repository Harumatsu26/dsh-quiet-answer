/**
 * 静答 (Quiet Answer) — the browser half of dsh-quiet-answer.
 *
 * Two surfaces:
 *
 * 1. A composer chip labelled 「仅回答」 plus a small gear beside it. The chip
 *    toggles the mode through `/quiet`; the gear opens the preferences panel.
 * 2. The preferences panel itself, rendered into `shell.overlay` so its fixed
 *    backdrop escapes the composer's stacking context. It talks to this
 *    plugin's own Host route (`/quiet-answer/config`) — the settings do not
 *    live in DSH's settings service, so the panel works even where that
 *    service does not serve bundle rows.
 *
 * No Harness Client package is imported: the controls are plain React elements
 * styled with the host's `--dsw-alias-*` tokens.
 */
window.__ModuleLoader__.load({
  id: 'dsh-quiet-answer',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** Host route serving the preferences (same origin as the page). */
    const ENDPOINT = '/quiet-answer/config'

    const DICTIONARIES = {
      zh: {
        label: '仅回答',
        onTitle: '仅回答已开启：只回答，不改文件、不执行写入命令（只读查看与只读命令可用）— 点击关闭',
        offTitle: '仅回答：只回答、不动手（可查资料、跑只读命令，但不变更工作区）— 点击开启',
        settingsTitle: '仅回答设置',
        settingsHint: '这些设置对当前 DeepSeek Harness 全局生效。',
        sectionTitle: '仅回答模式',
        sectionDescription: '控制开启「仅回答」后的行为：是否允许联网、是否禁用全部工具，以及回答风格。',
        webSearchTitle: '允许联网搜索',
        webSearchDescription: '开启后保留网页搜索、网页读取和文献检索。关闭则完全离线，只依据对话内容与模型已有知识回答。',
        noToolsTitle: '禁用所有工具（含 skill）',
        noToolsDescription: '最严格的仅回答：不能读文件、不能调技能，任何工具调用都会被拒绝。',
        styleTitle: '回答风格提示词',
        styleDescription: '追加到仅回答模式的系统提示，例如「先给结论，再列要点，不超过 300 字」。留空使用默认风格。',
        placeholder: '例如：先给结论，再给要点；尽量简洁',
        save: '保存',
        saving: '保存中…',
        close: '关闭',
        saved: '已保存',
        failed: '保存失败',
        loading: '读取中…',
        loadFailed: '读取设置失败，请重启 DeepSeek Harness 后重试。',
        open: '仅回答设置',
      },
      en: {
        label: 'Answer only',
        onTitle: 'Answer-only is on: replies only, no file changes or commands — click to turn off',
        offTitle: 'Answer-only: reply only, no workspace changes (may still look things up) — click to turn on',
        settingsTitle: 'Answer-only settings',
        settingsHint: 'These settings apply to this DeepSeek Harness installation.',
        sectionTitle: 'Answer-only mode',
        sectionDescription: 'Behaviour while the mode is on: network access, whether every tool is disabled, and the reply style.',
        webSearchTitle: 'Allow web access',
        webSearchDescription: 'Keep web search, page reads and literature search while answering. Off makes the mode fully offline.',
        noToolsTitle: 'Disable all tools (including skills)',
        noToolsDescription: 'The strictest reading of "just answer": no tool calls at all, not even reading files.',
        styleTitle: 'Reply style prompt',
        styleDescription: 'Appended to the mode\u2019s system prompt, e.g. "Lead with the conclusion, then bullets, under 300 words."',
        placeholder: 'e.g. Lead with the conclusion, keep it short',
        save: 'Save',
        saving: 'Saving…',
        close: 'Close',
        saved: 'Saved',
        failed: 'Could not save',
        loading: 'Loading…',
        loadFailed: 'Could not read the settings. Restart DeepSeek Harness and try again.',
        open: 'Answer-only settings',
      },
    }

    const STYLE = `
.dsh-quiet-group{display:inline-flex;align-items:center;gap:2px}
.dsh-quiet-chip{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 8px;border:none;border-radius:var(--dsw-radius-sm,6px);outline:none;background:transparent;color:var(--dsw-alias-label-secondary,#6b7280);font-size:12px;line-height:20px;font-weight:500;white-space:nowrap;cursor:pointer}
@media (hover:hover){.dsh-quiet-chip:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}}
.dsh-quiet-chip:focus-visible{box-shadow:0 0 0 2px var(--dsw-focus-ring-color,#3f6cf5)}
.dsh-quiet-chip:disabled{color:var(--dsw-alias-label-dimmed,#9ca3af);cursor:default}
.dsh-quiet-chip[aria-pressed="true"]{color:var(--dsw-alias-state-business-primary,#3f6cf5);background:var(--dsw-alias-state-business-primary-soft,rgba(63,108,245,.12))}
.dsh-quiet-dot{width:6px;height:6px;border-radius:50%;background:currentColor;opacity:.35;flex:none}
.dsh-quiet-chip[aria-pressed="true"] .dsh-quiet-dot{opacity:1}
.dsh-quiet-gear{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;border:none;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-tertiary,#9ca3af);font-size:13px;line-height:1;cursor:pointer}
@media (hover:hover){.dsh-quiet-gear:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-secondary,#6b7280)}}
.dsh-quiet-scrim{position:fixed;inset:0;background:rgba(0,0,0,.42);display:flex;align-items:center;justify-content:center;z-index:2147483000}
.dsh-quiet-card{box-sizing:border-box;width:min(520px,calc(100vw - 32px));max-height:calc(100vh - 64px);overflow:auto;padding:22px 22px 18px;border-radius:12px;background:var(--dsw-alias-bg-l1,#fff);color:inherit;box-shadow:0 18px 48px rgba(0,0,0,.28)}
.dsh-quiet-head{display:flex;flex-direction:column;gap:4px;margin-bottom:6px}
.dsh-quiet-headTitle{font-size:16px;line-height:24px;font-weight:600}
.dsh-quiet-headDesc{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#6b7280)}
.dsh-quiet-row{display:flex;align-items:center;justify-content:space-between;gap:20px;padding:14px 0;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(127,127,127,.2))}
.dsh-quiet-rowText{display:flex;flex-direction:column;gap:4px;min-width:0}
.dsh-quiet-rowTitle{font-size:14px;line-height:20px}
.dsh-quiet-rowDesc{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#6b7280)}
.dsh-quiet-switch{position:relative;flex:none;width:36px;height:20px;border-radius:999px;border:none;cursor:pointer;background:var(--dsw-alias-border-l2,rgba(127,127,127,.35));transition:background .12s ease}
.dsh-quiet-switch[aria-checked="true"]{background:var(--dsw-alias-state-business-primary,#3f6cf5)}
.dsh-quiet-switch:disabled{opacity:.5;cursor:default}
.dsh-quiet-knob{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;transition:transform .12s ease;box-shadow:0 1px 2px rgba(0,0,0,.25)}
.dsh-quiet-switch[aria-checked="true"] .dsh-quiet-knob{transform:translateX(16px)}
.dsh-quiet-styleCol{display:flex;flex-direction:column;gap:8px;padding-top:14px}
.dsh-quiet-input{width:100%;box-sizing:border-box;min-height:76px;resize:vertical;padding:8px 10px;border-radius:var(--dsw-radius-sm,6px);border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));background:var(--dsw-alias-bg-l2,transparent);color:inherit;font:inherit;font-size:13px;line-height:20px}
.dsh-quiet-input:focus{outline:none;box-shadow:0 0 0 2px var(--dsw-focus-ring-color,#3f6cf5)}
.dsh-quiet-actions{display:flex;align-items:center;gap:10px;margin-top:16px}
.dsh-quiet-btn{padding:6px 14px;border-radius:var(--dsw-radius-sm,6px);border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));background:transparent;color:inherit;font-size:13px;line-height:20px;cursor:pointer}
.dsh-quiet-btn:disabled{opacity:.5;cursor:default}
.dsh-quiet-btnPrimary{background:var(--dsw-alias-state-business-primary,#3f6cf5);border-color:transparent;color:#fff}
.dsh-quiet-btnGhost{margin-left:auto}
.dsh-quiet-note{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#6b7280)}
`

    /**
     * Panel visibility shared by the session-scoped chip and the root-scoped
     * overlay: both live in this one module instance.
     */
    const panel = {
      open: false,
      listeners: new Set(),
      subscribe(listener) {
        panel.listeners.add(listener)
        return () => { panel.listeners.delete(listener) }
      },
      set(next) {
        if (panel.open === next) return
        panel.open = next
        for (const listener of [...panel.listeners]) listener(next)
      },
    }

    /** Read the preferences from the Host route. */
    async function loadSettings() {
      const response = await fetch(ENDPOINT, { headers: { accept: 'application/json' } })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return await response.json()
    }

    /** Persist one or more preference fields. */
    async function saveSettings(patch) {
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(patch),
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return await response.json()
    }

    /** A labelled switch row. */
    function SwitchRow({ title, description, checked, disabled, onToggle }) {
      return h('div', { className: 'dsh-quiet-row' },
        h('div', { className: 'dsh-quiet-rowText' },
          h('div', { className: 'dsh-quiet-rowTitle' }, title),
          h('div', { className: 'dsh-quiet-rowDesc' }, description)),
        h('button', {
          type: 'button',
          role: 'switch',
          className: 'dsh-quiet-switch',
          'aria-checked': checked ? 'true' : 'false',
          'aria-label': title,
          disabled,
          onClick: () => onToggle(!checked),
        }, h('span', { className: 'dsh-quiet-knob' })))
    }

    /** The preferences modal. */
    function SettingsPanel({ t }) {
      const [open, setOpen] = React.useState(panel.open)
      const [settings, setSettings] = React.useState(null)
      const [style, setStyle] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [notice, setNotice] = React.useState(null)
      const [failed, setFailed] = React.useState(false)

      React.useEffect(() => panel.subscribe(setOpen), [])

      React.useEffect(() => {
        if (!open) return undefined
        let cancelled = false
        setFailed(false)
        setNotice(null)
        loadSettings()
          .then((loaded) => {
            if (cancelled) return
            setSettings(loaded)
            setStyle(typeof loaded.stylePrompt === 'string' ? loaded.stylePrompt : '')
          })
          .catch(() => { if (!cancelled) setFailed(true) })
        return () => { cancelled = true }
      }, [open])

      React.useEffect(() => {
        if (!open) return undefined
        const onKey = (event) => { if (event.key === 'Escape') panel.set(false) }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [open])

      if (!open) return null

      const commit = (patch) => {
        setBusy(true)
        setNotice(null)
        saveSettings(patch)
          .then((saved) => {
            setSettings(saved)
            setStyle(typeof saved.stylePrompt === 'string' ? saved.stylePrompt : '')
            setNotice('saved')
          })
          .catch(() => { setNotice('failed') })
          .then(() => { setBusy(false) })
      }

      const body = failed
        ? h('div', { className: 'dsh-quiet-note' }, t('loadFailed'))
        : settings === null
          ? h('div', { className: 'dsh-quiet-note' }, t('loading'))
          : h(React.Fragment, null,
            h(SwitchRow, {
              title: t('webSearchTitle'),
              description: t('webSearchDescription'),
              checked: settings.allowWebSearch !== false,
              disabled: busy,
              onToggle: next => commit({ ...settings, allowWebSearch: next }),
            }),
            h(SwitchRow, {
              title: t('noToolsTitle'),
              description: t('noToolsDescription'),
              checked: settings.disableTools === true,
              disabled: busy,
              onToggle: next => commit({ ...settings, disableTools: next }),
            }),
            h('div', { className: 'dsh-quiet-styleCol' },
              h('div', { className: 'dsh-quiet-rowTitle' }, t('styleTitle')),
              h('div', { className: 'dsh-quiet-rowDesc' }, t('styleDescription')),
              h('textarea', {
                className: 'dsh-quiet-input',
                value: style,
                placeholder: t('placeholder'),
                rows: 3,
                disabled: busy,
                onChange: event => setStyle(event.target.value),
              }),
              h('div', { className: 'dsh-quiet-actions' },
                h('button', {
                  type: 'button',
                  className: 'dsh-quiet-btn dsh-quiet-btnPrimary',
                  disabled: busy || style === settings.stylePrompt,
                  onClick: () => commit({ ...settings, stylePrompt: style }),
                }, busy ? t('saving') : t('save')),
                notice === null ? null : h('span', { className: 'dsh-quiet-note' }, t(notice)))))

      return h('div', {
        className: 'dsh-quiet-scrim',
        role: 'presentation',
        onMouseDown: (event) => { if (event.target === event.currentTarget) panel.set(false) },
      }, h('div', {
        className: 'dsh-quiet-card',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t('settingsTitle'),
      },
      h('div', { className: 'dsh-quiet-head' },
        h('div', { className: 'dsh-quiet-headTitle' }, t('settingsTitle')),
        h('div', { className: 'dsh-quiet-headDesc' }, t('settingsHint'))),
      body,
      h('div', { className: 'dsh-quiet-actions' },
        h('button', {
          type: 'button',
          className: 'dsh-quiet-btn dsh-quiet-btnGhost',
          onClick: () => panel.set(false),
        }, t('close')))))
    }

    /** The composer chip plus its settings gear. */
    function QuietChip({ useProjection, toggle, t }) {
      const projection = useProjection('quietAnswer')
      const projected = projection !== undefined && projection !== null && projection.active === true
      const [optimistic, setOptimistic] = React.useState(null)
      const [busy, setBusy] = React.useState(false)
      const busyRef = React.useRef(false)
      const active = optimistic === null ? projected : optimistic

      React.useEffect(() => { setOptimistic(null) }, [projected])

      const onClick = React.useCallback(() => {
        if (busyRef.current) return
        busyRef.current = true
        setBusy(true)
        setOptimistic(!active)
        Promise.resolve()
          .then(() => toggle())
          .catch(() => { setOptimistic(null) })
          .then(() => {
            busyRef.current = false
            setBusy(false)
          })
      }, [active, toggle])

      return h(React.Fragment, null,
        h('style', { key: 's' }, STYLE),
        h('span', { key: 'g', className: 'dsh-quiet-group' },
          h('button', {
            type: 'button',
            className: 'dsh-quiet-chip',
            'aria-pressed': active ? 'true' : 'false',
            'aria-label': active ? t('onTitle') : t('offTitle'),
            title: active ? t('onTitle') : t('offTitle'),
            disabled: busy,
            onClick,
          },
          h('span', { className: 'dsh-quiet-dot', 'aria-hidden': 'true' }),
          h('span', null, t('label'))),
          h('button', {
            type: 'button',
            className: 'dsh-quiet-gear',
            'aria-label': t('open'),
            title: t('open'),
            onClick: () => panel.set(true),
          }, '\u2699')))
    }

    /** Submit `/quiet` through the live session binding. */
    const toggleFor = (ctx, sessionId) => async () => {
      const live = ctx.sessions.binding(sessionId)
      if (live === undefined) throw new Error('quiet-answer: session is unavailable')
      const result = await live.session.command('/quiet')
      if (result !== undefined && result.ok === false) {
        throw new Error(`quiet-answer: ${result.error?.code ?? 'command failed'}`)
      }
      return undefined
    }

    return {
      inject: ['slots', 'sessions', 'locale'],
      apply(ctx) {
        ctx.effect(
          () => ctx.locale.register('quiet-answer', DICTIONARIES),
          'quiet-answer: dictionaries',
        )
        const t = ctx.locale.bind('quiet-answer')

        ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left',
          id: 'quiet-answer',
          order: -10,
          locale: 'quiet-answer',
          inject: (sessionId) => ({ toggle: toggleFor(ctx, sessionId) }),
        }, QuietChip))

        // The panel lives at root scope so its fixed backdrop is not contained
        // by the composer's stacking context.
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'quiet-answer-panel',
          locale: 'quiet-answer',
        }, () => h(SettingsPanel, { t })))
      },
    }
  },
})
