import React, { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import Papa from 'papaparse'
import { useAppStore } from './store'
import Sidebar from './components/Sidebar'
import ProvinceMap from './components/ProvinceMap'
import CityMap from './components/CityMap'
import StatsRow from './components/StatsRow'
import ForecastMock from './components/ForecastMock'     // 
import SensitivityMock from './components/SensitivityMock'//
import { sleep } from './utils'

async function loadCsvCandidates() {
  // 여기에 후보 파일명을 추가하면 자동으로 합칩니다.
  const candidates = [
    '/data/Festival_data.csv',
    '/data/Festival_joined_0928_revision_cleaned.csv',
    '/data/festivals.csv'
  ]
  const all = []
  for (const url of candidates) {
    try {
      const r = await fetch(url)
      if (!r.ok) continue
      const t = await r.text()
      const parsed = Papa.parse(t, { header: true, skipEmptyLines: true })
      if (parsed?.data?.length) all.push(...parsed.data)
    } catch (e) {/* pass */}
  }
  // 중복 제거(축제명+광역자치 단체명 기준)
  const dedup = []
  const seen = new Set()
  for (const row of all) {
    const key = `${row['축제명']||''}__${row['광역자치 단체명']||''}`
    if (!seen.has(key)) { seen.add(key); dedup.push(row) }
  }
  return dedup
}

export default function App(){
  const { boot, setBoot, setData, data } = useAppStore()
  const [ready,setReady]=useState(false)

  const provQ = useQuery({ queryKey:['geo','prov'], queryFn: async()=>{
    setBoot({step:10,message:'도 경계 로딩 중…'}); await sleep(60)
    const r=await fetch('/data/skorea-provinces-geo.json'); if(!r.ok) throw new Error('provinces not found'); return r.json()
  }})
  const muniQ = useQuery({ queryKey:['geo','muni'], queryFn: async()=>{
    setBoot({step:25,message:'시/군/구/동 경계 로딩 중…'}); await sleep(60)
    const r=await fetch('/data/skorea-municipalities-geo.json'); if(!r.ok) throw new Error('municipalities not found'); return r.json()
  }})
  const festQ = useQuery({ queryKey:['csv','fest'], queryFn: async()=>{
    setBoot({step:40,message:'축제 데이터 로딩 중…'}); await sleep(60)
    const rows = await loadCsvCandidates()
    return rows
  }})

  useEffect(()=>{ if(provQ.data && muniQ.data){ setBoot({step:60,message:'경계 전처리…'}); setData({provinces:provQ.data, municipalities:muniQ.data}) } },[provQ.data,muniQ.data])
  useEffect(()=>{ if(festQ.data){ setBoot({step:70,message:'축제 데이터 준비…'}); setData({festivals:festQ.data}) } },[festQ.data])
  useEffect(()=>{ if(data.provinces && data.municipalities){ setBoot({step:95,message:'지도 구성…'}); setReady(true); setBoot({step:100,message:'준비 완료'}) } },[data.provinces,data.municipalities])

  const percent = Math.min(100, boot.step||0)

  return (<div className="app">
    <div className="topbar"><img src="/favicon.svg" width="20"/><strong>FestiPlan — 대시보드</strong><div style={{flex:1}}/><div className="status">{boot.message}</div></div>
    <div style={{padding:'6px 12px'}}><div className="progress"><div style={{width:`${percent}%`}}/></div></div>
    <div className="layout">
      <div className="sidebar card"><Sidebar/></div>
      <div className="content">
        <div className="row">
          <div className="card"><h3>🗺️ 도 단위 지도</h3><div className="mapwrap">{ready? <ProvinceMap/> : <div className="skeleton" style={{height:'100%'}}/>}</div></div>
          <div className="card"><h3>🏙️ 시 단위 지도</h3><div className="mapwrap">{ready? <CityMap/> : <div className="skeleton" style={{height:'100%'}}/>}</div></div>
        </div>
        <div className="row">
          <div className="card"><StatsRow/></div>
          <div className="card"><h3>🧪 민감도 분석 (MOCK)</h3><SensitivityMock/></div>
        </div>
        <div className="card"><h3>🔮 방문객수 예측 (MOCK)</h3><ForecastMock/></div>
      </div>
    </div>
  </div>)
}