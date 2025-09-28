import React, { useMemo } from 'react'
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, AreaChart, Area } from 'recharts'

export default function ForecastMock(){
  // 더미 예측 데이터
  const data = useMemo(()=>{
    const out=[]
    let v=1200
    for(let m=1;m<=12;m++){
      v = v + (Math.random()*200-100)
      out.push({ month: `${m}월`, visitors: Math.round(v), low: Math.round(v-100), high: Math.round(v+100) })
    }
    return out
  },[])
  return (
    <div style={{display:'grid', gridTemplateColumns:'2fr 1fr', gap:12}}>
      <div style={{height:260}}>
        <strong>월별 방문객 예측</strong>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data}>
            <XAxis dataKey="month"/><YAxis/><Tooltip/>
            <Line type="monotone" dataKey="visitors" />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div style={{height:260}}>
        <strong>불확실성 구간</strong>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data}>
            <XAxis dataKey="month"/><YAxis/><Tooltip/>
            <Area type="monotone" dataKey="high" />
            <Area type="monotone" dataKey="low" />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
