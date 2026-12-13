/**
 * 第七来路（Seventh Path）— 浏览器半。
 *
 * 主包负责两件事：
 * 1. 左侧栏图标 → 主面板：按「工作区 → 对话 → 文件」展示全部对话产出的成品
 *    与 .vN.bak 备份链；默认折叠对话，点开才渲染；共享缓存 + 后台刷新。
 * 2. 扫描与打开/定位 API（/dsh-seventh/api/*），也供小窗子包使用。
 *
 * 会话标题栏的小窗入口在子包 popover/ 里，它是插件详情「包含的组件」中的第二个
 * 组件，可以单独开关。两个组件的设置子页面都只读扫描缓存、不触发文件扫描。
 * 侧栏面板内的「设置」与本组件的设置子页面共享同一份偏好。
 * 插件详情页的配置卡片（plugins.bundle.config）放三个开关：滚动备份提示、
 * 默认折叠对话、默认渲染全部文件，与设置子页面共享同一份设置。
 *
 * 美术对齐宿主：使用 dsw-* 设计变量（带 fallback）、16px 描边图标、
 * 34px 行高、8px 行圆角、等宽路径字体，并尊重「减少动态效果」设置。
 */
window.__ModuleLoader__.load({
  id: '@wuyinui/dsh-seventh-path',
  factory: (require) => {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement
    const { useState, useEffect, useMemo, useCallback } = React
    const createPortal = ReactDOM.createPortal

    const NS = 'seventh-path'
    /** 插件详情页配置区的 key，必须与 package.json 的包名一致。 */
    const BUNDLE_ID = '@wuyinui/dsh-seventh-path'
    const API = '/dsh-seventh/api'
    const STORAGE_KEY = 'dsh-seventh-path:exts'
    const FORMAT_CACHE_KEY = 'dsh-seventh-path:formats'
    const FILE_PAGE = 100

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
      .dsp-root, .dsp-pop, .dsp-setpage, .dsp-bundle {
        --dsp-bg: var(--dsw-alias-bg-base, #ffffff);
        --dsp-layer1: var(--dsw-alias-bg-layer-1, rgba(0,0,0,.03));
        --dsp-layer2: var(--dsw-alias-bg-layer-2, rgba(0,0,0,.05));
        --dsp-border1: var(--dsw-alias-border-l1, rgba(0,0,0,.08));
        --dsp-border2: var(--dsw-alias-border-l2, rgba(0,0,0,.14));
        --dsp-label: var(--dsw-alias-label-primary, #1a1a1a);
        --dsp-label2: var(--dsw-alias-label-secondary, #5a5a5a);
        --dsp-label3: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary, #7a7a7a));
        --dsp-hover: var(--dsw-alias-interactive-bg-hover, rgba(0,0,0,.05));
        --dsp-hover-accent: var(--dsw-alias-interactive-bg-hover-accent, rgba(0,0,0,.08));
        --dsp-active: var(--dsw-alias-interactive-bg-active, rgba(0,0,0,.08));
        --dsp-brand: var(--dsw-alias-brand-primary, #3b6fe0);
        --dsp-error: var(--dsw-alias-state-error-primary, #e5484d);
        --dsp-mono: var(--dsh-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
        --dsp-shadow: var(--dsw-shadow-lv2, 0 12px 32px rgba(0,0,0,.18));
      }
      .dsp-root { display: flex; flex-direction: column; height: 100%; min-height: 0;
        background: var(--dsp-bg); color: var(--dsp-label);
        font-size: 13px; line-height: 1.5;
        font-family: var(--dsh-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif); }
      .dsp-head { display: flex; align-items: flex-start; gap: 12px; padding: 18px 20px 10px; }
      .dsp-title { font-size: 16px; font-weight: 650; letter-spacing: .2px; }
      .dsp-sub { color: var(--dsp-label3); font-size: 12px; margin-top: 2px; }
      .dsp-actions { margin-left: auto; display: flex; gap: 6px; }
      .dsp-btn { appearance: none; border: 1px solid var(--dsp-border2);
        background: var(--dsp-layer1); color: var(--dsp-label);
        border-radius: 8px; padding: 5px 10px; font-size: 12px; cursor: pointer; }
      .dsp-btn:hover { background: var(--dsp-hover); }
      .dsp-btn[data-active='1'] { border-color: var(--dsp-brand); color: var(--dsp-brand); }
      .dsp-body { flex: 1; min-height: 0; overflow: auto; padding: 2px 16px 24px; }
      .dsp-ws { margin-top: 4px; }
      .dsp-row { display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 8px;
        border-radius: 8px; cursor: pointer; user-select: none; }
      .dsp-row:hover { background: var(--dsp-hover); }
      .dsp-row[data-active='1'] { background: var(--dsp-active); }
      .dsp-caret { width: 14px; flex: none; display: inline-flex; align-items: center;
        justify-content: center; color: var(--dsp-label3); transition: transform .15s ease; }
      .dsp-caret[data-open='1'] { transform: rotate(90deg); }
      .dsp-ws-title { font-weight: 650; white-space: nowrap; }
      .dsp-ws-path { flex: 1; min-width: 0; color: var(--dsp-label3); font-size: 11.5px;
        font-family: var(--dsp-mono); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .dsp-count { flex: none; color: var(--dsp-label3); font-size: 11.5px;
        font-variant-numeric: tabular-nums; }
      .dsp-indent { margin-left: 14px; padding-left: 10px; border-left: 1px solid var(--dsp-border1); }
      .dsp-session-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .dsp-session-date { flex: none; color: var(--dsp-label3); font-size: 11.5px;
        font-variant-numeric: tabular-nums; }
      .dsp-file { display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 8px;
        border-radius: 8px; }
      .dsp-file:hover { background: var(--dsp-hover); }
      .dsp-ext { flex: none; width: 42px; text-align: center; font-size: 10px; font-weight: 600;
        letter-spacing: .3px; text-transform: uppercase; color: var(--dsp-brand); }
      .dsp-name { min-width: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .dsp-meta { flex: none; color: var(--dsp-label3); font-size: 11.5px; display: flex;
        gap: 8px; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .dsp-ops { flex: none; display: flex; gap: 4px; opacity: 0; transition: opacity .12s ease; }
      .dsp-file:hover .dsp-ops, .dsp-row:hover .dsp-ops,
      .dsp-file:focus-within .dsp-ops, .dsp-row:focus-within .dsp-ops { opacity: 1; }
      .dsp-mini { appearance: none; border: 1px solid var(--dsp-border1);
        background: transparent; color: var(--dsp-label2); border-radius: 6px;
        font-size: 11px; padding: 2px 7px; cursor: pointer; white-space: nowrap; }
      .dsp-mini:hover { color: var(--dsp-label); border-color: var(--dsp-border2);
        background: var(--dsp-hover); }
      .dsp-mini[data-primary='1'] { color: var(--dsp-brand); border-color: var(--dsp-brand); }
      .dsp-backups { margin-left: 58px; padding-left: 10px; border-left: 1px dashed var(--dsp-border1); }
      .dsp-backup { display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 6px;
        border-radius: 6px; color: var(--dsp-label3); font-size: 12px; }
      .dsp-backup:hover { background: var(--dsp-hover); }
      .dsp-backup-v { color: var(--dsp-label); font-variant-numeric: tabular-nums; }
      .dsp-empty { padding: 44px 12px; text-align: center; color: var(--dsp-label3); }
      .dsp-error { margin: 8px 16px; padding: 8px 12px; border-radius: 8px;
        border: 1px solid var(--dsp-error); color: var(--dsp-error); font-size: 12px; }
      .dsp-settings { padding: 4px 16px 24px; display: flex; flex-direction: column; gap: 12px; }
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
      .dsp-setpage { display: flex; flex-direction: column; gap: 14px; padding: 2px 0 28px; max-width: 760px; }
      .dsp-setpage-title { font-size: 17px; font-weight: 650; letter-spacing: .2px; }
      .dsp-setpage-desc { color: var(--dsp-label3); font-size: 12px; line-height: 1.6; margin-top: 4px; }
      .dsp-setpage-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .dsp-bundle { display: flex; flex-direction: column; gap: 2px; padding: 2px 0 4px;
        color: var(--dsp-label); font-size: 13px; line-height: 1.5; }
      .dsp-bundle .dsp-setrow { border-top: none; padding: 4px 0; }
      .dsp-bundle .dsp-setrow + .dsp-setrow { border-top: 1px solid var(--dsp-border1); }
      .dsp-bundle-error { color: var(--dsp-error); font-size: 11.5px; }
      .dsp-setwarn { color: var(--dsp-error); font-size: 11.5px; line-height: 1.55; }
      .dsp-entry { border: 1px solid var(--dsp-border2); border-radius: 14px;
        background: var(--dsp-layer1); overflow: hidden; }
      .dsp-entry-head { display: flex; align-items: center; gap: 10px; padding: 12px 14px;
        border-bottom: 1px solid var(--dsp-border1); flex-wrap: wrap; }
      .dsp-entry-title { font-weight: 650; }
      .dsp-entry-sub { color: var(--dsp-label3); font-size: 11.5px; }
      .dsp-entry-body { padding: 0 14px 12px; }
      .dsp-setgroup-head { display: flex; align-items: center; gap: 8px; padding: 10px 0 2px;
        color: var(--dsp-label2); font-size: 12px; font-weight: 600; }
      .dsp-mask { position: fixed; inset: 0; z-index: 90; }
      .dsp-pop { position: fixed; top: 72px; right: 28px; width: min(560px, calc(100vw - 56px));
        max-height: min(72vh, 640px); display: flex; flex-direction: column; z-index: 91;
        background: var(--dsp-bg); border: 1px solid var(--dsp-border2);
        border-radius: 14px; box-shadow: var(--dsp-shadow); overflow: hidden;
        animation: dsp-pop-in .16s ease; }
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
      @media (prefers-reduced-motion: reduce) {
        .dsp-pop { animation: none; }
        .dsp-caret, .dsp-ops, .dsp-switch-track, .dsp-switch-thumb { transition: none; }
      }
    `

    function ensureStyles() {
      if (typeof document === 'undefined') return () => {}
      const id = 'dsh-seventh-path-styles'
      if (document.getElementById(id) !== null) return () => {}
      const style = document.createElement('style')
      style.id = id
      style.textContent = CSS
      document.head.appendChild(style)
      return () => { try { style.remove() } catch {} }
    }

    function readChosen(key) {
      try {
        const raw = window.localStorage.getItem(key)
        if (raw === null) return null
        const parsed = JSON.parse(raw)
        if (!Array.isArray(parsed)) return null
        return parsed.filter((item) => typeof item === 'string')
      } catch {
        return null
      }
    }

    function writeChosen(key, value) {
      try {
        if (value === null) window.localStorage.removeItem(key)
        else window.localStorage.setItem(key, JSON.stringify(value))
      } catch {}
    }

    /** 最近一次扫描到的格式清单，供设置子页面读取（设置页自身不扫描）。 */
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

    /**
     * 一份「按扩展名筛选」的偏好存进 localStorage，并在同页内广播：
     * 侧栏面板、会话小窗、设置页读同一份值，任一处改动立即反映到其余两处。
     */
    function makeExtStore(storageKey) {
      let value
      let loaded = false
      const listeners = new Set()
      const read = () => {
        if (!loaded) {
          value = readChosen(storageKey)
          loaded = true
        }
        return value
      }
      const notify = () => {
        for (const listener of Array.from(listeners)) {
          try { listener() } catch {}
        }
      }
      const write = (next) => {
        value = next
        loaded = true
        writeChosen(storageKey, next)
        notify()
      }
      let storageBound = false
      const bindStorage = () => {
        if (storageBound || typeof window === 'undefined') return
        storageBound = true
        window.addEventListener('storage', (event) => {
          if (event.key !== null && event.key !== storageKey) return
          loaded = false
          read()
          notify()
        })
      }
      return {
        read,
        write,
        subscribe(listener) {
          bindStorage()
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
      }
    }

    const sidebarStore = makeExtStore(STORAGE_KEY)

    function useExtChoice(store) {
      const [value, setValue] = useState(() => store.read())
      useEffect(() => {
        setValue(store.read())
        return store.subscribe(() => setValue(store.read()))
      }, [store])
      const update = useCallback((next) => { store.write(next) }, [store])
      return [value, update]
    }

    function pad(value) {
      return String(value).padStart(2, '0')
    }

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

    async function fetchIndex(force, full) {
      const query = []
      if (force === true) query.push('refresh=1')
      if (full === true) query.push('full=1')
      const params = query.length > 0 ? '?' + query.join('&') : ''
      const response = await fetch(API + '/files' + params, {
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
    let startupRefreshDone = false
    const sharedListeners = new Set()

    function notifyShared() {
      for (const listener of sharedListeners) {
        try { listener() } catch {}
      }
    }

    function refreshShared(force, full) {
      if (sharedPromise !== null && !force) return sharedPromise
      sharedPromise = fetchIndex(force, full)
        .then((payload) => {
          sharedPayload = payload
          sharedAt = Date.now()
          notifyShared()
          return payload
        })
        .finally(() => { sharedPromise = null })
      return sharedPromise
    }

    function useSharedIndex(poll) {
      const [payload, setPayload] = useState(sharedPayload)
      useEffect(() => {
        const listener = () => setPayload(sharedPayload)
        sharedListeners.add(listener)
        if (sharedPayload === null) {
          void refreshShared(false).catch(() => {})
        }
        return () => { sharedListeners.delete(listener) }
      }, [])
      useEffect(() => {
        if (poll !== true) return undefined
        const timer = window.setInterval(() => {
          if (Date.now() - sharedAt > 30_000) void refreshShared(false).catch(() => {})
        }, 30_000)
        return () => window.clearInterval(timer)
      }, [poll])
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

    function extGroupsOf(extensions) {
      const available = Array.isArray(extensions) ? extensions : []
      return TYPE_ORDER
        .map((type) => ({
          type,
          label: TYPE_LABEL[type],
          items: available.filter((item) => item.type === type),
        }))
        .filter((group) => group.items.length > 0)
    }

    function extGroups(payload) {
      return extGroupsOf(payload !== null && Array.isArray(payload.extensions) ? payload.extensions : [])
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
      return h('span', { className: 'dsp-caret', 'data-open': props.open ? '1' : '0' },
        h('svg', { width: 10, height: 10, viewBox: '0 0 10 10', 'aria-hidden': 'true' },
          h('path', { d: 'M3.2 1.6 L6.8 5 L3.2 8.4', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        ),
      )
    }

    function BackupRow(props) {
      const { backup, onCopied } = props
      return h('div', { className: 'dsp-backup' },
        h('span', { className: 'dsp-backup-v' }, 'v' + backup.version),
        h('span', null, formatDateTime(backup.mtime)),
        h('span', null, formatSize(backup.size)),
        h('span', { style: { marginLeft: 'auto', display: 'flex', gap: '4px' } },
          h('button', { className: 'dsp-mini', type: 'button', onClick: (e) => { e.stopPropagation(); runPathAction('reveal', backup.path, onCopied) } }, '定位'),
          h('button', { className: 'dsp-mini', type: 'button', onClick: (e) => { e.stopPropagation(); copyText(backup.path, () => onCopied('已复制 ' + backup.name)) } }, '复制'),
        ),
      )
    }

    function FileRow(props) {
      const { file, expanded, onToggle, onJump, onCopied, showJump } = props
      const hasBackups = Array.isArray(file.backups) && file.backups.length > 0
      const withJump = showJump !== false && typeof onJump === 'function'
      return h('div', null,
        h('div', { className: 'dsp-file' },
          h('span', {
            className: 'dsp-caret',
            'data-open': expanded ? '1' : '0',
            style: { cursor: hasBackups ? 'pointer' : 'default', opacity: hasBackups ? 1 : 0, width: 14 },
            role: hasBackups ? 'button' : undefined,
            tabIndex: hasBackups ? 0 : undefined,
            onClick: hasBackups ? onToggle : undefined,
            onKeyDown: hasBackups ? (e) => { if (e.key === 'Enter' || e.key === ' ') onToggle() } : undefined,
          }, h('svg', { width: 10, height: 10, viewBox: '0 0 10 10', 'aria-hidden': 'true' },
            h('path', { d: 'M3.2 1.6 L6.8 5 L3.2 8.4', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }),
          )),
          h('span', { className: 'dsp-ext', title: file.name }, file.ext),
          h('div', { className: 'dsp-main', style: { minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column' } },
            h('span', { className: 'dsp-name', title: file.path }, file.name),
            h('span', { className: 'dsp-path', title: file.dir, style: { color: 'var(--dsp-label3)', fontSize: '11px', fontFamily: 'var(--dsp-mono)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, file.dir),
          ),
          h('div', { className: 'dsp-meta' },
            h('span', { title: '产出时间' }, formatDateTime(file.mtime)),
            h('span', null, formatSize(file.size)),
            hasBackups ? h('span', null, '备份 ×' + file.backups.length) : null,
          ),
          h('div', { className: 'dsp-ops' },
            withJump
              ? h('button', { className: 'dsp-mini', 'data-primary': '1', type: 'button', onClick: onJump }, '跳回')
              : null,
            h('button', { className: 'dsp-mini', type: 'button', onClick: () => runPathAction('open', file.path, onCopied) }, '打开'),
            h('button', { className: 'dsp-mini', type: 'button', onClick: () => runPathAction('reveal', file.path, onCopied) }, '定位'),
            h('button', { className: 'dsp-mini', type: 'button', onClick: () => copyText(file.path, () => onCopied('已复制 ' + file.name)) }, '复制'),
          ),
        ),
        expanded && hasBackups
          ? h('div', { className: 'dsp-backups' },
            file.backups.map((backup) => h(BackupRow, { key: backup.path, backup, onCopied })),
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

    /**
     * 插件设置（host 端 settings.json）：详情页卡片、面板进入行为、设置子页共用
     * 同一份内存值，任一处保存后其余各处立即跟着变。
     */
    let sharedSettings = null
    let settingsPromise = null
    const settingsListeners = new Set()

    function notifySettings() {
      for (const listener of Array.from(settingsListeners)) {
        try { listener() } catch {}
      }
    }

    function normalizeSettings(payload) {
      return {
        rollingBackup: payload !== null && payload.rollingBackup === true,
        defaultFoldSessions: payload === null || payload.defaultFoldSessions !== false,
        renderAllFiles: payload !== null && payload.renderAllFiles === true,
      }
    }

    function loadSettings(force) {
      if (sharedSettings !== null && force !== true) return Promise.resolve(sharedSettings)
      if (settingsPromise !== null && force !== true) return settingsPromise
      settingsPromise = fetch(API + '/settings', {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      })
        .then((response) => response.text())
        .then((text) => {
          let payload = null
          try {
            payload = text === '' ? null : JSON.parse(text)
          } catch {
            payload = null
          }
          if (payload === null || payload.ok !== true) {
            throw new Error(payload !== null && payload.reason ? payload.reason : '读取设置失败')
          }
          sharedSettings = normalizeSettings(payload)
          notifySettings()
          return sharedSettings
        })
        .finally(() => { settingsPromise = null })
      return settingsPromise
    }

    function usePluginSettings() {
      const [value, setValue] = useState(sharedSettings)
      useEffect(() => {
        const listener = () => setValue(sharedSettings)
        settingsListeners.add(listener)
        if (sharedSettings === null) void loadSettings(false).catch(() => {})
        return () => { settingsListeners.delete(listener) }
      }, [])
      return value
    }

    function saveSetting(field, value) {
      return fetch(API + '/settings', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [field]: value }),
      })
        .then((response) => response.text())
        .then((text) => {
          let payload = null
          try {
            payload = text === '' ? null : JSON.parse(text)
          } catch {
            payload = null
          }
          if (payload === null || payload.ok !== true) {
            throw new Error((payload && payload.reason) || '保存失败')
          }
          sharedSettings = normalizeSettings(payload)
          notifySettings()
          return sharedSettings
        })
    }

    function Panel(props) {
      const { ctx } = props
      const payload = useSharedIndex(true)
      const [loading, setLoading] = useState(false)
      const [error, setError] = useState(null)
      const [view, setView] = useState('files')
      const [chosen, setChosen] = useExtChoice(sidebarStore)
      const [closedWs, setClosedWs] = useState({})
      const [openSessions, setOpenSessions] = useState({})
      const [expandedFiles, setExpandedFiles] = useState({})
      const [limits, setLimits] = useState({})
      const [toast, setToast] = useToast()
      const pluginSettings = usePluginSettings()
      // 「默认折叠对话」打开时进入面板只显示工作区行；用户手动展开后不再受它影响。
      const foldSessions = pluginSettings === null ? true : pluginSettings.defaultFoldSessions !== false
      // 「默认渲染全部文件」打开时，刷新走全量扫描（更长的时间预算与文件上限）。
      const renderAllFiles = pluginSettings !== null && pluginSettings.renderAllFiles === true

      const refresh = useCallback(() => {
        setLoading(true)
        setError(null)
        refreshShared(true, renderAllFiles)
          .catch((reason) => setError(String((reason && reason.message) || reason)))
          .finally(() => setLoading(false))
      }, [renderAllFiles])

      // 「默认渲染全部文件」打开时，每次应用启动后第一次进入面板强制全量扫描一次；
      // 关闭时沿用已有缓存（缓存为空时仍会按需扫描），避免每次进入都重扫。
      useEffect(() => {
        if (pluginSettings === null || startupRefreshDone) return
        startupRefreshDone = true
        if (pluginSettings.renderAllFiles === true) refresh()
      }, [pluginSettings, refresh])

      const availableExts = useMemo(() => {
        const available = payload !== null && Array.isArray(payload.extensions) ? payload.extensions : []
        return available.map((item) => item.ext)
      }, [payload])

      const enabled = useMemo(() => (chosen === null ? null : new Set(chosen)), [chosen])
      const isEnabled = useCallback((ext) => (enabled === null ? true : enabled.has(ext)), [enabled])

      const files = useMemo(() => {
        const source = payload !== null && Array.isArray(payload.files) ? payload.files : []
        return source.filter((file) => isEnabled(file.ext))
      }, [payload, isEnabled])

      const tree = useMemo(() => {
        const sessions = payload !== null && Array.isArray(payload.sessions) ? payload.sessions : []
        const workspaces = payload !== null && Array.isArray(payload.workspaces) ? payload.workspaces : []
        const bySession = new Map()
        for (const file of files) {
          const list = bySession.get(file.sessionId)
          if (list === undefined) bySession.set(file.sessionId, [file])
          else list.push(file)
        }
        const byWorkspace = new Map()
        for (const session of sessions) {
          const owned = bySession.get(session.id)
          if (owned === undefined || owned.length === 0) continue
          const list = byWorkspace.get(session.workspaceId)
          const node = { ...session, files: owned }
          if (list === undefined) byWorkspace.set(session.workspaceId, [node])
          else list.push(node)
        }
        const nodes = []
        for (const workspace of workspaces) {
          const owned = byWorkspace.get(workspace.id)
          if (owned === undefined || owned.length === 0) continue
          owned.sort((a, b) => b.updatedAt - a.updatedAt)
          nodes.push({ ...workspace, sessions: owned })
          byWorkspace.delete(workspace.id)
        }
        for (const [workspaceId, owned] of byWorkspace) {
          owned.sort((a, b) => b.updatedAt - a.updatedAt)
          nodes.push({ id: workspaceId, title: owned[0].cwd, path: owned[0].cwd, sessions: owned })
        }
        return nodes
      }, [payload, files])

      const totalFiles = files.length
      const totalSessions = tree.reduce((sum, node) => sum + node.sessions.length, 0)

      const toggleWs = useCallback((id, open) => {
        setClosedWs((current) => ({ ...current, [id]: open === true }))
      }, [])

      const toggleSession = useCallback((id) => {
        setOpenSessions((current) => ({ ...current, [id]: current[id] !== true }))
      }, [])

      const toggleFile = useCallback((path) => {
        setExpandedFiles((current) => ({ ...current, [path]: current[path] !== true }))
      }, [])

      const applyChosen = useCallback((next) => {
        setChosen(next)
      }, [setChosen])

      const toggleExt = useCallback((ext) => {
        const base = chosen === null ? availableExts.slice() : chosen.slice()
        const next = base.includes(ext) ? base.filter((item) => item !== ext) : base.concat(ext)
        applyChosen(next)
      }, [chosen, availableExts, applyChosen])

      const setGroup = useCallback((items, on) => {
        const set = new Set(chosen === null ? availableExts.slice() : chosen.slice())
        for (const item of items) {
          if (on) set.add(item.ext)
          else set.delete(item.ext)
        }
        applyChosen(Array.from(set))
      }, [chosen, availableExts, applyChosen])

      const head = h('div', { className: 'dsp-head' },
        h('div', null,
          h('div', { className: 'dsp-title' }, '第七来路'),
          h('div', { className: 'dsp-sub' },
            loading
              ? '正在扫描…'
              : payload === null
                ? '尚未加载'
                : totalFiles + ' 个成品 · ' + totalSessions + ' 个对话 · ' + tree.length + ' 个工作区'
                  + (payload.partial ? ' · 扫描未完成' : ''),
          ),
        ),
        h('div', { className: 'dsp-actions' },
          h('button', { className: 'dsp-btn', type: 'button', onClick: refresh }, loading ? '刷新中…' : '刷新'),
          h('button', {
            className: 'dsp-btn', type: 'button',
            'data-active': view === 'settings' ? '1' : '0',
            onClick: () => setView(view === 'settings' ? 'files' : 'settings'),
          }, view === 'settings' ? '返回列表' : '设置'),
        ),
      )

      const settings = view === 'settings'
        ? h('div', { className: 'dsp-settings' },
          h('div', { className: 'dsp-sub', style: { marginTop: 0 } },
            '逐项勾选要显示的格式，勾选后立即生效。关闭某个格式后，它的文件不会再出现在列表与统计里。'),
          extGroups(payload).map((group) => h('div', { className: 'dsp-card', key: group.type },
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
                h('span', { className: 'dsp-sethint' }, item.count + ' 个文件'),
              ),
              h('label', { className: 'dsp-switch' },
                h('input', { type: 'checkbox', checked: isEnabled(item.ext), onChange: () => toggleExt(item.ext) }),
                h('span', { className: 'dsp-switch-track' }, h('span', { className: 'dsp-switch-thumb' })),
              ),
            )),
          )),
        )
        : null

      const list = view === 'settings'
        ? null
        : (tree.length === 0
          ? h('div', { className: 'dsp-empty' },
            loading ? '正在扫描…'
              : payload !== null && payload.reason ? payload.reason
                : '没有找到对话产出的成品文件。')
          : tree.map((workspace) => {
            const wsOpen = closedWs[workspace.id] === undefined ? !foldSessions : closedWs[workspace.id] !== true
            const wsCount = workspace.sessions.reduce((sum, s) => sum + s.files.length, 0)
            return h('div', { className: 'dsp-ws', key: workspace.id },
              h('div', {
                className: 'dsp-row',
                role: 'button', tabIndex: 0,
                onClick: () => toggleWs(workspace.id, wsOpen),
                onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') toggleWs(workspace.id, wsOpen) },
              },
                h(Caret, { open: wsOpen }),
                h('span', { className: 'dsp-ws-title' }, workspace.title || '未命名工作区'),
                h('span', { className: 'dsp-ws-path', title: workspace.path }, workspace.path),
                h('span', { className: 'dsp-count' }, wsCount + ' 个'),
              ),
              wsOpen
                ? h('div', { className: 'dsp-indent' },
                  workspace.sessions.map((session) => {
                    const sessionOpen = openSessions[session.id] === true
                    const limit = limits[session.id] ?? FILE_PAGE
                    const shown = session.files.slice(0, limit)
                    const rest = session.files.length - shown.length
                    return h('div', { key: session.id },
                      h('div', {
                        className: 'dsp-row',
                        'data-active': sessionOpen ? '1' : '0',
                        role: 'button', tabIndex: 0,
                        onClick: () => toggleSession(session.id),
                        onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') toggleSession(session.id) },
                      },
                        h(Caret, { open: sessionOpen }),
                        h('span', { className: 'dsp-session-title', title: session.cwd }, session.title || session.cwd),
                        h('span', { className: 'dsp-session-date' }, formatDate(session.updatedAt)),
                        h('span', { className: 'dsp-count' }, session.files.length + ' 个'),
                        h('div', { className: 'dsp-ops' },
                          h('button', {
                            className: 'dsp-mini', 'data-primary': '1', type: 'button',
                            onClick: (e) => { e.stopPropagation(); jumpToSession(ctx, session.id) },
                          }, '跳回对话'),
                        ),
                      ),
                      sessionOpen
                        ? h('div', { className: 'dsp-indent' },
                          shown.map((file) => h(FileRow, {
                            key: file.path,
                            file,
                            expanded: expandedFiles[file.path] === true,
                            onToggle: () => toggleFile(file.path),
                            onJump: () => jumpToSession(ctx, session.id),
                            onCopied: (message) => setToast(message),
                          })),
                          rest > 0
                            ? h('div', { className: 'dsp-row', style: { cursor: 'pointer' }, onClick: () => setLimits((cur) => ({ ...cur, [session.id]: limit + FILE_PAGE * 2 })) },
                              h('span', { className: 'dsp-mini' }, '再显示 ' + Math.min(rest, FILE_PAGE * 2) + ' 个（还有 ' + rest + ' 个）'),
                            )
                            : null,
                        )
                        : null,
                    )
                  }),
                )
                : null,
            )
          }))

      return h('div', { className: 'dsp-root' },
        head,
        error !== null ? h('div', { className: 'dsp-error' }, '扫描失败：' + error) : null,
        h('div', { className: 'dsp-body' }, settings, list),
        toast !== null ? h(Toast, { text: toast }) : null,
      )
    }

    /** 侧边栏入口自己的设置子页面：只选格式，不扫描文件。 */
    function SidebarSettings() {
      const [chosen, setChosen] = useExtChoice(sidebarStore)
      const [cached] = useState(readCachedFormats)
      const [toast, setToast] = useToast()

      const formats = cached !== null ? cached : FALLBACK_FORMATS
      const availableExts = useMemo(() => formats.map((item) => item.ext), [formats])
      const enabled = useMemo(() => (chosen === null ? null : new Set(chosen)), [chosen])
      const isEnabled = useCallback((ext) => (enabled === null ? true : enabled.has(ext)), [enabled])
      const activeCount = enabled === null ? availableExts.length : availableExts.filter((ext) => enabled.has(ext)).length

      const apply = useCallback((next) => {
        setChosen(next)
        setToast(next === null ? '已恢复默认：侧边栏显示全部格式' : '侧边栏格式已更新')
      }, [setChosen, setToast])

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

      return h('div', { className: 'dsp-setpage' },
        h('div', null,
          h('div', { className: 'dsp-setpage-title' }, '第七来路 · 侧边栏入口'),
          h('div', { className: 'dsp-setpage-desc' },
            '这里决定左侧栏图标点开后的面板显示哪些格式的成品。设置不扫描文件，格式列表来自上一次扫描的结果。'),
        ),
        h('div', { className: 'dsp-setpage-bar' },
          h('span', { className: 'dsp-count' }, '已启用 ' + activeCount + ' / ' + availableExts.length + ' 种格式'),
          h('div', { style: { marginLeft: 'auto', display: 'flex', gap: '6px' } },
            h('button', { className: 'dsp-btn', type: 'button', onClick: () => apply(null) }, '恢复默认'),
          ),
        ),
        extGroupsOf(formats).map((group) => h('div', { className: 'dsp-card', key: group.type },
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
          ? h('div', { className: 'dsp-sub' },
            '还没有扫描记录，显示的是内置格式清单；打开一次侧栏面板后，这里会换成实际产出过的格式。')
          : null,
        toast !== null ? h(Toast, { text: toast }) : null,
      )
    }


    /** 插件详情页配置区的一行开关。 */
    function SettingRow(props) {
      const { name, hint, warn, checked, disabled, onChange } = props
      return h('div', { className: 'dsp-setrow' },
        h('div', { className: 'dsp-setext' },
          h('span', { className: 'dsp-setname' }, name),
          hint === undefined ? null : h('span', { className: warn === true ? 'dsp-setwarn' : 'dsp-sethint' }, hint),
        ),
        h('label', { className: 'dsp-switch' },
          h('input', {
            type: 'checkbox',
            checked: checked === true,
            disabled: disabled === true,
            onChange: (event) => onChange(event.target.checked),
          }),
          h('span', { className: 'dsp-switch-track' }, h('span', { className: 'dsp-switch-thumb' })),
        ),
      )
    }

    /**
     * 插件详情页的配置卡片（plugins.bundle.config）：与侧栏面板、设置子页
     * 共用同一份插件设置，逐项保存，保存成功后再以服务端返回值回填。
     */
    function BundleSettings() {
      const settings = usePluginSettings()
      const [saving, setSaving] = useState(null)
      const [error, setError] = useState(null)

      const save = useCallback((field, value) => {
        setSaving(field)
        setError(null)
        saveSetting(field, value)
          .catch((failure) => {
            setError('保存失败：' + String((failure && failure.message) || failure))
          })
          .finally(() => setSaving(null))
      }, [])

      const ready = settings !== null
      return h('div', { className: 'dsp-bundle' },
        h(SettingRow, {
          name: '滚动备份提示',
          hint: '打开后，AI 修改已有文件前会先把它复制为同目录下的 <原名>.vN.bak。默认关闭。',
          checked: ready && settings.rollingBackup === true,
          disabled: !ready || saving !== null,
          onChange: (value) => save('rollingBackup', value),
        }),
        h(SettingRow, {
          name: '默认折叠对话',
          hint: '打开后，每次重启客户端首次打开侧栏面板只显示工作区名，展开工作区才会列出对话。默认打开。',
          checked: ready ? settings.defaultFoldSessions !== false : true,
          disabled: !ready || saving !== null,
          onChange: (value) => save('defaultFoldSessions', value),
        }),
        h(SettingRow, {
          name: '默认渲染全部文件',
          hint: '打开后，每次重启客户端首次进入侧栏面板都会重新扫描全部对话产生的文件；文件多时扫描会明显变慢，影响面板打开速度。默认关闭。',
          warn: true,
          checked: ready && settings.renderAllFiles === true,
          disabled: !ready || saving !== null,
          onChange: (value) => save('renderAllFiles', value),
        }),
        error !== null ? h('div', { className: 'dsp-bundle-error' }, error) : null,
      )
    }

    function SidebarIcon(props) {
      const size = typeof props.size === 'number' ? props.size : 18
      return h('span', { style: { display: 'inline-flex', lineHeight: 0 } }, h(PathGlyph, { size }))
    }

    function apply(ctx) {
      try {
        ctx.effect(() => ensureStyles(), 'seventh-path: styles')
      } catch (error) {
        try { console.error('[seventh-path] styles failed', error) } catch {}
      }

      const safeInject = (key, label, register) => {
        try {
          ctx.slots.inject(key, () => {
            try {
              return register()
            } catch (error) {
              try { console.error('[seventh-path] register failed: ' + label, error) } catch {}
              return () => {}
            }
          })
        } catch (error) {
          try { console.error('[seventh-path] inject failed: ' + label, error) } catch {}
        }
      }

      safeInject('main', 'main', () => ctx.slots.register(
        { name: 'main', key: NS },
        (props) => h(Panel, { ...props, ctx }),
      ))

      safeInject('sidebar.panellist', 'sidebar', () => ctx.slots.register(
        { name: 'sidebar.panellist', id: NS, order: 45, label: () => '第七来路' },
        (props) => h(SidebarIcon, props),
      ))

      safeInject('settings.section', 'settings-section', () => ctx.slots.register(
        { name: 'settings.section', id: 'seventh-path-sidebar', order: 25, label: () => '第七来路 · 侧边栏入口' },
        () => h(SidebarSettings, null),
      ))

      safeInject('settings.section.icon', 'settings-icon', () => ctx.slots.register(
        { name: 'settings.section.icon', id: 'seventh-path-sidebar' },
        (props) => h(PathGlyph, {
          size: props !== null && typeof props === 'object' && typeof props.size === 'number' ? props.size : 16,
        }),
      ))

      safeInject('plugins.bundle.config', 'bundle-config', () => ctx.slots.register(
        { name: 'plugins.bundle.config', key: BUNDLE_ID, order: 20 },
        () => h(BundleSettings, null),
      ))
    }

    return {
      name: '@wuyinui/dsh-seventh-path',
      inject: ['slots'],
      apply,
    }
  },
})
