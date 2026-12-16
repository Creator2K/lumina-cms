import { useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

export function Pager({
  page,
  size,
  total,
  change,
  sizes = [5, 10, 20, 50],
}: {
  page: number;
  size: number;
  total: number;
  change: (n: number, size: number) => void;
  sizes?: number[];
}) {
  const pages = Math.ceil(total / size) || 1;
  const [value, set] = useState(String(page));
  useEffect(() => set(String(page)), [page]);
  const go = (n: number) => {
    const to = Math.min(pages, Math.max(1, Math.floor(n) || 1));
    set(String(to));
    change(to, size);
  };
  const start = Math.max(1, Math.min(page - 2, pages - 4));
  return (
    <nav className="pager" aria-label="分页">
      <span>
        共 {total} 条 · {page} / {pages} 页
      </span>
      <select value={size} aria-label="每页条数" onChange={(e) => change(1, +e.target.value)}>
        {sizes.map((n) => (
          <option key={n} value={n}>
            {n} 条 / 页
          </option>
        ))}
      </select>
      <button disabled={page <= 1} onClick={() => go(1)} aria-label="首页">
        <ChevronsLeft size={14} />
      </button>
      <button disabled={page <= 1} onClick={() => go(page - 1)} aria-label="上一页">
        <ChevronLeft size={14} />
      </button>
      {Array.from({ length: Math.min(5, pages) }, (_, i) => i + start).map((n) => (
        <button key={n} aria-current={page === n ? 'page' : undefined} onClick={() => go(n)}>
          {n}
        </button>
      ))}
      <button disabled={page >= pages} onClick={() => go(page + 1)} aria-label="下一页">
        <ChevronRight size={14} />
      </button>
      <button disabled={page >= pages} onClick={() => go(pages)} aria-label="末页">
        <ChevronsRight size={14} />
      </button>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          go(+value);
        }}
      >
        <input aria-label="跳转页码" type="number" min={1} max={pages} value={value} onChange={(e) => set(e.target.value)} />
        <button>跳转</button>
      </form>
    </nav>
  );
}
