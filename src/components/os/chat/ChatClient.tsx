'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Send } from 'lucide-react';

const PALETTE = ['#B9935A', '#5B8DEF', '#3FA796', '#C2607B', '#8C6BD6', '#D08A3C', '#4F9BB3'];

function initials(name: string) {
  const parts = name.replace(/[^\p{L}\s]/gu, '').trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '#';
}

/** Foto do contato, com iniciais coloridas quando não há foto (ou o link expirou). */
export function Avatar({ name, url, size = 44 }: { name: string; url: string | null; size?: number }) {
  const [failed, setFailed] = useState(false);
  const color = PALETTE[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length];
  if (url && !failed) {
    return (
      // Foto vem do WhatsApp (link temporário): sem otimização do Next, para não guardar cópia.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt=""
        width={size}
        height={size}
        onError={() => setFailed(true)}
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-full font-semibold"
      style={{ width: size, height: size, background: color, color: '#fff', fontSize: Math.round(size * 0.38) }}
    >
      {initials(name)}
    </span>
  );
}

/** Atualiza a tela sozinha enquanto ela está aberta (mensagens novas aparecem). */
export function AutoRefresh({ seconds = 8 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds]);
  return null;
}

/** Caixa de mensagem: Enter envia, Shift+Enter quebra a linha. */
export function Composer({
  action,
  conversationId,
  disabled,
  placeholder,
}: {
  action: (form: FormData) => void | Promise<void>;
  conversationId: string;
  disabled?: boolean;
  placeholder: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [value, setValue] = useState('');
  return (
    <form ref={formRef} action={action} onSubmit={() => setTimeout(() => setValue(''), 0)} className="flex items-end gap-2">
      <input type="hidden" name="conversation_id" value={conversationId} />
      <textarea
        name="body"
        required
        rows={1}
        value={value}
        disabled={disabled}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (value.trim()) formRef.current?.requestSubmit();
          }
        }}
        placeholder={placeholder}
        aria-label="Mensagem"
        className="max-h-40 min-h-11 flex-1 resize-none rounded-2xl border border-surface-soft bg-surface px-4 py-2.5 text-sm text-ice outline-none [field-sizing:content] placeholder:text-muted focus:border-gold focus:ring-2 focus:ring-gold/20 disabled:opacity-60"
      />
      <button
        aria-label="Enviar"
        disabled={disabled || !value.trim()}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-gold text-background transition-colors hover:bg-gold-soft disabled:opacity-40"
      >
        <Send aria-hidden className="h-[18px] w-[18px]" />
      </button>
    </form>
  );
}
