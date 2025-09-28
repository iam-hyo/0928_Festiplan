// src/components/SuccessCases.jsx
import React, { useMemo, useState } from 'react'
import Modal from './common/Modal'
import mockImg from '../assets/Mock_image.png'
import { useAppStore } from '../store'


//========== 유틸부 ============
const num = (v) => {
  if (v == null) return 0
  // 숫자, 음수부호, 소수점만 남기고 제거
  const s = String(v).replace(/[^\d.\-]/g, '')
  // 빈문자면 0
  return s === '' ? 0 : Number(s)
}

// 간단 퍼센타일(필터 범위 내)
const percent = (v, sorted) => {
  if(!sorted?.length) return 0
  let lo=0, hi=sorted.length-1, ans=-1
  while(lo<=hi){ const mid=(lo+hi)>>1; if(sorted[mid]<=v){ ans=mid; lo=mid+1 } else hi=mid-1 }
  return (ans+1)/sorted.length
}

export default function SuccessCases(){
  const { filters, data } = useAppStore()
  const [open, setOpen] = useState(false)
  const [sel, setSel] = useState(null)
  const [order, setOrder] = useState('eff') // eff | visitors

  // 필터 결과
  const rows = useMemo(()=>{
    const all = data.festivals||[]
    const inBudget=v=> filters.budgetBin==='ALL'? true : (Number(v)>=+filters.budgetBin.split('-')[0] && Number(v)<=+filters.budgetBin.split('-')[1])
    const inMonths=m=> !filters.months?.length || filters.months.includes(String(m))
    const inYear=r=> filters.year==='ALL' || String(r['개최연'] || (r['시작일']||'').slice(0,4))===filters.year
    return all.filter(r=>{
      if(!inYear(r)) return false
      if(!inBudget(r['예산(백만원)'])) return false
      if(!inMonths(r['개최월'])) return false
      if(filters.types?.length && r['축제유형'] && !filters.types.includes(r['축제유형'])) return false
      if(filters.ktx!=null && String(r['KTX역 유무'])!==(filters.ktx?'1':'0')) return false
      if(filters.paid!=null && String(r['입장료_유무'])!==(filters.paid?'1':'0')) return false
      return true
    })
  }, [data.festivals, filters])

  // 분포
  const newsSorted = useMemo(()=> rows.map(r=>+r['관련 뉴스 수']).filter(Number.isFinite).sort((a,b)=>a-b), [rows])
  const blogSorted = useMemo(()=> rows.map(r=>+r['관련 블로그 포스팅 수']).filter(Number.isFinite).sort((a,b)=>a-b), [rows])

  // 효율지수(예산) 계산
  if (process.env.NODE_ENV !== 'production') {
    const raw = rows.map(r => r['방문객수(前년)']).slice(0, 20)
    console.log('[DEBUG] raw visitors sample:', raw)
    const conv = rows.map(r => num(r['방문객수(前년)'])).sort((a,b)=>b-a).slice(0, 10)
    console.log('[DEBUG] top10 visitors (parsed):', conv)
    }
  const scored = useMemo(()=>{
    return rows.map(r=>{
      const v  = num(r['방문객수(前년)'])
      const bd  = num(r['예산(백만원)'])
      const n  = +r['관련 뉴스 수'] || 0
      const bl = +r['관련 블로그 포스팅 수'] || 0
      // 마케팅지수(정보는 유지: 0~100)
      const mk = Math.round( percent(n, newsSorted)*50 + percent(bl, blogSorted)*50 )
      // ✅ 효율지수 = 방문객 / 예산(백만원)
      const eff = bd > 0 ? (v / bd) : 0
      return { row:r, mk, eff, visitors:v, budget:bd }
    })
    .sort((a,b)=> order==='eff' ? (b.eff - a.eff) : (b.visitors - a.visitors))
    .slice(0, 10)  // ✅ TOP 10
  }, [rows, newsSorted, blogSorted, order])
  const openModal = (item)=>{ setSel(item); setOpen(true) }

  return (
    <div>
      <div style={{display:'flex', alignItems:'center', gap:8, marginBottom:8}}>
        {/* <strong>🎯 축제 성공 사례</strong> */}
        <div style={{marginRight:'auto'}}>
          <label style={{fontSize:12, marginRight:6}}>정렬:</label>
          <select value={order} onChange={e=>setOrder(e.target.value)}>
            <option value="eff">효율지수(방문객/예산)</option>
            <option value="visitors">방문객수</option>
          </select>
        </div>
      </div>

      {scored.length===0 ? <div style={{color:'#666', fontSize:13}}>조건에 맞는 데이터가 없습니다.</div> :
        <ul style={{listStyle:'none', padding:0, margin:0, display:'flex', flexDirection:'column', gap:8}}>
          {scored.map((it,idx)=>(
            <li key={idx} className="card" style={{padding:'8px 10px', cursor:'pointer'}} onClick={()=>openModal(it)}>
              <div style={{display:'flex', justifyContent:'space-between', alignItems:'baseline'}}>
                <div style={{fontWeight:600}}>{it.row['축제명']}</div>
                <div style={{fontSize:12, color:'#666'}}>{it.row['광역자치 단체명']} {it.row['기초자치 단 체명']||''}</div>
              </div>
              <div style={{display:'flex', gap:12, fontSize:13, marginTop:4}}>
                <span>마케팅지수 <b>{it.mk}</b>/100</span>
                <span>효율지수 <b>{it.eff.toFixed(2)}</b></span>
                <span>방문객 <b>{it.visitors.toLocaleString()}</b></span>
              </div>
            </li>
          ))}
        </ul>
      }

      <Modal open={open} onClose={()=>setOpen(false)} title={sel?.row?.['축제명']||'축제 상세'}>
        {sel && (
          <div style={{display:'grid', gridTemplateColumns:'160px 1fr', gap:12}}>
            <img src={mockImg} alt="mock" style={{width:'100%', borderRadius:8, objectFit:'cover'}} />
            <div>
              <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:8}}>
                <Stat label="마케팅 지수" value={`${sel.mk} / 100`} />
                <Stat label="효율 지수" value={sel.eff.toFixed(2)} />
                <Stat label="방문객수" value={(sel.visitors||0).toLocaleString()} />
                <Stat label="예산(백만원)" value={(+sel.row['예산(백만원)']||0).toLocaleString()} />
              </div>
              <div style={{marginTop:12}}>
                <div style={{fontWeight:600, marginBottom:6}}>관련 링크</div>
                <ul style={{margin:0, paddingLeft:16}}>
                  <li><a href="#" target="_blank" rel="noreferrer">공식 홈페이지 (자리만)</a></li>
                  <li><a href="#" target="_blank" rel="noreferrer">보도자료 (자리만)</a></li>
                </ul>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}

function Stat({label, value}){
  return (
    <div style={{padding:'8px', border:'1px solid #eee', borderRadius:8}}>
      <div style={{fontSize:12, color:'#666'}}>{label}</div>
      <div style={{fontWeight:700}}>{value}</div>
    </div>
  )
}
