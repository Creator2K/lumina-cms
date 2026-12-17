import { useState, useRef, useEffect } from 'react';
import { keepPreviousData, useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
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
  const cache = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [confirm, set] = useState<{ action: string; version: string } | null>(null);
  const page = params.get('page') || 1,
    size = params.get('size') || 5;
  const switching = useRef(false);
  const query = useQuery<UpdateInfo>({
    queryKey: ['updates', page, size],
    placeholderData: keepPreviousData,
    queryFn: () => api.get('/updates?page=' + Number(page) + '&size=' + Number(size)),
    refetchInterval: (q) => (switching.current || ['queued', 'running'].includes(q.state.data?.state || '') ? 3000 : 30000),
  });
  const op = useMutation({
    mutationFn: ({ action, version }: { action: string; version?: string }) => api.post('/updates/' + action, { version }),
    onSuccess: (_, v) => {
      if (v.action !== 'check') {
        switching.current = true;
        toast.success('已保存快照，正在切换版本');
      }
    },
    onError: (e: Error) => toast.error(e.message),
    onSettled: () => {
      set(null);
      void cache.invalidateQueries({ queryKey: ['updates'] });
    },
  });
  const d = query.data;
  const checked = useRef(false);
  useEffect(() => {
    if (!d || query.isPlaceholderData) return;
    if (['queued', 'running'].includes(d.state)) {
      switching.current = true;
      return;
    }
    if (switching.current && d.state === 'success') {
      location.reload();
      return;
    }
    switching.current = false;
    if (!checked.current) {
      checked.current = true;
      if (!d.checkedAt || Date.now() - Date.parse(d.checkedAt) > 300000) op.mutate({ action: 'check' });
    }
  }, [d, op.mutate, query.isPlaceholderData]);

  if (!d)
    return query.isLoading ? (
      <PageLoader />
    ) : (
      <div className="page">
        <Button onClick={() => query.refetch()}>重新加载版本信息</Button>
      </div>
    );
  const running = ['queued', 'running'].includes(d.state);
  const busy = running || op.isPending || query.isPlaceholderData;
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
      <Card className="card-pad version-summary">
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
                    ? d.checkedAt
                      ? '暂无正式版本'
                      : '等待检查'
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
        {!d.enabled && !running && <p className="hint">当前可查看版本记录。连接到部署环境的更新服务后即可安装。</p>}
        {d.enabled && d.available && !running && (
          <p className="hint">安装将自动备份数据并重启服务。请先完成正在进行的收款和编辑。</p>
        )}
        <div className="flexline">
          <Button
            variant="primary"
            icon={<Download size={14} />}
            disabled={busy || !d.available || !d.enabled}
            onClick={() => op.mutate({ action: 'install', version: d.latest })}
          >
            {running ? '正在切换…' : '立即更新'}
          </Button>
          <Button
            icon={<RefreshCw className={op.isPending && op.variables.action === 'check' ? 'animate-spin' : ''} size={14} />}
            disabled={busy}
            onClick={() => op.mutate({ action: 'check' })}
          >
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
          <small style={{ marginLeft: 'auto' }}>最近检查　{d.checkedAt ? formatDateTime(d.checkedAt) : '尚未检查'}</small>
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
        <b className="release-tag">v{d.featured.version}</b>　
        <small>{d.featured.date ? '发布于 ' + formatDateTime(d.featured.date) : '随应用提供的版本说明'}</small>
        <Notes item={d.featured} />
      </Card>
      <Card className="card-pad" id="release-history" aria-busy={query.isPlaceholderData}>
        <CardHead title="历史更新记录" action={<FileClock size={17} />} />
        {d.history.map((item) => (
          <details key={item.version}>
            <summary>
              v{item.version}　
              <small>{!item.date ? '' : item.date.length === 10 ? item.date : formatDateTime(item.date)}</small>
            </summary>
            <Notes item={item} />
          </details>
        ))}
        {!d.total && <p>暂无历史版本</p>}
        <Pager
          {...d}
          change={(n, s) => {
            setParams({ page: String(n), size: String(s) });
            document.getElementById('release-history')?.scrollIntoView({ block: 'start' });
          }}
        />
      </Card>
      <Modal
        open={!!confirm}
        onOpenChange={() => set(null)}
        title={'确认回退至 v' + confirm?.version}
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
