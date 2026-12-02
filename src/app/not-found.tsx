import Link from 'next/link';
import { ArrowLeft, MapPinOff } from 'lucide-react';
import { APP_BRAND_NAME, LOGO_MANAGERWISE } from '@/assets/brand';

export default function NotFound() {
  return (
    <main className="ef-system-error">
      <section className="ef-system-error-card">
        <div
          className="mb-5 inline-flex items-center rounded-xl px-4 py-2.5"
          style={{ background: '#0B2342' }}
        >
          <img
            src={LOGO_MANAGERWISE}
            alt={APP_BRAND_NAME}
            className="h-6 w-auto object-contain"
          />
        </div>
        <div className="ef-system-error-mark">
          <MapPinOff size={23} />
        </div>
        <span className="ef-system-error-kicker">MANAGERWISE · NAVEGAÇÃO</span>
        <h1>Página não encontrada</h1>
        <p>
          O endereço que você tentou abrir não existe ou não está mais disponível.
          Volte para o sistema para continuar a operação.
        </p>
        <Link href="/veiculos">
          <ArrowLeft size={16} /> Voltar à operação
        </Link>
      </section>
    </main>
  );
}
