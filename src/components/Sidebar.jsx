import React, { useMemo, useState } from 'react'
import { useAppStore } from '../store'
import SuccessCases from './SuccessCases'

// 유틸: 배열 분위수
function quantiles(arr){
  if(!arr.length) return {p25:0, p50:0, p75:0}
  const a=[...arr].sort((x,y)=>x-y)
  const q = (p)=>a[Math.floor((a.length-1)*p)]
  return { p25:q(0.25), p50:q(0.5), p75:q(0.75) }
}

export default function Sidebar(){
  const { data, filters, setFilters } = useAppStore()
  const rows = data.festivals || []

  // 예산 구간 옵션 만들기
  const budgetBins = useMemo(()=>{
    const vals = rows.map(r=>Number(r['예산(백만원)'])).filter(Number.isFinite)
    if(!vals.length) return [{value:'ALL', label:'전체'}]
    const min = Math.min(...vals), max = Math.max(...vals)
    const step = Math.max(1, Math.round((max-min)/8))
    const bins = []
    let start=min
    while(start<max){
      const end = Math.min(max, start+step)
      bins.push({value:`${start}-${end}`, label:`${start} ~ ${end}`})
      start=end
    }
    return [{value:'ALL', label:'전체'}, ...bins]
  }, [rows])

  // 필터 적용 함수
  const filtered = useMemo(()=>{
    if(filters.useAll) return rows
    const inBudget = (v)=>{
      if(filters.budgetBin==='ALL') return true
      const [lo,hi] = filters.budgetBin.split('-').map(Number)
      return Number(v)>=lo && Number(v)<=hi
    }
    const inMonths = (m)=>{
      if(!filters.months?.length) return true
      return filters.months.includes(String(m))
    }
    const inYear = (r)=>{
      if(filters.year==='ALL') return true
      // 개최기간 판단: 시작일/종료일/개최월/개최연(있으면 우선)
      const y = (r['개최연'] || (r['시작일']||'').slice(0,4))
      return String(y)===filters.year
    }
    return rows.filter(r=>{
      if(!inYear(r)) return false
      if(!inBudget(r['예산(백만원)'])) return false
      if(!inMonths(r['개최월'])) return false
      if(filters.types?.length && r['축제유형'] && !filters.types.includes(r['축제유형'])) return false
      if(filters.ktx!=null && String(r['KTX역 유무']) !== (filters.ktx?'1':'0')) return false
      if(filters.paid!=null && String(r['입장료_유무']) !== (filters.paid?'1':'0')) return false
      return true
    })
  }, [rows, filters])

  const countText = `${filtered.length}개 축제가 검색되었습니다.`

  // 유형 옵션
  const typeOptions = useMemo(()=>{
    const s = new Set()
    rows.forEach(r=>{ if(r['축제유형']) s.add(r['축제유형']) })
    return Array.from(s).sort()
  }, [rows])

  return (
    <div style={{display:'grid', gap:12}}>
      <div style={{display:'flex', alignItems:'center', gap:8}}>
        <label>
          <input
            type="checkbox"
            checked={filters.useAll}
            onChange={e=>setFilters({useAll: e.target.checked})}
          /> 전체
        </label>
      </div>

      <div style={{display:'grid', gap:8, opacity: filters.useAll? .5:1, pointerEvents: filters.useAll? 'none':'auto'}}>
        <label>예산(백만원) 구간</label>
        <select
          value={filters.budgetBin}
          onChange={(e)=>setFilters({budgetBin: e.target.value})}
        >
          {budgetBins.map(b=><option key={b.value} value={b.value}>{b.label}</option>)}
        </select>

        <label>개최월 (다중 선택)</label>
        <select
          multiple
          value={filters.months}
          onChange={(e)=>setFilters({months: Array.from(e.target.selectedOptions).map(o=>o.value)})}
          style={{height:96}}
        >
          {Array.from({length:12},(_,i)=>String(i+1)).map(m=><option key={m} value={m}>{m}월</option>)}
        </select>

        <label>축제유형 (다중 선택)</label>
        <select
          multiple
          value={filters.types}
          onChange={(e)=>setFilters({types: Array.from(e.target.selectedOptions).map(o=>o.value)})}
          style={{height:120}}
        >
          {typeOptions.map(t=><option key={t} value={t}>{t}</option>)}
        </select>

        <label>KTX역 유무</label>
        <select value={filters.ktx===null?'ALL': (filters.ktx? '1':'0')}
                onChange={(e)=>setFilters({ ktx: e.target.value==='ALL'? null : (e.target.value==='1') })}>
          <option value="ALL">전체</option><option value="1">있음</option><option value="0">없음</option>
        </select>

        <label>입장료</label>
        <select value={filters.paid===null?'ALL': (filters.paid? '1':'0')}
                onChange={(e)=>setFilters({ paid: e.target.value==='ALL'? null : (e.target.value==='1') })}>
          <option value="ALL">전체</option><option value="1">유료</option><option value="0">무료</option>
        </select>

        <label>개최기간</label>
        <select value={filters.year} onChange={(e)=>setFilters({year:e.target.value})}>
          <option value="ALL">전체</option>
          <option value="2024">2024</option>
          <option value="2025">2025</option>
        </select>
      </div>

      <div style={{padding:'6px 8px', background:'#f8fafc', borderRadius:8, fontSize:13}}>
        {countText}
      </div>

      <div style={{borderTop:'1px solid #eee', paddingTop:8}}>
        <h4>🎯 축제 성공 사례 Top10</h4>
        <SuccessCases rows={filtered}/>
      </div>
    </div>
  )
}
