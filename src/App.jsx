import { useState, useEffect, useRef, useCallback } from 'react'
import simpleheat from 'simpleheat'
import './index.css'

const MINIMAP_FILES = {
  AmbroseValley: '/minimaps/AmbroseValley_Minimap.png',
  GrandRift:     '/minimaps/GrandRift_Minimap.png',
  Lockdown:      '/minimaps/Lockdown_Minimap.jpg',
}

const PLAYER_COLORS = [
  '#00e5ff','#ff6b35','#39d353','#f85149','#e3b341',
  '#a371f7','#58a6ff','#ff7b72','#56d364','#d29922',
  '#79c0ff','#ffa657','#7ee787','#ff9d87','#cae8ff',
]
const BOT_COLOR = '#8899aa'
const EVENT_COLORS = {
  BK:  '#ff6b35',  // BotKill → orange (combat/aggression)
  BKD: '#f85149',  // BotKilled → red (player death)
  ST:  '#a371f7',  // Storm death → purple (environmental)
  L:   '#e3b341',  // Loot → yellow (reward)
}

function fmtMs(ms) {
  const s = Math.floor(ms / 1000), rem = ms % 1000
  return `${s}.${String(Math.round(rem)).padStart(3,'0')}s`
}
function shortId(id) {
  if (!id) return '—'
  return id.length > 18 ? id.slice(0,8)+'…'+id.slice(-4) : id
}

function MapCanvas({ mapName, matchData, heatmaps, visState, heatmapLayer, timeMs, displaySize, zoom = 1, viewCenter = { x: 512, y: 512 } }) {
  const bgRef = useRef(null)
  const hmRef = useRef(null)
  const evtRef = useRef(null)
  const dotRef = useRef(null)
  const imgCache = useRef({})
  const W = displaySize, H = displaySize
  const scale = W / 1024 * zoom
  const offX  = W / 2 - viewCenter.x * scale
  const offY  = H / 2 - viewCenter.y * scale

  useEffect(() => {
    const canvas = bgRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0,0,W,H)
    const src = MINIMAP_FILES[mapName]
    if (!src) return
    const draw = (img) => ctx.drawImage(img, offX, offY, 1024 * scale, 1024 * scale)
    if (imgCache.current[mapName]) { draw(imgCache.current[mapName]); return }
    const img = new Image()
    img.onload = () => { imgCache.current[mapName] = img; draw(img) }
    img.src = src
  }, [mapName, W, H, scale, offX, offY])

  useEffect(() => {
    const canvas = hmRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0,0,W,H)
    if (!heatmapLayer || !heatmaps?.[mapName]) return

    // Dead zones: grid-based rendering — not a heatmap
    if (heatmapLayer === 'dead_zones') {
      const cells = heatmaps[mapName]['dead_zones']
      if (cells?.length) {
        const GRID = 16
        const cellGame   = 1024 / GRID       // 64 game units per cell
        const cellCanvas = cellGame * scale   // cell size in canvas pixels
        ctx.fillStyle   = 'rgba(255, 50, 50, 0.28)'
        ctx.strokeStyle = 'rgba(255, 80, 80, 0.50)'
        ctx.lineWidth   = 0.5
        for (const [col, row] of cells) {
          const cx = col * cellGame * scale + offX
          const cy = row * cellGame * scale + offY
          ctx.fillRect(cx, cy, cellCanvas, cellCanvas)
          ctx.strokeRect(cx, cy, cellCanvas, cellCanvas)
        }
      }
      return
    }

    const points = heatmaps[mapName][heatmapLayer]
    if (!points?.length) return
    const heat = simpleheat(canvas)
    const cfgs = {
      kills:   { r:22, blur:0.85, g:{0.2:'#330000',0.5:'#cc3300',0.8:'#ff6b35',1.0:'#ffcc00'} },
      deaths:  { r:22, blur:0.85, g:{0.2:'#1a0000',0.5:'#8b0000',0.8:'#f85149',1.0:'#ff9999'} },
      traffic: { r:18, blur:0.9,  g:{0.2:'#001133',0.5:'#003366',0.8:'#0099cc',1.0:'#00e5ff'} },
      loot:    { r:18, blur:0.85, g:{0.2:'#1a1100',0.5:'#664400',0.8:'#cc8800',1.0:'#e3b341'} },
      storm:   { r:25, blur:0.8,  g:{0.3:'#1a0033',0.6:'#660099',0.9:'#a371f7',1.0:'#d4aaff'} },
    }
    const cfg = cfgs[heatmapLayer] || cfgs.traffic
    heat.radius(cfg.r*scale, cfg.r*scale*0.7)
    heat.gradient(cfg.g)
    heat.data(points.map(([px,py]) => [px*scale + offX, py*scale + offY, 1]))
    heat.draw(0.05)
  }, [heatmapLayer, heatmaps, mapName, W, H, scale, offX, offY])

  useEffect(() => {
    const canvas = evtRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0,0,W,H)
    if (!matchData) return

    Object.entries(matchData).forEach(([uid, pdata], idx) => {
      const isBot = pdata.is_bot
      if (isBot && !visState.bots) return
      if (!isBot && !visState.humans) return
      const color = isBot ? BOT_COLOR : PLAYER_COLORS[idx % PLAYER_COLORS.length]
      const evs = pdata.events.filter(e => e[0] <= timeMs)
      const pos = evs.filter(e => e[3]==='P'||e[3]==='BP')

      if (pos.length > 1 && visState.paths) {
        ctx.beginPath()
        ctx.strokeStyle = color
        ctx.lineWidth = isBot ? Math.max(1.5, scale*1.5) : Math.max(2, scale*2)
        ctx.globalAlpha = isBot ? 0.45 : 0.5
        ctx.lineJoin = 'round'; ctx.lineCap = 'round'
        pos.forEach(([,px,py], i) => {
          if(i===0) ctx.moveTo(px*scale + offX, py*scale + offY)
          else ctx.lineTo(px*scale + offX, py*scale + offY)
        })
        ctx.stroke()
        ctx.globalAlpha = 1
      }
    })

    if (visState.events) {
      Object.entries(matchData).forEach(([uid, pdata], idx) => {
        const isBot = pdata.is_bot
        if (isBot && !visState.bots) return
        if (!isBot && !visState.humans) return
        pdata.events.filter(e => e[0]<=timeMs && e[3]!=='P' && e[3]!=='BP').forEach(([,px,py,type]) => {
          const ex = px*scale + offX, ey = py*scale + offY
          const color = EVENT_COLORS[type] || '#fff'
          const ms = Math.max(6, 5 * scale) // marker size scales with zoom, min 6px
          ctx.save(); ctx.globalAlpha = 0.9
          if (type==='K'||type==='BK') {
            ctx.strokeStyle=color; ctx.lineWidth=Math.max(2, scale*1.5)
            ctx.beginPath(); ctx.moveTo(ex-ms,ey-ms); ctx.lineTo(ex+ms,ey+ms); ctx.stroke()
            ctx.beginPath(); ctx.moveTo(ex+ms,ey-ms); ctx.lineTo(ex-ms,ey+ms); ctx.stroke()
          } else if (type==='KD'||type==='BKD') {
            ctx.fillStyle=color
            ctx.beginPath(); ctx.moveTo(ex,ey-ms); ctx.lineTo(ex+ms,ey); ctx.lineTo(ex,ey+ms); ctx.lineTo(ex-ms,ey); ctx.closePath(); ctx.fill()
          } else if (type==='ST') {
            ctx.strokeStyle=color; ctx.lineWidth=Math.max(2, scale*1.5)
            ctx.beginPath(); ctx.arc(ex,ey,ms,0,Math.PI*2); ctx.stroke()
            ctx.fillStyle=color; ctx.globalAlpha=0.3; ctx.fill()
          } else if (type==='L') {
            ctx.fillStyle=color; ctx.globalAlpha=1
            ctx.fillRect(ex-ms,ey-ms,ms*2,ms*2)
            ctx.strokeStyle='#fff'; ctx.lineWidth=Math.max(1, scale)
            ctx.globalAlpha=0.6
            ctx.strokeRect(ex-ms,ey-ms,ms*2,ms*2)
          }
          ctx.restore()
        })
      })
    }
  }, [matchData, timeMs, visState, W, H, scale, offX, offY])

  useEffect(() => {
    const canvas = dotRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0,0,W,H)
    if (!matchData) return

    Object.entries(matchData).forEach(([uid, pdata], idx) => {
      const isBot = pdata.is_bot
      if (isBot && !visState.bots) return
      if (!isBot && !visState.humans) return
      const color = isBot ? BOT_COLOR : PLAYER_COLORS[idx % PLAYER_COLORS.length]
      const positions = pdata.events.filter(e => (e[3]==='P'||e[3]==='BP') && e[0]<=timeMs)
      if (!positions.length) return
      const last = positions[positions.length-1]
      const dx = last[1]*scale + offX, dy = last[2]*scale + offY
      const r = isBot ? 3 : 5

      if (!isBot) {
        const grd = ctx.createRadialGradient(dx,dy,0,dx,dy,r+4)
        grd.addColorStop(0, color+'66'); grd.addColorStop(1,'transparent')
        ctx.beginPath(); ctx.arc(dx,dy,r+4,0,Math.PI*2)
        ctx.fillStyle=grd; ctx.fill()
      }
      ctx.beginPath(); ctx.arc(dx,dy,r,0,Math.PI*2)
      ctx.fillStyle=color; ctx.fill()
      if (!isBot) {
        ctx.beginPath(); ctx.arc(dx,dy,r,0,Math.PI*2)
        ctx.strokeStyle='#ffffff44'; ctx.lineWidth=1; ctx.stroke()
      }
    })
  }, [matchData, timeMs, visState, W, H, scale, offX, offY])

  return (
    <div className="map-canvas-wrapper" style={{width:W,height:H}}>
      <canvas ref={bgRef} width={W} height={H} style={{zIndex:0,position:'absolute',top:0,left:0}} />
      <canvas ref={hmRef} width={W} height={H} style={{zIndex:2,position:'absolute',top:0,left:0,opacity:0.75}} />
      <canvas ref={evtRef} width={W} height={H} style={{zIndex:3,position:'absolute',top:0,left:0}} />
      <canvas ref={dotRef} width={W} height={H} style={{zIndex:4,position:'absolute',top:0,left:0}} />
      <div className="scanline" />
    </div>
  )
}

export default function App() {
  const [data, setData]             = useState(null)
  const [selectedMap, setMap]       = useState('AmbroseValley')
  const [selectedDates, setDates]   = useState(new Set(['2026-02-10','2026-02-11','2026-02-12','2026-02-13','2026-02-14']))
  const [selectedMatch, setMatch]   = useState(null)
  const [heatmapLayer, setHmLayer]  = useState(null)
  const [timeMs, setTimeMs]         = useState(0)
  const [playing, setPlaying]       = useState(false)
  const [speed, setSpeed]           = useState(1)
  const [visState, setVis]          = useState({humans:true,bots:true,paths:true,events:true})
  const [sortBy, setSortBy]         = useState('kills')
  const [mouseCoord, setMouseCoord] = useState(null)
  const [displaySize, setDispSize]  = useState(600)
  const [zoom, setZoom]             = useState(1)
  const [viewCenter, setViewCenter] = useState({ x: 512, y: 512 })
  const mapAreaRef  = useRef(null)
  const animRef     = useRef(null)
  const lastTsRef   = useRef(null)
  const isPanningRef = useRef(false)
  const panStartRef  = useRef(null)
  const zoomRef      = useRef(1)
  const viewCenterRef = useRef({ x: 512, y: 512 })

  useEffect(() => {
    fetch('/processed_data.json').then(r=>r.json()).then(setData)
  }, [])

  const SORT_FNS = {
    kills:    (a,b) => b.kills    - a.kills,
    loots:    (a,b) => b.loots    - a.loots,
    duration: (a,b) => b.duration_ms - a.duration_ms,
    bots:     (a,b) => b.n_bots   - a.n_bots,
  }
  const filteredMatches = data
    ? Object.values(data.matches)
        .filter(m => m.map===selectedMap && selectedDates.has(m.date))
        .sort(SORT_FNS[sortBy] || SORT_FNS.kills)
    : []

  const currentMatch     = selectedMatch ? data?.matches?.[selectedMatch] : null
  const currentMatchData = selectedMatch ? data?.match_data?.[selectedMatch] : null
  const matchDuration    = currentMatch?.duration_ms || 0

  useEffect(() => {
    if (!playing) { cancelAnimationFrame(animRef.current); lastTsRef.current=null; return }
    const TARGET_DURATION_MS = 60000 // 60 seconds at 1x
    const playbackScale = matchDuration > 0 ? matchDuration / TARGET_DURATION_MS : 1
    const tick = (now) => {
      if (lastTsRef.current===null) lastTsRef.current=now
      const delta = (now - lastTsRef.current) * speed * playbackScale
      lastTsRef.current = now
      setTimeMs(prev => {
        const next = prev + delta
        if (next >= matchDuration) { setPlaying(false); return matchDuration }
        return next
      })
      animRef.current = requestAnimationFrame(tick)
    }
    animRef.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(animRef.current)
  }, [playing, speed, matchDuration])

  useEffect(() => { setTimeMs(0); setPlaying(false) }, [selectedMatch])

  useEffect(() => { zoomRef.current = zoom }, [zoom])
  useEffect(() => { viewCenterRef.current = viewCenter }, [viewCenter])

  useEffect(() => {
    const calc = () => {
      if (!mapAreaRef.current) return
      const {width, height} = mapAreaRef.current.getBoundingClientRect()
      setDispSize(Math.floor(Math.min(width-32, height-70, 720)))
    }
    calc()
    window.addEventListener('resize', calc)
    return () => window.removeEventListener('resize', calc)
  // Re-run when data loads so mapAreaRef.current is actually in the DOM
  }, [data])

  // Non-passive wheel listener so we can preventDefault and zoom
  useEffect(() => {
    const el = mapAreaRef.current
    if (!el) return
    const onWheel = (e) => {
      e.preventDefault()
      const mapRect    = el.getBoundingClientRect()
      const canvasLeft = (mapRect.width  - displaySize) / 2
      const canvasTop  = (mapRect.height - displaySize) / 2
      const canvasX = e.clientX - mapRect.left - canvasLeft
      const canvasY = e.clientY - mapRect.top  - canvasTop
      const z      = zoomRef.current
      const center = viewCenterRef.current
      const baseScale = displaySize / 1024
      const curScale  = baseScale * z
      const offX = displaySize / 2 - center.x * curScale
      const offY = displaySize / 2 - center.y * curScale
      const gameX = (canvasX - offX) / curScale
      const gameY = (canvasY - offY) / curScale
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15
      const newZ   = Math.min(8, Math.max(1, z * factor))
      if (newZ <= 1) { setZoom(1); setViewCenter({ x: 512, y: 512 }); return }
      const newScale = baseScale * newZ
      const newCX = Math.max(0, Math.min(1024, gameX - (canvasX - displaySize / 2) / newScale))
      const newCY = Math.max(0, Math.min(1024, gameY - (canvasY - displaySize / 2) / newScale))
      setZoom(newZ)
      setViewCenter({ x: newCX, y: newCY })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [displaySize, data])

  const handleMouseMove = useCallback((e) => {
    if (!mapAreaRef.current || !data) return
    const mapRect    = mapAreaRef.current.getBoundingClientRect()
    const canvasLeft = (mapRect.width  - displaySize) / 2
    const canvasTop  = (mapRect.height - displaySize) / 2
    const canvasX = e.clientX - mapRect.left - canvasLeft
    const canvasY = e.clientY - mapRect.top  - canvasTop
    if (canvasX < 0 || canvasY < 0 || canvasX > displaySize || canvasY > displaySize) { setMouseCoord(null); return }
    const curScale = (displaySize / 1024) * zoom
    const offX = displaySize / 2 - viewCenter.x * curScale
    const offY = displaySize / 2 - viewCenter.y * curScale
    const gameX = (canvasX - offX) / curScale
    const gameY = (canvasY - offY) / curScale
    const cfg = data.meta.map_config[selectedMap]
    const u = gameX / 1024, v = 1 - gameY / 1024
    setMouseCoord({ wx: (u*cfg.scale+cfg.origin_x).toFixed(0), wz: (v*cfg.scale+cfg.origin_z).toFixed(0) })
  }, [data, selectedMap, displaySize, zoom, viewCenter])

  const handlePanStart = useCallback((e) => {
    if (e.button !== 0) return
    isPanningRef.current = true
    panStartRef.current = {
      mouseX: e.clientX, mouseY: e.clientY,
      centerX: viewCenterRef.current.x, centerY: viewCenterRef.current.y,
    }
  }, [])

  const handlePanMove = useCallback((e) => {
    if (isPanningRef.current && panStartRef.current) {
      const curScale = (displaySize / 1024) * zoomRef.current
      const dx = e.clientX - panStartRef.current.mouseX
      const dy = e.clientY - panStartRef.current.mouseY
      setViewCenter({
        x: Math.max(0, Math.min(1024, panStartRef.current.centerX - dx / curScale)),
        y: Math.max(0, Math.min(1024, panStartRef.current.centerY - dy / curScale)),
      })
    } else {
      handleMouseMove(e)
    }
  }, [handleMouseMove, displaySize])

  const handlePanEnd = useCallback(() => {
    isPanningRef.current = false
    panStartRef.current = null
  }, [])

  const resetZoom = useCallback(() => { setZoom(1); setViewCenter({ x: 512, y: 512 }) }, [])
  const zoomIn  = useCallback(() => setZoom(z => Math.min(8, +(z * 1.5).toFixed(2))), [])
  const zoomOut = useCallback(() => {
    setZoom(z => {
      const newZ = Math.max(1, +(z / 1.5).toFixed(2))
      if (newZ <= 1) setViewCenter({ x: 512, y: 512 })
      return newZ
    })
  }, [])

  const toggleDate = (d) => {
    setDates(prev => {
      const next = new Set(prev)
      if (next.has(d)) { if(next.size>1) next.delete(d) } else next.add(d)
      return next
    })
    setMatch(null)
  }
  const toggleVis = (k) => setVis(p => ({...p, [k]: !p[k]}))

  const players = currentMatchData
    ? Object.entries(currentMatchData).map(([uid,pd],idx) => ({
        uid, isBot: pd.is_bot,
        color: pd.is_bot ? BOT_COLOR : PLAYER_COLORS[idx % PLAYER_COLORS.length],
      }))
    : []

  if (!data) return (
    <div className="loading-screen">
      <div className="loading-title">LILA BLACK</div>
      <div className="loading-bar-wrap"><div className="loading-bar"/></div>
      <div className="loading-sub">Loading telemetry data…</div>
    </div>
  )

  const mapCounts = {
    AmbroseValley: Object.values(data.matches).filter(m=>m.map==='AmbroseValley').length,
    GrandRift:     Object.values(data.matches).filter(m=>m.map==='GrandRift').length,
    Lockdown:      Object.values(data.matches).filter(m=>m.map==='Lockdown').length,
  }

  return (
    <div className="app">
      <header className="header">
        <span className="header-logo">LILA BLACK</span>
        <div className="header-sep"/>
        <span className="header-subtitle">Level Design · Player Journey Visualizer</span>
        <div className="header-stats">
          {[
            [data.meta.total_matches.toLocaleString(), 'Matches'],
            [data.meta.total_events.toLocaleString(), 'Events'],
            [data.meta.dates.length+'d', 'Days'],
          ].map(([v,l]) => (
            <div key={l} className="header-stat">
              <span className="header-stat-val">{v}</span>
              <span className="header-stat-label">{l}</span>
            </div>
          ))}
        </div>
      </header>

      <aside className="sidebar-left">
        <div className="panel-section">
          <div className="panel-title">Map</div>
          <div className="map-tabs">
            {Object.keys(MINIMAP_FILES).map(m => (
              <button key={m} className={`map-tab ${selectedMap===m?'active':''}`}
                onClick={() => { setMap(m); setMatch(null) }}>
                {m}
                <span className="map-tab-count">{mapCounts[m]}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="panel-section">
          <div className="panel-title">Date Filter</div>
          <div className="date-pills">
            {data.meta.dates.map(d => (
              <button key={d} className={`date-pill ${selectedDates.has(d)?'active':''}`}
                onClick={() => toggleDate(d)}>
                Feb {d.slice(8)}
              </button>
            ))}
          </div>
        </div>

        <div className="panel-section">
          <div className="panel-title">
            Matches
            <span style={{fontFamily:'var(--font-mono)',fontSize:10,color:'var(--text-muted)',fontWeight:400,letterSpacing:0,textTransform:'none',marginLeft:'auto'}}>
              {filteredMatches.length}
            </span>
          </div>
          <div className="match-sort-row">
            {[['kills','⚔ Kills'],['loots','📦 Loots'],['duration','⏱ Time'],['bots','🤖 Bots']].map(([key,label]) => (
              <button key={key}
                className={`match-sort-btn ${sortBy===key?'active':''}`}
                onClick={() => setSortBy(key)}>{label}</button>
            ))}
          </div>
          <div className="match-list">
            {filteredMatches.length===0 && (
              <div style={{color:'var(--text-muted)',fontSize:11,textAlign:'center',padding:16}}>
                No matches for selection
              </div>
            )}
            {filteredMatches.map(m => (
              <div key={m.id} className={`match-item ${selectedMatch===m.id?'selected':''}`}
                onClick={() => setMatch(m.id)}>
                <div className="match-item-id">{m.id}</div>
                <div className="match-item-stats">
                  <span className="match-stat stat-k">⚔ {m.kills}</span>
                  <span className="match-stat stat-d">💀 {m.deaths}</span>
                  <span className="match-stat stat-l">📦 {m.loots}</span>
                  <span className="match-stat stat-h">👤 {m.n_humans}</span>
                  <span className="match-stat stat-b">🤖 {m.n_bots}</span>
                  <span className="match-stat" style={{marginLeft:'auto',color:'var(--text-muted)',fontSize:9}}>
                    {m.date.slice(5)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </aside>

      <main className="map-area" ref={mapAreaRef}
        onMouseDown={handlePanStart}
        onMouseMove={handlePanMove}
        onMouseUp={handlePanEnd}
        onMouseLeave={() => { setMouseCoord(null); isPanningRef.current = false }}
        onDoubleClick={resetZoom}
        style={{ cursor: zoom > 1 ? 'grab' : 'crosshair' }}>
        {!selectedMatch && (
          <div className="no-match-msg">
            <div className="big">{selectedMap}</div>
            <div className="small">← select a match to begin</div>
          </div>
        )}

        <MapCanvas
          mapName={selectedMap}
          matchData={currentMatchData}
          heatmaps={data.heatmaps}
          visState={visState}
          heatmapLayer={heatmapLayer}
          timeMs={timeMs}
          displaySize={displaySize}
          zoom={zoom}
          viewCenter={viewCenter}
        />
        <div className="zoom-controls" onDoubleClick={e => e.stopPropagation()}>
          <button className="zoom-ctrl-btn" onClick={zoomIn} title="Zoom in" disabled={zoom >= 8}>+</button>
          <span className="zoom-ctrl-level">{zoom.toFixed(1)}×</span>
          <button className="zoom-ctrl-btn" onClick={zoomOut} title="Zoom out" disabled={zoom <= 1}>−</button>
          {zoom > 1 && <button className="zoom-ctrl-btn zoom-ctrl-reset" onClick={resetZoom} title="Reset to full view">Reset</button>}
        </div>

        {mouseCoord && (
          <div className="coord-display">x {mouseCoord.wx} · z {mouseCoord.wz}</div>
        )}

        {selectedMatch && (
          <div className="timeline">
            <div className="timeline-controls">
              <button className="tl-btn" title="Restart" onClick={() => { setTimeMs(0); setPlaying(false) }}>↺</button>
              <button className={`tl-btn tl-play ${playing?'playing':''}`} title={playing?'Pause':'Play'} onClick={() => setPlaying(p=>!p)}>
                {playing ? '⏸' : '▶'}
              </button>
              <input className="tl-slider" type="range" min={0} max={matchDuration} value={timeMs}
                onChange={e => { setPlaying(false); setTimeMs(Number(e.target.value)) }} />
              <span className="tl-time">{fmtMs(Math.round(timeMs))}</span>
              <div className="tl-speed">
                {[0.5,1,2,4].map(s => (
                  <button key={s} className={`speed-btn ${speed===s?'active':''}`}
                    onClick={() => setSpeed(s)}>{s}×</button>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      <aside className="sidebar-right">
        <div className="panel-section">
          <div className="panel-title">Heatmap Overlay</div>
          <div className="overlay-grid">
            {[
              {key:'kills',  label:'Kill Zones',  cls:'hm-kills'},
              {key:'deaths', label:'Deaths',       cls:'hm-deaths'},
              {key:'traffic',label:'Traffic',      cls:'hm-traffic'},
              {key:'loot',   label:'Loot Zones',   cls:'hm-loot'},
              {key:'storm',  label:'Storm Deaths', cls:'hm-storm'},
              {key:'dead_zones', label:'Dead Zones', cls:'hm-dead'},
            ].map(({key,label,cls}) => (
              <button key={key}
                className={`overlay-btn ${cls} ${heatmapLayer===key?'active':''}`}
                onClick={() => setHmLayer(heatmapLayer===key?null:key)}>
                <span className="dot"/>
                {label}
              </button>
            ))}
            <button className={`overlay-btn ${!heatmapLayer?'active':''}`}
              style={heatmapLayer?{}:{borderColor:'var(--border-bright)',color:'var(--text-primary)'}}
              onClick={() => setHmLayer(null)}>
              <span className="dot"/>Off
            </button>
          </div>
        </div>

        <div className="panel-section">
          <div className="panel-title">Visibility</div>
          {[
            {key:'humans', label:'Human paths',  dot:{width:7,height:7,borderRadius:'50%',background:'#00e5ff',display:'inline-block'}},
            {key:'bots',   label:'Bot paths',    dot:{width:7,height:7,borderRadius:'50%',background:BOT_COLOR,display:'inline-block'}},
            {key:'paths',  label:'Path lines',   dot:{width:12,height:2,background:'var(--text-secondary)',display:'inline-block',borderRadius:1}},
            {key:'events', label:'Event markers',dot:{fontSize:10}},
          ].map(({key,label,dot}) => (
            <div key={key} className="vis-row">
              <span className="vis-label">
                {key==='events' ? <span style={dot}>✕</span> : <span style={dot}/>}
                {label}
              </span>
              <button className={`toggle ${visState[key]?'on':''}`} onClick={() => toggleVis(key)}/>
            </div>
          ))}
        </div>

        {currentMatch && (
          <div className="panel-section">
            <div className="panel-title">Match Info</div>
            <div className="info-block">
              {[
                ['Date', currentMatch.date],
                ['Duration', fmtMs(currentMatch.duration_ms)],
                ['Humans', currentMatch.n_humans, 'var(--green)'],
                ['Bots', currentMatch.n_bots, 'var(--text-muted)'],
                ['Kills', currentMatch.kills, 'var(--accent2)'],
                ['Deaths', currentMatch.deaths, 'var(--red)'],
                ['Storm Deaths', currentMatch.storm_deaths ?? 0, 'var(--purple, #a371f7)'],
                ['Loots', currentMatch.loots, 'var(--yellow)'],
              ].map(([k,v,c]) => (
                <div key={k} className="info-row">
                  <span className="info-key">{k}</span>
                  <span className="info-val" style={c?{color:c}:{}}>{v}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {players.length > 0 && (
          <div className="panel-section">
            <div className="panel-title">Players ({players.length})</div>
            <div className="player-list">
              {players.map(p => (
                <div key={p.uid} className="player-item">
                  <span className="player-color-dot" style={{background:p.color}}/>
                  <span className="player-name">{shortId(p.uid)}</span>
                  <span className={`player-badge ${p.isBot?'bot':'human'}`}>
                    {p.isBot?'BOT':'HUMAN'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="panel-section">
          <div className="panel-title">Legend</div>
          <div className="legend-items">
            {[
              [<span style={{fontSize:11,color:'#ff6b35',fontWeight:'bold'}}>✕</span>, 'Bot Kill'],
              [<span style={{width:8,height:8,background:'#f85149',transform:'rotate(45deg)',display:'inline-block'}}/>, 'Killed by Bot'],
              [<span style={{fontSize:11,color:'#a371f7'}}>○</span>, 'Storm Death'],
              [<span style={{width:7,height:7,background:'var(--yellow)',display:'inline-block'}}/>, 'Loot Pickup'],
              [<span style={{width:8,height:8,borderRadius:'50%',background:'#00e5ff',display:'inline-block'}}/>, 'Human Player'],
              [<span style={{width:8,height:8,borderRadius:'50%',background:BOT_COLOR,display:'inline-block'}}/>, 'Bot'],
            ].map(([icon, label], i) => (
              <div key={i} className="legend-item">{icon}{label}</div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  )
}
