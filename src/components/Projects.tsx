import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/auth';
import { api } from '@/lib/api';
import { stages } from '@shared/options';
import { Field, Select } from './ui';
import type { Project, User } from '@shared/types';

export function Owners({ value, change }: { value: string[]; change: (v: string[]) => void }) {
  const { data = [] } = useQuery<User[]>({ queryKey: ['users'], queryFn: () => api.get('/users') });
  return (
    <div className="span-2">
      <div className="hint">阶段负责人 · 默认由首位参与员工负责，无员工时由开单人负责</div>
      <div className="stages">
        {stages.map((s, i) => (
          <Field label={s} key={s}>
            <Select
              value={value[i] || ''}
              onChange={(e) => {
                const v = [...value];
                v[i] = e.target.value;
                change(v);
              }}
            >
              <option value="">默认</option>
              {data
                .filter((u) => u.active)
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} · {u.job}
                  </option>
                ))}
            </Select>
          </Field>
        ))}
      </div>
    </div>
  );
}
export function useProjects() {
  const { user } = useAuth();
  return useQuery<Project[]>({
    queryKey: ['projects', user?.id],
    queryFn: () => api.get('/work/projects'),
    enabled: !!user?.access?.tasks,
    refetchInterval: 30000,
  });
}
export function Progress({ p }: { p: Project }) {
  const { user } = useAuth(),
    cache = useQueryClient();
  const finish = useMutation({
    mutationFn: () => api.post('/work/projects/' + p.id + '/complete', { stage: p.stage }),
    onSuccess: () => {
      void cache.invalidateQueries();
      toast.success(p.stage === 3 ? '已交付' : '已通知下一阶段负责人');
    },
    onError: (e: Error) => {
      toast.error(e.message);
      void cache.invalidateQueries({ queryKey: ['projects'] });
    },
  });
  return (
    <article className="project">
      <b>{p.title}</b>　
      <small>
        {p.orderNo} · {p.startAt.slice(0, 10)}
      </small>
      <div className="stages">
        {stages.map((s, i) => (
          <button
            key={s}
            title={p.completed[i] || p.names[i]}
            disabled={i !== p.stage || finish.isPending || (user?.id !== p.owners[i] && user?.role !== 'owner')}
            className={i === p.stage ? 'current' : i < p.stage ? 'complete' : ''}
            onClick={() => finish.mutate()}
          >
            <span>
              {i < p.stage ? '✓ ' : i === p.stage ? '□ ' : ''}
              {s}
            </span>
            <small>{p.names[i]}</small>
          </button>
        ))}
      </div>
    </article>
  );
}
