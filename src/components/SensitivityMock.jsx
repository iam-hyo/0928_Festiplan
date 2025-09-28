import React, { useMemo } from 'react'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts'

export default function SensitivityMock(){
  const data = useMemo(()=>{
    return [
      { factor: '예산', impact: 0.52 },
      { factor: '라인업', impact: 0.33 },
      { factor: '접근성(KTX)', impact: 0.22 },
      { factor: '홍보', impact: 0.18 },
      { factor: '시기', impact: 0.12 },
    ]
  },[])
  return (
    <div style={{height:260}}>
      <strong>방문객수 민감도 (MOCK)</strong>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
          <XAxis dataKey="factor"/><YAxis/><Tooltip/>
          <Bar dataKey="impact" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
