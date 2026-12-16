import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { RotateCcw, Download, RefreshCw, ExternalLink, FileClock } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Card, CardHead, Badge, Modal, PageLoader } from '@/components/ui';
import { Pager } from '@/components/Pager';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import type { UpdateInfo, Release } from '@shared/types';

function Notes({ item }: { item: Release }) {
  return (
    <div className="release-notes">
      {item.notes
        .split('\n')
        .filter((line) => line.trim())
        .map((line, i) => (
          <p key={i}>{line.replace(/^[-*# ]+/, '')}</p>
        ))}
    </div>
  );
}
export function UpdatesPage() {
  const [params, setParams] = useSearchParams();
  const [confirm, set] = useState<{ action: string; version: string } | null>(null);
  const page = params.get('page') || 1,
    size = params.get('size') || 5;
  const query = useQuery<UpdateInfo>({
    queryKey: ['updates', page, size],
    queryFn: () => api.get('/updates?page=' + Number(page) + '&size=' + Number(size)),
    refetchInterval: (q) => (['queued', 'running'].includes(q.state.data?.state || '') ? 3000 : 30000),
  });
  const op = useMutation({
    mutationFn: ({ action, version }: { action: string; version?: string }) => api.post('/updates/' + action, { version }),
    onSuccess: (_, v) => toast.success(v.action === 'check' ? '已获取最新发布信息' : '已提交版本切换'),
    onError: (e: Error) => toast.error(e.message),
    onSettled: () => {
      set(null);
      void query.refetch();
    },
  });
  const d = query.data;
  if (!d)
    return query.isLoading ? (
      <PageLoader />
    ) : (
      <div className="page">
        <Button onClick={() => query.refetch()}>重新加载版本信息</Button>
      </div>
    );
  const running = ['queued', 'running'].includes(d.state);
  const busy = running || op.isPending;
  const status = running ? '版本切换中' : d.enabled ? '在线更新已启用' : '更新服务未连接';
  return (
    <div className="page updates">
      <div className="page-header">
        <div>
          <div className="eyebrow">System releases</div>
          <h1 className="page-title">版本更新</h1>
        </div>
        <Button icon={<RefreshCw size={14} />} onClick={() => query.refetch()} disabled={query.isFetching}>
          刷新状态
        </Button>
      </div>
      <Card className="card-pad">
        <CardHead title="版本概览" action={<Badge tone={d.enabled ? 'green' : 'amber'}>{status}</Badge>} />
        <div className="version-grid">
          {[
            ['当前版本', d.current, d.builtAt ? '构建于 ' + formatDateTime(d.builtAt) + '  ' + d.revision : '本地构建'],
            [
              '最新正式版本',
              d.latest,
              d.error
                ? '上次成功获取的版本'
                : d.available
                  ? '发现新版本'
                  : !d.latest
                    ? '请检查更新'
                    : d.current === d.latest
                      ? '已是最新版本'
                      : '当前版本高于正式版',
            ],
            ['上一运行版本', d.previous, d.previous ? '可回退的本地版本' : '暂无可回退版本'],
          ].map(([label, v, hint]) => (
            <section key={label}>
              {label}
              <strong>{v ? 'v' + v : '—'}</strong>
              <small>{hint}</small>
            </section>
          ))}
        </div>
        {d.message && (
          <div className={'update-status ' + d.state} role="status">
            {d.message}
            {d.state === 'success' && (
              <Button size="sm" onClick={() => location.reload()}>
                重新载入页面
              </Button>
            )}
          </div>
        )}
        {d.error && <p className="warn">{d.error}，当前保留本地及已缓存的发布记录。</p>}
        {!d.enabled && !running && (
          <p className="hint">可检查正式版本。在线安装和回退需要在部署主机启动 deploy/updater.py。</p>
        )}
        <div className="flexline">
          <Button
            variant="primary"
            icon={<Download size={14} />}
            disabled={busy || !d.available || !d.enabled}
            onClick={() => set({ action: 'install', version: d.latest })}
          >
            立即更新
          </Button>
          <Button icon={<RefreshCw size={14} />} disabled={busy} onClick={() => op.mutate({ action: 'check' })}>
            {op.isPending && op.variables.action === 'check' ? '正在检查…' : '检查更新'}
          </Button>
          <Button
            variant="danger"
            disabled={busy || !d.previous || !d.enabled}
            icon={<RotateCcw size={14} />}
            onClick={() => set({ action: 'rollback', version: d.previous })}
          >
            回退上一版本
          </Button>
          <small style={{ marginLeft: 'auto' }}>最近检查　{formatDateTime(d.checkedAt)}</small>
        </div>
      </Card>
      <Card className="card-pad">
        <CardHead
          title="更新记录"
          action={
            <a href={d.url} target="_blank" rel="noreferrer" className="flexline">
              GitHub 发布记录 <ExternalLink size={13} />
            </a>
          }
        />
        <b>v{d.featured.version}</b>　
        <small>{d.featured.date ? '发布于 ' + formatDateTime(d.featured.date) : '随应用提供的版本说明'}</small>
        <Notes item={d.featured} />
      </Card>
      <Card className="card-pad">
        <CardHead title="历史更新记录" action={<FileClock size={17} />} />
        {d.history.map((item) => (
          <details key={item.version}>
            <summary>
              v{item.version}　<small>{item.date.length === 10 ? item.date : formatDateTime(item.date)}</small>
            </summary>
            <Notes item={item} />
          </details>
        ))}
        {!d.total && <p>暂无历史版本</p>}
        <Pager {...d} change={(n, s) => setParams({ page: String(n), size: String(s) })} />
      </Card>
      <Modal
        open={!!confirm}
        onOpenChange={() => set(null)}
        title={'确认' + (confirm?.action === 'install' ? '更新' : '回退') + '至 v' + confirm?.version}
        subtitle="系统将先保存数据库快照，再重启服务。请暂停收款和编辑。回退只切换程序版本，保留现有数据。"
        footer={
          <>
            <Button onClick={() => set(null)}>取消</Button>
            <Button variant="primary" disabled={busy} onClick={() => confirm && op.mutate(confirm)}>
              确认切换
            </Button>
          </>
        }
      >
        {null}
      </Modal>
    </div>
  );
}
