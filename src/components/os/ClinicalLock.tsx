import { Lock } from 'lucide-react';
import { actionUnlockClinical } from '@/app/os/clinical-actions';
import { Button, Card, inputClass, labelClass } from '@/components/os/ui';
import { getAdminEmail } from '@/lib/admin-auth';
import { CLINICAL_UNLOCK_MINUTES } from '@/lib/os/clinical-gate';

/** Pede a senha de novo antes de mostrar qualquer conteúdo clínico. */
export function ClinicalLock({ next }: { next: string }) {
  return (
    <Card className="mx-auto max-w-md">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-lg bg-surface-soft text-gold">
          <Lock className="h-5 w-5" />
        </span>
        <div>
          <p className="text-sm font-semibold text-ice">Prontuário trancado</p>
          <p className="text-xs text-muted-light">Use a mesma senha de entrada no OS. Fica aberto por {CLINICAL_UNLOCK_MINUTES} minutos neste navegador.</p>
        </div>
      </div>
      <form action={actionUnlockClinical} className="mt-5 space-y-3">
        <input type="hidden" name="next" value={next} />
        {/* Usuário junto da senha: assim o gerenciador de senhas do navegador preenche sozinho */}
        <input type="email" name="email" autoComplete="username" defaultValue={getAdminEmail()} readOnly tabIndex={-1} aria-hidden className="sr-only" />
        <label className="block space-y-1">
          <span className={labelClass}>Senha</span>
          <input type="password" name="senha" autoComplete="current-password" required className={inputClass} />
        </label>
        <Button className="w-full">Abrir prontuário</Button>
      </form>
    </Card>
  );
}
