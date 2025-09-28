import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import MapGL, { Source, Layer } from 'react-map-gl/maplibre'
import { DeckGL } from '@deck.gl/react'
import { ScatterplotLayer, TextLayer, GeoJsonLayer } from '@deck.gl/layers'
import { useAppStore } from '../store'
import { toKoreanProv } from '../utils'

const CARTO = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json'

/* ========= 유틸 ========= */
function bboxOfGeom(geom){
  let minx=180,miny=90,maxx=-180,maxy=-90
  const walk=(coords)=>{
    if(!Array.isArray(coords)) return
    if(typeof coords[0]==='number'){
      const [x,y]=coords
      minx=Math.min(minx,x); maxx=Math.max(maxx,x)
      miny=Math.min(miny,y); maxy=Math.max(maxy,y)
    } else { coords.forEach(walk) }
  }
  walk(geom.coordinates)
  return [minx,miny,maxx,maxy]
}
function centerOf(features){
  if(!features?.length) return null
  let minx=180,miny=90,maxx=-180,maxy=-90
  for(const f of features){
    const [a,b,c,d]=bboxOfGeom(f.geometry)
    minx=Math.min(minx,a); miny=Math.min(miny,b)
    maxx=Math.max(maxx,c); maxy=Math.max(maxy,d)
  }
  return { lon:(minx+maxx)/2, lat:(miny+maxy)/2 }
}
// 숫자 파서: "12,345" → 12345
const num = (v) => {
  if (v == null) return 0
  const s = String(v).replace(/[^\d.\-]/g, '')
  return s === '' ? 0 : Number(s)
}
// 분위수 / 요약치
const q = (arr, p) => {
  if (!arr?.length) return 0
  const a = [...arr].sort((x,y)=>x-y)
  const i = Math.max(0, Math.min(a.length-1, Math.floor((a.length-1)*p)))
  return a[i]
}
const summaryIQR = (arr) => ({
  p25: q(arr, .25),
  p50: q(arr, .50),
  p75: q(arr, .75),
  avg: arr?.length ? Math.round(arr.reduce((s,x)=>s+x,0)/arr.length) : 0
})
const percentileScore = (v, sortedAsc) => {
  if (!sortedAsc?.length) return 0
  let lo=0, hi=sortedAsc.length-1, ans=-1
  while (lo<=hi){
    const mid=(lo+hi)>>1
    if (sortedAsc[mid] <= v){ ans=mid; lo=mid+1 } else hi=mid-1
  }
  return (ans+1)/sortedAsc.length
}
const isDifferent = (a,b,eps=1e-6) =>
  Math.abs((a?.longitude||0)-(b?.longitude||0))>eps ||
  Math.abs((a?.latitude||0)-(b?.latitude||0))>eps ||
  Math.abs((a?.zoom||0)-(b?.zoom||0))>eps ||
  Math.abs((a?.bearing||0)-(b?.bearing||0))>eps ||
  Math.abs((a?.pitch||0)-(b?.pitch||0))>eps
const normalizeVS = (vs)=>({
  longitude:+vs.longitude, latitude:+vs.latitude, zoom:+vs.zoom,
  bearing:+(vs.bearing||0), pitch:+(vs.pitch||0)
})

/* ========= 컴포넌트 ========= */
export default function ProvinceMap(){
  const { data, selectedProvince, setProvince, filters } = useAppStore()

  // 제어형 viewState + 초기 ref
  const [view, setView] = useState({ longitude:127.8, latitude:36.5, zoom:6.5, bearing:0, pitch:0 })
  const initialRef = useRef({ longitude:127.8, latitude:36.5, zoom:6.5, bearing:0, pitch:0 })
  const handleDeckView = useCallback(({viewState:vs})=>{
    setView(prev => isDifferent(prev,vs) ? normalizeVS(vs) : prev)
  },[])

  // 도 GeoJSON (한글화된 PROV 필드 포함)
  const provFC = useMemo(()=>{
    if(!data.provinces) return null
    const feats = (data.provinces.features||[]).map(f=>{
      const p=f.properties||{}
      const provKor = toKoreanProv(p.NAME_1 || p.CTP_KOR_NM || p.name)
      return { ...f, properties:{ ...p, PROV: provKor } }
    })
    return { type:'FeatureCollection', features:feats }
  }, [data.provinces])

  // 필터 적용된 축제 rows
  const filteredRows = useMemo(()=>{
    const rows = data.festivals || []
    if(filters.useAll) return rows
    const inBudget=v=> filters.budgetBin==='ALL'? true : (num(v)>=+filters.budgetBin.split('-')[0] && num(v)<=+filters.budgetBin.split('-')[1])
    const inMonths=m=> !filters.months?.length || filters.months.includes(String(m))
    const inYear=r=> filters.year==='ALL' || String(r['개최연'] || (r['시작일']||'').slice(0,4))===filters.year
    return rows.filter(r=>{
      if(!inYear(r)) return false
      if(!inBudget(r['예산(백만원)'])) return false
      if(!inMonths(r['개최월'])) return false
      if(filters.types?.length && r['축제유형'] && !filters.types.includes(r['축제유형'])) return false
      if(filters.ktx!=null && String(r['KTX역 유무'])!==(filters.ktx?'1':'0')) return false
      if(filters.paid!=null && String(r['입장료_유무'])!==(filters.paid?'1':'0')) return false
      return true
    })
  }, [data.festivals, filters])

  // 글로벌 분포(마케팅지수 계산용)
  const globalDist = useMemo(()=>{
    const news = filteredRows.map(r=>num(r['관련 뉴스 수'])).filter(Number.isFinite).sort((a,b)=>a-b)
    const blog = filteredRows.map(r=>num(r['관련 블로그 포스팅 수'])).filter(Number.isFinite).sort((a,b)=>a-b)
    return { news, blog }
  }, [filteredRows])

  // 도별 요약 버블
  const bubbles = useMemo(()=>{
    if(!provFC) return []
    // 도명 → rows
    const byProv = new Map()
    for(const r of filteredRows){
      const provKor = toKoreanProv(r['광역자치 단체명'] || r['개최지 도'] || r['도'])
      if(!provKor) continue
      if(!byProv.has(provKor)) byProv.set(provKor, [])
      byProv.get(provKor).push(r)
    }
    // 각 도 중심/요약
    return (provFC.features||[]).map(f=>{
      const p=f.properties||{}
      const prov = p.PROV
      const rows = byProv.get(prov) || []
      const visitors = rows.map(r=>num(r['방문객수(前년)'])).filter(Number.isFinite)
      const budgets  = rows.map(r=>num(r['예산(백만원)'])).filter(Number.isFinite)
      const news     = rows.map(r=>num(r['관련 뉴스 수'])).filter(Number.isFinite)
      const blogs    = rows.map(r=>num(r['관련 블로그 포스팅 수'])).filter(Number.isFinite)
      const vq = summaryIQR(visitors)
      const bq = summaryIQR(budgets)
      const newsScores = news.map(v=>percentileScore(v, globalDist.news))
      const blogScores = blogs.map(v=>percentileScore(v, globalDist.blog))
      const mean = a => a.length? a.reduce((s,x)=>s+x,0)/a.length : 0
      const mkScore = Math.round( (mean(newsScores)*50) + (mean(blogScores)*50) )
      // 효율지수(도 수준 참고치): 방문객/예산(백만원) 평균비(옵션)
      const vSum = visitors.reduce((s,x)=>s+x,0)
      const bSum = budgets.reduce((s,x)=>s+x,0)
      const eff = (bSum > 0 && vSum >= 0) ? (vSum / bSum) : null

      const [minx,miny,maxx,maxy] = bboxOfGeom(f.geometry)
      return {
        prov,
        position:[(minx+maxx)/2,(miny+maxy)/2],
        count: rows.length,
        vq, bq, mkScore, eff
      }
    })
  }, [provFC, filteredRows, globalDist])

  // 선택 도 카메라 이동 (시단위 지도와 UX 일치)
  useEffect(()=>{
    if(!selectedProvince || !provFC) return
    const feat = provFC.features.find(f => (f.properties?.PROV) === selectedProvince)
    if(!feat) return
    const [minx,miny,maxx,maxy]=bboxOfGeom(feat.geometry)
    const lon=(minx+maxx)/2, lat=(miny+maxy)/2
    setView(prev => isDifferent(prev,{...prev, longitude:lon, latitude:lat, zoom:7.2})
      ? { ...prev, longitude:lon, latitude:lat, zoom:7.2 }
      : prev
    )
  }, [selectedProvince, provFC])

  /* ========= 레이어 ========= */
  const deckLayers = [
    new GeoJsonLayer({
      id:'prov-polys',
      data: provFC,
      pickable: true,
      stroked: true,
      filled: true,
      getFillColor: f=>{
        const name = f.properties?.PROV
        // 선택 도 하이라이트
        return (name && name===selectedProvince) ? [99,102,241,80] : [59,130,246,50]
      },
      getLineColor: f=>{
        const name = f.properties?.PROV
        return (name && name===selectedProvince) ? [99,102,241,200] : [59,130,246,160]
      },
      lineWidthMinPixels: 1,
      onClick: info=>{
        const name = info.object?.properties?.PROV
        if(name){ setProvince(name) }
      }
    }),
    new ScatterplotLayer({
      id:'prov-bubbles',
      data: bubbles,
      pickable: true,
      getPosition: d=>d.position,
      getRadius: d=>Math.sqrt(Math.max(1, d.count))*6000,
      radiusMinPixels: 10, radiusMaxPixels: 60,
      getFillColor: d => [59,130,246,110],
      stroked: true,
      getLineColor: d => [59,130,246,220],
      lineWidthMinPixels: 1,
      onClick: info=>{
        const prov = info.object?.prov
        if(prov){ setProvince(prov) }
      }
    }),
    new TextLayer({
      id:'prov-labels',
      data: bubbles,
      getPosition: d=>d.position,
      getText: d=> String(d.count),
      getSize: 14,
      getTextAnchor: 'middle',
      getAlignmentBaseline: 'center',
      getColor: [0,0,0,230]
    })
  ]

  // MapLibre 스타일 레이어(폴리곤)
  const fill = { id:'prov-fill', type:'fill', paint:{ 'fill-color':'#c7d2fe', 'fill-opacity':0.35 } }
  const line = { id:'prov-line', type:'line', paint:{ 'line-color':'#6366f1', 'line-width':1.0 } }

  return (
    <div className="mapwrap">
      <DeckGL
        layers={deckLayers}
        viewState={view}
        initialViewState={initialRef.current}
        controller={true}
        onViewStateChange={handleDeckView}
        getTooltip={(info)=>{
          if(!info?.object) return null
          // 버블/폴리곤 모두 대응
          if(info.layer?.id==='prov-bubbles'){
            const { prov, count, vq, bq, mkScore, eff } = info.object
            const lines = [
              `${prov}`,
              `축제 수: ${count}`,
              `방문객 50%구간: ${vq.p25} ~ ${vq.p75} (중앙값 ${vq.p50})`,
              `예산 50%구간: ${bq.p25} ~ ${bq.p75} (평균 ${bq.avg})`,
              `효율지수(방문객/예산): ${eff.toFixed(2)}`,
              `마케팅지수: ${mkScore} / 100`
            ]
            return { text: lines.join('\n') }
          }
          if(info.layer?.id==='prov-polys'){
            const prov = info.object?.properties?.PROV
            if(!prov) return null
            const b = bubbles.find(d=>d.prov===prov)
            const lines = [
              `${prov}`,
              b ? `축제 수: ${b.count}` : null
            ].filter(Boolean)
            return { text: lines.join('\n') }
          }
          return null
        }}
        style={{ position:'absolute', inset:0 }}
      >
        <MapGL
          mapStyle={CARTO}
          viewState={view}
          initialViewState={initialRef.current}
          style={{ position:'absolute', inset:0 }}
        >
          {provFC && (
            <Source id="prov" type="geojson" data={provFC}>
              <Layer {...fill} />
              <Layer {...line} />
            </Source>
          )}
        </MapGL>
      </DeckGL>
    </div>
  )
}
