import type { Metadata } from 'next';
import './globals.css';
import { AuthProvider } from '@/hooks/AuthContext';
import { FrotaWiseProvider } from '@/hooks/useFrotaWiseStore';
import { APPLE_ICON_MANAGERWISE, FAVICON_MANAGERWISE } from '@/assets/brand';

export const metadata: Metadata = {
  title: 'ManagerWise | Sistema de Gestão Operacional de Frotas',
  description:
    'ManagerWise — Gestão corporativa de frotas, chassi interativo de pneus, custos operacionais, viagens e financeiro.',
  icons: {
    icon: [
      { url: FAVICON_MANAGERWISE, type: 'image/png', sizes: '64x64' },
    ],
    shortcut: FAVICON_MANAGERWISE,
    apple: [
      { url: APPLE_ICON_MANAGERWISE, type: 'image/png', sizes: '180x180' },
    ],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" data-theme="light" suppressHydrationWarning>
      <head>
        <script>{'try { document.documentElement.dataset.theme = JSON.parse(localStorage.getItem(`ecofrota_v3_theme`)) === `dark` ? `dark` : `light`; } catch {}'}</script>
      </head>
      <body>
        <AuthProvider>
          <FrotaWiseProvider>{children}</FrotaWiseProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
