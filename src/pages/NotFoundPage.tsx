import { Link } from 'react-router-dom';
import { Aperture } from 'lucide-react';

export function NotFoundPage() {
  return (
    <div className="page" style={{ display: 'grid', placeItems: 'center', minHeight: '60vh' }}>
      <div style={{ textAlign: 'center' }}>
        <div style={{ color: 'var(--gold)', display: 'grid', placeItems: 'center', marginBottom: 18 }}><Aperture size={42} strokeWidth={1.2} /></div>
        <h1 className="page-title" style={{ fontSize: 42 }}>这里没有画面</h1>
        <p className="page-subtitle" style={{ marginBottom: 20 }}>页面可能已被移动，或者从未存在过。</p>
        <Link to="/" className="btn btn-primary">回到总览</Link>
      </div>
    </div>
  );
}
