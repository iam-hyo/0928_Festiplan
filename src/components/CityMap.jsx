import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import MapGL, { Source, Layer } from 'react-map-gl/maplibre'
import { DeckGL } from '@deck.gl/react'
import { ScatterplotLayer, TextLayer, GeoJsonLayer } from '@deck.gl/layers'
import { useAppStore } from '../store'
import { toKoreanProv } from '../utils'
import { WebMercatorViewport } from '@deck.gl/core'
import Supercluster from 'supercluster'

const CARTO = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json'

/* ===== 유틸 ===== */
const parseNum = (v) => {
  if (v == null) return NaN
  // 숫자/부호/소수점 외 제거 (12,500 → 12500, " 1 234 " → 1234)
  const s = String(v).replace(/[^\d.\-]/g, '')
  if (s === '' || s === '-' || s === '.' || s === '-.' ) return NaN
  const n = Number(s)
  return Number.isFinite(n) ? n : NaN
}
const numOrZero = (v) => Number.isFinite(v) ? v : 0   // 렌더링용

const q = (arr, p) => {
  if (!arr?.length) return 0
  const a = [...arr].sort((x,y)=>x-y)
  const i = Math.max(0, Math.min(a.length-1, Math.floor((a.length-1)*p)))
  return a[i]
}
const summaryIQR = (arr) => {
  if (!arr || arr.length === 0) return { p25:null, p50:null, p75:null, avg:null }
  return {
    p25: q(arr,.25), p50:q(arr,.50), p75:q(arr,.75),
    avg: Math.round(arr.reduce((s,x)=>s+x,0)/arr.length)
  }
}
// v의 분위수 점수(0~1) — 글로벌 분포(sorted) 대비
const percentileScore = (v, sortedAsc) => {
  if (!sortedAsc?.length) return 0
  let lo=0, hi=sortedAsc.length-1, ans=-1
  while (lo<=hi){
    const mid=(lo+hi)>>1
    if (sortedAsc[mid] <= v){ ans=mid; lo=mid+1 } else hi=mid-1
  }
  return (ans+1)/sortedAsc.length
}


// 로마자 행정명 -> 한글 행정명 (도/광역시 맥락 기반)
function engMuniToKor(provKor, eng){
  if(!eng) return ''
  const p = String(provKor||'').replace(/\s/g,'')
  const e = String(eng).replace(/\s/g,'').replace(/-/g,'') // 하이픈/공백 제거

  // 1) 광역시/특별시: 거의 전부 '구'
  const seoul = {
    gangseo:'강서구', geumcheon:'금천구', guro:'구로구', gwanak:'관악구', gwangjin:'광진구',
    jongro:'종로구', jongno:'종로구', jung:'중구', jungnang:'중랑구', mapo:'마포구',
    nowon:'노원구', seocho:'서초구', seodaemun:'서대문구', seongbuk:'성북구',
    seongdong:'성동구', songpa:'송파구', yangcheon:'양천구', yeongdeungpo:'영등포구',
    yongsan:'용산구', dobong:'도봉구', dongdaemun:'동대문구', dongjak:'동작구',
    eunpyeong:'은평구', gangbuk:'강북구', gangnam:'강남구', gandong:'강동구', gangdong:'강동구'
  }
  if(p==='서울'){ return seoul[e.toLowerCase()] || '' }

  const busan = {
    busanjin:'부산진구', dongnae:'동래구', haeundae:'해운대구', sasang:'사상구', saha:'사하구',
    seo:'서구', suyeong:'수영구', yeongdo:'영도구', yeonje:'연제구', geumjeong:'금정구',
    gangseo:'강서구', gijang:'기장군', nam:'남구', dong:'동구', jung:'중구', buk:'북구'
  }
  if(p==='부산'){ return busan[e.toLowerCase()] || '' }

  const daegu = { dalseo:'달서구', dalseong:'달성군', dong:'동구', jung:'중구', nam:'남구', seo:'서구', suseong:'수성구', buk:'북구' }
  if(p==='대구'){ return daegu[e.toLowerCase()] || '' }

  const incheon = { bupyeong:'부평구', gyeyang:'계양구', nam:'미추홀구', namdong:'남동구', jung:'중구', seo:'서구', yeonsu:'연수구', ganghwa:'강화군', ongjin:'옹진군' }
  if(p==='인천'){ return incheon[e.toLowerCase()] || '' }

  const gwangju = { buk:'북구', dong:'동구', gwangsan:'광산구', nam:'남구', seo:'서구' }
  if(p==='광주'){ return gwangju[e.toLowerCase()] || '' }

  const daejeon = { daedeok:'대덕구', dong:'동구', jung:'중구', seo:'서구', yuseong:'유성구' }
  if(p==='대전'){ return daejeon[e.toLowerCase()] || '' }

  const ulsan = { buk:'북구', nam:'남구', dong:'동구', jung:'중구', ulju:'울주군' }
  if(p==='울산'){ return ulsan[e.toLowerCase()] || '' }

  const jeju = { jeju:'제주시', seogwipo:'서귀포시' }
  if(p==='제주'){ return jeju[e.toLowerCase()] || '' }

  // 2) '구/군/시' 공통 패턴 (광역시들 공통 축약)
  if(/^(jung|seo|nam|buk|dong)$/i.test(e)) {
    const map = { jung:'중구', seo:'서구', nam:'남구', buk:'북구', dong:'동구' }
    return map[e.toLowerCase()]
  }

  // 3) 도(경기/강원/충/전/경) — 기본은 '시', 일부는 '군'
  const toGun = new Set([
    // 충북
    'boeun','okcheon','yeongdong','danyang','eumseong','goesan','jeungpyeong','jincheon',
    // 충남
    'buyeo','cheongyang','geumsan','hongseong','nonsan','seocheon','taean','yesan',
    // 전북
    'buan','gochang','imsil','jangsu','jinan','muju','sunchang','wanju',
    // 전남
    'boseong','damyang','gangjin','goheung','gokseong','gurye','haenam','hampyeong','hwasun',
    'jangheung','jangseong','jindo','muan','sinan','wando','yeongam','yeonggwang',
    // 경북
    'bonghwa','cheongdo','cheongsong','chilgok','goryeong','gunwi','sangju','seongju',
    'uiseong','uljin','ulleung','yecheon','yeongdeok','yeongyang',
    // 경남
    'changnyeong','geochang','gosung','goseong','hadong','haman','hamyang','hapcheon','uiryeong','namhae',
    // 인천/경기 특수
    'ganghwa','ongjin',
  ])
  const toSi = new Set([
    // 경기(대표)
    'ansan','anseong','anyang','bucheon','dongducheon','gapyeong','gimpo','goyang','gunpo','guri','gwacheon','gwangju','gwangmyeong',
    'hanam','hwaseong','icheon','namyangju','osan','paju','pocheon','pyeongtaek','seongnam','siheung','suwon','uijeongbu','uiwang',
    'yangju','yangpyeong','yeoju','yeoncheon','yongin',
    // 강원(대표)
    'chuncheon','donghae','gangneung','samcheok','sokcho','taebaek','wonju',
    // 충북/충남(대표)
    'asan','boryeong','cheonan','cheongju','chungju','dangjin','gongju','gyeryong','jecheon','nonsan','seosan',
    // 전북/전남(대표)
    'gimje','gunsan','iksan','jeongeup','jeonju','namwon','mokpo','naju','suncheon','yeosu','gwangyang',
    // 경북/경남(대표)
    'andong','gimcheon','gumi','gyeongju','gyeongsan','mungyeong','pohang','yeongcheon','yeongju',
    'changwon','geoje','gimhae','jinju','miryang','sacheon','tongyeong','yangsan'
  ])
  const el = e.toLowerCase()
  if(toGun.has(el)) return korize(el) + '군'
  if(toSi.has(el))  return korize(el) + '시'

  // 4) 기본 폴백: 어근 한글화 후 '시' 시도
  return korize(el) + '시'
}

// 로마자 어근을 간단히 한글화(최소 규칙: 자주 나오는 소리값)
function korize(el){
  const table = {
    // 자주 쓰이는 어근
    'gangseo':'강서','geumcheon':'금천','guro':'구로','gwanak':'관악','gwangjin':'광진','jongno':'종로','jongro':'종로',
    'jungnang':'중랑','mapo':'마포','nowon':'노원','seocho':'서초','seodaemun':'서대문','seongbuk':'성북','seongdong':'성동',
    'songpa':'송파','yangcheon':'양천','yeongdeungpo':'영등포','yongsan':'용산','dobong':'도봉','dongdaemun':'동대문','dongjak':'동작',
    'eunpyeong':'은평','gangbuk':'강북','gangnam':'강남','gangdong':'강동','gandong':'강동',
    'busanjin':'부산진','dongnae':'동래','haeundae':'해운대','sasang':'사상','saha':'사하','suyeong':'수영','yeongdo':'영도','yeonje':'연제','geumjeong':'금정',
    'gijang':'기장','dalseo':'달서','dalseong':'달성','suseong':'수성','bupyeong':'부평','gyeyang':'계양','namdong':'남동','yeonsu':'연수','ganghwa':'강화','ongjin':'옹진',
    'gwangsan':'광산','daedeok':'대덕','yuseong':'유성','ulju':'울주','jeju':'제주','seogwipo':'서귀포',
    // 광역 외 주요 시/군(일부)
    // ===== 강원도 (시) =====
    'chuncheon':'춘천','donghae':'동해','gangneung':'강릉','samcheok':'삼척',
    'sokcho':'속초','taebaek':'태백','wonju':'원주',
    // ===== 강원도 (군) =====
    'cheorwon':'철원','goseong':'고성','hoengseong':'횡성','hongcheon':'홍천',
    'hwacheon':'화천','inje':'인제','jeongseon':'정선','pyeongchang':'평창',
    'yanggu':'양구','yangyang':'양양','yeongwol':'영월',
    'asan':'아산','boryeong':'보령','cheonan':'천안','cheongju':'청주','chungju':'충주','dangjin':'당진','gongju':'공주','gyeryong':'계룡','jecheon':'제천','seosan':'서산',
    'boeun':'보은','okcheon':'옥천','yeongdong':'영동','danyang':'단양','eumseong':'음성','goesan':'괴산','jeungpyeong':'증평','jincheon':'진천',
    'gimje':'김제','gunsan':'군산','iksan':'익산','jeongeup':'정읍','jeonju':'전주','namwon':'남원','buan':'부안','gochang':'고창','imsil':'임실','jangsu':'장수','jinan':'진안','muju':'무주','sunchang':'순창','wanju':'완주',
    'mokpo':'목포','naju':'나주','suncheon':'순천','yeosu':'여수','gwangyang':'광양','boseong':'보성','damyang':'담양','gangjin':'강진','goheung':'고흥','gokseong':'곡성','gurye':'구례','haenam':'해남','hampyeong':'함평','hwasun':'화순','jangheung':'장흥','jangseong':'장성','jindo':'진도','muan':'무안','sinan':'신안','wando':'완도','yeongam':'영암','yeonggwang':'영광',
    'andong':'안동','gimcheon':'김천','gumi':'구미','gyeongju':'경주','gyeongsan':'경산','mungyeong':'문경','pohang':'포항','yeongcheon':'영천','yeongju':'영주',
    'bonghwa':'봉화','cheongdo':'청도','cheongsong':'청송','chilgok':'칠곡','goryeong':'고령','gunwi':'군위','sangju':'상주','seongju':'성주','uiseong':'의성','uljin':'울진','ulleung':'울릉','yecheon':'예천','yeongdeok':'영덕','yeongyang':'영양',
    'changwon':'창원','geoje':'거제','gimhae':'김해','jinju':'진주','miryang':'밀양','sacheon':'사천','tongyeong':'통영','yangsan':'양산',
    'changnyeong':'창녕','geochang':'거창','gosung':'고성','hadong':'하동','haman':'함안','hamyang':'함양','hapcheon':'합천','uiryeong':'의령','namhae':'남해',
    'suwon':'수원','yongin':'용인','seongnam':'성남','goyang':'고양','bucheon':'부천','anyang':'안양','ansan':'안산','pyeongtaek':'평택','gimpo':'김포','siheung':'시흥','hwaseong':'화성','paju':'파주','namyangju':'남양주','uijeongbu':'의정부','icheon':'이천','guri':'구리','uiwang':'의왕','yongin':'용인','yeoju':'여주','os an':'오산','yangju':'양주','dongducheon':'동두천','pocheon':'포천','gapyeong':'가평','yeoncheon':'연천'
  }
  return table[el] || el  // 매핑 없으면 로마자 그대로(그 뒤에서 '시/군' 붙임)
}


function bboxOfGeom(geom){
  let minx=180,miny=90,maxx=-180,maxy=-90
  const walk=(coords)=>{
    if(!Array.isArray(coords)) return
    if(typeof coords[0]==='number'){
      const [x,y]=coords
      minx=Math.min(minx,x); maxx=Math.max(maxx,x)
      miny=Math.min(miny,y); maxy=Math.max(maxy,y)
    }else{ coords.forEach(walk) }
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
// 문자열 정규화(도/자치구)
function normBase(s){
  if(!s) return ''
  let t=String(s).trim()
  t=t.replace(/\(.*?\)/g,'')        // 괄호 제거
  t=t.replace(/[\s\-]/g,'')         // 공백/하이픈 제거
  return t
}
function normProv(s){ return normBase(toKoreanProv(s)).replace(/(특별|광역)?자치?(시|도)$/,'') }
function normMuni(s){ return normBase(s).replace(/(구|군|시)$/,'') }

/* ===== 컴포넌트 ===== */
export default function CityMap(){
  const { data, selectedProvince, setProvince, filters } = useAppStore()

  // 제어형 viewState (+ 초기값은 ref로 고정)
  const [view, setView] = useState({ longitude:127.8, latitude:36.5, zoom:7, bearing:0, pitch:0 })
  const initialRef = useRef({ longitude:127.8, latitude:36.5, zoom:7, bearing:0, pitch:0 })

  // 값 변화 체크/정규화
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
  // DeckGL이 상호작용을 담당 → 여기서만 상태 갱신
  const handleDeckView = useCallback(({viewState:vs})=>{
    setView(prev => isDifferent(prev,vs) ? normalizeVS(vs) : prev)
  },[])

  /* ===== 드롭다운용 도 목록 ===== */
  const provOptions = useMemo(()=>{
    const s=new Set()
    const feats = data.municipalities?.features || []
    feats.forEach(f=>{
      const p=f.properties||{}
      s.add(toKoreanProv(p.NAME_1||p.CTP_KOR_NM||p.name))
    })
    return Array.from(s).sort()
  },[data.municipalities])

  /* ===== 선택 도의 자치구만 표시 ===== */
  const muniFC = useMemo(()=>{
    if(!data.municipalities) return null
    const feats = data.municipalities.features
      .filter(f=>{
        const p=f.properties||{}
        const prov=toKoreanProv(p.NAME_1||p.CTP_KOR_NM||p.name)
        return !selectedProvince || prov===selectedProvince
      })
      .map(f=>{
        const p=f.properties||{}
        const name=p.NAME_2||p.SIG_KOR_NM||p.name
        return { ...f, properties:{ ...p, NAME:name, PROV: toKoreanProv(p.NAME_1||p.CTP_KOR_NM||p.name) } }
      })
    return { type:'FeatureCollection', features:feats }
  },[data.municipalities, selectedProvince])

  // 도 선택 시 카메라 자동 이동
  useEffect(()=>{
    if(!selectedProvince || !muniFC) return
    const c=centerOf(muniFC.features)
    if(c) setView(v=>({...v, longitude:c.lon, latitude:c.lat, zoom:8 }))
  },[selectedProvince, muniFC])

  /* ===== 필터 적용 후 집계 ===== */
  const filteredRows = useMemo(()=>{
    const rows=data.festivals||[]
    if(filters.useAll) return rows
    const inBudget=v=> filters.budgetBin==='ALL'? true : (Number(v)>=+filters.budgetBin.split('-')[0] && Number(v)<=+filters.budgetBin.split('-')[1])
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
  },[data.festivals, filters])
  const globalDist = useMemo(()=>{
    const news = filteredRows.map(r=>+r['관련 뉴스 수']).filter(Number.isFinite).sort((a,b)=>a-b)
    const blog = filteredRows.map(r=>+r['관련 블로그 포스팅 수']).filter(Number.isFinite).sort((a,b)=>a-b)
    return { news, blog }
  }, [filteredRows])


  // 도+자치구 정규화 키로 매칭
  const bubbles = useMemo(()=>{
    if(!muniFC) return []
    // 1) CSV 스코프
    const rowsInScope = filteredRows.filter(r=>{
      if(!selectedProvince) return true
      return normProv(r['광역자치 단체명']) === normProv(selectedProvince)
    })
    // 2) 도|자치구 키 → 해당 축제 rows 배열
    const byKey = new Map()
    for(const r of rowsInScope){
      const prov=r['광역자치 단체명']
      const muni=r['기초자치 단체명'] || r['자치구'] || r['시군구'] || ''
      if(!prov || !muni || muni==='-') continue
      const k=`${normProv(prov)}|${normMuni(muni)}`
      if(!byKey.has(k)) byKey.set(k, [])
      byKey.get(k).push(r)
    }
    // 3) GeoJSON 조인 → 각 자치구 중심/행 배열/요약
    return muniFC.features.map(f=>{
      const p=f.properties||{}
      const provKor = toKoreanProv(p.NAME_1||p.CTP_KOR_NM||p.name)
      const muniKor = (p.SIG_KOR_NM) ? String(p.SIG_KOR_NM) : engMuniToKor(provKor, p.NAME_2||p.name)
      const key = `${normProv(provKor)}|${normMuni(muniKor)}`
      const rows = byKey.get(key) || []
      const visitors = rows.map(r=>parseNum(r['방문객수(前년)'])).filter(x => Number.isFinite(x) && x > 0)
      const budgets  = rows.map(r=>parseNum(r['예산(백만원)'])).filter(x => Number.isFinite(x) && x > 0)
      const news     = rows.map(r=>+r['관련 뉴스 수']).filter(Number.isFinite)
      const blogs    = rows.map(r=>+r['관련 블로그 포스팅 수']).filter(Number.isFinite)
      const [minx,miny,maxx,maxy]=bboxOfGeom(f.geometry)
      return {
        name: muniKor,
        position:[(minx+maxx)/2,(miny+maxy)/2],
        count: rows.length,
        rows, visitors, budgets, news, blogs
      }
    })
  }, [muniFC, filteredRows, selectedProvince])

// 🟣 supercluster 인덱스 구성 (bubbles → 포인트 피처)
const clusterIndexRef = useRef(null)
useEffect(()=>{
  if(!bubbles?.length) { clusterIndexRef.current = null; return }
  const points = bubbles
    .filter(b => Array.isArray(b.position) && b.position.length===2)
    .map(b => ({
      type:'Feature',
      geometry:{ type:'Point', coordinates: b.position },
      properties:{
        count: b.count,
        visitors: b.visitors, budgets: b.budgets,
        news: b.news, blogs: b.blogs,
        items: [{ name: b.name, count: b.count }]
      }
    }))
  const idx = new Supercluster({
    radius: 60,
    maxZoom: 16,
    // 각 포인트의 속성을 클러스터 속성으로 투영
    map: props => ({
      count: props.count,
      visitors: props.visitors || [],
      budgets:  props.budgets  || [],
      news:     props.news     || [],
      blogs:    props.blogs    || [],
      items:    props.items    || [],
    }),
    // 클러스터 수준에서 속성 병합
    reduce: (acc, props) => {
      acc.count = (acc.count||0) + (props.count||0)
      acc.visitors = (acc.visitors||[]).concat(props.visitors||[])
      acc.budgets  = (acc.budgets ||[]).concat(props.budgets ||[])
      acc.news     = (acc.news    ||[]).concat(props.news    ||[])
      acc.blogs    = (acc.blogs   ||[]).concat(props.blogs   ||[])
      const byName = new Map((acc.items||[]).map(it=>[it.name, it.count]))
      for(const it of (props.items||[])){
        byName.set(it.name, (byName.get(it.name)||0) + (it.count||0))
      }
      // 너무 길어지지 않게 상위 50개까지만 유지
      acc.items = Array.from(byName, ([name,count])=>({name,count}))
                     .sort((a,b)=>b.count-a.count)
                     .slice(0,50)
      }
    })
  idx.load(points)
  clusterIndexRef.current = idx
}, [bubbles])

// 제어형 viewState/initialRef/handleDeckView 는 그대로 사용

// 현재 화면 bbox 계산 (viewState 기반)
const bounds = useMemo(()=>{
  try{
    const vp = new WebMercatorViewport(view)
    const [[minLng, minLat], [maxLng, maxLat]] = vp.getBounds()
    return [minLng, minLat, maxLng, maxLat]
  }catch(e){
    // 초기엔 view가 안정화 전일 수 있어 전국 bbox 사용
    return [124, 33, 132, 39]
  }
}, [view])

// 현재 줌/화면에서의 클러스터 결과
const clusters = useMemo(()=>{
  const idx = clusterIndexRef.current
  if(!idx) return []
  const z = Math.max(0, Math.min(16, Math.floor(view.zoom||0)))
  return idx.getClusters(bounds, z).map(f=>{
    const [lon,lat] = f.geometry.coordinates
    const isCluster = !!f.properties.cluster
    const props = f.properties || {}
    const clusterId = isCluster ? f.id : null
    const exp = isCluster ? idx.getClusterExpansionZoom(clusterId) : null

    // 집계 배열
    const visitors = props.visitors || []
    const budgets  = props.budgets  || []
    const news     = props.news     || []
    const blogs    = props.blogs    || []

    // 신뢰구간/마케팅지수
    const vq = summaryIQR(visitors)
    const bq = summaryIQR(budgets)
    const newsScores  = news.map(v=>percentileScore(v, globalDist.news))
    const blogScores  = blogs.map(v=>percentileScore(v, globalDist.blog))
    const mean = a => a.length? a.reduce((s,x)=>s+x,0)/a.length : 0
    const mkScore = Math.round( (mean(newsScores)*50) + (mean(blogScores)*50) )

    const count = isCluster ? (props.count || props.point_count || 0) : (props.count || 0)

    // ✅ 자치구 이름 리스트
    let names = []
    if (isCluster) {
      const items = (props.items||[]).slice().sort((a,b)=>b.count-a.count)
      names = items.map(it => `${it.name}(${it.count})`)
    } else {
      const items = (props.items||[])
      names = items.length ? [`${items[0].name}(${items[0].count})`] : []
    }

    return { position:[lon,lat], isCluster, exp, count, vq, bq, mkScore, names }
  })
}, [bounds, view.zoom, clusterIndexRef.current, globalDist])

  /* ===== DeckGL 레이어 ===== */
  const deckLayers = [
    new GeoJsonLayer({ id:'muni-polys', data: muniFC, pickable:true, stroked:false, filled:false }),
    new ScatterplotLayer({
      id:'clusters',
      data: clusters,
      pickable: true,
      getPosition: d => d.position,
      getRadius: d => Math.sqrt(Math.max(1, d.count)) * 4000,
      radiusMinPixels: 10, radiusMaxPixels: 60,
      getFillColor: d => d.isCluster ? [79,70,229,120] : [34,197,94,120],
      stroked: true, getLineColor: d => d.isCluster ? [79,70,229,220] : [34,197,94,220], lineWidthMinPixels: 1
    }),
    new TextLayer({
      id:'cluster-labels',
      data: clusters,
      getPosition: d => d.position,
      getText: d => String(d.count),
      getSize: 14, getTextAnchor:'middle', getAlignmentBaseline:'center',
      getColor: [0,0,0,230]
    })
  ]

  const fill = { id:'muni-fill', type:'fill', paint:{ 'fill-color':'#dcfce7', 'fill-opacity':0.6 } }
  const line = { id:'muni-line', type:'line', paint:{ 'line-color':'#22c55e', 'line-width':1.0 } }

  return (
    <div style={{position:'relative', height:'100%'}}>
      {/* 우측 상단 도 선택 */}
      <div style={{position:'absolute', zIndex:2, right:12, top:12, background:'#fff', padding:'6px 8px',
                   borderRadius:8, boxShadow:'0 1px 4px rgba(0,0,0,.15)'}}>
        <select value={selectedProvince || ''} onChange={(e)=>setProvince(e.target.value || null)}>
          <option value="">전체</option>
          {provOptions.map(p=><option key={p} value={p}>{p}</option>)}
        </select>
      </div>

      <div className="mapwrap">
        <DeckGL
          layers={deckLayers}
          viewState={view}
          initialViewState={initialRef.current}
          controller={true}
          onViewStateChange={handleDeckView}  // ✅ DeckGL에서만 업데이트
          style={{ position:'absolute', inset:0 }}
          onClick={(info)=>{
            const obj = info.object
            if(info.layer?.id==='clusters' && obj?.isCluster && Number.isFinite(obj.exp)){
              const [lon,lat] = obj.position
              setView(v => ({ ...v, longitude:lon, latitude:lat, zoom: Math.max(v.zoom, obj.exp), transitionDuration: 400 }))
            } 
          }}
          getTooltip={(info)=>{
            if(!info?.object || info.layer?.id!=='clusters') return null
            const { count, vq, bq, mkScore, isCluster } = info.object
            const names = Array.isArray(info.object.names) ? info.object.names : []   // ✅ 여기!

            const MAX_SHOW = 8
            const shown = names.slice(0, MAX_SHOW)
            const more = Math.max(0, names.length - shown.length)
            const nameLine = shown.length
              ? `자치구: ${shown.join(' · ')}${more? ` · +${more}개 더`:''}`
              : ''

            const lines = [
              isCluster ? '클러스터' : '자치구',
              nameLine,
              `축제 수: ${count}`,
              `방문객 50%구간: ${vq.p25} ~ ${vq.p75} (중앙값 ${vq.p50})`,
              `예산 50%구간: ${bq.p25} ~ ${bq.p75} (평균 ${bq.avg})`,
              `마케팅지수: ${mkScore} / 100`
            ].filter(Boolean)

            return { text: lines.join('\n') }
          }}
        >
          <MapGL
            mapStyle={CARTO}
            viewState={view}
            initialViewState={initialRef.current}
            style={{ position:'absolute', inset:0 }}
          >
            {muniFC && (
              <Source id="muni" type="geojson" data={muniFC}>
                <Layer {...fill} />
                <Layer {...line} />
              </Source>
            )}
          </MapGL>
        </DeckGL>
      </div>
    </div>
  )
}
