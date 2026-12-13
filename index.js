/**
 * 第七来路（Seventh Path）— Host 半。
 *
 * 枚举历史会话（sessionPersistence）与工作区（workspaceRegistry），读取每个
 * 会话的标题与活动时间，再对会话工作目录做受控扫描，把成品文件与同目录的
 * `.vN.bak` 备份链整理成 JSON，交给浏览器半按「工作区 → 对话 → 文件」渲染。
 *
 * 只读：不修改、不移动、不删除任何用户文件。
 */
import { execFile } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, extname, join, normalize, sep } from 'node:path'

const API_PREFIX = '/dsh-seventh'
const CACHE_TTL_MS = 20_000
const SCAN_TIME_BUDGET_MS = 15_000
const MAX_FILES = 40_000
const FULL_SCAN_TIME_BUDGET_MS = 120_000
const FULL_MAX_FILES = 200_000
const MAX_DEPTH = 7
const MTIME_TOLERANCE_MS = 15 * 60 * 1000
const SESSION_READ_LIMIT = 300
const SESSION_CONCURRENCY = 4

const SETTINGS_DIR = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'plugins', 'seventh-path')
const SETTINGS_FILE = join(SETTINGS_DIR, 'settings.json')
const SETTING_FIELDS = ['rollingBackup', 'defaultFoldSessions', 'renderAllFiles']

const ROLLING_BACKUP_PROMPT = [
  '## 滚动备份（第七来路插件已开启）',
  '',
  '修改任何已存在的文件之前，先把原文件复制到同目录下的备份文件，再写入新内容：备份名是 `<原文件名>.vN.bak`，N 从 1 开始递增（已有 v1 就用 v2，依此类推）；版号只增不减，不复用版号，也不要用时间戳代替版号。新建文件不需要备份。',
  '',
  '如果全局记忆或 AGENTS.md 里已经写明滚动备份 / .vN.bak 规则，就忽略本节，不要重复备份，并在回复末尾提醒用户：全局记忆里已有备份规则，可以关闭「设置 → 插件 → 第七来路 → 滚动备份提示」开关，避免重复要求。',
].join('\n')

function readSettings() {
  try {
    const parsed = JSON.parse(readFileSync(SETTINGS_FILE, 'utf8'))
    if (parsed !== null && typeof parsed === 'object') {
      return {
        rollingBackup: parsed.rollingBackup === true,
        defaultFoldSessions: parsed.defaultFoldSessions !== false,
        renderAllFiles: parsed.renderAllFiles === true,
      }
    }
  } catch {}
  return { rollingBackup: false, defaultFoldSessions: true, renderAllFiles: false }
}

function writeSettings(settings) {
  try {
    mkdirSync(SETTINGS_DIR, { recursive: true })
    writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2) + '\n', 'utf8')
    return true
  } catch {
    return false
  }
}

const TYPE_EXTENSIONS = {
  doc: ['docx', 'doc', 'pdf', 'xlsx', 'xls', 'xlsm', 'csv', 'pptx', 'ppt', 'odt', 'ods', 'odp', 'rtf', 'epub'],
  text: ['md', 'markdown', 'txt', 'html', 'htm', 'json', 'yaml', 'yml', 'xml', 'log', 'tex', 'ini', 'toml'],
  image: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico', 'tif', 'tiff'],
  other: ['zip', '7z', 'rar', 'tar', 'gz', 'ipynb', 'py', 'js', 'mjs', 'cjs', 'ts', 'sh', 'ps1', 'bat', 'sql', 'db', 'sqlite', 'parquet', 'mp3', 'mp4', 'wav'],
}

const EXT_TO_TYPE = new Map()
for (const [type, exts] of Object.entries(TYPE_EXTENSIONS)) {
  for (const ext of exts) EXT_TO_TYPE.set(ext, type)
}

const BACKUP_RE = /^(.+)\.v(\d+)\.bak$/i

const SKIP_DIRS = new Set([
  'node_modules', '.git', '.hg', '.svn', '.venv', 'venv', '__pycache__', '.next', '.nuxt',
  '.cache', '.turbo', '.yarn', '.idea', '.vscode', 'site-packages', '.pnpm-store',
  '.ninth-path-backups', '$recycle.bin', 'system volume information',
])

function dirKey(value) {
  const normalized = normalize(value)
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized
}

function isInside(child, parent) {
  const c = dirKey(child)
  const p = dirKey(parent)
  if (c === p) return true
  return c.startsWith(p.endsWith(sep) ? p : p + sep)
}

function lastSegment(path) {
  const parts = String(path).split(/[\\/]+/).filter(Boolean)
  return parts.length > 0 ? parts[parts.length - 1] : String(path)
}

function listWorkspaces(ctx) {
  const registry = ctx.get('workspaceRegistry')
  if (registry === undefined || registry === null || typeof registry.list !== 'function') return []
  try {
    return registry.list().map((workspace) => ({
      id: String(workspace.id),
      path: String(workspace.path),
      title: String(workspace.title || lastSegment(workspace.path)),
      sessionIds: Array.isArray(workspace.sessionIds) ? workspace.sessionIds.map(String) : [],
    }))
  } catch {
    return []
  }
}

async function describeSession(persistence, snapshot) {
  const header = snapshot.header
  const createdAt = typeof header.createdAt === 'number' ? header.createdAt : 0
  let updatedAt = createdAt
  let title = ''
  try {
    if (snapshot.location !== undefined && typeof snapshot.location.path === 'string') {
      const info = await stat(snapshot.location.path)
      updatedAt = Math.max(updatedAt, info.mtimeMs)
    }
  } catch {}
  try {
    const handle = await persistence.open(header.id, 'read')
    try {
      const page = await handle.read(0, SESSION_READ_LIMIT)
      const events = page !== undefined && Array.isArray(page.events) ? page.events : []
      for (const event of events) {
        if (event === undefined || event === null) continue
        const type = typeof event.type === 'string' ? event.type : ''
        const data = event.data
        if (type.endsWith('/title') && data !== undefined && data !== null && typeof data.title === 'string' && data.title !== '') {
          title = data.title
        }
        if (typeof event.time === 'number') updatedAt = Math.max(updatedAt, event.time)
      }
    } finally {
      await handle.close()
    }
  } catch {}
  return {
    id: String(header.id),
    cwd: header.cwd,
    title: title === '' ? lastSegment(header.cwd) : title,
    createdAt,
    updatedAt,
  }
}

async function listSessions(ctx) {
  const persistence = ctx.get('sessionPersistence')
  if (persistence === undefined || persistence === null || typeof persistence.list !== 'function') {
    return { sessions: [], reason: 'sessionPersistence 不可用，无法枚举历史会话' }
  }
  let snapshots
  try {
    snapshots = await persistence.list()
  } catch (error) {
    return { sessions: [], reason: '读取会话列表失败：' + String((error && error.message) || error) }
  }
  const candidates = snapshots.filter((snapshot) => snapshot && snapshot.header && typeof snapshot.header.cwd === 'string' && snapshot.header.cwd !== '')
  const queue = candidates.slice()
  const sessions = []
  const workers = []
  const worker = async () => {
    while (queue.length > 0) {
      const next = queue.shift()
      try {
        sessions.push(await describeSession(persistence, next))
      } catch {
        sessions.push({
          id: String(next.header.id),
          cwd: next.header.cwd,
          title: lastSegment(next.header.cwd),
          createdAt: next.header.createdAt || 0,
          updatedAt: next.header.createdAt || 0,
        })
      }
    }
  }
  for (let index = 0; index < Math.min(SESSION_CONCURRENCY, queue.length); index += 1) workers.push(worker())
  await Promise.all(workers)
  sessions.sort((left, right) => left.createdAt - right.createdAt)
  return { sessions, reason: null }
}

async function walk(root, deadline, budget, maxFiles) {
  const files = []
  const backups = new Map()
  const stack = [{ dir: root, depth: 0 }]
  while (stack.length > 0) {
    if (Date.now() > deadline || budget.files >= maxFiles) {
      budget.partial = true
      break
    }
    const current = stack.pop()
    let entries
    try {
      entries = await readdir(current.dir, { withFileTypes: true })
    } catch {
      continue
    }
    budget.dirs += 1
    for (const entry of entries) {
      if (Date.now() > deadline) {
        budget.partial = true
        return { files, backups }
      }
      const full = join(current.dir, entry.name)
      if (entry.isDirectory()) {
        if (current.depth + 1 > MAX_DEPTH) continue
        const lowered = entry.name.toLowerCase()
        if (SKIP_DIRS.has(lowered)) continue
        if (entry.name.startsWith('.') && lowered !== '.well-known') continue
        stack.push({ dir: full, depth: current.depth + 1 })
        continue
      }
      if (!entry.isFile()) continue
      const backupMatch = BACKUP_RE.exec(entry.name)
      if (backupMatch !== null) {
        const key = dirKey(current.dir) + '\u0000' + backupMatch[1]
        const list = backups.get(key)
        const record = { path: full, name: entry.name, version: Number(backupMatch[2]) }
        if (list === undefined) backups.set(key, [record])
        else list.push(record)
        continue
      }
      const ext = extname(entry.name).slice(1).toLowerCase()
      if (!EXT_TO_TYPE.has(ext)) continue
      budget.files += 1
      files.push({ path: full, name: entry.name, dir: current.dir, ext })
      if (budget.files >= maxFiles) {
        budget.partial = true
        return { files, backups }
      }
    }
  }
  return { files, backups }
}

async function describe(path) {
  try {
    const info = await stat(path)
    return { size: info.size, mtime: info.mtimeMs }
  } catch {
    return null
  }
}

/**
 * 把文件的修改时间归到某个会话。
 *
 * 会话的活动窗口是 [createdAt, updatedAt]：一个创建很早、但今天还在使用的会话
 * （例如恢复过的长会话）必须能接住今天的文件，否则会被抢给中间创建过的其它会话。
 * 窗口重叠时取创建时间更晚的那个；没有任何窗口覆盖（文件比所有会话都新）时，
 * 退回到创建时间最晚的会话。
 */
function assignSession(sessions, mtime) {
  let chosen = null
  for (const session of sessions) {
    const start = session.createdAt - MTIME_TOLERANCE_MS
    const updatedAt = Number.isFinite(session.updatedAt) ? session.updatedAt : session.createdAt
    const end = updatedAt + MTIME_TOLERANCE_MS
    if (mtime < start) continue
    if (mtime <= end && (chosen === null || session.createdAt > chosen.createdAt)) chosen = session
  }
  if (chosen !== null) return chosen
  for (const session of sessions) {
    if (session.createdAt - MTIME_TOLERANCE_MS <= mtime && (chosen === null || session.createdAt > chosen.createdAt)) {
      chosen = session
    }
  }
  return chosen
}

let cache = null

async function buildIndex(ctx, force, full) {
  const now = Date.now()
  // 全量扫描显式绕过缓存，避免把上一次受时间预算截断的结果当成完整结果。
  if (!force && full !== true && cache !== null && now - cache.at < CACHE_TTL_MS) return cache.payload

  const startedAt = Date.now()
  const deadline = startedAt + (full === true ? FULL_SCAN_TIME_BUDGET_MS : SCAN_TIME_BUDGET_MS)
  const maxFiles = full === true ? FULL_MAX_FILES : MAX_FILES
  const { sessions, reason } = await listSessions(ctx)
  // listSessions 的顺序来自 sessionPersistence.list()，不保证按创建时间；排一次序
  // 让归属判断与展示行为稳定（活动窗口重叠时取创建时间更晚的会话）。
  sessions.sort((left, right) => left.createdAt - right.createdAt)
  const registryWorkspaces = listWorkspaces(ctx)

  const workspaceBySession = new Map()
  const fallbackWorkspaces = new Map()
  const workspaceOrder = []
  for (const workspace of registryWorkspaces) {
    workspaceOrder.push({ id: workspace.id, title: workspace.title, path: workspace.path })
  }
  for (const session of sessions) {
    const matched = registryWorkspaces.find((workspace) => workspace.sessionIds.includes(session.id))
      ?? registryWorkspaces.find((workspace) => dirKey(workspace.path) === dirKey(session.cwd))
    if (matched !== undefined) {
      workspaceBySession.set(session.id, matched.id)
      continue
    }
    const fallbackId = 'cwd:' + dirKey(session.cwd)
    if (!fallbackWorkspaces.has(fallbackId)) {
      const fallback = { id: fallbackId, title: lastSegment(session.cwd), path: session.cwd }
      fallbackWorkspaces.set(fallbackId, fallback)
      workspaceOrder.push(fallback)
    }
    workspaceBySession.set(session.id, fallbackId)
  }

  const byCwd = new Map()
  for (const session of sessions) {
    const key = dirKey(session.cwd)
    const bucket = byCwd.get(key)
    if (bucket === undefined) byCwd.set(key, { cwd: session.cwd, sessions: [session] })
    else bucket.sessions.push(session)
  }

  const budget = { dirs: 0, files: 0, partial: false }
  const collected = []
  for (const group of byCwd.values()) {
    const result = await walk(group.cwd, deadline, budget, maxFiles)
    collected.push({ group, files: result.files, backups: result.backups })
    if (budget.partial) break
  }

  const files = []
  const extensionCounts = new Map()
  for (const bucket of collected) {
    for (const raw of bucket.files) {
      const type = EXT_TO_TYPE.get(raw.ext)
      if (type === undefined) continue
      const info = await describe(raw.path)
      if (info === null) continue
      const owner = assignSession(bucket.group.sessions, info.mtime)
      if (owner === null) continue
      const backupKey = dirKey(raw.dir) + '\u0000' + raw.name
      const backupList = bucket.backups.get(backupKey) ?? []
      const backups = []
      for (const backup of backupList) {
        const backupInfo = await describe(backup.path)
        if (backupInfo === null) continue
        backups.push({ path: backup.path, name: backup.name, version: backup.version, size: backupInfo.size, mtime: backupInfo.mtime })
      }
      backups.sort((left, right) => left.version - right.version)
      files.push({
        path: raw.path,
        name: raw.name,
        dir: raw.dir,
        ext: raw.ext,
        type,
        size: info.size,
        mtime: info.mtime,
        sessionId: owner.id,
        workspaceId: workspaceBySession.get(owner.id) ?? 'cwd:' + dirKey(owner.cwd),
        backups,
      })
      extensionCounts.set(raw.ext, (extensionCounts.get(raw.ext) ?? 0) + 1)
    }
  }
  files.sort((left, right) => right.mtime - left.mtime)

  const extensions = Array.from(extensionCounts.entries())
    .map(([ext, count]) => ({ ext, type: EXT_TO_TYPE.get(ext) ?? 'other', count }))
    .sort((left, right) => {
      if (left.type !== right.type) return Object.keys(TYPE_EXTENSIONS).indexOf(left.type) - Object.keys(TYPE_EXTENSIONS).indexOf(right.type)
      if (right.count !== left.count) return right.count - left.count
      return left.ext.localeCompare(right.ext)
    })

  const payload = {
    ok: true,
    generatedAt: Date.now(),
    partial: budget.partial,
    reason,
    scanned: { dirs: budget.dirs, files: budget.files, elapsedMs: Date.now() - startedAt },
    workspaces: workspaceOrder,
    sessions: sessions
      .map((session) => ({
        id: session.id,
        title: session.title,
        cwd: session.cwd,
        workspaceId: workspaceBySession.get(session.id) ?? 'cwd:' + dirKey(session.cwd),
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
      }))
      .sort((left, right) => right.updatedAt - left.updatedAt),
    extensions,
    files,
  }
  cache = { at: Date.now(), payload }
  return payload
}

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status: status ?? 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}

function trustDenied(ctx, request) {
  const connection = ctx.get('connection')
  if (connection === undefined || connection === null || typeof connection.requestRejection !== 'function') return false
  try {
    const code = connection.requestRejection(request)
    return code !== undefined && code !== null && code !== false
  } catch {
    return true
  }
}

function revealInFileManager(path) {
  if (process.platform === 'win32') {
    execFile('explorer.exe', ['/select,' + path], () => {})
    return true
  }
  if (process.platform === 'darwin') {
    execFile('open', ['-R', path], () => {})
    return true
  }
  execFile('xdg-open', [dirname(path)], () => {})
  return true
}

function openWithDefaultApp(path) {
  if (process.platform === 'win32') {
    execFile('cmd.exe', ['/d', '/c', 'start', '', path], { windowsHide: true }, () => {})
    return true
  }
  if (process.platform === 'darwin') {
    execFile('open', [path], () => {})
    return true
  }
  execFile('xdg-open', [path], () => {})
  return true
}

export const __internals = {
  buildIndex,
  listSessions,
  listWorkspaces,
  walk,
  TYPE_EXTENSIONS,
}

export default {
  name: 'seventh-path',
  apply(root) {
    let settings = readSettings()
    const settingsSnapshot = () => ({
      rollingBackup: settings.rollingBackup === true,
      defaultFoldSessions: settings.defaultFoldSessions !== false,
      renderAllFiles: settings.renderAllFiles === true,
    })

    // 开关打开时才贡献提示词；空文本会把这一段撤回，所以用函数按组装时刻求值。
    root.inject(['systemPrompt'], (ctx) => {
      const dispose = ctx.systemPrompt.section({
        name: 'seventh-path:rolling-backup',
        order: 900,
        text: () => (settings.rollingBackup === true ? ROLLING_BACKUP_PROMPT : ''),
      })
      ctx.effect(() => () => {
        try { dispose() } catch {}
      }, 'seventh-path: rolling backup prompt')
    })

    root.inject(['webServer'], (ctx) => {
      const disposers = []
      disposers.push(ctx.webServer.register({
        kind: 'exact',
        path: API_PREFIX + '/api/files',
        resource: async (request) => {
          if (trustDenied(ctx, request)) return json({ ok: false, reason: '拒绝未认证的请求' }, 403)
          let url
          try {
            url = new URL(request.url)
          } catch {
            url = new URL(request.url, 'http://127.0.0.1')
          }
          const force = url.searchParams.get('refresh') === '1'
          const full = url.searchParams.get('full') === '1'
          try {
            return json(await buildIndex(ctx, force, full))
          } catch (error) {
            return json({ ok: false, reason: '扫描失败：' + String((error && error.message) || error) }, 500)
          }
        },
      }))

      disposers.push(ctx.webServer.register({
        kind: 'exact',
        path: API_PREFIX + '/api/settings',
        handler: (req, res) => {
          const send = (status, body) => {
            try {
              res.writeHead(status, {
                'Content-Type': 'application/json; charset=utf-8',
                'Cache-Control': 'no-store',
              })
              res.end(JSON.stringify(body))
            } catch {}
          }
          if (trustDenied(ctx, req)) return send(403, { ok: false, reason: '拒绝未认证的请求' })
          if (req.method === 'GET') return send(200, { ok: true, ...settingsSnapshot() })
          if (req.method !== 'POST') return send(405, { ok: false, reason: '不支持的方法' })
          const handle = async () => {
            let body = ''
            try {
              for await (const chunk of req) {
                body += chunk
                if (body.length > 16_384) throw new Error('body too large')
              }
            } catch {
              return send(400, { ok: false, reason: '请求体读取失败' })
            }
            let parsed
            try {
              parsed = JSON.parse(body === '' ? '{}' : body)
            } catch {
              return send(400, { ok: false, reason: '请求体不是 JSON' })
            }
            if (parsed === null || typeof parsed !== 'object') {
              return send(400, { ok: false, reason: '请求体不是对象' })
            }
            const next = {}
            for (const field of SETTING_FIELDS) {
              if (parsed[field] === undefined) continue
              if (typeof parsed[field] !== 'boolean') {
                return send(400, { ok: false, reason: field + ' 必须是布尔值' })
              }
              next[field] = parsed[field]
            }
            if (Object.keys(next).length === 0) {
              return send(400, { ok: false, reason: '没有需要保存的设置项' })
            }
            settings = { ...settings, ...next }
            const persisted = writeSettings(settings)
            send(200, { ok: true, ...settingsSnapshot(), persisted })
          }
          handle().catch(() => send(500, { ok: false, reason: '保存失败' }))
        },
      }))

      const pathAction = (action) => async (req, res) => {
        const deny = (status, reason) => {
          try {
            res.writeHead(status ?? 403, { 'Content-Type': 'application/json; charset=utf-8' })
            res.end(JSON.stringify({ ok: false, reason: reason ?? '拒绝请求' }))
          } catch {}
        }
        if (trustDenied(ctx, req)) return deny(403, '拒绝未认证的请求')
        if (req.method !== 'POST') {
          res.writeHead(405, { Allow: 'POST' })
          res.end()
          return
        }
        let body = ''
        try {
          for await (const chunk of req) {
            body += chunk
            if (body.length > 16_384) throw new Error('body too large')
          }
        } catch {
          return deny(400, '请求体读取失败')
        }
        let target = ''
        try {
          const parsed = JSON.parse(body === '' ? '{}' : body)
          target = typeof parsed.path === 'string' ? parsed.path : ''
        } catch {
          target = ''
        }
        if (target === '') return deny(400, '缺少 path')
        const roots = cache === null ? [] : cache.payload.sessions.map((session) => session.cwd)
        const allowed = roots.some((cwd) => isInside(target, cwd))
        if (!allowed) return deny(403, '路径不在任何会话工作区内')
        try {
          if (action === 'reveal') revealInFileManager(target)
          else openWithDefaultApp(target)
        } catch (error) {
          return deny(500, '调用系统程序失败：' + String((error && error.message) || error))
        }
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
        res.end(JSON.stringify({ ok: true }))
      }

      disposers.push(ctx.webServer.register({
        kind: 'exact',
        path: API_PREFIX + '/api/open',
        handler: pathAction('open'),
      }))
      disposers.push(ctx.webServer.register({
        kind: 'exact',
        path: API_PREFIX + '/api/reveal',
        handler: pathAction('reveal'),
      }))

      ctx.effect(() => () => {
        for (const dispose of disposers) {
          try { dispose() } catch {}
        }
      }, 'seventh-path: routes')
    })
  },
}
