import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Customer } from '@shared/types';
import { api } from '@/lib/api';
import { Field, Input, Select } from './ui';

type Option = Pick<Customer, 'id' | 'name' | 'phone'>;
const limit = 100;

export function CustomerSelect({
  value,
  change,
  guest = false,
  enabled = true,
}: {
  value: string;
  change: (id: string) => void;
  guest?: boolean;
  enabled?: boolean;
}) {
  const {
    data: results,
    isError,
    refetch,
  } = useQuery<Option[]>({
    queryKey: ['customers-for-select'],
    queryFn: () => api.get('/customers/options'),
    enabled,
  });
  const data = enabled && results ? results : [];
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);
  const { options, remaining } = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matches = q ? data.filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q)) : data;
    const visible = showAll ? matches.slice() : matches.slice(0, limit);
    let remaining = matches.length - visible.length;
    // Keep a linked customer selected even if it falls outside the current search.
    if (value && !visible.some((c) => c.id === value)) {
      const current = data.find((c) => c.id === value);
      if (current) {
        if (matches.includes(current)) remaining--;
        visible.unshift(current);
      }
    }
    return {
      options: visible.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name} · {c.phone}
        </option>
      )),
      remaining,
    };
  }, [data, value, search, showAll]);
  return (
    <div className="field">
      {data.length > limit && (
        <Input
          type="search"
          aria-label="按姓名或手机号查找客户"
          placeholder="查找姓名或手机号"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setShowAll(false);
          }}
        />
      )}
      <Field label="客户" required={!guest}>
        <Select
          value={value}
          onChange={(e) => {
            if (e.target.value === '__all') setShowAll(true);
            else change(e.target.value);
          }}
        >
          <option value="">选择客户</option>
          {guest && <option value="guest">＋ 临时客户</option>}
          {options}
          {remaining > 0 && <option value="__all">显示其余 {remaining} 位客户</option>}
        </Select>
      </Field>
      {isError && (
        <button type="button" className="hint" onClick={() => void refetch()}>
          客户加载失败，点击重试
        </button>
      )}
    </div>
  );
}
