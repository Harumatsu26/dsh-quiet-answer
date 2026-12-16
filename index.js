/**
 * 静答模式 (Quiet Answer): a session-level read-only switch for DeepSeek
 * Harness, plus its deployment settings page.
 *
 * The mode keeps the session to answering: file reading, glob/grep, web and
 * literature reads, and asking the user. Tools that can mutate the workspace
 * are hidden with `tools.restrict({ deny })` on the agent's own scope, and a
 * `tools.guard()` on the same scope rejects any remaining call by pattern, so
 * the promise holds even for tools registered after the switch. A deny-list is
 * used deliberately: an allow-list must enumerate every read tool correctly or
 * it silently removes them.
 *
 * Three preferences are stored in this plugin's own JSON file rather than in
 * DSH's settings service. DSH derives its settings page only from a
 * schemastery schema on the Loader row and, for rows contributed by a bundle,
 * that page never became usable here; owning the file keeps the settings
 * independent of that pipeline. The browser half reads and writes them over a
 * route this plugin registers on the Host web server:
 *
 * - `allowWebSearch` — keep or drop web search/fetch while the mode is on.
 * - `disableTools` — answer with no tools at all (skills and every other tool
 *   included); the strictest reading of "just answer".
 * - `stylePrompt` — text appended to the mode's system-prompt section, so the
 *   reply style can be adjusted without touching code.
 *
 * State is derived from the session log (`command/run` / `command/done` for
 * the `quiet` command), so resume and fork restore the mode, and no new
 * session event type is introduced. A bare `/quiet` toggles; `/quiet on` and
 * `/quiet off` are explicit. The historical `/answer` spelling keeps working
 * so logs written by earlier versions still fold correctly.
 *
 * @module @local/dsh-quiet-answer
 */

import { promises as fsp } from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'

export const name = 'quiet-answer'
export const inject = ['commands', 'tools', 'systemPrompt']

/** Command spellings that toggle the mode; all of them are folded from the log. */
const COMMANDS = ['quiet', 'answer']

/** Current spelling offered in the command catalog. */
const COMMAND = 'quiet'

/** Stable definition id for the command catalog. */
const DEFINITION_ID = '@local/dsh-quiet-answer'

/** Defaults for the three preferences. */
const DEFAULT_SETTINGS = Object.freeze({
  allowWebSearch: true,
  disableTools: false,
  stylePrompt: '',
})

/** Route the browser half uses for both reading and writing the settings. */
const SETTINGS_ROUTE = '/quiet-answer/config'

/** Largest accepted settings body; the payload is three small fields. */
const MAX_BODY_BYTES = 16 * 1024

/** Longest accepted style prompt. */
const MAX_STYLE_PROMPT = 4000

/**
 * Resolve the settings file for this profile.
 * @param {object} ctx plugin context.
 * @returns {string} absolute path.
 */
function settingsFile(ctx) {
  const dir = ctx.get('profileContext')?.dir
    ?? process.env.DSH_PROFILE_DIR
    ?? path.join(os.homedir(), '.dsh')
  return path.join(dir, 'quiet-answer.json')
}

/**
 * Normalize one stored or posted value.
 * @param {unknown} raw candidate settings object.
 * @returns {{ allowWebSearch: boolean, disableTools: boolean, stylePrompt: string }}
 */
function normalizeSettings(raw) {
  const source = (raw !== null && typeof raw === 'object') ? raw : {}
  const style = typeof source.stylePrompt === 'string'
    ? source.stylePrompt.slice(0, MAX_STYLE_PROMPT)
    : DEFAULT_SETTINGS.stylePrompt
  return {
    allowWebSearch: typeof source.allowWebSearch === 'boolean'
      ? source.allowWebSearch
      : DEFAULT_SETTINGS.allowWebSearch,
    disableTools: typeof source.disableTools === 'boolean'
      ? source.disableTools
      : DEFAULT_SETTINGS.disableTools,
    stylePrompt: style,
  }
}

/**
 * Read the settings file, falling back to defaults for a missing or corrupt file.
 * @param {string} file absolute path.
 * @returns {Promise<{settings: object, mtimeMs: number}>} parsed settings and the file mtime.
 */
async function readSettings(file) {
  try {
    const [text, stat] = await Promise.all([fsp.readFile(file, 'utf8'), fsp.stat(file)])
    return { settings: normalizeSettings(JSON.parse(text)), mtimeMs: stat.mtimeMs }
  } catch {
    return { settings: { ...DEFAULT_SETTINGS }, mtimeMs: -1 }
  }
}

/**
 * Write settings atomically so a crash never leaves a half-written file.
 * @param {string} file absolute path.
 * @param {object} settings normalized settings.
 * @returns {Promise<object>} the stored settings.
 */
async function writeSettings(file, settings) {
  await fsp.mkdir(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  await fsp.writeFile(tmp, `${JSON.stringify(settings, null, 2)}\n`, 'utf8')
  await fsp.rename(tmp, file)
  return settings
}

/**
 * Tools that CANNOT change the workspace or the machine. Used by the guard for
 * fast rejection of writes and by the audit helper. NOT used as a `restrict`
 * allow-list — see the deny-list note above.
 */
const READ_ONLY_TOOLS = new Set([
  // File and workspace inspection.
  'read',
  'read_image',
  'glob',
  'grep',
  'working_directory',
  'load_workspace_dependencies',
  'skill',
  // Session and harness inspection.
  'session_search',
  'session_trace',
  'session_event_search',
  'session_event_read',
  'session_event_trace',
  'get_goal',
  'list_subagent_models',
  'job_list',
  'job_output',
  'wait_agent',
  // Web reads (dropped when allowWebSearch is off).
  'web_search',
  'web_fetch',
  // AI4Scholar literature reads: the search, read, and citation-graph path
  // stays visible so journal questions keep their answer quality; the batch,
  // author-batch, patent and preprint families are denied instead.
  'search_papers',
  'search_semantic',
  'search_semantic_authors',
  'search_semantic_paper_match',
  'search_semantic_snippets',
  'search_pubmed',
  'search_arxiv',
  'search_chinese',
  'search_google_scholar_profiles',
  'get_semantic_paper_detail',
  'get_semantic_citations',
  'get_semantic_references',
  'get_semantic_author_detail',
  'get_semantic_author_papers',
  'get_semantic_recommendations',
  'get_semantic_recommendations_for_paper',
  'get_pubmed_paper_detail',
  'get_pubmed_citations',
  'get_pubmed_related',
  'get_google_scholar_citation',
  'get_google_scholar_author',
  'get_ai4scholar_credits',
  'download_arxiv',
  'download_by_doi',
  'download_semantic',
  'read_arxiv_paper',
  'read_by_doi',
  'read_semantic_paper',
  // Readers that materialize only a result, never a workspace file.
  'office_render',
  'office_recalculate',
  'image_generate',
  'image_edit',
  'sci_draw',
  'auto_cite',
  // Asking the user is part of answering.
  'ask_user_question',
])

/** Network tools withheld when `allowWebSearch` is off. */
const WEB_TOOLS = new Set([
  'web_search',
  'web_fetch',
])

/**
 * Tools that CAN change the workspace, run programs, or mutate Harness state.
 * Aligned with the shipped Chat preset's trim list: the file-mutating core
 * plus the auxiliary families the preset denies, while the literature-research
 * and image paths stay visible so paper questions keep their answer quality.
 * Names not registered in the running deployment are skipped.
 */
const WRITE_TOOLS = new Set([
  // File mutation.
  'write',
  'edit',
  'apply_patch',
  'multi_edit',
  'str_replace_editor',
  'create_file',
  'delete_file',
  'move_file',
  'office_convert',
  // Shells and terminals. `pwsh` itself is NOT denied: the session is pinned
  // to a read-only permission instead, so inspection commands still work.
  'bash',
  'shell',
  'terminal',
  'pty',
  'run_command',
  // Delegation and orchestration: child agents can write even if this one cannot.
  'subagent',
  'subagent_fork',
  'subagent_codex',
  'send_message',
  'list_agents',
  'workflow',
  'task',
  'team_create',
  'codebuddy_ask',
  // Deliverables that materialize files.
  'present',
  'deliver',
  // Long-lived state.
  'create_goal',
  'update_goal',
  'schedule_create',
  'schedule_edit',
  'schedule_delete',
  // Harness administration — read-only by contract.
  'plugin_manager',
  'plugin_market',
  'cordis_inspect_list',
  'cordis_inspect_query',
  'skill_install',
  'mcp_add',
  'config_set',
  // Heavy orchestration support.
  'load_workspace_dependencies',
  // Auxiliary/batch literature helpers: search, read, and citation-graph
  // tools stay visible; only the batch and author-batch families are cut.
  'search_semantic_bulk',
  'get_semantic_paper_batch',
  'get_pubmed_paper_batch',
  'get_semantic_paper_authors',
  'get_semantic_author_batch',
  // Patents and preprints: separate document families, not journal Q&A.
  'search_google_patents',
  'search_biorxiv',
  'search_medrxiv',
  'download_biorxiv',
  'download_medrxiv',
  'read_biorxiv_paper',
  'read_medrxiv_paper',
  // Image generation bridges.
  'workbuddy_draw_image',
  'workbuddy_draw_video',
  // Desktop control: drives other applications, so it can change things.
  'cua_driver',
  'computer_use',
])

/**
 * Default guidance while the mode is on. Mirrors the shipped Chat preset's
 * persona: the reply is the deliverable, answer first, and only read-only
 * tools may ground an answer.
 */
const DEFAULT_SECTION = [
  'Quiet-answer mode is ON for this session (the user turned on 静答 in the composer).',
  '',
  'Style: answer first, explain second. Open with the direct answer or result in one or two sentences, then add only the detail the user needs. Skip the preamble: no "好的", "当然可以", "让我来…", and do not restate or paraphrase the question. Use short paragraphs and flat lists; reserve headings for genuinely multi-section answers. Prefer plain, conversational prose over structured scaffolding when a short paragraph says it.',
  '',
  'The reply itself is the product. Answer in the language the user uses. Prefer clear prose, lists, tables, and inline code blocks over files. State uncertainty plainly and cite sources when you used one.',
  '',
  'You may call read-only tools to ground an answer: read, read_image, glob, grep, web_search, web_fetch, ask_user_question, the pwsh shell for inspection commands, and the literature tools for paper questions. The shell runs under a read-only file policy: commands may read files and print output, but attempts to write, create, move, delete, install, or otherwise change the system are denied. Use the shell for inspection only (listing, git status/log/diff, reading command output), keep commands simple, and do not try to work around a denial. Answer from what you already know when the question is general knowledge; reach for a tool when the facts are current, specific, or verifiable.',
  '',
  'You must not create, modify, move, delete, or deliver files, install packages, change configuration, or otherwise make a workspace or system change. When the user asks for a file, a document, a code change, a patch, or any workspace edit, do not attempt it and do not describe it as done: explain what would be produced and put the full text, code, or step-by-step instructions directly in the chat reply. If the request cannot be satisfied in read-only mode, say so and suggest switching to a build or standard preset.',
  '',
  'Do not declare deliverables, do not claim a file was saved, and do not offer file downloads. You may refer to files that already exist when you have read them, as ordinary references.',
  '',
  'Do not create goals, scheduled tasks, teammates, or subagents; keep the work in this conversation.',
].join('\n')

/** Guidance when every tool is disabled. */
const NO_TOOLS_SECTION = [
  'Quiet-answer mode is ON and tool use is disabled for this session (the user turned on 静答 with tools off).',
  '',
  'Answer from the information already in this conversation and from your own knowledge. You cannot read files, search the web, run commands, or call any other tool, and any such call will be rejected.',
  'Do not claim to have inspected files or looked anything up. If the answer genuinely needs a tool, say what is needed and ask the user to turn 静答 off or to enable web search in Settings.',
].join('\n')

/** Command result copy. */
const ON_TEXT = '已开启「静答」：只回答，不改文件、不执行写入命令（只读查看与只读命令仍可用）。再次点击「静答」即可恢复。'
const OFF_TEXT = '已退出「静答」，完整工具与权限已恢复。'

/**
 * Read a session's committed events in log order.
 *
 * `Session.snapshotEvents()` is the synchronous reader over the append-only
 * session log; it includes the fork-inherited prefix, so a resumed or forked
 * session folds its full history.
 *
 * @param {object} session session handle.
 * @returns {readonly object[]} frozen events, or an empty list when unreadable.
 */
function readEvents(session) {
  if (typeof session?.snapshotEvents !== 'function') return []
  try {
    return session.snapshotEvents()
  } catch {
    return []
  }
}

/**
 * Fold one session's quiet-answer command lifecycle into the current mode.
 *
 * Runs and their settlements pair by `commandId`; a failed run rolls back, so
 * the fold is deterministic on replay. A bare invocation toggles the state
 * seen before it, which is why replay must walk the log in order.
 *
 * @param {object} session session handle.
 * @param {string} [skipCommandId] invocation to ignore (its own in-flight run).
 * @returns {boolean} whether the mode is on.
 */
function foldMode(session, skipCommandId) {
  const events = readEvents(session)
  let active = false
  /** @type {Map<string, boolean>} */
  const pending = new Map()
  for (const event of events) {
    const data = event?.data
    if (data === undefined || data === null) continue
    if (event.type === 'command/run' && COMMANDS.includes(data.name)) {
      if (data.commandId === skipCommandId) continue
      const raw = typeof data.args === 'string' ? data.args.trim().toLowerCase() : ''
      const before = active
      if (raw === 'off') active = false
      else if (raw === 'on') active = true
      else active = !active
      pending.set(data.commandId, before)
      continue
    }
    if (event.type === 'command/done' && pending.has(data.commandId)) {
      if (data.kind !== 'success') active = pending.get(data.commandId)
      pending.delete(data.commandId)
    }
  }
  return active
}

/**
 * Decide whether one tool name belongs to the deny set under a preference pair.
 * @param {string} toolName - registered tool name.
 * @param {boolean} webAllowed - whether web tools stay available.
 * @returns {boolean} true when the mode must hide and reject this tool.
 */
function isDenied(toolName, webAllowed) {
  if (typeof toolName !== 'string' || toolName === '') return false
  if (WRITE_TOOLS.has(toolName)) return true
  if (webAllowed) return false
  // Web reads are the only read tools a preference can withhold.
  if (WEB_TOOLS.has(toolName)) return true
  // AI4Scholar search tools reach the network too.
  return toolName.startsWith('search_') || toolName.startsWith('get_') && toolName.includes('semantic')
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 */
export function apply(ctx) {
  const file = settingsFile(ctx)
  /** Current preferences; refreshed from disk before each step. */
  let settings = { ...DEFAULT_SETTINGS }
  let settingsMtime = Number.NaN

  /**
   * Re-read the settings file when it changed since the last read.
   * @returns {Promise<object>} the current settings.
   */
  const refreshSettings = async () => {
    const loaded = await readSettings(file)
    if (loaded.mtimeMs !== settingsMtime) {
      settings = loaded.settings
      settingsMtime = loaded.mtimeMs
    }
    return settings
  }

  /** @type {Map<object, { disposers: Array<() => void>, agent: object, key: string }>} */
  const enforced = new Map()
  /** @type {Map<string, { seq: number, active: boolean }>} */
  const cache = new Map()

  const modeOf = (session) => {
    if (session === undefined || session === null) return false
    const events = readEvents(session)
    const seq = events.length === 0 ? -1 : (events[events.length - 1]?.seq ?? events.length)
    const cached = cache.get(session.id)
    if (cached !== undefined && cached.seq === seq) return cached.active
    const active = foldMode(session)
    cache.set(session.id, { seq, active })
    return active
  }

  /** Release one agent's enforcement. */
  const release = (session) => {
    const entry = enforced.get(session)
    if (entry === undefined) return
    for (const dispose of entry.disposers) {
      try {
        dispose()
      } catch (error) {
        ctx.logger?.warn?.('quiet-answer: failed to lift restriction: %o', error)
      }
    }
    // Restore the permission mode the session had before the read-only pin.
    const permissions = ctx.get('permissionPresets')
    if (entry.prevPermission != null
      && permissions !== undefined && typeof permissions.set === 'function') {
      try {
        permissions.set(session, entry.prevPermission)
      } catch (error) {
        ctx.logger?.warn?.('quiet-answer: failed to restore permission mode: %o', error)
      }
    }
    enforced.delete(session)
  }

  /** Make the agent's tool set match the session's mode and the current settings. */
  const applyMode = (agent) => {
    const session = agent?.session
    if (session === undefined) return
    const active = modeOf(session)
    const current = enforced.get(session)
    const key = `${settings.allowWebSearch}|${settings.disableTools}`

    if (!active) {
      if (current !== undefined) release(session)
      return
    }
    // Rebuild when the preferences changed under an active session.
    if (current !== undefined && current.key === key) return
    if (current !== undefined) release(session)

    /** @type {Array<() => void>} */
    const disposers = []
    /** Permission mode before the read-only pin; restored on release. */
    let prevPermission = null
    /** True when the shell must be denied because the pin failed. */
    let shellDenied = false

    // `disableTools` keeps nothing: the guard rejects every call.
    if (!settings.disableTools) {
      let visibleNames = []
      try {
        visibleNames = [...ctx.tools.definitions(agent.ctx)].map(definition => definition.name)
      } catch (error) {
        ctx.logger?.warn?.('quiet-answer: could not read the visible tool set: %o', error)
      }
      const deny = new Set()
      for (const toolName of visibleNames) if (isDenied(toolName, settings.allowWebSearch)) deny.add(toolName)
      try {
        for (const definition of ctx.tools.definitions()) {
          if (isDenied(definition.name, settings.allowWebSearch)) deny.add(definition.name)
        }
      } catch {
        // The global view can be unavailable early; visible names already cover it.
      }
      const denyList = [...deny]

      // Pin the session's file policy to read-only, like the Chat preset's
      // read-only shell: the shell stays available for inspection, but writes
      // are denied at the permission layer instead of by hiding the tool.
      const permissions = ctx.get('permissionPresets')
      if (permissions !== undefined && typeof permissions.set === 'function') {
        try {
          prevPermission = typeof permissions.current === 'function'
            ? (permissions.current(session) ?? null)
            : null
        } catch {
          prevPermission = null
        }
        try {
          permissions.set(session, 'read-only')
        } catch (error) {
          ctx.logger?.warn?.('quiet-answer: permission pin failed; denying the shell instead: %o', error)
          shellDenied = true
          deny.add('pwsh')
        }
      }
      const finalDeny = shellDenied ? [...deny, 'pwsh'] : denyList

      const readStillVisible = visibleNames.length === 0 || visibleNames.some(n => READ_ONLY_TOOLS.has(n))
      if (finalDeny.length > 0 && readStillVisible) {
        try {
          disposers.push(agent.ctx.tools.restrict({ deny: finalDeny }))
        } catch (error) {
          ctx.logger?.warn?.('quiet-answer: tool restriction failed: %o', error)
        }
      } else if (finalDeny.length === 0) {
        ctx.logger?.warn?.('quiet-answer: computed an empty deny set; relying on the guard only')
      } else {
        ctx.logger?.warn?.('quiet-answer: read tools missing from the visible set; skipping restrict()')
      }
    }

    // The guard holds for everything the mask cannot reach.
    try {
      disposers.push(agent.ctx.tools.guard((execution) => {
        const toolName = execution?.name
        if (typeof toolName !== 'string' || toolName === '') return undefined
        // When the permission pin failed, the shell would be unconfined, so it
        // is denied at the tool layer as well.
        if (!settings.disableTools && shellDenied && toolName === 'pwsh') {
          return {
            reason: 'Quiet-answer mode: the shell could not be pinned to read-only, so it is unavailable. Answer with the information you already have, or ask the user to turn 静答 off.',
          }
        }
        const denied = settings.disableTools ? true : isDenied(toolName, settings.allowWebSearch)
        if (!denied) return undefined
        return {
          reason: settings.disableTools
            ? `Quiet-answer mode with tools disabled: "${toolName}" is unavailable. Answer from what you already know, or ask the user to turn 静答 off.`
            : `Quiet-answer mode: the "${toolName}" tool is unavailable. Answer with the information you already have, or ask the user to turn 静答 off before any change is made.`,
        }
      }))
    } catch (error) {
      ctx.logger?.warn?.('quiet-answer: tool guard failed: %o', error)
    }
    enforced.set(session, { disposers, agent, key, prevPermission })
  }

  ctx.effect(() => () => {
    for (const session of [...enforced.keys()]) release(session)
    cache.clear()
  }, 'quiet-answer: release enforced agents')

  ctx.on('agent/disposed', ({ agent }) => {
    const session = agent?.session
    if (session === undefined) return
    enforced.delete(session)
    cache.delete(session.id)
  })

  // Before each step's tool resolution and prompt assembly, pick up a settings
  // edit made from the browser panel and align the tool set with it.
  ctx.on('agent/pre-step', async (payload, next) => {
    try {
      await refreshSettings()
    } catch (error) {
      ctx.logger?.warn?.('quiet-answer: settings refresh failed: %o', error)
    }
    try {
      applyMode(payload?.agent)
    } catch (error) {
      ctx.logger?.warn?.('quiet-answer: pre-step sync failed: %o', error)
    }
    return next()
  })

  ctx.commands.register({
    definitionId: DEFINITION_ID,
    name: COMMAND,
    description: '静答：只回答，不改文件、不执行命令；再选一次恢复',
    handler: (invocation) => {
      const { agent, rawInput } = invocation
      const raw = typeof rawInput === 'string' ? rawInput.trim().toLowerCase() : ''
      const before = foldMode(agent.session, invocation.commandId)
      const next = raw === 'off' ? false : raw === 'on' ? true : !before
      cache.delete(agent.session.id)
      try {
        applyMode(agent)
      } catch (error) {
        ctx.logger?.warn?.('quiet-answer: failed to apply mode: %o', error)
      }
      return { kind: 'success', text: next ? ON_TEXT : OFF_TEXT }
    },
  })

  ctx.systemPrompt.section({
    name: 'quiet-answer:policy',
    order: ctx.systemPrompt.getSectionOrder('PLAN_POLICY') + 10,
    text: (context) => {
      if (context.agent === undefined) return ''
      if (!modeOf(context.agent.session)) return ''
      const base = settings.disableTools ? NO_TOOLS_SECTION : DEFAULT_SECTION
      const style = typeof settings.stylePrompt === 'string' ? settings.stylePrompt.trim() : ''
      return style === '' ? base : `${base}\n\nReply style requested by the user:\n${style}`
    },
  })

  // The composer chip reads this projection's wire view.
  ctx.inject(['sessionProjections'], (projectionCtx) => {
    try {
      projectionCtx.sessionProjections.register({
        key: 'quietAnswer',
        stateVersion: 1,
        stateSchema: { parse: (value) => value },
        init: () => ({ active: false, pending: null }),
        apply: (state, event) => {
          const data = event?.data
          if (event.type === 'command/run' && COMMANDS.includes(data?.name)) {
            const raw = typeof data.args === 'string' ? data.args.trim().toLowerCase() : ''
            const active = raw === 'off' ? false : raw === 'on' ? true : !state.active
            return { active, pending: { commandId: data.commandId, before: state.active } }
          }
          if (event.type === 'command/done' && state.pending !== null
            && data?.commandId === state.pending.commandId) {
            return {
              active: data.kind === 'success' ? state.active : state.pending.before,
              pending: null,
            }
          }
          return state
        },
        wire: {
          viewSchema: { parse: (value) => value },
          view: (state) => state,
        },
      })
    } catch (error) {
      ctx.logger?.warn?.('quiet-answer: quietAnswer projection registration failed: %o', error)
    }
  })

  // Independent settings transport. The browser panel reads and writes these
  // preferences over this plugin's own route, so the feature does not depend on
  // DSH's settings service. The server binds loopback only; requests are still
  // limited to same-origin callers and small JSON bodies.
  ctx.inject(['webServer'], (routeCtx) => {
    const send = (res, status, body) => {
      const text = JSON.stringify(body)
      res.writeHead(status, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'content-length': Buffer.byteLength(text),
      })
      res.end(text)
    }

    const sameOrigin = (req) => {
      const origin = req.headers.origin
      if (origin === undefined) return true
      try {
        const host = req.headers.host
        return host !== undefined && new URL(origin).host === host
      } catch {
        return false
      }
    }

    const readBody = (req) => new Promise((resolve, reject) => {
      let size = 0
      const chunks = []
      req.on('data', (chunk) => {
        size += chunk.length
        if (size > MAX_BODY_BYTES) {
          reject(new Error('body too large'))
          req.destroy()
          return
        }
        chunks.push(chunk)
      })
      req.on('end', () => { resolve(Buffer.concat(chunks).toString('utf8')) })
      req.on('error', reject)
    })

    const handler = async (req, res) => {
      try {
        if (!sameOrigin(req)) return send(res, 403, { error: 'cross-origin request refused' })
        if (req.method === 'GET') return send(res, 200, await refreshSettings())
        if (req.method !== 'POST') {
          res.writeHead(405, { allow: 'GET, POST', 'content-type': 'application/json; charset=utf-8' })
          res.end(JSON.stringify({ error: 'method not allowed' }))
          return
        }
        const raw = await readBody(req)
        let parsed
        try {
          parsed = JSON.parse(raw)
        } catch {
          return send(res, 400, { error: 'invalid JSON body' })
        }
        const saved = await writeSettings(file, normalizeSettings(parsed))
        settings = saved
        settingsMtime = (await fsp.stat(file)).mtimeMs
        return send(res, 200, saved)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return send(res, 500, { error: message })
      }
    }

    try {
      routeCtx.webServer.register({ kind: 'exact', path: SETTINGS_ROUTE, handler })
    } catch (error) {
      ctx.logger?.warn?.('quiet-answer: settings route registration failed: %o', error)
    }
  })
}
