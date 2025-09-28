import { create } from 'zustand'

export const useAppStore = create((set, get) => ({
  boot:{step:0,message:'대시보드 초기화 중…'},
  setBoot:(p)=>set({boot:{...get().boot,...p}}),

  // ✅ 필터 상태
  filters:{
    useAll: true,                    // '전체' 토글
    budgetBin: 'ALL',               // 예산 구간 드롭다운
    months: [],                     // 개최월 멀티선택
    types: [],                      // 축제유형 멀티선택
    ktx: null,                      // null/true/false
    paid: null,                     // null/true/false
    year: 'ALL'                     // 개최기간: ALL/2024/2025
  },
  setFilters:(f)=>set({ filters:{...get().filters, ...f} }),

  // 선택 도
  selectedProvince: null,
  setProvince: (p)=>set({ selectedProvince: p }),

  // 데이터
  data:{ provinces:null, municipalities:null, festivals:[] },
  setData:(p)=>set({ data:{...get().data, ...p} })
}))
