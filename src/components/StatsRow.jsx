import React, { useMemo, useState } from 'react'
import { useAppStore } from '../store'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, ScatterChart, Scatter, CartesianGrid, ComposedChart, Line, Area } from 'recharts'

// 간단 박스플롯용 통계
function fiveNum(arr){
  if(!arr.length) return {min:0,q1:0,median:0,q3:0,max:0}
  const a=[...arr].sort((x,y)=>x-y)
  const pick=(p)=>a[Math.floor((a.length-1)*p)]
  return { min:a[0], q1:pick(0.25), median:pick(0.5), q3:pick(0.75), max:a[a.length-1] }
}

export default function StatsRow(){
  const { data, filters, selectedProvince } = useAppStore()
  const [scope, setScope] = useState('ALL') // ALL | PROV

  // 필터 적용(ProvinceMap과 동일 로직)
  const filtered = useMemo(()=>{
    const rows = data.festivals || []
    if(filters.useAll) return rows
    const inBudget=(v)=>{
      if(filters.budgetBin==='ALL') return true
      const [lo,hi] = filters.budgetBin.split('-').map(Number)
      return Number(v)>=lo && Number(v)<=hi
    }
    const inMonths=(m)=>{
      if(!filters.months?.length) return true
      return filters.months.includes(String(m))
    }
    const inYear = (r)=>{
      if(filters.year==='ALL') return true
      const y = (r['개최연'] || (r['시작일']||'').slice(0,4))
      return String(y)===filters.year
    }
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

  const scoped = useMemo(()=>{
    if(scope!=='PROV' || !selectedProvince) return filtered
    return filtered.filter(r=>r['광역자치 단체명']===selectedProvince)
  }, [filtered, scope, selectedProvince])

  // 히스토그램
  const makeHist = (col)=>{
    const vals = scoped.map(r=>Number(r[col])).filter(Number.isFinite)
    if(!vals.length) return []
    const bins = 12, min=Math.min(...vals), max=Math.max(...vals)
    const step=(max-min)/bins || 1
    const out=Array.from({length:bins},(_,i)=>({x:Math.round(min+i*step),y:0}))
    vals.forEach(v=>{ const idx=Math.min(bins-1, Math.floor((v-min)/step)); out[idx].y++ })
    return out
  }
  const budgetHist = makeHist('예산(백만원)')
  const visitHist = makeHist('방문객수(前년)')

  // 박스플롯(예산 대비 방문객수)
  const ratioVals = scoped.map(r=>{
    const b=Number(r['예산(백만원)']), v=Number(r['방문객수(前년)'])
    return b>0 && Number.isFinite(v)? v/b : null
  }).filter(Number.isFinite)
  const box = fiveNum(ratioVals)
  const boxData = [{ name:'효율', ...box }]

  return (
    <div>
      <div style={{display:'flex', alignItems:'center', gap:8, marginBottom:8}}>
        <h3 style={{margin:0}}>📈 {scope==='PROV' && selectedProvince? `${selectedProvince} 통계` : '전체 통계'}</h3>
        <select value={scope} onChange={(e)=>setScope(e.target.value)}>
          <option value="ALL">전체 통계</option>
          <option value="PROV">도 단위 통계</option>
        </select>
      </div>

      <div style={{display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:12}}>
        <div style={{height:260}}>
          <strong>예산 분포</strong>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={budgetHist}><XAxis dataKey="x"/><YAxis/><Tooltip/><Bar dataKey="y"/></BarChart>
          </ResponsiveContainer>
        </div>

        <div style={{height:260}}>
          <strong>방문객수 분포</strong>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={visitHist}><XAxis dataKey="x"/><YAxis/><Tooltip/><Bar dataKey="y"/></BarChart>
          </ResponsiveContainer>
        </div>

        <div style={{height:260}}>
          <strong>예산 대비 방문객수 (박스플롯)</strong>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={boxData}>
              <XAxis dataKey="name"/><YAxis/><Tooltip/>
              {/* 박스(사분위) */}
              <Bar dataKey="q3" stackId="a" fill="#c7d2fe"/>
              <Bar dataKey={(d)=>d.median - d.q1} stackId="a" fill="#818cf8"/>
              <Bar dataKey={(d)=>d.q1 - d.min} stackId="a" fill="#c7d2fe"/>
              {/* 수염: min/max */}
              <Line type="monotone" dataKey="min" stroke="#4f46e5"/>
              <Line type="monotone" dataKey="max" stroke="#4f46e5"/>
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  )
}
