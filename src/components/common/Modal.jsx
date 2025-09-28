/** @jsxImportSource react */
import React from 'react'
import { createPortal } from 'react-dom'

export default function Modal({ open, onClose, title, children }){
  if (!open) return null
  const node = (
    <div className="modal-portal" onClick={onClose}>
      <div className="backdrop" />
      <div className="panel card" onClick={e=>e.stopPropagation()}>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:8}}>
          <h3 style={{margin:0}}>{title}</h3>
          <button onClick={onClose}>닫기</button>
        </div>
        <div style={{maxHeight:'70vh', overflow:'auto'}}>{children}</div>
      </div>
    </div>
  )
  // ✅ document.body로 직접 포팅 → 어떤 카드/지도 위에서도 최상단
  return createPortal(node, document.body)
}
