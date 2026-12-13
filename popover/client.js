/**
 * 第七来路 · 顶端小窗入口 — 浏览器半。
 *
 * 只负责会话标题栏右上角的成品小窗，以及它自己的设置子页面。
 * 左侧栏入口与扫描 API 在主包 @wuyinui/dsh-seventh-path 里，两者在插件详情里
 * 是两个独立组件，可分别开关。
 *
 * 设置子页面不做文件扫描：格式列表来自上一次扫描写入的本地缓存，
 * 没有缓存时使用内置格式清单。
 */
window.__ModuleLoader__.load({
  id: '@wuyinui/dsh-seventh-path-popover',
  factory: (require) => {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement
    const { useState, useEffect, useMemo, useCallback } = React
    const createPortal = ReactDOM.createPortal

    const NS = 'seventh-path-popover'
    const API = '/dsh-seventh/api'
    const STORAGE_KEY = 'dsh-seventh-path:pop-exts'
    const FORMAT_CACHE_KEY = 'dsh-seventh-path:formats'

    const TYPE_ORDER = ['doc', 'text', 'image', 'other']
    const TYPE_LABEL = { doc: '文档与表格', text: '文本类', image: '图片类', other: '其他' }
    const FALLBACK_FORMATS = (() => {
      const table = {
        doc: ['docx', 'doc', 'pdf', 'xlsx', 'xls', 'xlsm', 'csv', 'pptx', 'ppt', 'odt', 'ods', 'odp', 'rtf', 'epub'],
        text: ['md', 'markdown', 'txt', 'html', 'htm', 'json', 'yaml', 'yml', 'xml', 'log', 'tex', 'ini', 'toml'],
        image: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico', 'tif', 'tiff'],
        other: ['zip', '7z', 'rar', 'tar', 'gz', 'ipynb', 'py', 'js', 'mjs', 'cjs', 'ts', 'sh', 'ps1', 'bat', 'sql', 'db', 'sqlite', 'parquet', 'mp3', 'mp4', 'wav'],
      }
      const list = []
      for (const type of TYPE_ORDER) {
        for (const ext of table[type]) list.push({ ext, type, count: 0 })
      }
      return list
    })()

    const CSS = `
      .dsp-pop, .dsp-popsets {
        --dsp-bg: var(--dsw-alias-bg-base, #ffffff);
        --dsp-layer1: var(--dsw-alias-bg-layer-1, rgba(0,0,0,.03));
        --dsp-layer2: var(--dsw-alias-bg-layer-2, rgba(0,0,0,.05));
        --dsp-border1: var(--dsw-alias-border-l1, rgba(0,0,0,.08));
        --dsp-border2: var(--dsw-alias-border-l2, rgba(0,0,0,.14));
        --dsp-label: var(--dsw-alias-label-primary, #1a1a1a);
        --dsp-label2: var(--dsw-alias-label-secondary, #5a5a5a);
        --dsp-label3: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary, #7a7a7a));
        --dsp-hover: var(--dsw-alias-interactive-bg-hover, rgba(0,0,0,.05));
        --dsp-active: var(--dsw-alias-interactive-bg-active, rgba(0,0,0,.08));
        --dsp-brand: var(--dsw-alias-brand-primary, #3b6fe0);
        --dsp-error: var(--dsw-alias-state-error-primary, #e5484d);
        --dsp-mono: var(--dsh-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
        --dsp-shadow: var(--dsw-shadow-lv2, 0 12px 32px rgba(0,0,0,.18));
      }
      .dsp-mask { position: fixed; inset: 0; z-index: 90; }
      .dsp-pop { position: fixed; top: 72px; right: 28px; width: min(560px, calc(100vw - 56px));
        max-height: min(72vh, 640px); display: flex; flex-direction: column; z-index: 91;
        background: var(--dsp-bg); color: var(--dsp-label);
        font-size: 13px; line-height: 1.5;
        font-family: var(--dsh-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif);
        border: 1px solid var(--dsp-border2); border-radius: 14px;
        box-shadow: var(--dsp-shadow); overflow: hidden; animation: dsp-pop-in .16s ease; }
      @keyframes dsp-pop-in { from { opacity: 0; transform: translateY(-6px); } }
      .dsp-pop-head { display: flex; align-items: center; gap: 8px; padding: 11px 14px;
        border-bottom: 1px solid var(--dsp-border1); background: var(--dsp-layer1); }
      .dsp-pop-title { font-weight: 650; font-size: 13px; }
      .dsp-pop-sub { color: var(--dsp-label3); font-size: 11.5px; }
      .dsp-pop-body { flex: 1; min-height: 0; overflow: auto; padding: 6px 10px 10px; }
      .dsp-headbtn { appearance: none; border: none; background: transparent;
        color: var(--dsp-label2); width: 28px; height: 28px; border-radius: 7px;
        display: inline-flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; }
      .dsp-headbtn:hover { background: var(--dsp-hover); color: var(--dsp-label); }
      .dsp-file { display: flex; align-items: center; gap: 8px; min-height: 34px; padding: 2px 8px;
        border-radius: 8px; }
      .dsp-file:hover { background: var(--dsp-hover); }
      .dsp-caret { width: 14px; flex: none; display: inline-flex; align-items: center;
        justify-content: center; color: var(--dsp-label3); cursor: pointer; }
      .dsp-ext { flex: none; width: 42px; text-align: center; font-size: 10px; font-weight: 600;
        letter-spacing: .3px; text-transform: uppercase; color: var(--dsp-brand); }
      .dsp-main { min-width: 0; flex: 1; display: flex; flex-direction: column; }
      .dsp-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .dsp-path { color: var(--dsp-label3); font-size: 11px; font-family: var(--dsp-mono);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .dsp-meta { flex: none; color: var(--dsp-label3); font-size: 11.5px; display: flex;
        gap: 8px; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .dsp-ops { flex: none; display: flex; gap: 4px; opacity: 0; transition: opacity .12s ease; }
      .dsp-file:hover .dsp-ops, .dsp-file:focus-within .dsp-ops { opacity: 1; }
      .dsp-mini { appearance: none; border: 1px solid var(--dsp-border1);
        background: transparent; color: var(--dsp-label2); border-radius: 6px;
        font-size: 11px; padding: 2px 7px; cursor: pointer; white-space: nowrap; }
      .dsp-mini:hover { color: var(--dsp-label); border-color: var(--dsp-border2);
        background: var(--dsp-hover); }
      .dsp-backups { margin-left: 58px; padding-left: 10px; border-left: 1px dashed var(--dsp-border1); }
      .dsp-backup { display: flex; align-items: center; gap: 8px; min-height: 28px; padding: 0 6px;
        border-radius: 6px; color: var(--dsp-label3); font-size: 12px; }
      .dsp-backup:hover { background: var(--dsp-hover); }
      .dsp-backup-v { color: var(--dsp-label); font-variant-numeric: tabular-nums; }
      .dsp-empty { padding: 36px 12px; text-align: center; color: var(--dsp-label3); font-size: 12.5px; }
      .dsp-popsets { display: flex; flex-direction: column; gap: 12px; padding: 2px 0 24px;
        color: var(--dsp-label); font-size: 13px;
        font-family: var(--dsh-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif); }
      .dsp-popsets-title { font-size: 17px; font-weight: 650; }
      .dsp-popsets-desc { color: var(--dsp-label3); font-size: 12px; line-height: 1.6; margin-top: 4px; }
      .dsp-popsets-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .dsp-count { color: var(--dsp-label3); font-size: 11.5px; font-variant-numeric: tabular-nums; }
      .dsp-card { border: 1px solid var(--dsp-border2); background: var(--dsp-layer1);
        border-radius: 14px; padding: 2px 14px; }
      .dsp-card-head { display: flex; align-items: center; gap: 8px; padding: 10px 0 6px; }
      .dsp-card-title { font-weight: 650; }
      .dsp-card-actions { margin-left: auto; display: flex; gap: 4px; }
      .dsp-setrow { display: flex; align-items: center; gap: 12px; padding: 7px 0;
        border-top: 1px solid var(--dsp-border1); }
      .dsp-setext { flex: 1; min-width: 0; display: flex; flex-direction: column; }
      .dsp-setname { font-size: 13px; }
      .dsp-sethint { color: var(--dsp-label3); font-size: 11.5px; }
      .dsp-switch { position: relative; display: inline-flex; flex: none; cursor: pointer; }
      .dsp-switch input { position: absolute; opacity: 0; width: 1px; height: 1px; margin: 0; }
      .dsp-switch-track { width: 38px; height: 22px; border-radius: 11px; padding: 2px;
        display: inline-flex; align-items: center; box-sizing: border-box;
        border: 1px solid var(--dsp-border2); background: var(--dsp-layer2);
        transition: background .15s ease, border-color .15s ease; }
      .dsp-switch-thumb { width: 16px; height: 16px; border-radius: 50%;
        background: var(--dsp-label2); display: block; transition: transform .15s ease, background .15s ease; }
      .dsp-switch input:checked + .dsp-switch-track { background: var(--dsp-brand); border-color: var(--dsp-brand); }
      .dsp-switch input:checked + .dsp-switch-track .dsp-switch-thumb {
        background: var(--dsp-bg); transform: translateX(16px); }
      .dsp-switch input:focus-visible + .dsp-switch-track { outline: 2px solid var(--dsp-brand); outline-offset: 2px; }
      .dsp-btn { appearance: none; border: 1px solid var(--dsp-border2);
        background: var(--dsp-layer1); color: var(--dsp-label);
        border-radius: 8px; padding: 5px 10px; font-size: 12px; cursor: pointer; }
      .dsp-btn:hover { background: var(--dsp-hover); }
      @media (prefers-reduced-motion: reduce) {
        .dsp-pop { animation: none; }
        .dsp-ops, .dsp-switch-track, .dsp-switch-thumb { transition: none; }
      }
    `

    function ensureStyles() {
      if (typeof document === 'undefined') return () => {}
      const id = 'dsh-seventh-path-popover-styles'
      if (document.getElementById(id) !== null) return () => {}
      const style = document.createElement('style')
      style.id = id
      style.textContent = CSS
      document.head.appendChild(style)
      return () => { try { style.remove() } catch {} }
    }

    function readChosen() {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY)
        if (raw === null) return null
        const parsed = JSON.parse(raw)
        if (!Array.isArray(parsed)) return null
        return parsed.filter((item) => typeof item === 'string')
      } catch {
        return null
      }
    }

    function writeChosen(value) {
      try {
        if (value === null) window.localStorage.removeItem(STORAGE_KEY)
        else window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
      } catch {}
    }

    function readCachedFormats() {
      try {
        const raw = window.localStorage.getItem(FORMAT_CACHE_KEY)
        if (raw === null) return null
        const parsed = JSON.parse(raw)
        if (!Array.isArray(parsed)) return null
        const list = parsed.filter((item) => item !== null && typeof item === 'object'
          && typeof item.ext === 'string' && TYPE_ORDER.includes(item.type))
        return list.length > 0 ? list : null
      } catch {
        return null
      }
    }

    function cacheFormats(extensions) {
      try {
        if (!Array.isArray(extensions)) return
        window.localStorage.setItem(FORMAT_CACHE_KEY, JSON.stringify(
          extensions.filter((item) => item !== null && typeof item === 'object'
            && typeof item.ext === 'string' && TYPE_ORDER.includes(item.type)),
        ))
      } catch {}
    }

    function pad(value) { return String(value).padStart(2, '0') }

    function formatDate(ms) {
      if (typeof ms !== 'number' || !Number.isFinite(ms)) return '—'
      const d = new Date(ms)
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
    }

    function formatDateTime(ms) {
      if (typeof ms !== 'number' || !Number.isFinite(ms)) return '—'
      const d = new Date(ms)
      return formatDate(ms) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes())
    }

    function formatSize(bytes) {
      if (typeof bytes !== 'number' || bytes < 0) return '—'
      if (bytes < 1024) return bytes + ' B'
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0) + ' KB'
      if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
      return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB'
    }

    async function fetchIndex(force) {
      const response = await fetch(API + '/files' + (force ? '?refresh=1' : ''), {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok || payload === null) {
        throw new Error(payload && payload.reason ? payload.reason : 'HTTP ' + response.status)
      }
      if (payload.ok !== true) throw new Error(payload.reason || '扫描失败')
      cacheFormats(payload.extensions)
      return payload
    }

    let sharedPayload = null
    let sharedAt = 0
    let sharedPromise = null
    const sharedListeners = new Set()

    function refreshShared(force) {
      if (sharedPromise !== null && !force) return sharedPromise
      sharedPromise = fetchIndex(force)
        .then((payload) => {
          sharedPayload = payload
          sharedAt = Date.now()
          for (const listener of Array.from(sharedListeners)) {
            try { listener() } catch {}
          }
          return payload
        })
        .finally(() => { sharedPromise = null })
      return sharedPromise
    }

    function useSharedIndex() {
      const [payload, setPayload] = useState(sharedPayload)
      useEffect(() => {
        const listener = () => setPayload(sharedPayload)
        sharedListeners.add(listener)
        if (sharedPayload === null) void refreshShared(false).catch(() => {})
        return () => { sharedListeners.delete(listener) }
      }, [])
      return payload
    }

    function jumpToSession(ctx, sessionId) {
      const workspace = (() => { try { return ctx.get('uiWorkspace') } catch { return undefined } })()
      if (workspace !== undefined && workspace !== null && typeof workspace.openSession === 'function') {
        try { workspace.openSession(sessionId); return } catch {}
      }
      const layout = (() => { try { return ctx.get('layout') } catch { return undefined } })()
      if (layout !== undefined && layout !== null && typeof layout.selectPanel === 'function') {
        try { layout.selectPanel('conversation') } catch {}
      }
    }

    async function callPathAction(action, path) {
      const response = await fetch(API + '/' + action, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path }),
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok || payload === null || payload.ok !== true) {
        throw new Error((payload && payload.reason) || ('HTTP ' + response.status))
      }
      return true
    }

    function runPathAction(action, path, notify) {
      callPathAction(action, path).then(
        () => notify(action === 'open' ? '已请求系统打开' : '已在文件管理器中定位'),
        (error) => notify((action === 'open' ? '打开失败：' : '定位失败：') + String((error && error.message) || error)),
      )
    }

    function copyText(text, onDone) {
      try {
        const result = navigator.clipboard.writeText(text)
        if (result && typeof result.then === 'function') result.then(onDone, () => {})
        else onDone()
      } catch {}
    }

    function extGroups(extensions) {
      const available = Array.isArray(extensions) ? extensions : []
      return TYPE_ORDER
        .map((type) => ({
          type,
          label: TYPE_LABEL[type],
          items: available.filter((item) => item.type === type),
        }))
        .filter((group) => group.items.length > 0)
    }

    function PathGlyph(props) {
      const size = typeof props.size === 'number' ? props.size : 16
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', 'aria-hidden': 'true', style: { display: 'block' } },
        h('path', {
          d: 'M3 13.2 L7 9.2 L7 5.4 L11 5.4 L11 2.8 L14 2.8',
          fill: 'none', stroke: 'currentColor', strokeWidth: 1.5,
          strokeLinecap: 'round', strokeLinejoin: 'round',
        }),
        h('circle', { cx: 3, cy: 13.2, r: 1.4, fill: 'currentColor' }),
        h('circle', { cx: 14, cy: 2.8, r: 1.4, fill: 'currentColor', opacity: 0.6 }),
      )
    }

    function Caret(props) {
      return h('span', { className: 'dsp-caret', role: 'button', tabIndex: 0 },
        h('svg', { width: 10, height: 10, viewBox: '0 0 10 10', 'aria-hidden': 'true' },
          h('path', {
            d: props.open ? 'M1.6 3.2 L5 6.8 L8.4 3.2' : 'M3.2 1.6 L6.8 5 L3.2 8.4',
            fill: 'none', stroke: 'currentColor', strokeWidth: 1.5,
            strokeLinecap: 'round', strokeLinejoin: 'round',
          }),
        ),
      )
    }

    function BackupRow(props) {
      const { backup, onNotify } = props
      return h('div', { className: 'dsp-backup' },
        h('span', { className: 'dsp-backup-v' }, 'v' + backup.version),
        h('span', null, formatDateTime(backup.mtime)),
        h('span', null, formatSize(backup.size)),
        h('span', { style: { marginLeft: 'auto', display: 'flex', gap: '4px' } },
          h('button', { className: 'dsp-mini', type: 'button', onClick: () => runPathAction('reveal', backup.path, onNotify) }, '定位'),
          h('button', { className: 'dsp-mini', type: 'button', onClick: () => copyText(backup.path, () => onNotify('已复制 ' + backup.name)) }, '复制'),
        ),
      )
    }

    function FileRow(props) {
      const { file, expanded, onToggle, onNotify } = props
      const hasBackups = Array.isArray(file.backups) && file.backups.length > 0
      return h('div', null,
        h('div', { className: 'dsp-file' },
          h('span', {
            className: 'dsp-caret',
            style: { opacity: hasBackups ? 1 : 0 },
            onClick: hasBackups ? onToggle : undefined,
            onKeyDown: hasBackups ? (e) => { if (e.key === 'Enter' || e.key === ' ') onToggle() } : undefined,
            role: hasBackups ? 'button' : undefined,
            tabIndex: hasBackups ? 0 : undefined,
            'aria-hidden': hasBackups ? undefined : 'true',
          }, h('svg', { width: 10, height: 10, viewBox: '0 0 10 10', 'aria-hidden': 'true' },
            h('path', {
              d: expanded ? 'M1.6 3.2 L5 6.8 L8.4 3.2' : 'M3.2 1.6 L6.8 5 L3.2 8.4',
              fill: 'none', stroke: 'currentColor', strokeWidth: 1.5,
              strokeLinecap: 'round', strokeLinejoin: 'round',
            }),
          )),
          h('span', { className: 'dsp-ext', title: file.name }, file.ext),
          h('div', { className: 'dsp-main' },
            h('span', { className: 'dsp-name', title: file.path }, file.name),
            h('span', { className: 'dsp-path', title: file.dir }, file.dir),
          ),
          h('div', { className: 'dsp-meta' },
            h('span', { title: '产出时间' }, formatDateTime(file.mtime)),
            h('span', null, formatSize(file.size)),
            hasBackups ? h('span', null, '备份 ×' + file.backups.length) : null,
          ),
          h('div', { className: 'dsp-ops' },
            h('button', { className: 'dsp-mini', type: 'button', onClick: () => runPathAction('open', file.path, onNotify) }, '打开'),
            h('button', { className: 'dsp-mini', type: 'button', onClick: () => runPathAction('reveal', file.path, onNotify) }, '定位'),
            h('button', { className: 'dsp-mini', type: 'button', onClick: () => copyText(file.path, () => onNotify('已复制 ' + file.name)) }, '复制'),
          ),
        ),
        expanded && hasBackups
          ? h('div', { className: 'dsp-backups' },
            file.backups.map((backup) => h(BackupRow, { key: backup.path, backup, onNotify })),
          )
          : null,
      )
    }

    function Toast(props) {
      return h('div', {
        style: {
          position: 'fixed', left: '50%', bottom: 28, transform: 'translateX(-50%)',
          background: 'var(--dsw-alias-bg-overlay, #fff)', color: 'var(--dsw-alias-label-primary, #111)',
          border: '1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.14))', borderRadius: 8,
          padding: '6px 14px', fontSize: 12, zIndex: 99, pointerEvents: 'none',
        },
      }, props.text)
    }

    function useToast() {
      const [toast, setToast] = useState(null)
      useEffect(() => {
        if (toast === null) return undefined
        const timer = window.setTimeout(() => setToast(null), 1600)
        return () => window.clearTimeout(timer)
      }, [toast])
      return [toast, setToast]
    }

    function SessionPopover(props) {
      const { sessionId, onClose } = props
      const payload = useSharedIndex()
      const [chosen] = useState(readChosen)
      const [expandedFiles, setExpandedFiles] = useState({})
      const [toast, setToast] = useToast()

      useEffect(() => {
        const onKey = (event) => { if (event.key === 'Escape') onClose() }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [onClose])

      const all = useMemo(() => {
        const source = payload !== null && Array.isArray(payload.files) ? payload.files : []
        return source.filter((file) => file.sessionId === sessionId)
      }, [payload, sessionId])

      const enabled = useMemo(() => (chosen === null ? null : new Set(chosen)), [chosen])

      const files = useMemo(() => {
        if (enabled === null) return all
        return all.filter((file) => enabled.has(file.ext))
      }, [all, enabled])

      const hidden = all.length - files.length
      const backups = files.reduce((sum, file) => sum + (Array.isArray(file.backups) ? file.backups.length : 0), 0)

      const toggleFile = useCallback((path) => {
        setExpandedFiles((current) => ({ ...current, [path]: current[path] !== true }))
      }, [])

      const notify = useCallback((message) => setToast(message), [setToast])

      return createPortal(h('div', null,
        h('div', { className: 'dsp-mask', onClick: onClose }),
        h('div', { className: 'dsp-pop', role: 'dialog', 'aria-label': '第七来路：本会话成品' },
          h('div', { className: 'dsp-pop-head' },
            h('span', { style: { color: 'var(--dsp-brand)', display: 'inline-flex' } }, h(PathGlyph, { size: 16 })),
            h('span', { className: 'dsp-pop-title' }, '本会话成品'),
            h('span', { className: 'dsp-pop-sub' },
              files.length + ' 个文件 · ' + backups + ' 个备份' + (hidden > 0 ? ' · 已按设置隐藏 ' + hidden + ' 个' : ''),
            ),
            h('button', {
              className: 'dsp-headbtn', type: 'button', title: '刷新',
              style: { marginLeft: 'auto' },
              onClick: () => { void refreshShared(true).catch(() => {}) },
            }, '⟳'),
            h('button', { className: 'dsp-headbtn', type: 'button', title: '关闭', onClick: onClose }, '✕'),
          ),
          h('div', { className: 'dsp-pop-body' },
            files.length === 0
              ? h('div', { className: 'dsp-empty' },
                payload === null
                  ? '正在扫描…'
                  : all.length > 0
                    ? '当前小窗只显示部分格式，这 ' + all.length + ' 个文件都被隐藏了。可在「设置 → 插件 → 第七来路」的小窗组件里打开对应格式。'
                    : '这个对话暂时没有产出成品文件。')
              : files.map((file) => h(FileRow, {
                key: file.path,
                file,
                expanded: expandedFiles[file.path] === true,
                onToggle: () => toggleFile(file.path),
                onNotify: notify,
              })),
          ),
        ),
        toast !== null ? h(Toast, { text: toast }) : null,
      ), document.body)
    }

    function makeHeaderEntry() {
      return function HeaderEntry(props) {
        const sessionId = typeof props.sessionId === 'string' ? props.sessionId : ''
        const [open, setOpen] = useState(false)
        if (sessionId === '') return null
        return h(React.Fragment, null,
          h('button', {
            className: 'dsp-headbtn', type: 'button',
            title: '第七来路：查看本会话产出的成品',
            'aria-expanded': open ? 'true' : 'false',
            onClick: () => setOpen((value) => !value),
          }, h(PathGlyph, { size: 16 })),
          open ? h(SessionPopover, { sessionId, onClose: () => setOpen(false) }) : null,
        )
      }
    }

    /** 小窗入口自己的设置子页面：只选格式，不扫描文件。 */
    function PopoverSettings() {
      const [chosen, setChosen] = useState(readChosen)
      const [cached] = useState(readCachedFormats)
      const [toast, setToast] = useToast()

      const formats = cached !== null ? cached : FALLBACK_FORMATS
      const availableExts = useMemo(() => formats.map((item) => item.ext), [formats])
      const enabled = useMemo(() => (chosen === null ? null : new Set(chosen)), [chosen])
      const isEnabled = useCallback((ext) => (enabled === null ? true : enabled.has(ext)), [enabled])
      const activeCount = enabled === null ? availableExts.length : availableExts.filter((ext) => enabled.has(ext)).length

      const apply = useCallback((next) => {
        setChosen(next)
        writeChosen(next)
        setToast(next === null ? '已恢复默认：小窗显示全部格式' : '小窗格式已更新')
      }, [setToast])

      const toggleExt = useCallback((ext) => {
        const base = chosen === null ? availableExts.slice() : chosen.slice()
        apply(base.includes(ext) ? base.filter((item) => item !== ext) : base.concat(ext))
      }, [chosen, availableExts, apply])

      const setGroup = useCallback((items, on) => {
        const set = new Set(chosen === null ? availableExts.slice() : chosen.slice())
        for (const item of items) {
          if (on) set.add(item.ext)
          else set.delete(item.ext)
        }
        apply(Array.from(set))
      }, [chosen, availableExts, apply])

      return h('div', { className: 'dsp-popsets' },
        h('div', null,
          h('div', { className: 'dsp-popsets-title' }, '第七来路 · 顶端小窗入口'),
          h('div', { className: 'dsp-popsets-desc' },
            '这里决定会话标题栏右上角的小窗显示哪些格式的成品。选择立即生效并记住；这个页面不扫描文件，格式列表来自上一次扫描的结果。'),
        ),
        h('div', { className: 'dsp-popsets-bar' },
          h('span', { className: 'dsp-count' }, '已启用 ' + activeCount + ' / ' + availableExts.length + ' 种格式'),
          h('div', { style: { marginLeft: 'auto', display: 'flex', gap: '6px' } },
            h('button', { className: 'dsp-btn', type: 'button', onClick: () => apply(null) }, '恢复默认'),
          ),
        ),
        extGroups(formats).map((group) => h('div', { className: 'dsp-card', key: group.type },
          h('div', { className: 'dsp-card-head' },
            h('span', { className: 'dsp-card-title' }, group.label),
            h('span', { className: 'dsp-count' }, group.items.length + ' 种'),
            h('div', { className: 'dsp-card-actions' },
              h('button', { className: 'dsp-mini', type: 'button', onClick: () => setGroup(group.items, true) }, '全开'),
              h('button', { className: 'dsp-mini', type: 'button', onClick: () => setGroup(group.items, false) }, '全关'),
            ),
          ),
          group.items.map((item) => h('div', { className: 'dsp-setrow', key: item.ext },
            h('div', { className: 'dsp-setext' },
              h('span', { className: 'dsp-setname' }, '.' + item.ext),
              item.count > 0 ? h('span', { className: 'dsp-sethint' }, '上次扫描 ' + item.count + ' 个文件') : null,
            ),
            h('label', { className: 'dsp-switch' },
              h('input', { type: 'checkbox', checked: isEnabled(item.ext), onChange: () => toggleExt(item.ext) }),
              h('span', { className: 'dsp-switch-track' }, h('span', { className: 'dsp-switch-thumb' })),
            ),
          )),
        )),
        cached === null
          ? h('div', { className: 'dsp-popsets-desc' },
            '还没有扫描记录，显示的是内置格式清单；打开一次小窗或侧栏入口后，这里会换成实际产出过的格式。')
          : null,
        toast !== null ? h(Toast, { text: toast }) : null,
      )
    }

    function apply(ctx) {
      try {
        ctx.effect(() => ensureStyles(), 'seventh-path-popover: styles')
      } catch (error) {
        try { console.error('[seventh-path-popover] styles failed', error) } catch {}
      }

      const safeInject = (key, label, register) => {
        try {
          ctx.slots.inject(key, () => {
            try {
              return register()
            } catch (error) {
              try { console.error('[seventh-path-popover] register failed: ' + label, error) } catch {}
              return () => {}
            }
          })
        } catch (error) {
          try { console.error('[seventh-path-popover] inject failed: ' + label, error) } catch {}
        }
      }

      const HeaderEntry = makeHeaderEntry()
      safeInject('conversation.session.header.actions', 'header', () => ctx.slots.register(
        { name: 'conversation.session.header.actions', id: NS, order: 5 },
        (props) => h(HeaderEntry, props),
      ))

      safeInject('settings.section', 'settings-section', () => ctx.slots.register(
        { name: 'settings.section', id: NS, order: 26, label: () => '第七来路 · 顶端小窗入口' },
        () => h(PopoverSettings, null),
      ))

      safeInject('settings.section.icon', 'settings-icon', () => ctx.slots.register(
        { name: 'settings.section.icon', id: NS },
        (props) => h(PathGlyph, {
          size: props !== null && typeof props === 'object' && typeof props.size === 'number' ? props.size : 16,
        }),
      ))
    }

    return {
      name: '@wuyinui/dsh-seventh-path-popover',
      inject: ['slots'],
      apply,
    }
  },
})
