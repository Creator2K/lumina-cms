import { Input } from '@/components/ui';

export function MoneyInput({
  value,
  onChange,
  placeholder = '0.00',
  disabled,
}: {
  value: string | number;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <div style={{ position: 'relative' }}>
      <span style={{ position: 'absolute', left: 13, top: 12, fontSize: 12, color: 'var(--muted)' }}>¥</span>
      <Input
        type="number"
        min="0"
        step="0.01"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        style={{ paddingLeft: 27 }}
      />
    </div>
  );
}
