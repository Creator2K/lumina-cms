import { m, type HTMLMotionProps } from 'motion/react';
import { Drawer as Sheet } from 'vaul';
import { usePhone } from '@/lib/device';
import { Selection } from './Appearance';
import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu';
import { Check, ChevronDown, X } from 'lucide-react';
import { cn } from '@/lib/format';

/* ---------------- Button ---------------- */
type ButtonProps = Omit<HTMLMotionProps<'button'>, 'children'> & {
  children?: React.ReactNode;
  variant?: 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger';
  size?: 'md' | 'sm';
  icon?: React.ReactNode;
  block?: boolean;
};

export function Button({ className, variant = 'secondary', size = 'md', icon, block, children, ...props }: ButtonProps) {
  return (
    <m.button
      whileTap={props.disabled ? undefined : { scale: 0.96 }}
      className={cn(
        'btn',
        variant === 'primary' && 'btn-primary',
        variant === 'accent' && 'btn-accent',
        variant === 'secondary' && 'btn-secondary',
        variant === 'ghost' && 'btn-ghost',
        variant === 'danger' && 'btn-danger',
        size === 'sm' && 'btn-sm',
        block && 'btn-block',
        className,
      )}
      {...props}
    >
      {icon}
      {children}
    </m.button>
  );
}

/* ---------------- Avatar ---------------- */
export function Avatar({
  name,
  color,
  size = 'md',
  className,
}: {
  name?: string | null;
  color?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  const initial = name?.trim().slice(0, 1) || '?';
  return (
    <span
      className={cn('avatar', size !== 'md' && size, className)}
      style={{ background: color || 'var(--accent)' }}
      title={name || undefined}
    >
      {initial}
    </span>
  );
}

/* ---------------- Badge ---------------- */
export function Badge({
  children,
  tone = 'neutral',
  dot = true,
  className,
}: {
  children: React.ReactNode;
  tone?: 'green' | 'amber' | 'blue' | 'red' | 'neutral' | 'rose' | 'gold';
  dot?: boolean;
  className?: string;
}) {
  return <span className={cn('badge', `badge-${tone}`, !dot && 'no-dot', className)}>{children}</span>;
}

/* ---------------- Card ---------------- */
export function Card({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('card', className)} {...props}>
      {children}
    </div>
  );
}

export function CardHead({
  title,
  subtitle,
  action,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="card-head">
      <div>
        <h3 className="card-title">{title}</h3>
        {subtitle ? <div className="card-sub">{subtitle}</div> : null}
      </div>
      {action}
    </div>
  );
}

/* ---------------- Form ---------------- */
export function Field({
  label,
  required,
  hint,
  className,
  children,
}: {
  label?: React.ReactNode;
  required?: boolean;
  hint?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={cn('field', className)}>
      {label ? (
        <span className="label">
          {label} {required ? <span className="req">*</span> : null}
        </span>
      ) : null}
      {children}
      {hint ? <span className="hint">{hint}</span> : null}
    </label>
  );
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...props },
  ref,
) {
  return <input ref={ref} className={cn('input', className)} {...props} />;
});

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...props }, ref) {
    return <textarea ref={ref} className={cn('textarea', className)} {...props} />;
  },
);

export function Select({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn('select', className)} {...props}>
      {children}
    </select>
  );
}

/* ---------------- Modal / Drawer ---------------- */
// Keep the form above keyboards that resize only the visual viewport.
function SheetBody({ children }: { children: React.ReactNode }) {
  const body = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const panel = body.current!;
    const sheet = panel.parentElement!;
    if (!viewport) return;
    let frame = 0;
    const resize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (Math.abs(viewport.scale - 1) > 0.01) return;
        const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
        sheet.style.setProperty('--sheet-bottom', inset + 'px');
        sheet.style.setProperty('--sheet-height', viewport.height + 'px');
        const field = document.activeElement;
        if (field instanceof HTMLElement && panel.contains(field)) {
          field.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      });
    };
    resize();
    viewport.addEventListener('resize', resize);
    viewport.addEventListener('scroll', resize);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener('resize', resize);
      viewport.removeEventListener('scroll', resize);
    };
  }, []);
  return (
    <div className="sheet-body" data-vaul-no-drag ref={body}>
      {children}
    </div>
  );
}

export function Modal({
  open,
  onOpenChange,
  title,
  subtitle,
  children,
  wide,
  footer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  wide?: boolean;
  footer?: React.ReactNode;
}) {
  const phone = usePhone();
  const content = (
    <>
      <div className="dialog-header">
        {phone && <Sheet.Handle className="sheet-handle" />}
        <div>
          <DialogPrimitive.Title className="dialog-title">{title}</DialogPrimitive.Title>
          {subtitle ? (
            <DialogPrimitive.Description className="dialog-sub">{subtitle}</DialogPrimitive.Description>
          ) : null}
        </div>
        <DialogPrimitive.Close asChild>
          <button className="icon-btn" aria-label="关闭">
            <X size={17} />
          </button>
        </DialogPrimitive.Close>
      </div>
      {phone ? <SheetBody>{children}</SheetBody> : children}
      {footer ? <div className="form-actions">{footer}</div> : null}
    </>
  );
  if (phone)
    return (
      <Sheet.Root open={open} onOpenChange={onOpenChange} handleOnly repositionInputs={false}>
        <Sheet.Portal>
          <Sheet.Overlay className="overlay" />
          <Sheet.Content className={cn('dialog', wide && 'wide')} {...(!subtitle && { 'aria-describedby': undefined })}>
            {content}
          </Sheet.Content>
        </Sheet.Portal>
      </Sheet.Root>
    );
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="overlay" />
        <DialogPrimitive.Content asChild {...(!subtitle && { 'aria-describedby': undefined })}>
          <m.div
            className={cn('dialog', wide && 'wide')}
            initial={{ scale: 0.94, opacity: 0, y: 12 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
          >
            {content}
          </m.div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function Drawer({
  open,
  onOpenChange,
  title,
  subtitle,
  children,
  footer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="overlay" />
        <DialogPrimitive.Content className="drawer">
          <div className="drawer-inner">
            <div className="dialog-header">
              <div>
                <DialogPrimitive.Title className="dialog-title">{title}</DialogPrimitive.Title>
                {subtitle ? (
                  <DialogPrimitive.Description className="dialog-sub">{subtitle}</DialogPrimitive.Description>
                ) : null}
              </div>
              <DialogPrimitive.Close asChild>
                <button className="icon-btn" aria-label="关闭">
                  <X size={17} />
                </button>
              </DialogPrimitive.Close>
            </div>
            {children}
          </div>
          {footer ? <div style={{ padding: '0 26px 24px' }}>{footer}</div> : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/* ---------------- Tabs ---------------- */
export function Tabs<T extends string>({
  value,
  onChange,
  items,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  items: { value: T; label: React.ReactNode }[];
  className?: string;
}) {
  const id = React.useId();
  return (
    <div className={cn('tabs', className)}>
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          aria-pressed={value === item.value}
          className={cn('tab', value === item.value && 'active')}
          onClick={() => onChange(item.value)}
        >
          {value === item.value && <Selection id={id} />}
          {item.label}
        </button>
      ))}
    </div>
  );
}

/* ---------------- Dropdown ---------------- */
export const Dropdown = DropdownMenuPrimitive.Root;
export const DropdownTrigger = DropdownMenuPrimitive.Trigger;

export function DropdownContent({
  children,
  align = 'end',
}: {
  children: React.ReactNode;
  align?: 'start' | 'center' | 'end';
}) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content className="dropdown-content" align={align} sideOffset={6}>
        {children}
      </DropdownMenuPrimitive.Content>
    </DropdownMenuPrimitive.Portal>
  );
}

export function DropdownItem({
  children,
  onSelect,
  danger,
}: {
  children: React.ReactNode;
  onSelect?: () => void;
  danger?: boolean;
}) {
  return (
    <DropdownMenuPrimitive.Item className={cn('dropdown-item', danger && 'danger')} onSelect={onSelect}>
      {children}
    </DropdownMenuPrimitive.Item>
  );
}

export function DropdownSeparator() {
  return <DropdownMenuPrimitive.Separator className="dropdown-separator" />;
}

/* ---------------- Misc ---------------- */
export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon || <ChevronDown size={20} />}</div>
      <h4>{title}</h4>
      {description ? <p>{description}</p> : null}
      {action}
    </div>
  );
}

export function Spinner({ size = 18 }: { size?: number }) {
  return (
    <span
      className="inline-block animate-spin rounded-full border-2 border-current border-t-transparent"
      style={{ width: size, height: size, opacity: 0.55 }}
    />
  );
}

export function PageLoader() {
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div className="skeleton" style={{ height: 54, width: '36%' }} />
      <div className="skeleton" style={{ height: 180 }} />
      <div className="skeleton" style={{ height: 120 }} />
    </div>
  );
}

export function StatusBadge({ map, status }: { map: Record<string, { label: string; tone: string }>; status: string }) {
  const item = map[status] || { label: status, tone: 'neutral' };
  return <Badge tone={item.tone as any}>{item.label}</Badge>;
}

export function CheckMark({ checked }: { checked: boolean }) {
  return checked ? <Check size={15} className="check-icon" /> : <span className="minus-icon">—</span>;
}
